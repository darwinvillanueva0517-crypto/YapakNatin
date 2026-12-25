// Run with node --test tests/sync.mjs. No browser, accounts, or network needed.
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { createServer } from 'vite';
import 'fake-indexeddb/auto';

const origin = 'https://scrapbook.invalid';
const originalFetch = globalThis.fetch;
let coupleId, a, b, db, onWrite, photos;

// Exercise the real Supabase client and PostgREST conditions against an in-memory
// server. No request can reach production, even if a local .env is present.
globalThis.fetch = async (input, options) => {
  const request = new Request(input, options);
  const url = new URL(request.url);
  if (url.protocol === 'data:') return originalFetch(request);
  assert.equal(url.origin, origin);
  const method = request.method;
  const table = url.pathname.split('/').at(-1);
  const query = url.searchParams;
  if (url.pathname.startsWith('/storage/v1/object/')) {
    if (method === 'GET') {
      photos.downloads++;
      if (photos.fail) throw new Error('Connection interrupted');
      return new Response('image', { headers: { 'Content-Type': 'image/jpeg' } });
    }
    if (url.pathname.includes('/sign/')) {
      photos.signs++;
      const { paths } = await request.json();
      return Response.json(paths.map(path => ({
        path, signedURL: '/object/sign/scrapbook-photos/' + path + '?token=example',
      })));
    }
    photos.uploads++;
    return Response.json({ Key: table });
  }
  assert.ok(table === 'pins' || table === 'couples');
  let rows = db[table].filter(row => {
    for (const [field, filter] of query) {
      if (filter.startsWith('eq.') && row[field] !== filter.slice(3)) return false;
      if (filter.startsWith('gt.') && row[field] <= filter.slice(3)) return false;
      if (filter.startsWith('not.like.') && row[field].startsWith(filter.slice(9, -1))) return false;
    }
    return true;
  });
  if (query.has('order')) rows.sort((x, y) => x.id < y.id ? -1 : 1);
  if (query.has('limit')) rows = rows.slice(0, Number(query.get('limit')));
  if (method === 'POST') {
    const value = await request.json();
    assert.equal(value.couple_id, coupleId);
    if (db.pins.some(row => row.id === value.id && row.couple_id === value.couple_id)) {
      return Response.json({ code: '23505', message: 'Duplicate key' }, { status: 409 });
    }
    rows = [value];
    db.pins.push(value);
  } else if (method === 'PATCH') {
    assert.ok(query.has('updated_at'), 'write must check previous revision');
    const patch = await request.json();
    for (const row of rows) Object.assign(row, patch);
  } else if (method === 'DELETE') {
    assert.ok(query.has('updated_at'), 'delete must check previous revision');
    db.pins = db.pins.filter(row => !rows.includes(row));
  }
  if (method !== 'GET' && onWrite) {
    const callback = onWrite;
    onWrite = null;
    await callback();
  }
  const single = request.headers.get('accept')?.includes('vnd.pgrst.object');
  if (single) assert.equal(rows.length, 1);
  return Response.json(single ? rows[0] : rows);
};

const server = await createServer({
  configFile: false,
  envDir: false,
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(origin),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('unused-placeholder-key-for-tests'),
  },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom',
});
after(async () => {
  globalThis.fetch = originalFetch;
  await server.close();
});
const { cloudSyncService: cloud, dehydratePinForStorage, dehydrateSettingsForStorage } =
  await server.ssrLoadModule('/src/services/cloudSync.ts');
const { createWorkspaceStorage } = await server.ssrLoadModule('/src/services/storage.ts');
const { DEFAULT_SETTINGS } = await server.ssrLoadModule('/src/data/sampleMemories.ts');

function memory(title, id = 'one') {
  return {
    id, title, locationName: 'Baguio', lat: 16.4, lng: 120.6,
    dateVisited: '2026-11-30', mood: 'Kilig', summary: '', status: 'visited', spreads: [],
    createdAt: '2026-11-30T09:00:00.000Z', updatedAt: '2026-11-30T09:00:00.000Z',
  };
}
const save = (store, title) => store.savePin(memory(title), { markDirty: true });
const flush = (store) => cloud.flushPendingOutbox(coupleId, store, () => true);
async function pull(store, editing) {
  const pulled = await cloud.pullWorkspace(coupleId, DEFAULT_SETTINGS, store);
  const merged = await store.reconcileWorkspace(
    pulled.pins.map(pin => dehydratePinForStorage(pin, store)),
    dehydrateSettingsForStorage(pulled.settings, store),
    pulled.versions, editing,
  );
  return { ...merged, missingMedia: pulled.missingMedia };
}
async function sharePin() {
  await save(a, 'Original');
  await flush(a);
  await Promise.all([pull(a), pull(b)]);
}
beforeEach(async () => {
  coupleId = crypto.randomUUID();
  db = { pins: [], couples: [{ id: coupleId, settings: {}, updated_at: '2026-11-30T09:00:00.000Z' }] };
  photos = { uploads: 0, downloads: 0, signs: 0, fail: false };
  onWrite = null;
  a = createWorkspaceStorage('alice', coupleId);
  b = createWorkspaceStorage('bob', coupleId);
  await Promise.all([a.initialize(), b.initialize()]);
});

test('offline creation survives a restart and a pull before first upload', async () => {
  await save(a, 'Offline');
  const reopened = createWorkspaceStorage('alice', coupleId);
  assert.equal((await reopened.initialize()).pins[0].title, 'Offline');
  assert.equal((await pull(reopened)).hasPending, true);
  assert.equal((await pull(b)).pins.length, 0);
  await flush(reopened);
  assert.equal((await pull(b)).pins[0].title, 'Offline');
  assert.equal((await pull(reopened)).hasPending, false);
});

