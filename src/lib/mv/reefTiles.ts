// v54 · Regionale Riff- und Landkacheln für die Strömung über das ganze sichtbare Bild.
// public/data/mv/reef-tiles/<x>_<y>.json, Kachel 0.1 Grad, Rand 0.06 Grad.
// Riffe: Allen Coral Atlas (CC BY 4.0). Land: OpenStreetMap (ODbL). Lazy geladen, nicht im Precache.
import type { ObstaclePoly, ObstacleSet } from './flowObstacles'

export interface ReefTileIndex {
  tile: number
  margin: number
  tiles: Set<string>
}

export interface ReefTileData {
  reefs: { rings: [number, number][][] }[]
  land: { rings: [number, number][][] }[]
  lagoons: [number, number][][]
}

export interface GeoBounds {
  west: number
  south: number
  east: number
  north: number
}

function decodeGeoRing(flat: number[]): [number, number][] {
  const out: [number, number][] = []
  let x = 0
  let y = 0
  for (let i = 0; i + 1 < flat.length; i += 2) {
    x += flat[i]
    y += flat[i + 1]
    out.push([x / 1e5, y / 1e5])
  }
  return out
}

export function tileKey(x: number, y: number): string {
  return x + '_' + y
}

/** Kachelschlüssel, die einen geografischen Ausschnitt schneiden und vorhanden sind. */
export function tilesForBounds(index: ReefTileIndex, b: GeoBounds): string[] {
  const t = index.tile
  const x0 = Math.floor(b.west / t)
  const x1 = Math.floor(b.east / t)
  const y0 = Math.floor(b.south / t)
  const y1 = Math.floor(b.north / t)
  const out: string[] = []
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const k = tileKey(x, y)
    if (index.tiles.has(k)) out.push(k)
  }
  return out
}

export function parseTileIndex(raw: unknown): ReefTileIndex | null {
  const r = raw as { tile?: number; margin?: number; tiles?: string[] } | null
  if (!r || !Array.isArray(r.tiles) || typeof r.tile !== 'number') return null
  return { tile: r.tile, margin: r.margin ?? 0, tiles: new Set(r.tiles) }
}

export function parseTile(raw: unknown): ReefTileData {
  const r = raw as { r?: number[][][]; l?: number[][][]; h?: number[][] } | null
  const polys = (arr?: number[][][]) =>
    (arr ?? []).map((rings) => ({ rings: rings.map(decodeGeoRing).filter((g) => g.length >= 3) })).filter((p) => p.rings.length > 0)
  return {
    reefs: polys(r?.r),
    land: polys(r?.l),
    lagoons: (r?.h ?? []).map(decodeGeoRing).filter((g) => g.length >= 3),
  }
}

const M_PER_DEG_LAT = 110540

export function metresPerDegLon(lat: number): number {
  return 111320 * Math.cos((lat * Math.PI) / 180)
}

/**
 * Hindernisse aus geladenen Kacheln, in Metern relativ zu einem Ursprung (Anzeige-Pin).
 * Polygone, die den Ausschnitt nicht berühren, fallen weg. Doppelte Polygone aus Nachbarkacheln
 * (Überlappung durch den Kachelrand) werden über einen gerundeten Schwerpunkt erkannt.
 */
export function obstaclesFromTiles(
  siteId: string,
  tiles: ReefTileData[],
  originLat: number,
  originLon: number,
  bounds: GeoBounds
): { set: ObstacleSet; lagoons: [number, number][][] } {
  const kx = metresPerDegLon(originLat)
  const toM = ([lon, lat]: [number, number]): [number, number] => [(lon - originLon) * kx, (lat - originLat) * M_PER_DEG_LAT]
  const seen = new Set<string>()
  const polys: ObstaclePoly[] = []
  const lagoons: [number, number][][] = []
  const pad = 0.002
  const touches = (ring: [number, number][]) => {
    let w = Infinity
    let e = -Infinity
    let s = Infinity
    let n = -Infinity
    for (const [lon, lat] of ring) {
      if (lon < w) w = lon
      if (lon > e) e = lon
      if (lat < s) s = lat
      if (lat > n) n = lat
    }
    return e >= bounds.west - pad && w <= bounds.east + pad && n >= bounds.south - pad && s <= bounds.north + pad
  }
  const keyOf = (ring: [number, number][]) => {
    let sx = 0
    let sy = 0
    for (const [lon, lat] of ring) {
      sx += lon
      sy += lat
    }
    return ring.length + ':' + (sx / ring.length).toFixed(5) + ':' + (sy / ring.length).toFixed(5)
  }
  for (const t of tiles) {
    for (const [kind, list] of [['land', t.land], ['reef', t.reefs]] as const) {
      for (const p of list) {
        if (!touches(p.rings[0])) continue
        const k = kind + keyOf(p.rings[0])
        if (seen.has(k)) continue
        seen.add(k)
        polys.push({ rings: p.rings.map((r) => r.map(toM)), kind, role: 'soft' })
      }
    }
    for (const h of t.lagoons) {
      if (!touches(h)) continue
      const k = 'lag' + keyOf(h)
      if (seen.has(k)) continue
      seen.add(k)
      lagoons.push(h.map(toM))
    }
  }
  return {
    set: {
      siteId,
      polys,
      hasReef: polys.some((p) => p.kind === 'reef'),
      hasLand: polys.some((p) => p.kind === 'land'),
      siteInReef: false,
      siteOnLand: false,
    },
    lagoons,
  }
}

let indexPromise: Promise<ReefTileIndex | null> | null = null
const tileCache = new Map<string, Promise<ReefTileData | null>>()

function base(): string {
  return import.meta.env?.BASE_URL ?? '/'
}

export function loadReefTileIndex(): Promise<ReefTileIndex | null> {
  if (!indexPromise) {
    indexPromise = fetch(base() + 'data/mv/reef-tiles/index.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => parseTileIndex(j))
      .catch(() => {
        indexPromise = null
        return null
      })
  }
  return indexPromise
}

export function loadReefTile(key: string): Promise<ReefTileData | null> {
  let p = tileCache.get(key)
  if (!p) {
    p = fetch(base() + 'data/mv/reef-tiles/' + key + '.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j ? parseTile(j) : null))
      .catch(() => {
        tileCache.delete(key)
        return null
      })
    tileCache.set(key, p)
  }
  return p
}

/** Lädt alle vorhandenen Kacheln für den Ausschnitt. null, wenn der Index fehlt (dann Rückfall auf die Platzdaten). */
export async function loadReefTilesForBounds(b: GeoBounds): Promise<ReefTileData[] | null> {
  const index = await loadReefTileIndex()
  if (!index) return null
  const keys = tilesForBounds(index, b)
  const loaded = await Promise.all(keys.map(loadReefTile))
  return loaded.filter((t): t is ReefTileData => t !== null)
}
