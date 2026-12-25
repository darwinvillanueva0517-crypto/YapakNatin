const APP_SHELL_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/data/phMuniCities.json',
  /* build assets */
];

// Vite inserts content-hashed filenames. Give each bundle a separate cache so
// a failed update cannot leave an old shell pointing to new or missing chunks.
const shellId = Array.from(APP_SHELL_URLS.join('|')).reduce(
  (hash, ch) => Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261,
);
const CACHE_NAME = 'yapak-natin-v6-' + shellId.toString(16);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const entries = await Promise.all(APP_SHELL_URLS.map(async (path) => {
      const response = await fetch(path, { cache: 'reload' });
      const html = (response.headers.get('content-type') || '').toLowerCase().includes('text/html');
      if (!response.ok || response.redirected || html !== (path === '/')) {
        throw new Error('Incomplete offline bundle: ' + path);
      }
      if (html) {
        const markup = await response.clone().text();
        const assets = markup.matchAll(/(?:href|src)=["'](\/assets\/[^"']+\.(?:js|css))["']/g);
        for (const [, asset] of assets) {
          if (!APP_SHELL_URLS.includes(asset)) throw new Error('Mismatched offline assets');
        }
      }
      return [path, response];
    }));
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(entries.map(([path, response]) => cache.put(path, response)));
    // Wait for open editors to close before discarding their lazy-loaded files.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('yapak-natin-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Skip live APIs, map tiles, and cross-origin endpoints
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { signal: AbortSignal.timeout?.(10000) })
        .then((res) => {
          if (res.status >= 500) throw new Error('Offline');
          // Keep the last complete installed shell, including when navigating
          // during deployment or returning from a sign-in link.
          return res;
        })
        .catch(() =>
          caches.match('/', { cacheName: CACHE_NAME }).then((cached) =>
            cached || new Response(
              '<!doctype html><html><head><meta charset="utf-8"><title>Yapak Natin</title></head><body><h1>Offline</h1><p>Connect to the internet to open this scrapbook for the first time.</p></body></html>',
              { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
            ),
          ),
        ),
    );
    return;
  }

  if (APP_SHELL_URLS.includes(url.pathname) && url.pathname !== '/') {
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE_NAME }).then((cached) => cached || fetch(req)));
  }
});
