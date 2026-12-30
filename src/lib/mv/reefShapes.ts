// v53 · Riffform aus dem Allen Coral Atlas (geomorphische Zonen, CC BY 4.0), vorberechnet pro Tauchplatz
// in public/data/mv/reef-shapes.json (Meter ost/nord relativ zum Original-Pin, Delta-kodiert).
// Dazu optional ein Anzeige-Pin auf der Riffkante für ungefähre Lagen im offenen Wasser (Original bleibt in den Daten).
import { decodeRing, type ObstaclePoly, type ObstacleSet } from './flowObstacles'

export interface ReefShapes {
  siteId: string
  reefs: ObstaclePoly[]
  /** Anzeige-Pin [lat, lon] und Abstand in m, falls verschoben */
  snap: { lat: number; lon: number; distM: number } | null
  /** Vom Riff umschlossene Lagunen (ruhige Zonen), Meter relativ zum Original-Pin */
  lagoons: [number, number][][]
}

interface RawReefFile {
  v: number
  sites: Record<string, number[][][]>
  snap?: Record<string, [number, number, number]>
  lagoon?: Record<string, number[][]>
}

export function reefShapesFromFile(raw: unknown, siteId: string): ReefShapes | null {
  const f = raw as RawReefFile | null
  if (!f || typeof f !== 'object' || !f.sites) return null
  const reefs: ObstaclePoly[] = []
  for (const rings of f.sites[siteId] ?? []) {
    const decoded = rings.map(decodeRing).filter((r) => r.length >= 3)
    if (decoded.length) reefs.push({ rings: decoded, kind: 'reef', role: 'soft' })
  }
  const s = f.snap?.[siteId]
  const snap = s && Number.isFinite(s[0]) && Number.isFinite(s[1]) ? { lat: s[0], lon: s[1], distM: s[2] } : null
  const lagoons = (f.lagoon?.[siteId] ?? []).map(decodeRing).filter((r) => r.length >= 3)
  return { siteId, reefs, snap, lagoons }
}

let reefPromise: Promise<unknown> | null = null

/** Lädt die Riffdatei einmalig (lazy). Offline liefert sie der Service Worker aus dem Precache. */
export function loadReefShapes(siteId: string, base = import.meta.env?.BASE_URL ?? '/'): Promise<ReefShapes | null> {
  if (!reefPromise) {
    reefPromise = fetch(base + 'data/mv/reef-shapes.json')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => {
        reefPromise = null
        return null
      })
  }
  return reefPromise.then((raw) => (raw ? reefShapesFromFile(raw, siteId) : null))
}

/** Hindernisse für die Simulation: Land aus OSM (hart) plus Riffkörper aus dem Allen Coral Atlas. */
export function combineObstacles(siteId: string, osm: ObstacleSet | null, reefs: ReefShapes | null): ObstacleSet {
  const land = (osm?.polys ?? []).filter((p) => p.kind === 'land')
  const polys = [...land, ...(reefs?.reefs ?? [])]
  return {
    siteId,
    polys,
    hasReef: (reefs?.reefs.length ?? 0) > 0,
    hasLand: land.length > 0,
    siteInReef: false,
    siteOnLand: false,
  }
}

/** Verschiebt Hindernisse, die relativ zum Original-Pin gespeichert sind, auf einen verschobenen Anzeige-Pin. */
export function shiftObstacles(set: ObstacleSet, dxM: number, dyM: number): ObstacleSet {
  if (dxM === 0 && dyM === 0) return set
  return {
    ...set,
    polys: set.polys.map((p) => ({ ...p, rings: p.rings.map((r) => r.map(([x, y]) => [x - dxM, y - dyM] as [number, number])) })),
  }
}

export function metresBetween(lat0: number, lon0: number, lat1: number, lon1: number): { dx: number; dy: number } {
  return { dx: (lon1 - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), dy: (lat1 - lat0) * 110540 }
}
