import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { JournalSettings, MemoryPin, ScrapbookPage } from '../types/scrapbook';
import { DEFAULT_SETTINGS } from '../data/sampleMemories';
import {
  isSafeSafeId, isSharedRecordId, sanitizePinStrict, storageService,
  type ScrapbookStorage, type PinSyncResult, type SettingsSyncResult, type WorkspaceVersions,
} from './storage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isCloudConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_URL.startsWith('http') &&
    !SUPABASE_URL.includes('your-project-id') &&
    !SUPABASE_URL.includes('your-') &&
    !SUPABASE_ANON_KEY.includes('your-') &&
    SUPABASE_ANON_KEY.trim().length >= 20,
);

const STORAGE_BUCKET = 'scrapbook-photos';
const SB_PREFIX = 'sb-photo://';
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000; // 50 minutes
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const RASTER_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const VALID_COVER_THEMES = new Set<JournalSettings['coverTheme']>([
  'leather',
  'forest',
  'terracotta',
  'kraft',
]);

export const supabase: SupabaseClient | null = isCloudConfigured
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

// Maps temporary signed URLs and cached blob URLs back to canonical sb-photo:// paths before persisting
const signedToCanonicalMap = new Map<string, string>();
const canonicalToSignedMap = new Map<string, { url: string; expiresAt: number }>();

export interface CloudSessionState {
  configured: boolean;
  user: User | null;
  coupleId: string | null;
  inviteCode: string | null;
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `YAPAK-${suffix}`;
}

function registerDisplayMapping(canonical: string, displayUrl: string): void {
  if (canonical.startsWith(SB_PREFIX) && displayUrl && !displayUrl.startsWith(SB_PREFIX)) {
    signedToCanonicalMap.set(displayUrl, canonical);
  }
}

