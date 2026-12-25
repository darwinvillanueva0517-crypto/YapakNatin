import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, type CloudSessionState } from './cloudSync';
import { useSharedRows } from './sharedRows';
import { isSafeSafeId } from './storage';
import { getLocalTodayIso, parseStrictIsoDate } from '../utils/imageUtils';
import type { MemoryPin } from '../types/scrapbook';

type Stamp = { actor: string; updatedAt: string };
type Profile = Stamp & { kind: 'profile'; name: string; photo: string };
type Attribution = Stamp & { kind: 'author'; pinId: string };
type Heart = Stamp & { kind: 'heart'; pinId: string; liked: boolean };
type Comment = Stamp & { kind: 'comment'; pinId: string; id: string; text: string; removed: boolean };
type SocialRow = Profile | Attribution | Heart | Comment;
type Conversation = { author?: string; hearts: Heart[]; comments: Comment[] };
type Presence = { partnerId?: string; seenAt?: number; syncedAt?: number };

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const nowIso = () => new Date().toISOString();

// Imported pin IDs can contain Unicode characters. Encode them losslessly
// for use inside a prefixed key rather than concatenating arbitrary text.
function pinKey(pinId: string) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(pinId)))
    .replaceAll('/', '_').replaceAll('+', '-').replace(/=+$/, '');
}

function keyFor(row: SocialRow) {
  switch (row.kind) {
    case 'profile': return 'profile-' + row.actor;
    case 'heart': return 'heart-' + row.actor + '-' + pinKey(row.pinId);
    case 'comment': return 'comment-' + row.id;
    case 'author': return 'author-' + pinKey(row.pinId);
  }
}

function decode(id: string, data: unknown): SocialRow | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const source = data as Record<string, unknown>;
  const { actor, updatedAt, kind, pinId } = source;
  if (typeof actor !== 'string' || !(actor === 'device' || uuid.test(actor))) return null;
  if (typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt)) ||
      new Date(updatedAt).toISOString() !== updatedAt) return null;
  let row: SocialRow;
  if (kind === 'profile') {
    const { name, photo } = source;
    if (typeof name !== 'string' || !name.trim() || name.length > 40 ||
        typeof photo !== 'string' || photo.length > 150_000 ||
        (photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))) return null;
    row = { actor, updatedAt, kind, name: name.trim(), photo };
  } else {
    if (!isSafeSafeId(pinId)) return null;
    if (kind === 'heart' && typeof source.liked === 'boolean') {
      row = { actor, updatedAt, kind, pinId, liked: source.liked };
    } else if (kind === 'author') {
      row = { actor, updatedAt, kind, pinId };
    } else if (kind === 'comment') {
      const { text, removed } = source;
      if (typeof text !== 'string' || text.length > 500 || typeof removed !== 'boolean' ||
          (!removed && !text.trim()) || typeof source.id !== 'string' || !uuid.test(source.id)) return null;
      row = { actor, updatedAt, kind, pinId, text: removed ? '' : text.trim(), removed, id: source.id };
    } else return null;
  }
  return keyFor(row) === id ? row : null;
}

function validateArchive(data: unknown, workspace: string, actor: string) {
  if (data === undefined) return {};
  if (!data || typeof data !== 'object') throw new Error('Invalid profile backup.');
  const archive = data as Record<string, unknown>;
  const local = archive.workspace === 'device' && archive.actor === 'device';
  if (!local && (archive.workspace !== workspace || archive.actor !== actor)) {
    throw new Error('This backup belongs to another account or scrapbook.');
  }
  if (!archive.rows || typeof archive.rows !== 'object' || Array.isArray(archive.rows)) {
    throw new Error('Profiles or comments missing from backup.');
  }
  const entries: Record<string, SocialRow> = {};
  for (const [id, value] of Object.entries(archive.rows)) {
    const row = decode(id, value);
    if (!row || (row.actor === 'device') !== local) throw new Error('Invalid profile or comment.');
    if (local) row.actor = actor;
    entries[keyFor(row)] = row;
  }
  return entries;
}

export { decode as decodeSocialRow, validateArchive as validateSocialArchive };

function readPresence(key: string): Presence {
  try {
    const cached = JSON.parse(localStorage.getItem(key) ?? '{}');
    return uuid.test(cached?.partnerId) ? cached : {};
  } catch { return {}; }
}

