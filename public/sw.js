const TILES = 'marine-tiles-v2';

const MAX_TILES = 3000;
const CACHEABLE_HOSTS = [
  'tiles.openfreemap.org',
  'tiles.openwaters.io',
  'tiles.versatiles.org',
  'tiles.openseamap.org',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

// Generated from the production bundle. Installation fails as a unit on any bad response.
const INPUTS = /*build-inputs*/[];
const SHELL = 'marine-shell-v48-__REVISION__';
const ASSETS = new Set(INPUTS.map(([path]) => path));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (!INPUTS.length) throw new Error('Missing build assets');
    const cache = await caches.open(SHELL);
    await cache.addAll(INPUTS.map(([path, integrity]) =>
      new Request(path, { cache: 'reload', integrity })));
    // Neue Version sofort aktivieren, sobald alle Assets vollständig geladen sind.
    await self.skipWaiting();
  })());
});
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('marine-shell-') && key !== SHELL) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const navigation = req.mode === 'navigate';
    // Catalog downloads are validated as a whole by the application. Never mix versions.
    if (req.headers.has('X-Marine-Refresh') || req.cache === 'no-store' || (!navigation && !ASSETS.has(url.pathname))) return;
    const path = navigation ? '/index.html' : url.pathname;
    e.respondWith(caches.open(SHELL).then(async cache =>
      (await cache.match(path)) || fetch(req)));
    return;
  }
  // v54: regionale Riff-/Landkacheln der Strömung, bei Bedarf geladen und für offline behalten.
  if (url.origin === self.location.origin && url.pathname.startsWith('/data/mv/reef-tiles/')) {
    e.respondWith(
      caches.open('marine-reef-tiles-v1').then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.ok) c.put(req, res.clone()).catch(() => undefined);
        return res;
      }).catch(() => fetch(req))
    );
    return;
  }
  // Erlaubte Kachel-Hosts (niemals tile.openstreetmap.org vorladen)
  if (CACHEABLE_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(TILES).then(async (c) => {
              const keys = await c.keys();
              if (keys.length >= MAX_TILES) await c.delete(keys[0]);
              await c.put(req, copy);
            }).catch(() => undefined);
          }
          return res;
        });
      })
    );
  }
});
