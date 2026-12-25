import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, envDir: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const { createWorkspaceStorage } = await vite.ssrLoadModule('/src/services/storage.ts');
const { DEFAULT_SETTINGS } = await vite.ssrLoadModule('/src/data/sampleMemories.ts');
const { createBlankSpread } = await vite.ssrLoadModule('/src/utils/imageUtils.ts');
globalThis.FileReader = class {
  async readAsDataURL(blob) {
    this.result = 'data:' + blob.type + ';base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64');
    this.onload();
  }
};
const memory = (id) => ({
  id, title: 'Our trip', locationName: 'Luzon', lat: 14.8, lng: 121,
  dateVisited: '2026-11-01', mood: 'Kilig', summary: '', status: 'visited', spreads: [createBlankSpread()],
  createdAt: '2026-11-01T01:00:00.000Z', updatedAt: '2026-11-01T01:00:00.000Z',
});
async function createStore() {
  const store = createWorkspaceStorage(crypto.randomUUID(), 'couple');
  await store.initialize();
  return store;
}
const photo = (imageUrl) => ({
  type: 'photo', id: 'snapshot', x: 30, y: 20, width: 25, zIndex: 1, rotation: 0,
  frameStyle: 'washi', caption: 'Together', imageUrl,
});

test('Backup refuses missing media, includes cover and photos after caching, restores offline', async () => {
  const local = await createStore();
  const path = 'sb-photo://couple/one.jpg';
  const pin = memory('one');
  pin.spreads[0].leftPage.items.push(photo(path));
  await local.savePin(pin);
  await assert.rejects(() => local.exportBackupData(), /photo/);
  await local.saveSettings({ ...DEFAULT_SETTINGS, coverPhotoUrl: path });
  await local.saveMediaBlob(path, new Blob(['test image'], { type: 'image/jpeg' }));
  const json = await local.exportBackupData({ couple: { rows: {} }, keepsakes: [] });
  assert.ok(!json.includes('sb-photo://'));
  const archive = JSON.parse(json);
  assert.equal(archive.version, 2);
  assert.deepEqual(archive.keepsakes, []);
  assert.deepEqual(archive.couple, { rows: {} });
  const second = await createStore();
  const restored = await second.importBackupData(json);
  assert.match(restored.settings.coverPhotoUrl, /^data:image\/jpeg;base64,/);
  assert.equal(restored.pins[0].spreads[0].leftPage.items[0].imageUrl, restored.settings.coverPhotoUrl);
  const { outbox } = await second.getPendingSync();
  assert.deepEqual(outbox.dirtyPinIds, ['one']);
  assert.ok(outbox.dirtySettings);
  local.clearMemoryMediaUrls();
});

test('Invalid, duplicate, reserved and incomplete pin data abort the entire restore', async () => {
  const local = await createStore();
  const brokenPhoto = memory('broken');
  brokenPhoto.spreads[0].rightPage.items.push(photo('javascript:bad'));
  await local.savePin(memory('keep'));
  for (const bad of [null, { ...memory('broken'), lat: 999 }, memory('new'), memory('yn-social-fake'),
    memory('yn-extra-fake'), brokenPhoto]) {
    await assert.rejects(() => local.importBackupData(JSON.stringify({ pins: [memory('new'), bad] })));
    assert.deepEqual((await local.initialize()).pins.map(p => p.id), ['keep']);
    assert.deepEqual((await local.getPendingSync()).outbox.dirtyPinIds, []);
  }
});

test('Original v1 backup over 1,000 pins restores without erasing other memories', async () => {
  const local = await createStore();
  await local.savePin(memory('keep'));
  const archive = JSON.stringify({ app: 'Yapak Natin', version: 1, settings: DEFAULT_SETTINGS,
    pins: Array.from({ length: 1001 }, (_, i) => memory('import-' + i)) });
  const restored = await local.importBackupData(archive);
  assert.equal(restored.importedCount, 1001);
  assert.equal(restored.pins.length, 1002);
});

test('Legacy cloud references cannot put foreign photos into the upload queue', async () => {
  const local = await createStore();
  const pin = memory('bad-path');
  for (const path of ['sb-photo://other/private.jpg', '/local.jpg', 'https://example.invalid/storage/v1/object/sign/file']) {
    pin.spreads[0].leftPage.items = [photo(path)];
    await assert.rejects(() => local.importBackupData(JSON.stringify({ pins: [pin] })), /original/);
    await assert.rejects(() => local.importBackupData(JSON.stringify({ pins: [], settings: { coverPhotoUrl: path } })), /original/);
  }
  assert.equal((await local.getPendingSync()).outbox.dirtyPinIds.length, 0);
});

test('Large photo archive over the old 25 MiB limit round-trips without dropping items', async () => {
  const local = await createStore();
  const pin = memory('big');
  const payload = 'data:image/jpeg;base64,' + 'A'.repeat(7 * 1024 * 1024);
  pin.spreads[0].leftPage.items = Array.from({ length: 4 }, (_, i) => ({ ...photo(payload), id: 'image-' + i }));
  await local.savePin(pin);
  const second = await createStore();
  const restored = await second.importBackupData(await local.exportBackupData());
  assert.equal(restored.pins[0].spreads[0].leftPage.items.length, 4);
});