function toCanonicalPhotoUrl(url: string | undefined, storage?: ScrapbookStorage): string | undefined {
  if (!url) return url;
  const cached = signedToCanonicalMap.get(url);
  if (cached) return cached;
  if (url.startsWith(SB_PREFIX)) return url;

  const cachedOffline = storage?.canonicalizeMediaUrl(url);
  if (cachedOffline && cachedOffline !== url) return cachedOffline;

  const signPrefix = `/storage/v1/object/sign/${STORAGE_BUCKET}/`;
  const idx = url.indexOf(signPrefix);
  if (idx !== -1) {
    const after = url.slice(idx + signPrefix.length);
    const pathPart = after.split(/[?#]/)[0];
    if (pathPart) {
      try {
        return `${SB_PREFIX}${decodeURIComponent(pathPart)}`;
      } catch {
        return `${SB_PREFIX}${pathPart}`;
      }
    }
  }
  return url;
}

function isAllowedRemoteOrDataUrl(url: string): boolean {
  return (
    url.startsWith('https://') ||
    url.startsWith(SB_PREFIX) ||
    url.startsWith('blob:') ||
    RASTER_DATA_URL_RE.test(url)
  );
}

function dehydratePageForStorage(page: ScrapbookPage, storage?: ScrapbookStorage): ScrapbookPage {
  return {
    ...page,
    items: page.items.map((item) => {
      if (item.type !== 'photo') return item;
      const canonical = toCanonicalPhotoUrl(item.imageUrl, storage);
      return canonical && canonical !== item.imageUrl
        ? { ...item, imageUrl: canonical }
        : item;
    }),
  };
}

export function dehydratePinForStorage(pin: MemoryPin, storage?: ScrapbookStorage): MemoryPin {
  return {
    ...pin,
    spreads: pin.spreads.map((sp) => ({
      ...sp,
      leftPage: dehydratePageForStorage(sp.leftPage, storage),
      rightPage: dehydratePageForStorage(sp.rightPage, storage),
    })),
  };
}

export function dehydrateSettingsForStorage(settings: JournalSettings, storage?: ScrapbookStorage): JournalSettings {
  if (!settings.coverPhotoUrl) return settings;
  const canonical = toCanonicalPhotoUrl(settings.coverPhotoUrl, storage);
  return canonical !== settings.coverPhotoUrl
    ? { ...settings, coverPhotoUrl: canonical }
    : settings;
}

async function dataUrlToBlob(dataUrl: string): Promise<{ blob: Blob; ext: string }> {
  const res = await fetch(dataUrl);
  if (!res.ok) {
    throw new Error('Could not read compressed image payload.');
  }
  const blob = await res.blob();
  const ext = blob.type.includes('png')
    ? 'png'
    : blob.type.includes('webp')
      ? 'webp'
      : blob.type.includes('gif')
        ? 'gif'
        : 'jpg';
  return { blob, ext };
}

async function uploadMediaIfNeeded(
  url: string | undefined,
  storageFolder: string,
  storage: ScrapbookStorage,
): Promise<string | undefined> {
  if (!url) return url;
  const canonical = toCanonicalPhotoUrl(url, storage);
  if (canonical?.startsWith(SB_PREFIX)) {
    if (!canonical.startsWith(`${SB_PREFIX}${storageFolder.split('/')[0]}/`)) {
      throw new Error('This photo belongs to a different scrapbook.');
    }
    return canonical;
  }
  if (url.startsWith('https://')) {
    return url;
  }
  if (!RASTER_DATA_URL_RE.test(url)) {
    throw new Error('Unsupported or unsafe media URL.');
  }
  if (!supabase) return url;

  const { blob, ext } = await dataUrlToBlob(url);
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds the 8 MB upload size limit.');
  }

  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const version = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const objectPath = `${storageFolder}-${version}.${ext}`;
  const canonicalResult = `${SB_PREFIX}${objectPath}`;
  // A local blob at this immutable, content-addressed path was cached after
  // a successful upload/download. A retry only needs to finish the row write.
  if (await storage.hasMediaBlob(canonicalResult).catch(() => false)) return canonicalResult;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(objectPath, blob, {
    upsert: true,
    contentType: blob.type || 'image/jpeg',
  });
  if (error) {
    throw new Error(error.message || 'Failed to upload image to cloud storage.');
  }

  try {
    const objUrl = await storage.saveMediaBlob(canonicalResult, blob);
    registerDisplayMapping(canonicalResult, objUrl);
  } catch {
    // Non-fatal offline cache miss
  }

  return canonicalResult;
}

async function dehydratePageForCloud(
  coupleId: string,
  pinId: string,
  page: ScrapbookPage,
  storage: ScrapbookStorage,
): Promise<ScrapbookPage> {
  const safePinId = isSafeSafeId(pinId) ? pinId : 'pin';
  const items = await Promise.all(
    page.items.map(async (item) => {
      if (item.type !== 'photo') return item;
      const safeItemId = isSafeSafeId(item.id) ? item.id : `item-${Date.now()}`;
      const cloudUrl = await uploadMediaIfNeeded(
        item.imageUrl,
        `${coupleId}/${safePinId}/${safeItemId}`,
        storage,
      );
      return {
        ...item,
        imageUrl: cloudUrl || item.imageUrl,
      };
    }),
  );
  return { ...page, items };
}

function getValidCachedSignedUrl(canonical: string): string | undefined {
  const entry = canonicalToSignedMap.get(canonical);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    canonicalToSignedMap.delete(canonical);
    signedToCanonicalMap.delete(entry.url);
    return undefined;
  }
  return entry.url;
}