// Only the two RLS-authorized members can see this heartbeat. It contains
// no identity details or location. Never queue a pulse from an offline device.
function usePartner(actor: string, coupleId: string | null, lastSync?: number | null) {
  const key = 'yapak-partner-' + actor + '-' + coupleId;
  const [presence, setPresence] = useState<Presence>(() => coupleId ? readPresence(key) : {});
  const [connection, setConnection] = useState<'checking' | 'connected' | 'offline' | 'unknown'>('checking');
  const [now, setNow] = useState(Date.now);
  const syncedAt = useRef(lastSync);
  const pulseAfterSync = useRef<() => void>(() => {});
  useEffect(() => {
    if (syncedAt.current === lastSync) return;
    syncedAt.current = lastSync;
    if (!lastSync || !coupleId) return;
    // Let both phones see the first successful sync even in a short session.
    const timer = window.setTimeout(() => pulseAfterSync.current(), 1_000);
    return () => window.clearTimeout(timer);
  }, [lastSync, coupleId]);
  useEffect(() => {
    const client = supabase;
    if (!client || !coupleId) return;
    let active = true;
    let polling = false;
    let pendingRead = false;
    let pendingPulse = false;
    const prefix = 'yn-social-presence-';
    const poll = async (pulse: boolean) => {
      if (!active || document.hidden) return;
      setNow(Date.now());
      if (!navigator.onLine) { setConnection('offline'); return; }
      if (polling) {
        pendingRead = true;
        pendingPulse ||= pulse;
        return;
      }
      polling = true;
      try {
        const members = await client.from('couple_members').select('user_id').eq('couple_id', coupleId);
        if (!active) return;
        if (members.error || !members.data.some((item) => item.user_id === actor)) {
          throw new Error('Cannot confirm scrapbook membership.');
        }
        const partnerId: string | undefined = members.data.find((item) => item.user_id !== actor)?.user_id;
        if (pulse) {
          const stamp = nowIso();
          const { error } = await client.from('pins').upsert({
            couple_id: coupleId, id: prefix + actor, date_visited: stamp.slice(0, 10), updated_at: stamp,
            data: { syncedAt: syncedAt.current ?? null },
          }, { onConflict: 'couple_id,id' });
          if (error) throw error;
        }
        if (!active) return;
        const next: Presence = { partnerId };
        if (partnerId) {
          const { data, error } = await client.from('pins').select('data,updated_at')
            .eq('couple_id', coupleId).eq('id', prefix + partnerId).maybeSingle();
          if (error) throw error;
          if (data) {
            next.seenAt = Date.parse(data.updated_at);
            if (Number.isFinite(data.data?.syncedAt)) next.syncedAt = data.data.syncedAt;
          }
        }
        if (!active) return;
        try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* optional cache */ }
        setPresence(next);
        setConnection(navigator.onLine ? 'connected' : 'offline');
      } catch {
        if (active) setConnection(navigator.onLine ? 'unknown' : 'offline');
      } finally {
        polling = false;
        if (active && pendingRead) {
          const send = pendingPulse;
          pendingRead = false;
          pendingPulse = false;
          void poll(send);
        }
      }
    };
    const tick = () => void poll(true);
    pulseAfterSync.current = tick;
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ coupleId: string; id: string | null }>).detail;
      if (detail?.coupleId === coupleId && detail.id?.startsWith(prefix) && detail.id !== prefix + actor) {
        void poll(false);
      }
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener('online', tick);
    window.addEventListener('offline', tick);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('yapak-shared-update', onChange);
    return () => {
      active = false;
      pulseAfterSync.current = () => {};
      window.clearInterval(timer);
      window.removeEventListener('online', tick);
      window.removeEventListener('offline', tick);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('yapak-shared-update', onChange);
    };
  }, [key, actor, coupleId]);
  const age = now - (presence.seenAt ?? 0);
  const online = connection === 'connected' && age > -60_000 && age <= 95_000;
  return { ...presence, connection, online };
}

