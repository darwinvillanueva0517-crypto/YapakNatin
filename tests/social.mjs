// node --test tests/social.mjs. No credentials, browser, or network required.
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, envDir: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const { openSharedRows, saveSharedRows, syncSharedRows } = await vite.ssrLoadModule('/src/services/sharedRows.ts');
const { decodeSocialRow: decode, validateSocialArchive, milestones } = await vite.ssrLoadModule('/src/services/couple.ts');
const { MemorySocial, UsView } = await vite.ssrLoadModule('/src/components/UsView.tsx');
const album = crypto.randomUUID();
const alice = crypto.randomUUID();
const bob = crypto.randomUUID();
const stamp = '2025-01-01T12:00:00.000Z';
const portrait = (actor, name) => ({ kind: 'profile', name, photo: '', actor, updatedAt: stamp });
const open = () => openSharedRows('client-' + crypto.randomUUID());
const save = (db, entries) => saveSharedRows(db, decode, entries, true);
const get = (db, id) => db.get('rows', id);

// Exercise supabase-js's real requests against two IndexedDB workspaces.
// The fake endpoint implements only the PostgREST operations used for social rows.
function endpoint() {
  const rows = [];
  const state = { rows, interrupt: null, failPull: false };
  const handle = async (url, options) => {
    const request = new Request(url, options);
    const { searchParams: query, pathname } = new URL(request.url);
    assert.equal(pathname, '/rest/v1/pins');
    if (request.method === 'POST') {
      assert.match(request.headers.get('prefer'), /resolution=ignore-duplicates/);
      assert.equal(query.get('on_conflict'), 'couple_id,id');
      const batch = await request.json();
      const inserted = batch.filter((row) => !rows.some((r) => row.couple_id === r.couple_id && r.id === row.id));
      rows.push(...inserted);
      if (state.interrupt) {
        const run = state.interrupt;
        state.interrupt = null;
        await run();
      }
      return Response.json(inserted.map(({ id }) => ({ id })));
    }
    assert.equal(query.get('couple_id'), 'eq.' + album);
    let matches = rows.filter((row) => row.couple_id === album);
    if (request.method === 'PATCH') {
      const patch = await request.json();
      assert.equal(query.get('updated_at'), 'lt.' + patch.updated_at);
      for (const row of matches) {
        if ('eq.' + row.id === query.get('id') && row.updated_at < patch.updated_at) Object.assign(row, patch);
      }
      return new Response(null, { status: 204 });
    }
    if (state.failPull) return Response.json({ message: 'Outage' }, { status: 403 });
    for (const filter of query.getAll('id')) {
      if (filter.startsWith('gt.')) matches = matches.filter((row) => row.id > filter.slice(3));
      if (filter.startsWith('like.')) matches = matches.filter((row) => row.id.startsWith(filter.slice(5, -1)));
      if (filter.startsWith('not.like.')) matches = matches.filter((row) => !row.id.startsWith(filter.slice(9, -1)));
    }
    matches.sort((a, b) => a.id > b.id ? 1 : -1);
    return Response.json(matches.slice(0, Number(query.get('limit'))));
  };
  const client = createClient('https://scrapbook.invalid', 'test-only', {
    auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: handle },
  });
  state.sync = (db) => syncSharedRows(db, client, album, 'yn-social-', decode, () => true);
  return state;
}

test('independent profiles, comments, authors and reactions synchronize both ways', async () => {
  const a = await open(), b = await open(), api = endpoint();
  const suffix = Buffer.from('pin').toString('base64url');
  const comment = { id: crypto.randomUUID(), kind: 'comment', actor: bob, text: 'Balik tayo!', pinId: 'pin',
    updatedAt: stamp, removed: false };
  const author = { kind: 'author', actor: alice, pinId: 'pin', updatedAt: stamp };
  const heart = { kind: 'heart', actor: bob, pinId: 'pin', liked: true, updatedAt: stamp };
  const aName = 'profile-' + alice, heartId = 'heart-' + bob + '-' + suffix;
  await save(a, { [aName]: portrait(alice, 'Ana'), ['author-' + suffix]: author });
  await save(b, { ['profile-' + bob]: portrait(bob, 'Ben'), ['comment-' + comment.id]: comment, [heartId]: heart });
  await Promise.all([api.sync(a), api.sync(b)]);
  await Promise.all([api.sync(a), api.sync(b)]);
  assert.deepEqual(await a.getAll('rows'), await b.getAll('rows'));
  assert.equal((await get(b, aName)).data.name, 'Ana');
  assert.equal((await get(a, heartId)).data.liked, true);
  assert.equal((await get(a, 'comment-' + comment.id)).data.text, 'Balik tayo!');
  await save(b, { [heartId]: { ...heart, liked: false } });
  await api.sync(b);
  await api.sync(a);
  assert.equal((await get(a, heartId)).data.liked, false);
  assert.equal(api.rows.length, 5);
});

