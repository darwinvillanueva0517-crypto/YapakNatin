import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_SETTINGS, SAMPLE_MEMORIES } from '../data/sampleMemories';
import type {
  CanvasItem,
  DoodleStroke,
  JournalSettings,
  MemoryPin,
  PaperStyle,
  ScrapbookPage,
} from '../types/scrapbook';
import { parseStrictIsoDate } from '../utils/imageUtils';

export interface SyncOutbox {
  dirtyPinIds: string[];
  deletedPinIds: string[];
  dirtySettings: boolean;
  revision?: string;
}

// The last server revision actually merged on this device. Never advance a
// dirty row's base on a pull, even if an unrelated upload failed.
export interface WorkspaceVersions {
  pins: Map<string, string>;
  settings?: { revision: string; value: JournalSettings };
}

export interface PinSyncResult {
  source?: MemoryPin;
  saved?: MemoryPin;
  revision?: string;
  copy?: MemoryPin;
  conflict?: boolean;
}

export interface SettingsSyncResult {
  source: JournalSettings;
  saved?: WorkspaceVersions['settings'];
}

function readVersions(raw: unknown): WorkspaceVersions {
  return raw && typeof raw === 'object' && 'pins' in raw && raw.pins instanceof Map
    ? raw as WorkspaceVersions
    : { pins: new Map() };
}

export interface CachedCloudSession {
  userId: string;
  coupleId: string;
  inviteCode: string | null;
}

interface YapakDB extends DBSchema {
  pins: {
    key: string;
    value: MemoryPin;
  };
  meta: {
    key: string;
    value: JournalSettings | boolean | SyncOutbox | CachedCloudSession | WorkspaceVersions;
  };
  media: {
    key: string;
    value: Blob;
  };
}

const DB_NAME = 'yapak-natin-db';
const DB_VERSION = 2;
const VALID_COVER_THEMES = new Set<JournalSettings['coverTheme']>([
  'leather',
  'forest',
  'terracotta',
  'kraft',
]);
const VALID_PAPER_STYLES = new Set<PaperStyle>(['kraft', 'dotted', 'lined', 'grid', 'parchment']);
const VALID_MOODS = new Set<MemoryPin['mood']>([
  'Kilig',
  'Chill',
  'Adventure',
  'Food Trip',
  'Road Trip',
  'Beach',
]);
const VALID_NOTE_COLORS = new Set(['butter', 'blush', 'sage', 'kraft', 'sky']);
const RASTER_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_MEDIA_URL_LENGTH = Math.ceil(8 * 1024 * 1024 / 3) * 4 + 64;
export const BACKUP_LIMIT = 128 * 1024 * 1024;

// The normal viewer can omit malformed items. A backup must never lose them silently.
function backupItemsIntact(raw: MemoryPin, clean: MemoryPin): boolean {
  return raw.spreads.length === clean.spreads.length && raw.spreads.every((spread, i) =>
    (['leftPage', 'rightPage'] as const).every((key) => {
      const before = spread[key];
      const after = clean.spreads[i][key];
      return before.items.length === after.items.length &&
        (before.doodles ?? []).length === after.doodles.length &&
        after.doodles.every((stroke, j) => stroke.points.length === before.doodles[j].points.length);
    })
  );
}
const SB_PREFIX = 'sb-photo://';

function checkBackupMedia(url?: string): void {
  if (!url) return;
  if (url.startsWith(SB_PREFIX) || url.startsWith('/') || url.includes('/storage/v1/object/sign/')) {
    throw new Error('May photo na link lang sa original na scrapbook. Mag-sync at gumawa ng bagong backup sa pinanggalingang device.');
  }
  if (!sanitizeMediaUrl(url)) throw new Error('Invalid backup photo. Walang binago.');
}

export function isSafeSafeId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.trim().length > 0 &&
    id.length <= 128 &&
    !/[/\\]|\.\./.test(id)
  );
}

export function isSharedRecordId(id: string): boolean {
  return id.startsWith('yn-social-') || id.startsWith('yn-extra-');
}

function isMemoryId(id: unknown): id is string {
  return isSafeSafeId(id) && id === id.trim() && !isSharedRecordId(id);
}

function normalizeOutbox(raw: unknown): SyncOutbox {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { dirtyPinIds: [], deletedPinIds: [], dirtySettings: false };
  }
  const obj = raw as Partial<SyncOutbox>;
  return {
    dirtyPinIds: Array.isArray(obj.dirtyPinIds)
      ? Array.from(
          new Set(
            obj.dirtyPinIds.filter(isMemoryId),
          ),
        )
      : [],
    deletedPinIds: Array.isArray(obj.deletedPinIds)
      ? Array.from(
          new Set(
            obj.deletedPinIds.filter(isMemoryId),
          ),
        )
      : [],
    dirtySettings: Boolean(obj.dirtySettings),
    revision: typeof obj.revision === 'string' ? obj.revision : undefined,
  };
}

function sanitizeMediaUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_MEDIA_URL_LENGTH) return undefined;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith(SB_PREFIX) ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
    RASTER_DATA_URL_RE.test(trimmed)
  ) {
    return trimmed;
  }
  return undefined;
}

function sanitizeFiniteNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function sanitizeDoodles(rawDoodles: unknown): DoodleStroke[] {
  if (!Array.isArray(rawDoodles)) return [];
  const result: DoodleStroke[] = [];
  for (const raw of rawDoodles) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const stroke = raw as Partial<DoodleStroke>;
    if (!isSafeSafeId(stroke.id) || !Array.isArray(stroke.points)) continue;
    const pts = stroke.points
      .filter(
        (pt): pt is { x: number; y: number } =>
          Boolean(pt) &&
          typeof pt === 'object' &&
          typeof pt.x === 'number' &&
          Number.isFinite(pt.x) &&
          typeof pt.y === 'number' &&
          Number.isFinite(pt.y),
      )
      .map((pt) => ({ x: Math.min(100, Math.max(0, pt.x)), y: Math.min(100, Math.max(0, pt.y)) }));
    if (pts.length === 0) continue;
    result.push({
      id: stroke.id,
      points: pts,
      color: typeof stroke.color === 'string' && stroke.color.trim() ? stroke.color : '#8C3F27',
      width: sanitizeFiniteNumber(stroke.width, 2.5, 0.5, 24),
      mode:
        stroke.mode === 'marker' || stroke.mode === 'highlighter' || stroke.mode === 'dashed'
          ? stroke.mode
          : 'pen',
    });
  }
  return result;
}

export function sanitizePageStrict(rawPage: unknown): ScrapbookPage | null {
  if (!rawPage || typeof rawPage !== 'object' || Array.isArray(rawPage)) return null;
  const page = rawPage as Partial<ScrapbookPage>;
  if (!Array.isArray(page.items)) return null;
  const safeItems: CanvasItem[] = [];
  for (const rawItem of page.items) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
    const item = rawItem as Partial<CanvasItem>;
    if (!isSafeSafeId(item.id)) continue;

    const base = {
      id: item.id.trim(),
      x: sanitizeFiniteNumber(item.x, 20, 0, 100),
      y: sanitizeFiniteNumber(item.y, 20, 0, 100),
      width: sanitizeFiniteNumber(item.width, 38, 10, 88),
      rotation: sanitizeFiniteNumber(item.rotation, 0, -45, 45),
      zIndex: sanitizeFiniteNumber(item.zIndex, safeItems.length + 1, 1, 500),
    };

    if (item.type === 'photo') {
      const safeUrl = sanitizeMediaUrl(item.imageUrl);
      if (!safeUrl) continue;
      safeItems.push({
        ...base,
        type: 'photo',
        imageUrl: safeUrl,
        caption: typeof item.caption === 'string' ? item.caption : '',
        frameStyle:
          item.frameStyle === 'washi' ||
          item.frameStyle === 'torn' ||
          item.frameStyle === 'stamp' ||
          item.frameStyle === 'film'
            ? item.frameStyle
            : 'polaroid',
        ...(typeof item.tapeColor === 'string' ? { tapeColor: item.tapeColor } : {}),
        ...(item.photoFilter === 'warm' ||
        item.photoFilter === 'vintage' ||
        item.photoFilter === 'bw' ||
        item.photoFilter === 'pastel' ||
        item.photoFilter === 'none'
          ? { photoFilter: item.photoFilter }
          : {}),
        ...(item.aspectRatio === '4/3' ||
        item.aspectRatio === '1/1' ||
        item.aspectRatio === '3/4' ||
        item.aspectRatio === 'arch'
          ? { aspectRatio: item.aspectRatio }
          : {}),
      });
    } else if (item.type === 'sticker') {
      if (typeof item.stickerId !== 'string' || !item.stickerId.trim()) continue;
      safeItems.push({
        ...base,
        type: 'sticker',
        stickerId: item.stickerId,
        ...(typeof item.label === 'string' ? { label: item.label } : {}),
      });
    } else if (item.type === 'note') {
      safeItems.push({
        ...base,
        type: 'note',
        text: typeof item.text === 'string' ? item.text : '',
        paperColor: VALID_NOTE_COLORS.has(item.paperColor as string)
          ? (item.paperColor as 'butter' | 'blush' | 'sage' | 'kraft' | 'sky')
          : 'butter',
      });
    } else if (item.type === 'text') {
      safeItems.push({
        ...base,
        type: 'text',
        text: typeof item.text === 'string' ? item.text : '',
        fontStyle:
          item.fontStyle === 'display' || item.fontStyle === 'sans' ? item.fontStyle : 'hand',
        color: typeof item.color === 'string' && item.color.trim() ? item.color : '#382B22',
        align:
          item.align === 'left' || item.align === 'right' || item.align === 'center'
            ? item.align
            : 'center',
      });
    }
  }

  return {
    id: isSafeSafeId(page.id) ? page.id : `page-${Date.now()}`,
    title: typeof page.title === 'string' ? page.title : '',
    paperStyle: VALID_PAPER_STYLES.has(page.paperStyle as PaperStyle)
      ? (page.paperStyle as PaperStyle)
      : 'dotted',
    items: safeItems,
    doodles: sanitizeDoodles(page.doodles),
  };
}