async function resolveSignedUrlsForPaths(paths: string[], storage: ScrapbookStorage): Promise<number> {
  const unique = Array.from(new Set(paths));
  if (!supabase) return unique.length;
  let missingMedia = 0;
  // A slow photo connection should not hold the write queue for several
  // minutes. Subsequent passes resume with the blobs that are still missing.
  const deadline = Date.now() + 20_000;
  for (let i = 0; i < unique.length; i += 40) {
    const batch = unique.slice(i, i + 40);
    const cached = await Promise.all(batch.map(async (path) => {
      const key = SB_PREFIX + path;
      return storage.getCachedDisplayMediaUrl(key) || storage.hasMediaBlob(key).catch(() => false);
    }));
    const toDownload = batch.filter((_, index) => !cached[index]);
    if (Date.now() >= deadline) {
      missingMedia += toDownload.length;
      continue;
    }
    const toSign = toDownload.filter((path) => !getValidCachedSignedUrl(SB_PREFIX + path));
    if (toSign.length) {
      try {
        const { data } = await supabase.storage.from(STORAGE_BUCKET)
          .createSignedUrls(toSign, SIGNED_URL_TTL_SECONDS);
        const expiresAt = Date.now() + SIGNED_URL_CACHE_MS;
        for (const row of data ?? []) {
          if (!row.path || !row.signedUrl || !toSign.includes(row.path)) continue;
          const canonical = SB_PREFIX + row.path;
          canonicalToSignedMap.set(canonical, { url: row.signedUrl, expiresAt });
          registerDisplayMapping(canonical, row.signedUrl);
        }
      } catch {
        // A media outage must not prevent syncing text or deletions.
      }
    }
    // Keep requests bounded on phones. A signed URL is not an offline copy.
    // Retry downloads on every sync, even while that signed URL is still valid.
    for (let j = 0; j < toDownload.length; j += 4) {
      if (Date.now() >= deadline) {
        missingMedia += toDownload.length - j;
        break;
      }
      await Promise.all(toDownload.slice(j, j + 4).map(async (path) => {
        const canonical = SB_PREFIX + path;
        const url = getValidCachedSignedUrl(canonical);
        try {
          if (!url) return;
          const res = await fetch(url, { signal: AbortSignal.timeout?.(Math.max(1, deadline - Date.now())) });
          if (!res.ok) {
            canonicalToSignedMap.delete(canonical);
            signedToCanonicalMap.delete(url);
            return;
          }
          const blob = await res.blob();
          if (blob.size > 0 && blob.size <= MAX_UPLOAD_BYTES && /^image\/(png|webp|jpeg|jpg|gif)$/i.test(blob.type)) {
            registerDisplayMapping(canonical, await storage.saveMediaBlob(canonical, blob));
          }
        } catch {
          // Retain signed URL for online preview if a cache write failed.
        } finally {
          if (!storage.getCachedDisplayMediaUrl(canonical)) missingMedia++;
        }
      }));
    }
  }
  return missingMedia;
}

function hydrateUrlFromCache(url: string | undefined, storage: ScrapbookStorage): string | undefined {
  if (!url || !url.startsWith(SB_PREFIX)) return url;
  const memObj = storage.getCachedDisplayMediaUrl(url);
  if (memObj) {
    registerDisplayMapping(url, memObj);
    return memObj;
  }
  return getValidCachedSignedUrl(url) ?? url;
}

function collectCanonicalPathsFromPin(pin: MemoryPin, out: string[]): void {
  for (const sp of pin.spreads) {
    for (const item of [...sp.leftPage.items, ...sp.rightPage.items]) {
      if (item.type === 'photo' && item.imageUrl.startsWith(SB_PREFIX)) {
        out.push(item.imageUrl.slice(SB_PREFIX.length));
      }
    }
  }
}

async function hydratePinMedia(pin: MemoryPin, storage: ScrapbookStorage): Promise<MemoryPin> {
  const preHydrated: MemoryPin = {
    ...pin,
    spreads: pin.spreads.map((sp) => ({
      ...sp,
      leftPage: {
        ...sp.leftPage,
        items: sp.leftPage.items.map((it) =>
          it.type === 'photo'
            ? { ...it, imageUrl: hydrateUrlFromCache(it.imageUrl, storage) || it.imageUrl }
            : it,
        ),
      },
      rightPage: {
        ...sp.rightPage,
        items: sp.rightPage.items.map((it) =>
          it.type === 'photo'
            ? { ...it, imageUrl: hydrateUrlFromCache(it.imageUrl, storage) || it.imageUrl }
            : it,
        ),
      },
    })),
  };
  const offlineHydrated = await storage.hydratePinMediaOffline(preHydrated);
  // Hydrating a page preserves item order. Pair it by index to avoid rescanning
  // every spread for each photo, including when copied pages reuse item IDs.
  for (const [i, spread] of offlineHydrated.spreads.entries()) {
    for (const side of ['leftPage', 'rightPage'] as const) {
      spread[side].items.forEach((item, j) => {
        const original = pin.spreads[i][side].items[j];
        if (item.type === 'photo' && original.type === 'photo') {
          registerDisplayMapping(original.imageUrl, item.imageUrl);
        }
      });
    }
  }
  return offlineHydrated;
}

