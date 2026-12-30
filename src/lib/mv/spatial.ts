// Räumliche Prüfung gegen amtliche ERA-Schutzgebietspolygone.
// Trennt Schutzgebietsgrenze/-referenzpunkt, Riffposition und Taucheinstieg.

export type LatLon = [number, number]

export interface EraArea {
  siteId: string
  slug: string
  eraId: number
  title: string
  status: string
  areaHa: string
  referencePoint: { lat: number; lon: number }
  boundary: LatLon[][]
  portalZones: { name: string; paths: LatLon[][] }[]
  sourceUrl: string
  proposedCoreArea?: { name: string; status: string; sourceUrl: string; vertices: LatLon[] }
}

const R = 6371008.8
const rad = (d: number) => (d * Math.PI) / 180

export function haversineM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)))
}

/** Punkt-in-Polygon (Ray casting) auf [lat, lon]. Randpunkte können je nach Lage innen oder aussen ergeben; dafür boundaryDistanceM prüfen. */
export function pointInRing(p: LatLon, ring: LatLon[]): boolean {
  const [y, x] = p
  let c = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i]
    const [yj, xj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

export function pointInArea(p: LatLon, rings: LatLon[][]): boolean {
  return rings.some((ring) => pointInRing(p, ring))
}

function segmentDistanceM(p: LatLon, a: LatLon, b: LatLon): number {
  const lat0 = p[0]
  const k = Math.cos(rad(lat0))
  const px = rad(p[1]) * R * k
  const py = rad(p[0]) * R
  const ax = rad(a[1]) * R * k
  const ay = rad(a[0]) * R
  const bx = rad(b[1]) * R * k
  const by = rad(b[0]) * R
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

export function boundaryDistanceM(p: LatLon, rings: LatLon[][]): number {
  let best = Infinity
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      best = Math.min(best, segmentDistanceM(p, ring[i], ring[(i + 1) % ring.length]))
    }
  }
  return best
}

export interface SpatialRelation {
  inside: boolean
  boundaryDistanceM: number
}

export function relate(p: LatLon, rings: LatLon[][]): SpatialRelation {
  const boundaryDistanceM_ = boundaryDistanceM(p, rings)
  return { inside: pointInArea(p, rings) || boundaryDistanceM_ < 0.5, boundaryDistanceM: Math.round(boundaryDistanceM_) }
}
