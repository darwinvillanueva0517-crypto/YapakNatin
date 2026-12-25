-- Yapak Natin — Supabase Free-Tier Schema & RLS Setup
-- Paste and Run this once in your Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

-- 1. Couples Workspace Table
create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Couple Members (maps Auth users -> Couple workspace)
create table if not exists public.couple_members (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (couple_id, user_id)
);

-- 3. Scrapbook Pins Table (stores map coordinates, spreads, items, and sb-photo:// paths)
create table if not exists public.pins (
  id text not null,
  couple_id uuid not null references public.couples(id) on delete cascade,
  data jsonb not null,
  date_visited text not null,
  updated_at timestamptz not null default now(),
  primary key (couple_id, id)
);

-- Enable Row Level Security
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.pins enable row level security;

-- Indexes for lookups & Realtime sync queries
create index if not exists idx_couples_created_by on public.couples(created_by);
create index if not exists idx_couples_invite_code_upper on public.couples(upper(invite_code));
create index if not exists idx_couple_members_user_id on public.couple_members(user_id);
create index if not exists idx_pins_couple_updated_at on public.pins(couple_id, updated_at);

-- Protect immutable ownership & invite_code columns on updates
create or replace function public.protect_couple_immutable_fields()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'Cannot transfer workspace creator';
  end if;
  if new.invite_code is distinct from old.invite_code then
    raise exception 'Cannot modify workspace invite code directly';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_couple_immutable_fields on public.couples;
create trigger trg_protect_couple_immutable_fields
  before update on public.couples
  for each row
  execute function public.protect_couple_immutable_fields();

-- Create and join are atomic operations. Only the RPCs write membership rows.
revoke all on public.couples, public.couple_members, public.pins from anon, authenticated;
grant select, delete on public.couples to authenticated;
grant select, delete on public.couple_members to authenticated;
grant select, insert, update, delete on public.pins to authenticated;
grant update (settings, updated_at) on public.couples to authenticated;

-- Helper function: checks if current authenticated user belongs to a couple workspace
create or replace function public.is_couple_member(target_couple_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = target_couple_id
      and cm.user_id = auth.uid()
  );
$$;

create or replace function public.create_couple_workspace(new_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  workspace_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if new_invite_code is null or new_invite_code !~ '^YAPAK-[A-Z2-9]{8}$' then
    raise exception 'Invalid invite code';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  select couple_id into workspace_id from public.couple_members
    where user_id = auth.uid() order by joined_at desc limit 1;
  if workspace_id is not null then
    raise exception 'Already paired. Refresh to open your scrapbook.';
  end if;
  insert into public.couples (invite_code, created_by)
    values (new_invite_code, auth.uid()) returning id into workspace_id;
  insert into public.couple_members (couple_id, user_id, role)
    values (workspace_id, auth.uid(), 'owner');
  return workspace_id;
end;
$$;

-- Helper RPC: lets a partner join an existing couple workspace by invite code
create or replace function public.join_couple_by_code(code_input text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  found_id uuid;
  trimmed_code text;
  member_count integer;
  already_member boolean;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  trimmed_code := upper(trim(coalesce(code_input, '')));
  if length(trimmed_code) = 0 then
    raise exception 'Invite code is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  select id into found_id
  from public.couples
  where upper(invite_code) = trimmed_code
  limit 1
  for update;

  if found_id is null then
    raise exception 'Invalid invite code';
  end if;

  select exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = found_id
      and cm.user_id = auth.uid()
  ) into already_member;

  if not already_member then
    if exists (select 1 from public.couple_members where user_id = auth.uid()) then
      raise exception 'Already paired with another scrapbook';
    end if;
    select count(*) into member_count
    from public.couple_members cm
    where cm.couple_id = found_id;

    if member_count >= 2 then
      raise exception 'This scrapbook workspace already has two members';
    end if;

    insert into public.couple_members (couple_id, user_id, role)
    values (found_id, auth.uid(), 'partner')
    on conflict (couple_id, user_id) do nothing;
  end if;

  return found_id;
end;
$$;

revoke execute on function public.create_couple_workspace(text), public.join_couple_by_code(text)
  from public, anon;
grant execute on function public.create_couple_workspace(text), public.join_couple_by_code(text),
  public.is_couple_member(uuid) to authenticated;

-- RLS Policies for couples
drop policy if exists "Members can read own couple" on public.couples;
create policy "Members can read own couple"
  on public.couples for select
  using (public.is_couple_member(id) or created_by = auth.uid());

drop policy if exists "Authenticated users can create couple" on public.couples;
drop policy if exists "Members can update couple settings" on public.couples;
create policy "Members can update couple settings"
  on public.couples for update
  using (public.is_couple_member(id))
  with check (public.is_couple_member(id));

drop policy if exists "Creator can delete own couple" on public.couples;
create policy "Creator can delete own couple"
  on public.couples for delete
  using (created_by = auth.uid());

-- RLS Policies for couple_members
drop policy if exists "Users can view their memberships" on public.couple_members;
create policy "Users can view their memberships"
  on public.couple_members for select
  using (user_id = auth.uid() or public.is_couple_member(couple_id));

drop policy if exists "Creator can add initial membership" on public.couple_members;
drop policy if exists "Users can leave couple membership" on public.couple_members;
create policy "Users can leave couple membership"
  on public.couple_members for delete
  using (user_id = auth.uid());

-- RLS Policies for pins
drop policy if exists "Members can read couple pins" on public.pins;
create policy "Members can read couple pins"
  on public.pins for select
  using (public.is_couple_member(couple_id));

drop policy if exists "Members can insert couple pins" on public.pins;
create policy "Members can insert couple pins"
  on public.pins for insert
  with check (public.is_couple_member(couple_id));

drop policy if exists "Members can update couple pins" on public.pins;
create policy "Members can update couple pins"
  on public.pins for update
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "Members can delete couple pins" on public.pins;
create policy "Members can delete couple pins"
  on public.pins for delete
  using (public.is_couple_member(couple_id));

-- 4. Private Storage Bucket for Couple Scrapbook Photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'scrapbook-photos',
  'scrapbook-photos',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Couple members can upload photos" on storage.objects;
create policy "Couple members can upload photos"
  on storage.objects for insert
  with check (
    bucket_id = 'scrapbook-photos'
    and auth.uid() is not null
    and case
      when ((storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
      then public.is_couple_member((storage.foldername(name))[1]::uuid)
      else false
    end
  );

drop policy if exists "Couple members can view photos" on storage.objects;
create policy "Couple members can view photos"
  on storage.objects for select
  using (
    bucket_id = 'scrapbook-photos'
    and auth.uid() is not null
    and case
      when ((storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
      then public.is_couple_member((storage.foldername(name))[1]::uuid)
      else false
    end
  );

drop policy if exists "Couple members can overwrite photos" on storage.objects;
create policy "Couple members can overwrite photos"
  on storage.objects for update
  using (
    bucket_id = 'scrapbook-photos'
    and auth.uid() is not null
    and case
      when ((storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
      then public.is_couple_member((storage.foldername(name))[1]::uuid)
      else false
    end
  )
  with check (
    bucket_id = 'scrapbook-photos'
    and auth.uid() is not null
    and case
      when ((storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
      then public.is_couple_member((storage.foldername(name))[1]::uuid)
      else false
    end
  );

drop policy if exists "Couple members can update/delete photos" on storage.objects;
create policy "Couple members can update/delete photos"
  on storage.objects for delete
  using (
    bucket_id = 'scrapbook-photos'
    and auth.uid() is not null
    and case
      when ((storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
      then public.is_couple_member((storage.foldername(name))[1]::uuid)
      else false
    end
  );

-- A filtered realtime listener may miss DELETE events. Notify through the parent row.
create or replace function public.notify_pin_deleted()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.couples set updated_at = now() where id = old.couple_id;
  return old;
end;
$$;

drop trigger if exists trg_notify_pin_deleted on public.pins;
create trigger trg_notify_pin_deleted after delete on public.pins
  for each row execute function public.notify_pin_deleted();

-- 5. Enable Live Realtime Updates for Couple Scrapbook Sync
do $$
begin
  alter publication supabase_realtime add table public.pins;
exception when duplicate_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.couples;
exception when duplicate_object then
  null;
end $$;
