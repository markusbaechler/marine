// Service Worker für marine.mb73.ch (Offline App-Shell v31 + Offline-Paket + Seekarten-Kachel-Cache)
const SHELL = 'marine-shell-v31';
const TILES = 'marine-tiles-v1';
const OFFLINE_TILES = 'marine-offline-tiles-v1';
const MAX_TILES = 4000;
const CACHEABLE_HOSTS = [
  'tiles.openwaters.io',
  'tiles.versatiles.org',
  'tiles.openseamap.org',
  'tile.openstreetmap.org',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/images/card-lago.webp', '/images/card-meer.webp']).catch(() => undefined))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keep = [SHELL, TILES, OFFLINE_TILES];
      for (const k of await caches.keys()) {
        if (!keep.includes(k)) await caches.delete(k);
      }
      await self.clients.claim();
    })()
  );
});

let putCount = 0;
async function trimTiles() {
  const c = await caches.open(TILES);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) {
    await c.delete(keys[i]);
  }
}

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'CLEAR_TILES') {
    e.waitUntil(Promise.all([caches.delete(TILES), caches.delete(OFFLINE_TILES)]));
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // App-Shell: Network-first, offline Fallback aus Cache
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          if (req.mode === 'navigate') {
            const fallback = await caches.match('/index.html');
            if (fallback) return fallback;
          }
          return Response.error();
        })
    );
    return;
  }

  // Seekarten-Kacheln & Schriften: Offline-Paket zuerst, dann Auto-Cache + Stale-while-revalidate
  if (CACHEABLE_HOSTS.includes(url.hostname)) {
    e.respondWith(
      (async () => {
        const offlineCache = await caches.open(OFFLINE_TILES);
        const offlineHit = await offlineCache.match(req);
        if (offlineHit) return offlineHit;

        const c = await caches.open(TILES);
        const hit = await c.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res.ok || res.type === 'opaque') {
              c.put(req, res.clone());
              if (++putCount % 100 === 0) trimTiles();
            }
            return res;
          })
          .catch(() => hit);
        return hit || net;
      })()
    );
  }
});
