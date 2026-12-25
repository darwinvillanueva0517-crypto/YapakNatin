import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// No browser, user credentials or live workspace required.
const vite = await createServer({
  configFile: false, envDir: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const { travelStats, highlightsFor, spotifyTrack } = await vite.ssrLoadModule('/src/utils/keepsakeStats.ts');
const { validateKeepsakes } = await vite.ssrLoadModule('/src/services/keepsakes.ts');
const { Keepsakes, MemoryHighlights } = await vite.ssrLoadModule('/src/components/Keepsakes.tsx');
const { getLocalTodayIso } = await vite.ssrLoadModule('/src/utils/imageUtils.ts');

const photo = { type: 'photo', imageUrl: 'sb-photo://unloaded' };
const trip = {
  id: 'pin-1', title: 'Our picnic', dateVisited: '2024-02-29',
  locationName: 'Cebu', lat: 10.32, lng: 123.89,
  spreads: [{ leftPage: { items: [photo, { type: 'sticker' }] }, rightPage: { items: [photo] } }],
};
const wishlist = { ...trip, id: 'pin-2', status: 'wishlist', title: 'Coming soon' };
const letter = {
  id: 'letter-1', kind: 'letter', updatedAt: '2024-02-29T01:01:01.001Z',
  createdOn: '2024-02-29', openOn: '9999-12-31', signature: 'A',
  subject: 'For later', body: 'Sealed body',
};
const wish = {
  id: 'wish-1', kind: 'wish', updatedAt: letter.updatedAt, title: 'Picnic',
  createdOn: '2024-02-29', completedOn: null,
};

test('Visited pins count both pages, exclude wishes and group repeat visits under one stamp', () => {
  const returnTrip = { ...trip, id: 'pin-3', dateVisited: '2024-06-04' };
  const abroad = { ...trip, id: 'pin-4', lat: 48.86, lng: 2.35 };
  const stats = travelStats([returnTrip, wishlist, trip, abroad]);
  assert.equal(stats.trips, 3);
  assert.equal(stats.photos, 6);
  assert.equal(stats.stamps.length, 1);
  assert.match(stats.stamps[0].name, /Cebu/i);
  assert.deepEqual(stats.stamps[0].visits, [trip, returnTrip]);
});

test('On This Day matches prior years and falls back to the last real trip', () => {
  const leapDay = { ...trip, id: 'pin-5', dateVisited: '2028-02-29' };
  assert.deepEqual(highlightsFor([wishlist, trip, leapDay], '2028-02-29'), { onThisDay: true, memories: [trip] });
  assert.deepEqual(highlightsFor([trip, leapDay], '2027-02-28'), { onThisDay: false, memories: [trip] });
  assert.deepEqual(highlightsFor([wishlist, leapDay], '2027-02-28').memories, []);
  assert.equal(renderToStaticMarkup(createElement(MemoryHighlights, { pins: [wishlist] })), '');
});

test('Spotify uses a track URL with no tracking query and rejects unrelated domains and media', () => {
  const track = '0123456789abcdefghijKL';
  assert.equal(spotifyTrack('https://open.spotify.com/intl-en/track/' + track + '?si=abc'),
    'https://open.spotify.com/track/' + track);
  for (const prefix of ['https://open.spotify.com.evil.test/track/', 'http://open.spotify.com/track/',
    'https://open.spotify.com/playlist/', 'javascript:']) {
    assert.equal(spotifyTrack(prefix + track), null);
  }
});

test('Backup restores letters and wishes, supports older backups and rejects invalid entries', () => {
  assert.deepEqual(validateKeepsakes(undefined), []);
  assert.deepEqual(validateKeepsakes(JSON.parse(JSON.stringify([wish, letter]))), [wish, letter]);
  for (const entries of [[wish, wish], [letter, { ...wish, id: '__proto__' }], [{ ...letter, openOn: '2025-02-29' }],
    [{ ...letter, openOn: letter.createdOn }], [{ ...wish, updatedAt: '' }], [{ ...letter, body: '  ' }]]) {
    assert.throws(() => validateKeepsakes(entries));
  }
});

test('Only released letters are rendered, including on the local opening day', () => {
  const released = { ...letter, id: 'letter-2', openOn: getLocalTodayIso(), body: 'Released body' };
  const html = renderToStaticMarkup(createElement(Keepsakes, {
    pins: [trip, wishlist],
    keepsakes: { wishes: [wish], letters: [letter, released], ready: true, pending: 0 },
  }));
  assert.doesNotMatch(html, /Sealed body/);
  assert.match(html, /Released body/);
  assert.match(html, /Coming soon/);
  assert.match(html, /Digital Passport/);
});