export function sanitizePinStrict(raw: unknown): MemoryPin | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Partial<MemoryPin>;
  if (
    !isMemoryId(p.id) ||
    typeof p.title !== 'string' ||
    p.title.trim().length === 0 ||
    typeof p.lat !== 'number' ||
    !Number.isFinite(p.lat) ||
    p.lat < -90 ||
    p.lat > 90 ||
    typeof p.lng !== 'number' ||
    !Number.isFinite(p.lng) ||
    p.lng < -180 ||
    p.lng > 180 ||
    !parseStrictIsoDate(p.dateVisited) ||
    !Array.isArray(p.spreads)
  ) {
    return null;
  }

  const safeSpreads: MemoryPin['spreads'] = [];
  for (const sp of p.spreads) {
    if (!sp || typeof sp !== 'object' || Array.isArray(sp)) continue;
    const leftPage = sanitizePageStrict((sp as { leftPage?: unknown }).leftPage);
    const rightPage = sanitizePageStrict((sp as { rightPage?: unknown }).rightPage);
    if (!leftPage || !rightPage) continue;
    safeSpreads.push({
      id: isSafeSafeId((sp as { id?: unknown }).id)
        ? (sp as { id: string }).id
        : `spread-${safeSpreads.length + 1}`,
      label: typeof (sp as { label?: unknown }).label === 'string'
        ? (sp as { label: string }).label
        : 'Memory Page',
      leftPage,
      rightPage,
    });
  }

  const safeSongUrl =
    typeof p.songUrl === 'string' && p.songUrl.trim().startsWith('https://')
      ? p.songUrl.trim()
      : undefined;

  return {
    id: p.id.trim(),
    title: p.title.trim(),
    locationName: typeof p.locationName === 'string' ? p.locationName : 'Philippines',
    lat: p.lat,
    lng: p.lng,
    dateVisited: p.dateVisited!.trim(),
    mood: VALID_MOODS.has(p.mood as MemoryPin['mood']) ? (p.mood as MemoryPin['mood']) : 'Kilig',
    summary: typeof p.summary === 'string' ? p.summary : '',
    status: p.status === 'wishlist' ? 'wishlist' : 'visited',
    ...(typeof p.songTitle === 'string' && p.songTitle.trim() ? { songTitle: p.songTitle.trim() } : {}),
    ...(safeSongUrl ? { songUrl: safeSongUrl } : {}),
    spreads: safeSpreads,
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
    updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
  };
}

function sanitizeStoredSettings(raw: unknown): JournalSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return DEFAULT_SETTINGS;
  }
  const s = raw as Partial<JournalSettings>;
  const safeCover = sanitizeMediaUrl(s.coverPhotoUrl);
  return {
    bookTitle: typeof s.bookTitle === 'string' && s.bookTitle.trim() ? s.bookTitle : DEFAULT_SETTINGS.bookTitle,
    coupleNames: typeof s.coupleNames === 'string' && s.coupleNames.trim() ? s.coupleNames : DEFAULT_SETTINGS.coupleNames,
    tagline: typeof s.tagline === 'string' && s.tagline.trim() ? s.tagline : DEFAULT_SETTINGS.tagline,
    coverTheme: VALID_COVER_THEMES.has(s.coverTheme as JournalSettings['coverTheme'])
      ? (s.coverTheme as JournalSettings['coverTheme'])
      : DEFAULT_SETTINGS.coverTheme,
    ...(safeCover ? { coverPhotoUrl: safeCover } : {}),
    ...(typeof s.anniversaryDate === 'string' &&
    (s.anniversaryDate === '' || Boolean(parseStrictIsoDate(s.anniversaryDate)))
      ? { anniversaryDate: s.anniversaryDate }
      : {}),
    ...(typeof s.soundEnabled === 'boolean' ? { soundEnabled: s.soundEnabled } : {}),
  };
}

const STARTER_SAMPLE_IDS = new Set([
  'pin-baguio-2026',
  'pin-elyu-2026',
  'pin-intramuros-2026',
  'pin-moalboal-2026',
]);

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read media blob'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

async function resolveMediaUrlForDisplay(url: string | undefined, db: IDBPDatabase<YapakDB>, memoryMediaUrls: Map<string, string>): Promise<string | undefined> {
  if (!url || !url.startsWith(SB_PREFIX)) return url;
  const cachedMem = memoryMediaUrls.get(url);
  if (cachedMem) return cachedMem;
  try {
    const blob = await db.get('media', url);
    if (blob instanceof Blob && blob.size > 0) {
      const objUrl = URL.createObjectURL(blob);
      memoryMediaUrls.set(url, objUrl);
      return objUrl;
    }
  } catch {
    // Ignore IDB media read misses
  }
  return url;
}