function sanitizePulledSettings(
  raw: unknown,
  fallbackSettings: JournalSettings,
): JournalSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallbackSettings;
  }
  const s = raw as Record<string, unknown>;
  const hasExplicitCoverKey = 'coverPhotoUrl' in s;
  let coverPhotoUrl: string | undefined = fallbackSettings.coverPhotoUrl;
  if (hasExplicitCoverKey) {
    if (s.coverPhotoUrl === '' || s.coverPhotoUrl === null || s.coverPhotoUrl === undefined) {
      coverPhotoUrl = undefined;
    } else if (typeof s.coverPhotoUrl === 'string' && isAllowedRemoteOrDataUrl(s.coverPhotoUrl)) {
      coverPhotoUrl = s.coverPhotoUrl;
    }
  }

  const hasExplicitAnnivKey = 'anniversaryDate' in s;
  let anniversaryDate = fallbackSettings.anniversaryDate;
  if (hasExplicitAnnivKey) {
    anniversaryDate = typeof s.anniversaryDate === 'string' ? s.anniversaryDate : undefined;
  }

  return {
    ...fallbackSettings,
    ...(typeof s.bookTitle === 'string' && s.bookTitle.trim() ? { bookTitle: s.bookTitle } : {}),
    ...(typeof s.coupleNames === 'string' && s.coupleNames.trim()
      ? { coupleNames: s.coupleNames }
      : {}),
    ...(typeof s.tagline === 'string' && s.tagline.trim() ? { tagline: s.tagline } : {}),
    ...(typeof s.coverTheme === 'string' &&
    VALID_COVER_THEMES.has(s.coverTheme as JournalSettings['coverTheme'])
      ? { coverTheme: s.coverTheme as JournalSettings['coverTheme'] }
      : {}),
    ...(anniversaryDate !== undefined ? { anniversaryDate } : {}),
    ...(typeof s.soundEnabled === 'boolean' ? { soundEnabled: s.soundEnabled } : {}),
    coverPhotoUrl,
  };
}

// Use the server's exact timestamptz token as a compare-and-swap condition.
// Always advance it, even with a slow clock or two saves in one millisecond.
function nextRevision(base?: string): string {
  return new Date(Math.max(Date.now(), (Date.parse(base ?? '') || 0) + 1)).toISOString();
}

async function sendPin(
  client: SupabaseClient,
  coupleId: string,
  source: MemoryPin,
  storage: ScrapbookStorage,
  base?: string,
): Promise<PinSyncResult> {
  const pin = dehydratePinForStorage(source, storage);
  const spreads: MemoryPin['spreads'] = [];
  for (const spread of pin.spreads) {
    spreads.push({
      ...spread,
      leftPage: await dehydratePageForCloud(coupleId, pin.id, spread.leftPage, storage),
      rightPage: await dehydratePageForCloud(coupleId, pin.id, spread.rightPage, storage),
    });
  }
  const data = { ...pin, spreads };
  const values = { data, date_visited: data.dateVisited, updated_at: nextRevision(base) };
  const attempt = base
    ? client.from('pins').update(values).eq('couple_id', coupleId).eq('id', pin.id).eq('updated_at', base)
    : client.from('pins').insert({ id: pin.id, couple_id: coupleId, ...values });
  const sent = await attempt.select('updated_at').maybeSingle();
  if (sent.error && sent.error.code !== '23505') throw sent.error;
  if (sent.data) return { source, saved: data, revision: sent.data.updated_at };

  // A lost response must not create a duplicate when the exact write landed.
  const existing = await client.from('pins').select('data,updated_at')
    .eq('couple_id', coupleId).eq('id', pin.id).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data && JSON.stringify(sanitizePinStrict(existing.data.data)) === JSON.stringify(sanitizePinStrict(data))) {
    return { source, saved: data, revision: existing.data.updated_at };
  }

  // A partner edited or deleted the same memory. A repeatable ID keeps retries
  // idempotent even if the browser closed after the INSERT but before IDB ack.
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([base, data])));
  const suffix = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  const copy: MemoryPin = { ...data, id: 'copy-' + suffix, title: data.title + ' (saved copy)' };
  const created = await client.from('pins').insert({
    ...values, id: copy.id, couple_id: coupleId, data: copy,
  }).select('updated_at').single();
  if (!created.error) return { source, copy, revision: created.data.updated_at, conflict: true };
  if (created.error.code !== '23505') throw created.error;
  const prior = await client.from('pins').select('data,updated_at')
    .eq('couple_id', coupleId).eq('id', copy.id).single();
  if (prior.error) throw prior.error;
  if (JSON.stringify(sanitizePinStrict(prior.data.data)) !== JSON.stringify(sanitizePinStrict(copy))) {
    throw new Error('The saved copy changed. Your original edit is still queued on this device.');
  }
  return { source, copy, revision: prior.data.updated_at, conflict: true };
}

