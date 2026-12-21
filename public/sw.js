// Service Worker für marine.mb73.ch (Offline App-Shell + Seekarten-Kachel-Cache bis 4000 Kacheln)
const SHELL = 'marine-shell-v1';
const TILES = 'marine-tiles-v1';
const MAX_TILES = 4000;
const CACHEABLE_HOSTS = [
  'tiles.openwaters.io',
  'tiles.versatiles.org',
  'tiles.openseamap.org',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(['/', '/index.html', '/manifest.webmanifest', '/favicon.svg']).catch(() => undefined))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keep = [SHELL, TILES];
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
    e.waitUntil(caches.delete(TILES));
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
        .catch(() => caches.match(req).then((r) => r || caches.match('/index.html')))
    );
    return;
  }

  // Seekarten-Kacheln & Schriften: Cache-first + Stale-while-revalidate
  if (CACHEABLE_HOSTS.includes(url.hostname)) {
    e.respondWith(
      (async () => {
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
  // Live-Wetter, AIS, Google Sheets API und Pegel laufen immer direkt übers Netz
});