test('simultaneous edits preserve both versions and converge on two devices', async () => {
  await sharePin();
  await Promise.all([save(a, 'Alice'), save(b, 'Bob')]);
  const results = await Promise.all([flush(a), flush(b)]);
  assert.equal(results[0].conflicts + results[1].conflicts, 1);
  const titles = db.pins.map(row => row.data.title.replace(' (saved copy)', '')).sort();
  assert.deepEqual(titles, ['Alice', 'Bob']);
  assert.deepEqual((await pull(a)).pins, (await pull(b)).pins);
  assert.equal((await pull(b)).hasPending, false);
});

test('pull defers a conflicting change in an open editor and preserves its draft on save', async () => {
  await sharePin();
  await save(a, 'Partner edit');
  await flush(a);
  const deferred = await pull(b, { editingPinId: 'one' });
  assert.equal(deferred.editsDeferred, true);
  assert.equal(deferred.pins[0].title, 'Original');
  await save(b, 'Draft');
  const copyId = (await flush(b)).conflictCopies.get('one');
  assert.ok(copyId);
  const result = await pull(b, { editingPinId: copyId });
  assert.equal(result.pins.find(pin => pin.id === copyId).title, 'Draft (saved copy)');
  assert.equal(result.pins.find(pin => pin.id === 'one').title, 'Partner edit');
});

test('stale deletion preserves newer changes, current deletion reaches partner', async () => {
  await sharePin();
  await b.deletePin('one', { markDeleted: true });
  await save(a, 'Newer');
  await flush(a);
  assert.equal((await flush(b)).conflicts, 1);
  assert.equal((await pull(b)).pins[0].title, 'Newer');
  await b.deletePin('one', { markDeleted: true });
  await flush(b);
  assert.equal((await pull(a)).pins.length, 0);
});

test('a draft for a deleted pin becomes a copy without resurrecting the original', async () => {
  await sharePin();
  await a.deletePin('one', { markDeleted: true });
  await flush(a);
  await save(b, 'Offline draft');
  const result = await flush(b);
  assert.ok(result.conflictCopies.has('one'));
  assert.equal((await pull(a)).pins[0].id, result.conflictCopies.get('one'));
  assert.equal(db.pins.length, 1);
});

test('acknowledging an upload cannot erase an edit made mid-flight', async () => {
  await save(a, 'First');
  onWrite = () => save(a, 'Second');
  await flush(a);
  assert.equal((await pull(a)).pins[0].title, 'Second');
  assert.equal((await pull(a)).hasPending, true);
  await flush(a);
  assert.equal((await pull(b)).pins[0].title, 'Second');
  assert.equal(db.pins.length, 1);
});

test('replaying an insert after a lost acknowledgement does not duplicate a memory', async () => {
  await save(a, 'First');
  const noAck = { ...a, acknowledgeSync: async () => { throw new Error('Interrupted'); } };
  await assert.rejects(flush(noAck), /Interrupted/);
  assert.equal((await flush(a)).conflicts, 0);
  assert.equal((await pull(a)).hasPending, false);
  assert.equal(db.pins.length, 1);
});

test('a conflicting cover remains recoverable while both devices show the shared cover', async () => {
  await Promise.all([pull(a), pull(b)]);
  await a.saveSettings({ ...DEFAULT_SETTINGS, bookTitle: 'Alice' }, { markDirty: true });
  await b.saveSettings({ ...DEFAULT_SETTINGS, bookTitle: 'Bob' }, { markDirty: true });
  await flush(a);
  assert.equal((await flush(b)).settingsConflict, true);
  assert.equal((await pull(b)).settings.bookTitle, 'Alice');
  const draft = await b.getRecoveredSettings();
  assert.equal(draft.bookTitle, 'Bob');
  await b.saveSettings(draft, { markDirty: true });
  await flush(b);
  assert.equal((await pull(a)).settings.bookTitle, 'Bob');
  await b.clearRecoveredSettings();
  assert.equal(await b.getRecoveredSettings(), null);
});

test('photo download retries with an existing signed URL and becomes available offline', async () => {
  const cover = { ...DEFAULT_SETTINGS, coverPhotoUrl: 'data:image/jpeg;base64,YWJj' };
  await a.saveSettings(cover, { markDirty: true });
  await flush(a);
  assert.equal(photos.uploads, 1);
  photos.fail = true;
  assert.equal((await pull(b)).missingMedia, 1);
  photos.fail = false;
  assert.equal((await pull(b)).missingMedia, 0);
  assert.equal(photos.signs, 1);
  assert.equal(photos.downloads, 2);
  const reopened = createWorkspaceStorage('bob', coupleId);
  assert.match((await reopened.initialize()).settings.coverPhotoUrl, /^blob:/);
  reopened.clearMemoryMediaUrls();
  a.clearMemoryMediaUrls();
  b.clearMemoryMediaUrls();
});

test('keyset paging skips shared notes, preserves 205 pins, and isolates other books', async () => {
  for (let i = 0; i < 205; i++) {
    const id = 'pin-' + i;
    db.pins.push({ id, couple_id: coupleId, data: memory(id, id), updated_at: new Date().toISOString() });
  }
  for (const id of ['yn-social-one', 'yn-extra-two']) {
    db.pins.push({ id, couple_id: coupleId, data: memory('Reserved', id) });
    await assert.rejects(a.savePin(memory('Reserved', id), { markDirty: true }));
  }
  db.pins.push({ id: 'other', couple_id: 'other-book', data: memory('Private', 'other') });
  assert.equal((await pull(a)).pins.length, 205);
});
