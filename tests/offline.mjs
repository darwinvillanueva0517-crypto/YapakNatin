import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Simulate install, activation, and navigation without opening a browser.
const source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://scrapbook.invalid';

function worker({ version = 'one', stores = new Map(), missing = '', htmlScript } = {}) {
  const handlers = new Map();
  const script = '/assets/main-' + version + '.js';
  const styles = '/assets/main-' + version + '.css';
  const offline = { value: false };
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async name => stores.delete(name),
    open: async name => {
      if (!stores.has(name)) stores.set(name, new Map());
      return { put: async (path, response) => stores.get(name).set(path, response) };
    },
    match: async (path, { cacheName }) => stores.get(cacheName)?.get(path)?.clone(),
  };
  const self = {
    location: { origin },
    clients: { claim: async () => {} },
    addEventListener: (name, handler) => handlers.set(name, handler),
  };
  const fetch = async request => {
    if (offline.value) throw new Error('Offline');
    if (request.url) return new Response('Online');
    if (request === '/' || request === missing) {
      return new Response('<script src="' + (htmlScript || script) + '"></script>', { headers: { 'content-type': 'text/html' } });
    }
    return new Response(request);
  };
  const injected = source.replace('/* build assets */', JSON.stringify([script, styles]).slice(1, -1));
  runInNewContext(injected, { self, caches, fetch, AbortSignal, URL, Response });
  const dispatch = (event, request) => {
    let result;
    const capture = promise => { result = promise; };
    handlers.get(event)({ request, waitUntil: capture, respondWith: capture });
    return result;
  };
  return {
    stores, script, styles,
    install: () => dispatch('install'),
    activate: () => dispatch('activate'),
    disconnect: () => { offline.value = true; },
    request: (path, mode, method = 'GET') =>
      dispatch('fetch', { url: new URL(path, origin).href, method, mode }),
  };
}

test('offline navigation uses matching HTML, lazy chunks, styles, and location data', async () => {
  const sw = worker();
  await sw.install();
  await sw.activate();
  assert.equal(await (await sw.request('/?code=sample', 'navigate')).text(), 'Online');
  sw.disconnect();
  const html = await (await sw.request('/memories', 'navigate')).text();
  assert.ok(html.includes(sw.script));
  for (const path of [sw.script, sw.styles, '/data/phMuniCities.json', '/icon-192.png']) {
    assert.equal(await (await sw.request(path)).text(), path);
  }
  assert.equal(sw.request('/rest/v1/pins'), undefined);
  assert.equal(sw.request('https://storage.invalid/photos'), undefined);
  assert.equal(sw.request('/', 'navigate', 'POST'), undefined);
});

test('partial update returning fallback HTML cannot replace the working offline bundle', async () => {
  const active = worker();
  await active.install();
  const broken = worker({ stores: active.stores, version: 'two', missing: '/assets/main-two.js' });
  await assert.rejects(broken.install(), /Incomplete offline bundle/);
  active.disconnect();
  assert.equal(active.stores.size, 1);
  assert.ok((await (await active.request('/', 'navigate')).text()).includes(active.script));
});

test('a complete update only removes obsolete app caches on activation', async () => {
  const prior = worker();
  await prior.install();
  prior.stores.set('different-app', new Map());
  const next = worker({ stores: prior.stores, version: 'two' });
  await next.install();
  assert.equal(prior.stores.size, 3);
  await next.activate();
  assert.equal(prior.stores.size, 2);
  assert.ok(prior.stores.has('different-app'));
  next.disconnect();
  assert.ok((await (await next.request('/', 'navigate')).text()).includes(next.script));
});

test('a stale HTML response during deployment cannot poison the new offline cache', async () => {
  const sw = worker({ htmlScript: '/assets/main-stale.js' });
  await assert.rejects(sw.install(), /Mismatched offline assets/);
  assert.equal(sw.stores.size, 0);
});