async function sendDeletion(
  client: SupabaseClient, coupleId: string, id: string, base?: string,
): Promise<PinSyncResult> {
  if (base) {
    const removed = await client.from('pins').delete()
      .eq('couple_id', coupleId).eq('id', id).eq('updated_at', base).select('id').maybeSingle();
    if (removed.error) throw removed.error;
    if (removed.data) return {};
  }
  const check = await client.from('pins').select('id').eq('couple_id', coupleId).eq('id', id).maybeSingle();
  if (check.error) throw check.error;
  return { conflict: Boolean(check.data) };
}

async function sendSettings(
  client: SupabaseClient,
  coupleId: string,
  source: JournalSettings,
  storage: ScrapbookStorage,
  base?: WorkspaceVersions['settings'],
): Promise<SettingsSyncResult> {
  const settings = dehydrateSettingsForStorage(source, storage);
  const uploadedCover = await uploadMediaIfNeeded(settings.coverPhotoUrl, `${coupleId}/cover/photo`, storage);
  const payload = { ...settings, coverPhotoUrl: uploadedCover ?? '', anniversaryDate: settings.anniversaryDate ?? '' };
  const value = sanitizePulledSettings(payload, DEFAULT_SETTINGS);
  const current = await client.from('couples').select('settings,updated_at').eq('id', coupleId).single();
  if (current.error) throw current.error;
  const remote = sanitizePulledSettings(current.data.settings, DEFAULT_SETTINGS);
  const revision = current.data.updated_at;
  if (JSON.stringify(remote) === JSON.stringify(value)) return { source, saved: { revision, value } };
  // Deleting a pin bumps couples.updated_at without changing the cover.
  // Compare the actual settings too, then guard the write with that new token.
  if (base ? JSON.stringify(remote) !== JSON.stringify(base.value) : Object.keys(current.data.settings).length > 0) {
    return { source };
  }
  const result = await client.from('couples')
    .update({ settings: payload, updated_at: nextRevision(revision) })
    .eq('id', coupleId).eq('updated_at', revision).select('updated_at').maybeSingle();
  if (result.error) throw result.error;
  // Another change raced the SELECT. Retry from the durable outbox.
  if (!result.data) throw new Error('Cover changed during sync.');
  return { source, saved: { revision: result.data.updated_at, value } };
}