function createScrapbookStorage(name: string, cloud = false) {
  const memoryMediaUrls = new Map<string, string>();
  let dbPromise: Promise<IDBPDatabase<YapakDB>> | null = null;

  function getDb() {
    if (!dbPromise) {
      dbPromise = openDB<YapakDB>(name, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('pins')) {
            db.createObjectStore('pins', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta');
          }
          if (!db.objectStoreNames.contains('media')) {
            db.createObjectStore('media');
          }
        },
        blocked() {
          dbPromise = null;
        },
        terminated() {
          dbPromise = null;
        },
      }).catch((err) => {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  }

  return {
    async initialize(): Promise<{ pins: MemoryPin[]; settings: JournalSettings }> {
      const db = await getDb();
      const seed = db.transaction(['pins', 'meta'], 'readwrite');
      if (!(await seed.objectStore('meta').get('seeded'))) {
        for (const pin of SAMPLE_MEMORIES) {
          await seed.objectStore('pins').put(pin);
        }
        await seed.objectStore('meta').put(DEFAULT_SETTINGS, 'settings');
        await seed.objectStore('meta').put(true, 'seeded');
      }
      await seed.done;

      const clearedStarters = await db.get('meta', 'clearedStarterSamplesV1');
      if (!clearedStarters) {
        const existingPins = await db.getAll('pins');
        const starterIdsToDelete = existingPins
          .map((p) => p.id)
          .filter((id) => STARTER_SAMPLE_IDS.has(id));
        if (starterIdsToDelete.length > 0) {
          const tx = db.transaction('pins', 'readwrite');
          for (const id of starterIdsToDelete) {
            await tx.store.delete(id);
          }
          await tx.done;
        }
        await db.put('meta', true, 'clearedStarterSamplesV1');
      }

      const [rawPins, rawSettings] = await Promise.all([
        db.getAll('pins'),
        db.get('meta', 'settings'),
      ]);

      const pins: MemoryPin[] = [];
      for (const raw of rawPins) {
        const safe = sanitizePinStrict(raw);
        if (safe) pins.push(safe);
      }

      const settings = sanitizeStoredSettings(rawSettings);
      const hydratedSettings = await this.hydrateSettingsMediaOffline(settings);
      const hydratedPins = await Promise.all(pins.map((p) => this.hydratePinMediaOffline(p)));

      return {
        pins: hydratedPins.sort((a, b) => a.dateVisited.localeCompare(b.dateVisited)),
        settings: hydratedSettings,
      };
    },

    async saveMediaBlob(canonicalUrl: string, blob: Blob): Promise<string> {
      if (!canonicalUrl.startsWith(SB_PREFIX)) return canonicalUrl;
      // Content-hashed paths are immutable. An editor can still be displaying
      // the object URL when an interrupted upload is retried.
      const prev = memoryMediaUrls.get(canonicalUrl);
      if (prev) return prev;
      const db = await getDb();
      await db.put('media', blob, canonicalUrl);
      const objUrl = URL.createObjectURL(blob);
      memoryMediaUrls.set(canonicalUrl, objUrl);
      return objUrl;
    },

    async hasMediaBlob(canonicalUrl: string): Promise<boolean> {
      if (!canonicalUrl.startsWith(SB_PREFIX)) return false;
      const db = await getDb();
      const key = await db.getKey('media', canonicalUrl);
      return key !== undefined;
    },

    getCachedDisplayMediaUrl(canonicalUrl: string): string | undefined {
      return memoryMediaUrls.get(canonicalUrl);
    },

    canonicalizeMediaUrl(url: string): string {
      for (const [canonical, display] of memoryMediaUrls) {
        if (url === display) return canonical;
      }
      return url;
    },

    async hydratePinMediaOffline(pin: MemoryPin): Promise<MemoryPin> {
      const db = await getDb();
      const hydratePage = async (page: ScrapbookPage): Promise<ScrapbookPage> => ({
        ...page,
        items: await Promise.all(
          page.items.map(async (item) => {
            if (item.type !== 'photo') return item;
            const resolved = await resolveMediaUrlForDisplay(item.imageUrl, db, memoryMediaUrls);
            return resolved && resolved !== item.imageUrl ? { ...item, imageUrl: resolved } : item;
          }),
        ),
      });
      return {
        ...pin,
        spreads: await Promise.all(
          pin.spreads.map(async (sp) => ({
            ...sp,
            leftPage: await hydratePage(sp.leftPage),
            rightPage: await hydratePage(sp.rightPage),
          })),
        ),
      };
    },

    async hydrateSettingsMediaOffline(settings: JournalSettings): Promise<JournalSettings> {
      if (!settings.coverPhotoUrl?.startsWith(SB_PREFIX)) return settings;
      const db = await getDb();
      const resolved = await resolveMediaUrlForDisplay(settings.coverPhotoUrl, db, memoryMediaUrls);
      return resolved && resolved !== settings.coverPhotoUrl
        ? { ...settings, coverPhotoUrl: resolved }
        : settings;
    },

    clearMemoryMediaUrls(): void {
      for (const url of memoryMediaUrls.values()) {
        URL.revokeObjectURL(url);
      }
      memoryMediaUrls.clear();
    },

    async getPinById(pinId: string): Promise<MemoryPin | null> {
      const db = await getDb();
      const raw = await db.get('pins', pinId);
      return sanitizePinStrict(raw);
    },

    async savePin(pin: MemoryPin, opts?: { markDirty?: boolean }): Promise<void> {
      if (!isMemoryId(pin.id)) throw new Error('Invalid memory ID.');
      const db = await getDb();
      if (!opts?.markDirty) {
        await db.put('pins', pin);
        return;
      }
      const tx = db.transaction(['pins', 'meta'], 'readwrite');
      await tx.objectStore('pins').put(pin);
      const outbox = normalizeOutbox(await tx.objectStore('meta').get('sync_outbox'));
      await tx.objectStore('meta').put(
        {
          dirtyPinIds: outbox.dirtyPinIds.includes(pin.id)
            ? outbox.dirtyPinIds
            : [...outbox.dirtyPinIds, pin.id],
          deletedPinIds: outbox.deletedPinIds.filter((id) => id !== pin.id),
          dirtySettings: outbox.dirtySettings,
          revision: crypto.randomUUID(),
        },
        'sync_outbox',
      );
      await tx.done;
    },

    async deletePin(pinId: string, opts?: { markDeleted?: boolean }): Promise<void> {
      if (!isMemoryId(pinId)) throw new Error('Invalid memory ID.');
      const db = await getDb();
      if (!opts?.markDeleted) {
        await db.delete('pins', pinId);
        return;
      }
      const tx = db.transaction(['pins', 'meta'], 'readwrite');
      await tx.objectStore('pins').delete(pinId);
      const outbox = normalizeOutbox(await tx.objectStore('meta').get('sync_outbox'));
      await tx.objectStore('meta').put(
        {
          dirtyPinIds: outbox.dirtyPinIds.filter((id) => id !== pinId),
          deletedPinIds: outbox.deletedPinIds.includes(pinId)
            ? outbox.deletedPinIds
            : [...outbox.deletedPinIds, pinId],
          dirtySettings: outbox.dirtySettings,
          revision: crypto.randomUUID(),
        },
        'sync_outbox',
      );
      await tx.done;
    },

    async saveSettings(settings: JournalSettings, opts?: { markDirty?: boolean }): Promise<void> {
      const db = await getDb();
      if (!opts?.markDirty) {
        await db.put('meta', settings, 'settings');
        return;
      }
      const tx = db.transaction('meta', 'readwrite');
      await tx.store.put(settings, 'settings');
      const outbox = normalizeOutbox(await tx.store.get('sync_outbox'));
      await tx.store.put({ ...outbox, dirtySettings: true, revision: crypto.randomUUID() }, 'sync_outbox');
      await tx.done;
    },

    async getCachedCloudSession(): Promise<CachedCloudSession | null> {
      const db = await getDb();
      const raw = await db.get('meta', 'cloud_session_cache');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      const obj = raw as Partial<CachedCloudSession>;
      if (typeof obj.userId !== 'string' || typeof obj.coupleId !== 'string') return null;
      return {
        userId: obj.userId,
        coupleId: obj.coupleId,
        inviteCode: typeof obj.inviteCode === 'string' ? obj.inviteCode : null,
      };
    },

    async setCachedCloudSession(session: CachedCloudSession | null): Promise<void> {
      const db = await getDb();
      if (!session) {
        await db.delete('meta', 'cloud_session_cache');
      } else {
        await db.put('meta', session, 'cloud_session_cache');
      }
    },

    async resetToSamples(): Promise<{ pins: MemoryPin[]; settings: JournalSettings }> {
      const db = await getDb();
      const tx = db.transaction(['pins', 'meta'], 'readwrite');
      await tx.objectStore('pins').clear();
      for (const pin of SAMPLE_MEMORIES) {
        await tx.objectStore('pins').put(pin);
      }
      await tx.objectStore('meta').put(DEFAULT_SETTINGS, 'settings');
      await tx.objectStore('meta').put(true, 'seeded');
      await tx.objectStore('meta').put({ dirtyPinIds: [], deletedPinIds: [], dirtySettings: false }, 'sync_outbox');
      await tx.done;

      return {
        pins: [...SAMPLE_MEMORIES].sort((a, b) => a.dateVisited.localeCompare(b.dateVisited)),
        settings: DEFAULT_SETTINGS,
      };
    },

    async exportBackupData(extras?: { couple: unknown; keepsakes: unknown }): Promise<string> {
      const db = await getDb();
      const [rawPins, rawSettings] = await Promise.all([db.getAll('pins'), db.get('meta', 'settings')]);
      const inlineMedia = async (url: string | undefined): Promise<string | undefined> => {
        if (!url || !url.startsWith(SB_PREFIX)) {
          checkBackupMedia(url);
          return url;
        }
        const blob = await db.get('media', url);
        if (!(blob instanceof Blob) || !blob.size) {
          throw new Error('May photo pang hindi na-download. Mag-online at mag-Sync Now bago mag-backup.');
        }
        const data = await blobToDataUrl(blob);
        if (!sanitizeMediaUrl(data)) throw new Error('Hindi ma-backup ang isa sa mga photo.');
        return data;
      };

      const settings = sanitizeStoredSettings(rawSettings);
      if (rawSettings && typeof rawSettings === 'object' && 'coverPhotoUrl' in rawSettings &&
          rawSettings.coverPhotoUrl && !settings.coverPhotoUrl) throw new Error('Hindi ma-backup ang cover photo.');
      const exportedSettings: JournalSettings = {
        ...settings,
        ...(settings.coverPhotoUrl ? { coverPhotoUrl: await inlineMedia(settings.coverPhotoUrl) } : {}),
      };

      const pins: MemoryPin[] = [];
      for (const rawPin of rawPins) {
        const pin = sanitizePinStrict(rawPin);
        if (!pin || !backupItemsIntact(rawPin, pin)) {
          throw new Error('May memory na hindi kumpleto. Hindi ginawa ang backup.');
        }
        pins.push({
          ...pin,
          spreads: await Promise.all(
            pin.spreads.map(async (sp) => ({
              ...sp,
              leftPage: {
                ...sp.leftPage,
                items: await Promise.all(
                  sp.leftPage.items.map(async (it) =>
                    it.type === 'photo'
                      ? { ...it, imageUrl: (await inlineMedia(it.imageUrl)) || it.imageUrl }
                      : it,
                  ),
                ),
              },
              rightPage: {
                ...sp.rightPage,
                items: await Promise.all(
                  sp.rightPage.items.map(async (it) =>
                    it.type === 'photo'
                      ? { ...it, imageUrl: (await inlineMedia(it.imageUrl)) || it.imageUrl }
                      : it,
                  ),
                ),
              },
            })),
          ),
        });
      }

      const json = JSON.stringify(
        {
          app: 'Yapak Natin',
          version: extras ? 2 : 1,
          ...extras,
          exportedAt: new Date().toISOString(),
          settings: exportedSettings,
          pins: pins.sort((a, b) => a.dateVisited.localeCompare(b.dateVisited)),
        },
      );
      if (new Blob([json]).size > BACKUP_LIMIT) throw new Error('Lampas sa 128 MB ang backup. Hindi ginawa ang file.');
      return json;
    },

    async importBackupData(
      rawJson: string,
    ): Promise<{ pins: MemoryPin[]; settings: JournalSettings; importedCount: number }> {
      if (new Blob([rawJson]).size > BACKUP_LIMIT) throw new Error('Maximum backup size is 128 MB.');
      let rawParsed: unknown;
      try {
        rawParsed = JSON.parse(rawJson);
      } catch {
        throw new Error('Invalid Yapak Natin backup file.');
      }

      if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
        throw new Error('Invalid Yapak Natin backup file.');
      }

      const parsed = rawParsed as {
        app?: unknown;
        version?: unknown;
        couple?: unknown;
        keepsakes?: unknown;
        exportedAt?: unknown;
        pins?: unknown;
        settings?: unknown;
      };

      if ((parsed.app !== undefined && parsed.app !== 'Yapak Natin') ||
          (parsed.version !== undefined && parsed.version !== 1 && parsed.version !== 2) ||
          !Array.isArray(parsed.pins)) {
        throw new Error('Invalid Yapak Natin backup file.');
      }
      const validPins: MemoryPin[] = [];
      const seen = new Set<string>();
      for (const rawPin of parsed.pins) {
        const sanitized = sanitizePinStrict(rawPin);
        if (!sanitized || !backupItemsIntact(rawPin, sanitized) || seen.has(sanitized.id)) {
          throw new Error('Invalid or duplicate memory in backup. Walang binago.');
        }
        for (const spread of sanitized.spreads) {
          for (const page of [spread.leftPage, spread.rightPage]) {
            for (const item of page.items) {
              if (item.type === 'photo') checkBackupMedia(item.imageUrl);
            }
          }
        }
        seen.add(sanitized.id);
        validPins.push(sanitized);
      }

      const hasSettingsObject =
        Boolean(parsed.settings) &&
        typeof parsed.settings === 'object' &&
        !Array.isArray(parsed.settings);

      if (!hasSettingsObject && (parsed.settings !== undefined || !validPins.length)) {
        throw new Error('Invalid backup settings.');
      }
      const rawSettings = hasSettingsObject
        ? (parsed.settings as Partial<JournalSettings>)
        : undefined;

      const db = await getDb();
      const existingSettings = sanitizeStoredSettings(await db.get('meta', 'settings'));

      const safeCoverPhotoUrl =
        rawSettings?.coverPhotoUrl !== undefined
          ? sanitizeMediaUrl(rawSettings.coverPhotoUrl)
          : undefined;

      checkBackupMedia(safeCoverPhotoUrl);
      if ((rawSettings?.coverPhotoUrl && !safeCoverPhotoUrl) ||
          (rawSettings?.anniversaryDate && !parseStrictIsoDate(rawSettings.anniversaryDate))) {
        throw new Error('Invalid backup cover or anniversary date. Walang binago.');
      }
      const mergedSettings: JournalSettings = {
        ...existingSettings,
        ...(parsed.app === 'Yapak Natin' && hasSettingsObject
          ? { coverPhotoUrl: undefined, anniversaryDate: undefined }
          : {}),
        ...(typeof rawSettings?.bookTitle === 'string' && rawSettings.bookTitle.trim()
          ? { bookTitle: rawSettings.bookTitle.trim() }
          : {}),
        ...(typeof rawSettings?.coupleNames === 'string' && rawSettings.coupleNames.trim()
          ? { coupleNames: rawSettings.coupleNames.trim() }
          : {}),
        ...(typeof rawSettings?.tagline === 'string' && rawSettings.tagline.trim()
          ? { tagline: rawSettings.tagline.trim() }
          : {}),
        ...(typeof rawSettings?.coverTheme === 'string' &&
        VALID_COVER_THEMES.has(rawSettings.coverTheme as JournalSettings['coverTheme'])
          ? { coverTheme: rawSettings.coverTheme as JournalSettings['coverTheme'] }
          : {}),
        ...(typeof rawSettings?.anniversaryDate === 'string' &&
        (rawSettings.anniversaryDate === '' || Boolean(parseStrictIsoDate(rawSettings.anniversaryDate)))
          ? { anniversaryDate: rawSettings.anniversaryDate }
          : {}),
        ...(safeCoverPhotoUrl !== undefined
          ? { coverPhotoUrl: safeCoverPhotoUrl || undefined }
          : {}),
        ...(typeof rawSettings?.soundEnabled === 'boolean'
          ? { soundEnabled: rawSettings.soundEnabled }
          : {}),
      };

      const tx = db.transaction(['pins', 'meta'], 'readwrite');
      for (const pin of validPins) {
        await tx.objectStore('pins').put(pin);
      }
      const meta = tx.objectStore('meta');
      await meta.put(mergedSettings, 'settings');
      if (cloud) {
        const outbox = normalizeOutbox(await meta.get('sync_outbox'));
        const importedIds = new Set(validPins.map((pin) => pin.id));
        await meta.put({
          dirtyPinIds: [...new Set([...outbox.dirtyPinIds, ...importedIds])],
          deletedPinIds: outbox.deletedPinIds.filter((id) => !importedIds.has(id)),
          dirtySettings: true,
          revision: crypto.randomUUID(),
        }, 'sync_outbox');
      }
      await tx.done;

      const allRawPins = await db.getAll('pins');
      const cleanPins: MemoryPin[] = [];
      for (const r of allRawPins) {
        const safe = sanitizePinStrict(r);
        if (safe) cleanPins.push(await this.hydratePinMediaOffline(safe));
      }
      const hydratedSettings = await this.hydrateSettingsMediaOffline(mergedSettings);
      return {
        pins: cleanPins.sort((a, b) => a.dateVisited.localeCompare(b.dateVisited)),
        settings: hydratedSettings,
        importedCount: validPins.length,
      };
    },

    async getRecoveredSettings(): Promise<JournalSettings | null> {
      const raw = await (await getDb()).get('meta', 'recovered_settings');
      return raw ? this.hydrateSettingsMediaOffline(sanitizeStoredSettings(raw)) : null;
    },

    async clearRecoveredSettings(): Promise<void> {
      await (await getDb()).delete('meta', 'recovered_settings');
    },

    async reconcileWorkspace(
      remotePins: MemoryPin[],
      remoteSettings: JournalSettings,
      versions: WorkspaceVersions,
      editing: { editingPinId?: string | null; editingSettings?: boolean } = {},
    ) {
      const db = await getDb();
      const tx = db.transaction(['pins', 'meta'], 'readwrite');
      const pinsStore = tx.objectStore('pins');
      const meta = tx.objectStore('meta');
      const pending = normalizeOutbox(await meta.get('sync_outbox'));
      const prior = readVersions(await meta.get('sync_versions'));
      const next: WorkspaceVersions = { pins: new Map(versions.pins), settings: versions.settings };
      const deleted = new Set(pending.deletedPinIds);
      const merged = new Map(remotePins.filter((pin) => !deleted.has(pin.id)).map((pin) => [pin.id, pin]));
      let editsDeferred = false;
      const protectedIds = new Set([...pending.dirtyPinIds, ...deleted]);
      const editingId = editing.editingPinId;
      if (editingId && !protectedIds.has(editingId) &&
          prior.pins.get(editingId) !== next.pins.get(editingId) && await pinsStore.getKey(editingId)) {
        protectedIds.add(editingId);
        editsDeferred = true;
      }
      for (const id of protectedIds) {
        const pin = await pinsStore.get(id);
        if (pin && !deleted.has(id)) merged.set(id, pin);
        const base = prior.pins.get(id);
        if (base) next.pins.set(id, base);
        else next.pins.delete(id);
      }
      const deferSettings = Boolean(editing.editingSettings &&
        prior.settings?.revision !== versions.settings?.revision &&
        JSON.stringify(prior.settings?.value) !== JSON.stringify(versions.settings?.value));
      if (deferSettings) editsDeferred = true;
      if (pending.dirtySettings || deferSettings) next.settings = prior.settings;
      const settings = pending.dirtySettings || deferSettings
        ? sanitizeStoredSettings(await meta.get('settings'))
        : remoteSettings;
      const pins = [...merged.values()].sort((a, b) => a.dateVisited.localeCompare(b.dateVisited));
      for (const id of await pinsStore.getAllKeys()) {
        if (!merged.has(id)) await pinsStore.delete(id);
      }
      for (const pin of pins) {
        if (!protectedIds.has(pin.id) && (!prior.pins.has(pin.id) ||
            prior.pins.get(pin.id) !== next.pins.get(pin.id))) await pinsStore.put(pin);
      }
      await meta.put(settings, 'settings');
      await meta.put(next, 'sync_versions');
      await meta.put(true, 'seeded');
      await tx.done;
      const hasPending = pending.dirtySettings || pending.dirtyPinIds.length > 0 || pending.deletedPinIds.length > 0;
      return { pins, settings, hasPending, editsDeferred };
    },

    async getPendingSync() {
      const db = await getDb();
      const tx = db.transaction(['pins', 'meta']);
      const meta = tx.objectStore('meta');
      const outbox = normalizeOutbox(await meta.get('sync_outbox'));
      const versions = readVersions(await meta.get('sync_versions'));
      const pins = await Promise.all(outbox.dirtyPinIds.map((id) => tx.objectStore('pins').get(id)));
      const settings = outbox.dirtySettings ? sanitizeStoredSettings(await meta.get('settings')) : null;
      await tx.done;
      return { outbox, versions, pins: pins.filter((pin): pin is MemoryPin => Boolean(pin)), settings };
    },

    async acknowledgeSync(
      outbox: SyncOutbox,
      results: Map<string, PinSyncResult>,
      settings?: SettingsSyncResult,
    ) {
      const db = await getDb();
      const tx = db.transaction(['pins', 'meta'], 'readwrite');
      const meta = tx.objectStore('meta');
      const pins = tx.objectStore('pins');
      const current = normalizeOutbox(await meta.get('sync_outbox'));
      const versions = readVersions(await meta.get('sync_versions'));
      const unchanged = current.revision === outbox.revision;
      const acknowledged = new Set<string>();
      const conflictCopies = new Map<string, string>();
      for (const [id, result] of results) {
        // A new edit may be pending while the previous one is in flight. Record
        // the accepted server revision but clear only the payload we sent.
        if (result.copy && result.revision) {
          await pins.put(result.copy);
          versions.pins.set(result.copy.id, result.revision);
        } else if (result.revision) {
          versions.pins.set(id, result.revision);
        } else if (!result.conflict) {
          versions.pins.delete(id);
        }
        if (unchanged || JSON.stringify(await pins.get(id)) === JSON.stringify(result.source)) {
          acknowledged.add(id);
          if (result.copy) {
            conflictCopies.set(id, result.copy.id);
            await pins.delete(id);
            versions.pins.delete(id);
          } else if (result.saved) {
            await pins.put(result.saved);
          } else if (result.conflict) {
            versions.pins.delete(id);
          }
        }
      }
      if (settings) {
        if (settings.saved) versions.settings = settings.saved;
        else await meta.put(settings.source, 'recovered_settings');
        if (unchanged || JSON.stringify(sanitizeStoredSettings(await meta.get('settings'))) === JSON.stringify(settings.source)) {
          current.dirtySettings = false;
        }
      }
      await meta.put(versions, 'sync_versions');
      await meta.put({
        ...current,
        dirtyPinIds: current.dirtyPinIds.filter((id) => !acknowledged.has(id)),
        deletedPinIds: current.deletedPinIds.filter((id) => !acknowledged.has(id)),
      }, 'sync_outbox');
      await tx.done;
      return conflictCopies;
    },

    async getLegacyOwner() {
      const db = await getDb();
      const tx = db.transaction('meta', 'readwrite');
      const owner = await tx.store.get('legacy_workspace_owner');
      const session = owner ?? await tx.store.get('cloud_session_cache');
      const legacyOwner = session && typeof session === 'object' && 'userId' in session && 'coupleId' in session
        ? session as CachedCloudSession
        : null;
      if (owner === undefined) await tx.store.put(legacyOwner ?? false, 'legacy_workspace_owner');
      await tx.done;
      return legacyOwner;
    },

    async readLegacyWorkspace() {
      const db = await getDb();
      const tx = db.transaction(['pins', 'meta', 'media']);
      const media = tx.objectStore('media');
      const [pins, settings, outbox, keys, blobs] = await Promise.all([
        tx.objectStore('pins').getAll(), tx.objectStore('meta').get('settings'),
        tx.objectStore('meta').get('sync_outbox'), media.getAllKeys(), media.getAll(),
      ]);
      await tx.done;
      return { pins, settings: sanitizeStoredSettings(settings), outbox: normalizeOutbox(outbox), keys, blobs };
    },

    async migrateLegacyWorkspace(readLegacy: () => Promise<{ pins: MemoryPin[]; settings: JournalSettings; outbox: SyncOutbox; keys: string[]; blobs: Blob[] }>) {
      const db = await getDb();
      if (await db.get('meta', 'seeded')) return;
      const data = await readLegacy();
      const tx = db.transaction(['pins', 'meta', 'media'], 'readwrite');
      const meta = tx.objectStore('meta');
      if (!(await meta.get('seeded'))) {
        for (const pin of data.pins) await tx.objectStore('pins').put(pin);
        for (const [index, key] of data.keys.entries()) await tx.objectStore('media').put(data.blobs[index], key);
        await meta.put(data.settings, 'settings');
        await meta.put(data.outbox, 'sync_outbox');
        await meta.put(true, 'seeded');
      }
      await tx.done;
    },
  };
}

export type ScrapbookStorage = ReturnType<typeof createScrapbookStorage>;
export const storageService = createScrapbookStorage(DB_NAME);
export const deviceStorage = createScrapbookStorage(`${DB_NAME}-device`);

export function createWorkspaceStorage(userId: string, coupleId: string): ScrapbookStorage {
  return createScrapbookStorage(`${DB_NAME}-${userId}-${coupleId}`, true);
}
