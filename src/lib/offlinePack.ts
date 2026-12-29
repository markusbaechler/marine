// 1-Tipp Offline-Paket: Kacheln (Basemap + OpenSeaMap) in Cache Storage + Briefing-Snapshot in localStorage
import type { LatLon } from './geo'
import type { Waypoint } from './gpx'

export const OFFLINE_TILE_CACHE = 'marine-offline-tiles-v1'
const META_PREFIX = 'marine:offline-meta-v1:'

export interface TileCoord {
  z: number
  x: number
  y: number
}

export interface GeoBbox {
  minLat: number
  maxLat: number
  minLon: number
  maxLon: number
}

export interface OfflinePackMeta {
  id: 'lago' | 'sea'
  label: string
  tileCount: number
  savedAt: number
}

export const LAGO_OFFLINE_BBOX: GeoBbox = {
  minLat: 45.88,
  maxLat: 46.2,
  minLon: 8.48,
  maxLon: 8.88,
}

export function lonToTileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z)
}

export function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z)
}

/** Berechnet Kachelkoordinaten fuer eine Bounding Box ueber Zoomstufen, gedeckelt auf maxTiles */
export function tilesForBbox(bbox: GeoBbox, minZoom: number, maxZoom: number, maxTiles = 120): TileCoord[] {
  const out: TileCoord[] = []
  for (let z = minZoom; z <= maxZoom; z++) {
    const x0 = Math.max(0, lonToTileX(bbox.minLon, z))
    const x1 = Math.min(2 ** z - 1, lonToTileX(bbox.maxLon, z))
    const y0 = Math.max(0, latToTileY(bbox.maxLat, z))
    const y1 = Math.min(2 ** z - 1, latToTileY(bbox.minLat, z))
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        out.push({ z, x, y })
        if (out.length >= maxTiles) return out
      }
    }
  }
  return out
}

/** Berechnet die Bounding Box fuer eine aktive Route oder den aktuellen Kartenausschnitt */
export function bboxForRouteOrView(waypoints: Waypoint[], center: LatLon): GeoBbox {
  if (waypoints.length >= 2) {
    const lats = waypoints.map((w) => w.lat)
    const lons = waypoints.map((w) => w.lon)
    const pad = 0.08
    return {
      minLat: Math.max(-80, Math.min(...lats) - pad),
      maxLat: Math.min(80, Math.max(...lats) + pad),
      minLon: Math.max(-179, Math.min(...lons) - pad),
      maxLon: Math.min(179, Math.max(...lons) + pad),
    }
  }
  const span = 0.18
  return {
    minLat: Math.max(-80, center.lat - span),
    maxLat: Math.min(80, center.lat + span),
    minLon: Math.max(-179, center.lon - span),
    maxLon: Math.min(179, center.lon + span),
  }
}

export function tileUrlsForCoords(tiles: TileCoord[], options?: { allowOsmStandard?: boolean }): string[] {
  const allowOsm = options?.allowOsmStandard ?? true
  const urls: string[] = []
  for (const t of tiles) {
    if (allowOsm) urls.push(`https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`)
    urls.push(`https://tiles.openseamap.org/seamark/${t.z}/${t.x}/${t.y}.png`)
  }
  return urls
}

export function getOfflinePackMeta(id: 'lago' | 'sea'): OfflinePackMeta | null {
  try {
    const raw = localStorage.getItem(META_PREFIX + id)
    return raw ? (JSON.parse(raw) as OfflinePackMeta) : null
  } catch {
    return null
  }
}

export function saveOfflinePackMeta(meta: OfflinePackMeta): void {
  try {
    localStorage.setItem(META_PREFIX + meta.id, JSON.stringify(meta))
  } catch {}
}

export async function downloadOfflinePack(input: {
  id: 'lago' | 'sea'
  label: string
  bbox: GeoBbox
  minZoom?: number
  maxZoom?: number
  maxTilePairs?: number
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}): Promise<OfflinePackMeta> {
  const { id, label, bbox, minZoom = 10, maxZoom = 12, maxTilePairs = 60, onProgress, signal } = input
  const coords = tilesForBbox(bbox, minZoom, maxZoom, maxTilePairs)
  const urls = tileUrlsForCoords(coords)
  const total = urls.length
  let done = 0
  let stored = 0

  if (typeof caches !== 'undefined') {
    const cache = await caches.open(OFFLINE_TILE_CACHE)
    const concurrency = 6
    let cursor = 0

    const worker = async () => {
      while (cursor < urls.length) {
        if (signal?.aborted) return
        const idx = cursor++
        const url = urls[idx]
        try {
          const hit = await cache.match(url)
          if (hit) {
            stored++
          } else {
            const res = await fetch(url, { mode: 'cors', signal }).catch(() =>
              fetch(url, { mode: 'no-cors', signal })
            )
            if (res && (res.ok || res.type === 'opaque')) {
              await cache.put(url, res)
              stored++
            }
          }
        } catch {
          // Einzelne fehlgeschlagene Kachel ueberspringen
        } finally {
          done++
          onProgress?.(done, total)
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker))
  }

  const meta: OfflinePackMeta = {
    id,
    label,
    tileCount: stored,
    savedAt: Date.now(),
  }
  saveOfflinePackMeta(meta)
  return meta
}

export async function clearOfflinePack(): Promise<void> {
  if (typeof caches !== 'undefined') {
    await caches.delete(OFFLINE_TILE_CACHE)
  }
  try {
    localStorage.removeItem(META_PREFIX + 'lago')
    localStorage.removeItem(META_PREFIX + 'sea')
  } catch {}
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_TILES' })
  } catch {}
}
