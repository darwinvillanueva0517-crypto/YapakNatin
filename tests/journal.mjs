// React + DOM in Node only. No browser, real accounts, or network.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { createElement, StrictMode } from 'react';
import 'fake-indexeddb/auto';

const vite = await createServer({
  configFile: false, envDir: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
const dom = new JSDOM('<main id="root"></main>', { url: 'https://journal.invalid/', pretendToBeVisual: true });
const { window } = dom;
globalThis.window = window;
for (const key of ['document','navigator','Element','HTMLElement','HTMLButtonElement','SVGElement',
  'requestAnimationFrame','cancelAnimationFrame','localStorage','sessionStorage','CustomEvent']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
}
window.matchMedia = (query) => ({ matches: query.includes('max-width'), addEventListener() {}, removeEventListener() {} });
window.SVGSVGElement.prototype.createSVGRect = () => ({});
Object.defineProperties(window.HTMLElement.prototype, {
  clientWidth: { get: () => 390 }, clientHeight: { get: () => 700 },
});
globalThis.fetch = async (path) => {
  assert.equal(path, '/data/phMuniCities.json');
  return Response.json({ features: [] });
};
const { createRoot } = await import('react-dom/client');
const { App } = await vite.ssrLoadModule('/src/App.tsx');
const { storageService } = await vite.ssrLoadModule('/src/services/storage.ts');
const { supabase } = await vite.ssrLoadModule('/src/services/cloudSync.ts');
assert.equal(supabase, null);
const root = createRoot(document.getElementById('root'));
after(async () => {
  root.unmount();
  await vite.close();
  window.close();
});
const find = (selector) => document.querySelector(selector);
const button = (label) => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === label);
async function until(check, label) {
  for (let i = 0; i < 150; i++) {
    const value = check();
    if (value) return value;
    await sleep(20);
  }
  throw new Error(label + ' missing. Screen = ' + document.body.textContent.slice(-480));
}
async function click(label) {
  const el = await until(() => button(label) || find('[aria-label="' + label + '"]'), label);
  await until(() => !el.disabled, label + ' enabled');
  el.click();
  await sleep(20);
}
async function type(el, value) {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, value);
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
  await sleep(20);
}

test('Five tabs, cloud dialog, saved cover and device appearance', async () => {
  root.render(createElement(StrictMode, null, createElement(App)));
  await until(() => find('nav'), 'navigation');
  assert.deepEqual([...document.querySelectorAll('nav button')].map(el => el.textContent), ['Home','Map','Memories','Us','Settings']);
  await click('Device only');
  await until(() => find('[role="dialog"]'), 'cloud dialog');
  await click('Close cloud sync dialog');
  await click('Settings');
  find('[role="switch"]').click();
  await until(() => find('.journal-app.dark'), 'dark mode');
  await type(find('form input:not([type])'), 'Lakbay Natin');
  await click('Save settings');
  await until(() => document.body.textContent.includes('Na-save sa device'), 'settings saved');
  await click('Home');
  assert.equal(find('.journal-cover h2').textContent, 'Lakbay Natin');
  assert.equal((await storageService.initialize()).settings.bookTitle, 'Lakbay Natin');
  await click('Us');
  assert.ok(find('.keepsake-paper'));
  await click('Memories');
  assert.ok(button('Add on map'));
});

test('Create a pin from a preset, open editor, add a page, return to the interactive map', async () => {
  await click('Map');
  const search = await until(() => find('[aria-label^="Search places"]'), 'Leaflet search');
  search.focus();
  const preset = await until(() => [...document.querySelectorAll('button')].find(el => el.textContent.includes('Intramuros')), 'local place');
  preset.click();
  await click('+ Pin & Create Scrapbook');
  await click('Create Pin & Open Scrapbook');
  await click('Add new page spread');
  await click('Close scrapbook editor');
  assert.equal(find('.map-layer').hasAttribute('inert'), false);
  const { pins } = await storageService.initialize();
  assert.equal(pins.length, 1);
  assert.equal(pins[0].spreads.length, 2);
});

test('Memories search, hearts, comments and editor return path', async () => {
  await click('Memories');
  const input = find('[aria-label="Search memories"]');
  await type(input, 'not-found');
  assert.equal(find('.memory-entry'), null);
  await type(input, 'Intramuros');
  const heart = find('[aria-label^="Heart this memory"]');
  heart.click();
  await until(() => heart.getAttribute('aria-pressed') === 'true', 'reaction');
  await click('Comment');
  await type(find('[aria-label="Write a comment"]'), 'Balikan natin!');
  await click('Send comment');
  await until(() => find('article ol')?.textContent.includes('Balikan natin!'), 'comment');
  find('.memory-entry').click();
  await click('Close scrapbook editor');
  assert.equal(find('[aria-current="page"]').textContent, 'Memories');
  assert.equal(find('[aria-label="Search memories"]').value, 'Intramuros');
});

test('A failed new pin stays editable and closing it unlocks the map', async () => {
  await click('Map');
  const search = find('[aria-label^="Search places"]');
  search.blur();
  search.focus();
  const preset = await until(() => [...document.querySelectorAll('button')].find(el => el.textContent.includes('Baguio City')), 'local place');
  preset.click();
  await click('+ Pin & Create Scrapbook');
  const original = storageService.savePin;
  try {
    storageService.savePin = async () => { throw new Error('QuotaExceededError'); };
    await click('Create Pin & Open Scrapbook');
    await until(() => find('.journal-toast'), 'storage warning');
    assert.ok(find('#new-pin-modal-title'));
    assert.equal(find('.editor-layer'), null);
    await click('Close new pin modal');
    assert.equal(find('.map-layer').hasAttribute('inert'), false);
    assert.equal((await storageService.initialize()).pins.length, 1);
  } finally {
    storageService.savePin = original;
  }
});

test('Unsaved cover edits stay put until discard is confirmed', async () => {
  await click('Settings');
  await type(find('form input:not([type])'), 'Discard me');
  window.confirm = () => false;
  await click('Home');
  assert.equal(find('[aria-current="page"]').textContent, 'Settings');
  window.confirm = () => true;
  await click('Home');
  assert.equal(find('.journal-cover h2').textContent, 'Lakbay Natin');
});
