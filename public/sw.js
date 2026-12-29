// Service Worker für marine.mb73.ch (Offline App-Shell v47-pilot + MV-Pilot Katalog)
const SHELL = 'marine-shell-v47-pilot';
const TILES = 'marine-tiles-v2';
const OFFLINE_TILES = 'marine-offline-tiles-v1';
const MAX_TILES = 3000;
const CACHEABLE_HOSTS = [
  'tiles.openfreemap.org',
  'tiles.openwaters.io',
  'tiles.versatiles.org',
  'tiles.openseamap.org',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/images/card-lago.webp',
  '/images/card-meer.webp',
  '/data/dive-sites-global.json',
  '/data/mv/manifest.json',
  '/data/mv/sites.v2.json',
  '/data/mv/legacy-map.json',
  '/data/mv/open-cases.v2.json',
  '/data/mv/species-summary.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => Promise.allSettled(SHELL_ASSETS.map((u) => c.add(u))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keep = new Set([SHELL, TILES, OFFLINE_TILES]);
      for (const k of await caches.keys()) {
        if (k.startsWith('marine-') && !keep.has(k)) {
          await caches.delete(k);
        }
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Eigene App-Shell & MV-Daten: Network-first mit sicherem Cache-Fallback für Flugmodus
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/data/mv/') || SHELL_ASSETS.includes(url.pathname)) {
      e.respondWith(
        fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(SHELL).then((c) => c.put(req, copy)).catch(() => undefined);
            }
            return res;
          })
          .catch(() => caches.match(req).then((hit) => hit || caches.match('/index.html')))
      );
      return;
    }
    e.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req)
          .then((res) => {
            if (res && res.ok && (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css'))) {
              const copy = res.clone();
              caches.open(SHELL).then((c) => c.put(req, copy)).catch(() => undefined);
            }
            return res;
          })
          .catch(() => caches.match('/index.html'));
      })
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