test('changes survive an offline restart and failed acknowledgement with no duplicates', async () => {
  const db = await open(), api = endpoint(), id = 'profile-' + alice;
  await save(db, { [id]: portrait(alice, 'Ana') });
  db.close();
  const reopened = await openSharedRows(db.name);
  api.failPull = true;
  await assert.rejects(api.sync(reopened));
  assert.equal((await get(reopened, id)).pending, true);
  api.failPull = false;
  await api.sync(reopened);
  assert.equal((await get(reopened, id)).pending, false);
  assert.equal(api.rows.length, 1);
});

test('an edit during sync remains queued and a stale second device cannot overwrite it', async () => {
  const a = await open(), b = await open(), api = endpoint(), id = 'profile-' + alice;
  await save(a, { [id]: portrait(alice, 'Ana') });
  api.interrupt = () => save(a, { [id]: portrait(alice, 'Anabel') });
  await api.sync(a);
  assert.equal((await get(a, id)).pending, true);
  await api.sync(a);
  await saveSharedRows(b, decode, { [id]: portrait(alice, 'Old name') }, true, true);
  await api.sync(b);
  assert.equal((await get(b, id)).data.name, 'Anabel');
});

test('more than one page of comments, independent account and feature data', async () => {
  const a = await open(), b = await open(), api = endpoint();
  const entries = {};
  for (let n = 0; n < 204; n++) {
    const id = crypto.randomUUID();
    entries['comment-' + id] = { kind: 'comment', actor: bob, pinId: 'pin', id, text: String(n),
      removed: false, updatedAt: stamp };
  }
  api.rows.push({ couple_id: crypto.randomUUID(), id: 'yn-social-profile-' + bob, data: portrait(bob, 'Hidden') });
  api.rows.push({ couple_id: album, id: 'yn-extra-profile-' + alice, data: portrait(alice, 'Other feature') });
  await save(a, entries);
  await api.sync(a);
  await api.sync(b);
  assert.equal(await b.count('rows'), 204);
  assert.deepEqual(await a.getAll('rows'), await b.getAll('rows'));
});

test('backup migration remaps device authors, preserves timestamps and rejects unsafe profiles', async () => {
  const source = { workspace: 'device', actor: 'device', rows: { 'profile-device': portrait('device', 'Ana') } };
  const migrated = validateSocialArchive(source, album, alice);
  const db = await open();
  await saveSharedRows(db, decode, migrated, true, true);
  assert.deepEqual((await get(db, 'profile-' + alice)).data, portrait(alice, 'Ana'));
  assert.throws(() => validateSocialArchive({ workspace: album, actor: alice, rows: migrated }, album, bob));
  source.rows['profile-device'].photo = 'https://tracking.invalid/avatar.jpg';
  assert.throws(() => validateSocialArchive(source, album, alice));
  await assert.rejects(save(db, { ['profile-' + bob]: portrait(bob, 'Ben'), invalid: {} }));
  assert.equal(await db.count('rows'), 1);
});

test('anniversary calculations use calendar days including leap years', () => {
  assert.equal(milestones('2024-02-29', '2025-02-28').anniversaryDays, 0);
  assert.equal(milestones('2023-03-01', '2024-03-01').days, 366);
  assert.equal(milestones('2025-01-01', '2025-04-11').nextCount, 100);
  assert.equal(milestones('2025-01-01', '2025-04-12').nextCount, 500);
  assert.equal(milestones('2025-01-01', '2024-04-12'), null);
});

test('Us and Memories markup exposes attribution, statuses, comments and accessible hearts', () => {
  const couple = { actor: alice, partnerId: bob, partner: { connection: 'connected', online: true },
    me: portrait(alice, 'Ana'), them: portrait(bob, 'Ben'), shared: true, ready: true,
    author: () => 'Ana', displayName: () => 'Ben',
    conversations: new Map([['pin', { hearts: [{ actor: bob, updatedAt: stamp }],
      comments: [{ id: '1', text: '<b>Balik tayo!</b>', actor: bob, updatedAt: stamp }] }]]) };
  const profile = renderToStaticMarkup(createElement(UsView, {
    couple, pins: [{ id: 'pin', createdAt: stamp, title: 'Tagaytay' }], settings: { anniversaryDate: '2020-01-01' },
  }));
  assert.match(profile, /Online recently/);
  assert.match(profile, /Ben sent a heart/);
  assert.match(profile, /&lt;b&gt;Balik tayo!/);
  const social = renderToStaticMarkup(createElement(MemorySocial, { couple, pinId: 'pin' }));
  assert.match(social, /Added by Ana/);
  assert.match(social, /aria-pressed="false"/);
  assert.match(social, /1 comment/);
});
