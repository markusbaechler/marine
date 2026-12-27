// Globale Landmaske (Natural Earth 50m + MapLibre Vektor-Landpolygone) gegen Stroemungen ueber Land

export interface WorldLandRing {
  /** Bounding Box [minLon, minLat, maxLon, maxLat] fuer O(1)-Vorpruefung */
  b: [number, number, number, number]
  /** Flaches Koordinaten-Array [lon0, lat0, lon1, lat1, ...] */
  p: number[]
}

let cachedRings: WorldLandRing[] = []
let loadPromise: Promise<WorldLandRing[]> | null = null

export function getWorldLandRings(): WorldLandRing[] {
  return cachedRings
}

export function setWorldLandRings(rings: WorldLandRing[]): void {
  cachedRings = rings
}

export function loadWorldLandRings(): Promise<WorldLandRing[]> {
  if (cachedRings.length > 0) return Promise.resolve(cachedRings)
  if (loadPromise) return loadPromise
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
  const url = base.replace(/\/+$/, '') + '/data/world-land-50m.json'
  loadPromise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error('world-land ' + res.status)
      return res.json() as Promise<WorldLandRing[]>
    })
    .then((rings) => {
      if (Array.isArray(rings)) cachedRings = rings
      return cachedRings
    })
    .catch(() => {
      loadPromise = null
      return cachedRings
    })
  return loadPromise
}

/** Wandelt MapLibre queryRenderedFeatures-Landpolygone (Polygon / MultiPolygon) in schnelle BBox-Ringe um */
export function extractLandRingsFromFeatures(
  features: Array<{ geometry?: { type?: string; coordinates?: unknown } | null }>
): WorldLandRing[] {
  const out: WorldLandRing[] = []
  const pushRing = (coords: unknown) => {
    if (!Array.isArray(coords) || coords.length < 3) return
    let minLon = Infinity
    let minLat = Infinity
    let maxLon = -Infinity
    let maxLat = -Infinity
    const p: number[] = []
    for (let i = 0; i < coords.length; i++) {
      const pt = coords[i] as [number, number]
      if (!Array.isArray(pt) || pt.length < 2) continue
      const lon = pt[0]
      const lat = pt[1]
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue
      if (lon < minLon) minLon = lon
      if (lon > maxLon) maxLon = lon
      if (lat < minLat) minLat = lat
      if (lat > maxLat) maxLat = lat
      p.push(lon, lat)
    }
    if (p.length >= 6) out.push({ b: [minLon, minLat, maxLon, maxLat], p })
  }
  for (let i = 0; i < features.length; i++) {
    const geom = features[i]?.geometry
    if (!geom || !geom.coordinates) continue
    if (geom.type === 'Polygon') {
      const rings = geom.coordinates as unknown[]
      if (rings.length > 0) pushRing(rings[0])
    } else if (geom.type === 'MultiPolygon') {
      const polys = geom.coordinates as unknown[][]
      for (let j = 0; j < polys.length; j++) {
        if (Array.isArray(polys[j]) && polys[j].length > 0) pushRing(polys[j][0])
      }
    }
  }
  return out
}

function pointInFlatRing(lon: number, lat: number, p: number[]): boolean {
  let inside = false
  const n = p.length >> 1
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2]
    const yi = p[i * 2 + 1]
    const xj = p[j * 2]
    const yj = p[j * 2 + 1]
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function pointInPairRing(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Prueft O(1)-BBox-gefiltert, ob (lat, lon) auf Land liegt (Vektor-Landlayer + globale Kontinente + lokale Inselpolygone) */
export function isPointOnLand(
  lat: number,
  lon: number,
  extraPolys: [number, number][][] = [],
  rings: WorldLandRing[] = cachedRings,
  vectorRings: WorldLandRing[] = []
): boolean {
  let nLon = lon
  while (nLon > 180) nLon -= 360
  while (nLon < -180) nLon += 360

  for (let i = 0; i < vectorRings.length; i++) {
    const r = vectorRings[i]
    const b = r.b
    if (nLon < b[0] || nLon > b[2] || lat < b[1] || lat > b[3]) continue
    if (pointInFlatRing(nLon, lat, r.p)) return true
  }
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i]
    const b = r.b
    if (nLon < b[0] || nLon > b[2] || lat < b[1] || lat > b[3]) continue
    if (pointInFlatRing(nLon, lat, r.p)) return true
  }
  for (let i = 0; i < extraPolys.length; i++) {
    const ring = extraPolys[i]
    if (ring.length >= 3 && pointInPairRing(nLon, lat, ring)) return true
  }
  return false
}

/** Filtert globale Land-Ringe auf den sichtbaren Karten-Ausschnitt fuer schnelles Canvas destination-out */
export function getVisibleWorldLandRings(
  bounds: { south: number; west: number; north: number; east: number },
  rings: WorldLandRing[] = cachedRings
): WorldLandRing[] {
  const out: WorldLandRing[] = []
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i]
    const b = r.b
    if (b[2] < bounds.west || b[0] > bounds.east || b[3] < bounds.south || b[1] > bounds.north) continue
    out.push(r)
  }
  return out
}