export const cloudSyncService = {
  isConfigured(): boolean {
    return isCloudConfigured;
  },

  async getSessionState(): Promise<CloudSessionState> {
    if (!supabase) {
      return { configured: false, user: null, coupleId: null, inviteCode: null };
    }
    const {
      data: { session },
      error: sessionErr,
    } = await supabase.auth.getSession();
    if (sessionErr) throw sessionErr;
    const user = session?.user ?? null;
    if (!user) {
      await storageService.setCachedCloudSession(null).catch(() => {});
      return { configured: true, user: null, coupleId: null, inviteCode: null };
    }

    try {
      const { data: memberships, error: memberErr } = await supabase
        .from('couple_members')
        .select('couple_id')
        .eq('user_id', user.id)
        .order('joined_at', { ascending: false })
        .limit(1);
      if (memberErr) throw memberErr;

      const coupleId = memberships?.[0]?.couple_id ?? null;
      if (!coupleId) {
        await storageService.setCachedCloudSession(null).catch(() => {});
        return { configured: true, user, coupleId: null, inviteCode: null };
      }

      const { data: coupleRow, error: coupleErr } = await supabase
        .from('couples')
        .select('invite_code')
        .eq('id', coupleId)
        .single();
      if (coupleErr) throw coupleErr;

      const inviteCode = (coupleRow?.invite_code as string | undefined) ?? null;
      await storageService.setCachedCloudSession({ userId: user.id, coupleId, inviteCode }).catch(() => {});
      return {
        configured: true,
        user,
        coupleId,
        inviteCode,
      };
    } catch (err) {
      const cached = await storageService.getCachedCloudSession().catch(() => null);
      if (cached && cached.userId === user.id && (navigator.onLine === false || err instanceof TypeError || (typeof err === 'object' && err !== null && 'code' in err && err.code === ''))) {
        return {
          configured: true,
          user,
          coupleId: cached.coupleId,
          inviteCode: cached.inviteCode,
        };
      }
      throw err;
    }
  },

  async signInWithGoogle(): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) throw error;
  },

  async signInWithMagicLink(email: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;
  },

  onAuthChange(callback: (event: string, user: User | null) => void): () => void {
    if (!supabase) return () => {};
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') {
        callback(event, session?.user ?? null);
      }
    });
    return () => subscription.unsubscribe();
  },

  async signUp(email: string, password: string): Promise<User | null> {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
    return data.user;
  },

  async signIn(email: string, password: string): Promise<User | null> {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data.user;
  },

  async signOut(): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    signedToCanonicalMap.clear();
    canonicalToSignedMap.clear();
    await storageService.setCachedCloudSession(null).catch(() => {});
  },

  async createCoupleWorkspace(): Promise<{ coupleId: string; inviteCode: string }> {
    if (!supabase) throw new Error('Supabase is not configured');
    for (let attempt = 0; attempt < 5; attempt++) {
      const inviteCode = generateInviteCode();
      const { data, error } = await supabase.rpc('create_couple_workspace', { new_invite_code: inviteCode });
      if (!error && typeof data === 'string') {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          await storageService.setCachedCloudSession({
            userId: session.user.id, coupleId: data, inviteCode,
          }).catch(() => {});
        }
        return { coupleId: data, inviteCode };
      }
      if (error?.code !== '23505' || attempt === 4) throw error ?? new Error('Could not create scrapbook workspace');
    }
    throw new Error('Could not create scrapbook workspace');
  },

  async joinCoupleWorkspace(inviteCode: string): Promise<{ coupleId: string; inviteCode: string }> {
    if (!supabase) throw new Error('Supabase is not configured');
    const trimmed = inviteCode.trim();
    if (!trimmed) throw new Error('Please enter an invite code');
    const { data, error } = await supabase.rpc('join_couple_by_code', {
      code_input: trimmed,
    });
    if (error || !data) {
      throw error ?? new Error('Invalid invite code');
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await storageService
        .setCachedCloudSession({
          userId: user.id,
          coupleId: data as string,
          inviteCode: trimmed.toUpperCase(),
        })
        .catch(() => {});
    }
    return { coupleId: data as string, inviteCode: trimmed.toUpperCase() };
  },

  async flushPendingOutbox(coupleId: string, storage: ScrapbookStorage, isActive: () => boolean) {
    if (!supabase) throw new Error('Supabase is not configured');
    const { outbox, pins, settings, versions } = await storage.getPendingSync();
    const results = new Map<string, PinSyncResult>();
    let settingsResult: SettingsSyncResult | undefined;
    if (settings && isActive()) {
      try {
        settingsResult = await sendSettings(supabase, coupleId, settings, storage, versions.settings);
      } catch (error) {
        console.warn('[YapakSync] Cover settings queued for retry.', error);
      }
    }
    for (const pin of pins) {
      if (!isActive()) break;
      try {
        results.set(pin.id, await sendPin(supabase, coupleId, pin, storage, versions.pins.get(pin.id)));
      } catch (error) {
        console.warn('[YapakSync] Memory queued for retry.', error);
      }
    }
    for (const id of outbox.deletedPinIds) {
      if (!isActive()) break;
      try {
        results.set(id, await sendDeletion(supabase, coupleId, id, versions.pins.get(id)));
      } catch (error) {
        console.warn('[YapakSync] Deletion queued for retry.', error);
      }
    }
    const conflictCopies = results.size || settingsResult
      ? await storage.acknowledgeSync(outbox, results, settingsResult)
      : new Map<string, string>();
    return {
      conflicts: Array.from(results.values()).filter(result => result.conflict).length,
      conflictCopies,
      settingsConflict: Boolean(settingsResult && !settingsResult.saved),
    };
  },

  async pullWorkspace(
    coupleId: string,
    fallbackSettings: JournalSettings,
    storage: ScrapbookStorage,
  ) {
    if (!supabase) throw new Error('Supabase is not configured');

    const { data: coupleRow, error: coupleErr } =
      await supabase.from('couples').select('settings,updated_at').eq('id', coupleId).single();
    if (coupleErr) throw coupleErr;
    const settings = sanitizePulledSettings(coupleRow.settings, fallbackSettings);

    const rawPins: MemoryPin[] = [];
    const versions: WorkspaceVersions = {
      pins: new Map(),
      settings: { revision: coupleRow.updated_at, value: settings },
    };
    let lastId: string | undefined;
    const pageSize = 200;
    for (;;) {
      const query = supabase.from('pins').select('id,data,updated_at').eq('couple_id', coupleId)
        .not('id', 'like', 'yn-social-%').not('id', 'like', 'yn-extra-%').order('id').limit(pageSize);
      const { data, error } = await (lastId === undefined ? query : query.gt('id', lastId));
      if (error) throw error;
      for (const row of data) {
        if (isSharedRecordId(row.id)) continue;
        const sanitized = sanitizePinStrict(row.data);
        if (sanitized && sanitized.id === row.id) {
          rawPins.push(sanitized);
          versions.pins.set(row.id, row.updated_at);
        }
      }
      if (!data.length) break;
      lastId = data[data.length - 1].id;
    }

    const canonicalPaths: string[] = [];
    if (settings.coverPhotoUrl?.startsWith(SB_PREFIX)) {
      canonicalPaths.push(settings.coverPhotoUrl.slice(SB_PREFIX.length));
    }
    rawPins.forEach((p) => collectCanonicalPathsFromPin(p, canonicalPaths));
    const ownedPaths = canonicalPaths.filter((path) => path.startsWith(`${coupleId}/`));
    const missingMedia = canonicalPaths.length - ownedPaths.length +
      await resolveSignedUrlsForPaths(ownedPaths, storage);

    const hydratedPins = await Promise.all(rawPins.map((pin) => hydratePinMedia(pin, storage)));
    let hydratedSettings = await storage.hydrateSettingsMediaOffline({
      ...settings,
      coverPhotoUrl: hydrateUrlFromCache(settings.coverPhotoUrl, storage),
    });
    if (
      settings.coverPhotoUrl?.startsWith(SB_PREFIX) &&
      hydratedSettings.coverPhotoUrl?.startsWith('blob:')
    ) {
      registerDisplayMapping(settings.coverPhotoUrl, hydratedSettings.coverPhotoUrl);
    } else if (
      settings.coverPhotoUrl?.startsWith(SB_PREFIX) &&
      (!hydratedSettings.coverPhotoUrl || hydratedSettings.coverPhotoUrl.startsWith(SB_PREFIX))
    ) {
      hydratedSettings = {
        ...hydratedSettings,
        coverPhotoUrl: hydrateUrlFromCache(settings.coverPhotoUrl, storage),
      };
    }

    return {
      pins: hydratedPins.sort((a, b) => a.dateVisited.localeCompare(b.dateVisited)),
      settings: hydratedSettings,
      versions,
      missingMedia,
    };
  },

  subscribeWorkspaceUpdates(coupleId: string, onRemoteChange: () => void): () => void {
    if (!supabase) return () => {};
    let timer: number | null = null;
    const notifyShared = (id: string | null) => {
      window.dispatchEvent(new CustomEvent('yapak-shared-update', { detail: { coupleId, id } }));
    };
    const scheduleNotify = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        onRemoteChange();
      }, 350);
    };

    const channel = supabase
      .channel(`yapak-couple-${coupleId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pins', filter: `couple_id=eq.${coupleId}` },
        ({ new: next, old }) => {
          const id = 'id' in next ? next.id : 'id' in old ? old.id : null;
          if (typeof id === 'string' && isSharedRecordId(id)) notifyShared(id);
          else scheduleNotify();
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'couples', filter: `id=eq.${coupleId}` },
        () => {
          // DELETE events are not reliably filtered by couple. The database
          // updates the parent on delete so every client can invalidate safely.
          notifyShared(null);
          scheduleNotify();
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          notifyShared(null);
          scheduleNotify();
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[YapakSync] Realtime subscription status:', status);
        }
      });

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      supabase.removeChannel(channel).catch(() => {});
    };
  },
};