export function useCouple(session: CloudSessionState, lastSync?: number | null, pins?: MemoryPin[]) {
  const { rows, ready, pending, error, save, saveMany, retry } = useSharedRows(session, 'yn-social-', decode);
  const workspace = (session.user && session.coupleId) || 'device';
  const actor = workspace === 'device' ? 'device' : session.user!.id;
  const partner = usePartner(actor, session.user ? session.coupleId : null, lastSync);
  const conversations = useMemo(() => {
    const index = new Map<string, Conversation>();
    for (const row of Object.values(rows)) {
      if (row.kind === 'profile') continue;
      const thread = index.get(row.pinId) ?? { comments: [], hearts: [] } as Conversation;
      if (row.kind === 'author') thread.author = row.actor;
      if (row.kind === 'heart' && row.liked) thread.hearts.push(row);
      if (row.kind === 'comment' && !row.removed) thread.comments.push(row);
      index.set(row.pinId, thread);
    }
    for (const thread of index.values()) {
      thread.comments.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    }
    return index;
  }, [rows]);
  const profile = (id?: string) => {
    const candidate = rows['profile-' + id];
    return candidate?.kind === 'profile' ? candidate : undefined;
  };
  const displayName = (id: string) => profile(id)?.name || (id === actor ? 'You' : 'Partner');
  const write = (row: SocialRow) => save(keyFor(row), row);
  const checkReady = () => {
    if (!ready) throw new Error('Please wait for your profiles and comments to load.');
  };
  return {
    ready, pending, error, retry, actor, shared: workspace !== 'device', conversations,
    me: profile(actor), partner, partnerId: partner.partnerId, them: profile(partner.partnerId),
    displayName,
    author(pinId: string) {
      const id = conversations.get(pinId)?.author;
      return id ? displayName(id) : undefined;
    },
    recordCreation(pinId: string) {
      return write({ kind: 'author', pinId, actor, updatedAt: nowIso() });
    },
    saveProfile(name: string, photo: string) {
      return write({ kind: 'profile', actor, name: name.trim(), photo, updatedAt: nowIso() });
    },
    toggleHeart(pinId: string) {
      const liked = !conversations.get(pinId)?.hearts.some((heart) => heart.actor === actor);
      return write({ kind: 'heart', actor, pinId, liked, updatedAt: nowIso() });
    },
    comment(pinId: string, text: string) {
      return write({ kind: 'comment', actor, id: crypto.randomUUID(), pinId,
        text: text.trim(), removed: false, updatedAt: nowIso() });
    },
    removeComment(row: Comment) {
      if (row.actor !== actor) return Promise.reject(new Error('This comment belongs to your partner.'));
      return write({ ...row, text: '', removed: true, updatedAt: nowIso() });
    },
    exportData(memories = pins) {
      checkReady();
      const ids = memories && new Set(memories.map((pin) => pin.id));
      const entries = Object.entries(rows).filter(([, row]) => {
        if (row.kind === 'profile') return true;
        if (ids && !ids.has(row.pinId)) return false;
        if (row.kind === 'comment') return !row.removed;
        return row.kind !== 'heart' || row.liked;
      });
      return { workspace, actor, rows: Object.fromEntries(entries) };
    },
    validateData(data: unknown) { validateArchive(data, workspace, actor); },
    async importData(data: unknown) {
      checkReady();
      const entries = validateArchive(data, workspace, actor);
      const additions = Object.entries(entries).filter(([id]) => !rows[id]);
      // Keep the date of the comment or reaction, not the date of the import.
      if (additions.length) await saveMany(Object.fromEntries(additions), true);
    },
  };
}

export type CoupleState = ReturnType<typeof useCouple>;

// Compare civil dates as UTC midnights, avoiding DST and timezone drift.
export function milestones(since?: string, today = getLocalTodayIso()) {
  const date = parseStrictIsoDate(since);
  if (!date || !since || since > today) return null;
  const day = 86_400_000;
  const started = Date.parse(since);
  const current = Date.parse(today);
  const days = (current - started) / day;
  const year = new Date(current).getUTCFullYear();
  const anniversary = (y: number) =>
    Date.UTC(y, date.m - 1, Math.min(date.d, new Date(Date.UTC(y, date.m, 0)).getUTCDate()));
  let nextYear = Math.max(year, date.y + 1);
  if (anniversary(nextYear) < current) nextYear++;
  const years = nextYear - date.y;
  const nextCount = days <= 100 ? 100 : days <= 500 ? 500 : Math.ceil(days / 1000) * 1000;
  return {
    days,
    years,
    anniversaryDays: (anniversary(nextYear) - current) / day,
    nextCount,
    milestoneDate: new Date(started + nextCount * day).toISOString().slice(0, 10),
  };
}
