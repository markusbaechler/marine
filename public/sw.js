// Service Worker für marine.mb73.ch (Offline App-Shell v36 + Offline-Paket + Seekarten-Kachel-Cache)
const SHELL = 'marine-shell-v40';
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