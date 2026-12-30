// v50b · Strömung um kartierte Inseln und Riffe umgelenkt (Simulation, keine Messung).
// Hindernisse: OSM natural=coastline/place=island/natural=beach (Land) und natural=reef (Riff), vorberechnet
// pro Malediven-Tauchplatz in public/data/mv/flow-obstacles.json (Meter ost/nord vom Platz, Delta-kodiert).
// Verfahren: Potentialströmung (Laplace für das Geschwindigkeitspotential, undurchlässige Ränder) auf einem
// Grobraster. Das teilt die Strömung vor Hindernissen und beschleunigt sie an Kanten. Weil die Potentialströmung
// vor und hinter einem Hindernis symmetrisch ist, wird der Nachlauf dahinter zusätzlich abgeschwächt
// (Sichtlinie gegen die Anströmung trifft ein Hindernis). Das ist eine Simulation, keine Messung.

export interface ObstaclePoly {
  /** Ringe in Metern [ost, nord] relativ zum Platz; erster Ring aussen, weitere Löcher */
  rings: [number, number][][]
  kind: 'land' | 'reef'
}

export interface ObstacleSet {
  siteId: string
  polys: ObstaclePoly[]
  hasReef: boolean
  hasLand: boolean
  /** Platz selbst liegt in einem Riffpolygon (OSM-Riffflächen umfassen oft Lagune und Flachriff). */
  siteInReef: boolean
  siteOnLand: boolean
}

interface RawFile {
  v: number
  sites: Record<string, { l?: number[][][]; r?: number[][][] }>
}

export function decodeRing(flat: number[]): [number, number][] {
  const pts: [number, number][] = []
  let x = 0
  let y = 0
  for (let i = 0; i + 1 < flat.length; i += 2) {
    x += flat[i]
    y += flat[i + 1]
    pts.push([x, y])
  }
  return pts
}

export function pointInRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function pointInPoly(x: number, y: number, poly: ObstaclePoly): boolean {
  if (!poly.rings.length || !pointInRing(x, y, poly.rings[0])) return false
  for (let k = 1; k < poly.rings.length; k++) if (pointInRing(x, y, poly.rings[k])) return false
  return true
}

export function obstacleAt(set: ObstacleSet | null, x: number, y: number): 'land' | 'reef' | null {
  if (!set) return null
  let hit: 'land' | 'reef' | null = null
  for (const p of set.polys) {
    if (pointInPoly(x, y, p)) {
      if (p.kind === 'land') return 'land'
      hit = 'reef'
    }
  }
  return hit
}

export function obstaclesFromFile(raw: unknown, siteId: string): ObstacleSet | null {
  const f = raw as RawFile | null
  if (!f || typeof f !== 'object' || !f.sites) return null
  const e = f.sites[siteId]
  const polys: ObstaclePoly[] = []
  for (const [key, kind] of [
    ['l', 'land'],
    ['r', 'reef'],
  ] as const) {
    for (const rings of e?.[key] ?? []) {
      const decoded = rings.map(decodeRing).filter((r) => r.length >= 3)
      if (decoded.length) polys.push({ rings: decoded, kind })
    }
  }
  const set: ObstacleSet = {
    siteId,
    polys,
    hasReef: polys.some((p) => p.kind === 'reef'),
    hasLand: polys.some((p) => p.kind === 'land'),
    siteInReef: false,
    siteOnLand: false,
  }
  const at = obstacleAt(set, 0, 0)
  set.siteInReef = at === 'reef'
  set.siteOnLand = at === 'land'
  return set
}

let filePromise: Promise<unknown> | null = null

/** Lädt die Hindernisdatei einmalig (lazy). Offline liefert sie der Service Worker aus dem Precache. */
export function loadObstacles(siteId: string, base = import.meta.env?.BASE_URL ?? '/'): Promise<ObstacleSet | null> {
  if (!filePromise) {
    filePromise = fetch(`${base}data/mv/flow-obstacles.json`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => {
        filePromise = null
        return null
      })
  }
  return filePromise.then((raw) => (raw ? obstaclesFromFile(raw, siteId) : null))
}

export interface FlowGridField {
  nx: number
  ny: number
  cell: number
  /** Mittelpunkt von Zelle (0,0) in Metern */
  x0: number
  y0: number
  /** 0 Wasser, 1 Land, 2 Riff */
  mask: Uint8Array
  u: Float32Array
  v: Float32Array
  /** Anströmrichtung (Einheitsvektor) */
  dirX: number
  dirY: number
  hasObstacles: boolean
}

export interface GridOptions {
  halfM?: number
  cell?: number
  iterations?: number
}

function rasterize(set: ObstacleSet | null, nx: number, ny: number, cell: number, x0: number, y0: number): Uint8Array {
  const mask = new Uint8Array(nx * ny)
  if (!set) return mask
  for (const p of set.polys) {
    let minY = Infinity
    let maxY = -Infinity
    for (const r of p.rings) for (const [, y] of r) {
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    const j0 = Math.max(0, Math.floor((minY - y0) / cell))
    const j1 = Math.min(ny - 1, Math.ceil((maxY - y0) / cell))
    for (let j = j0; j <= j1; j++) {
      const y = y0 + j * cell
      const xs: number[] = []
      for (const ring of p.rings) {
        for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
          const [xi, yi] = ring[i]
          const [xk, yk] = ring[k]
          if (yi > y !== yk > y) xs.push(((xk - xi) * (y - yi)) / (yk - yi) + xi)
        }
      }
      xs.sort((a, b) => a - b)
      for (let s = 0; s + 1 < xs.length; s += 2) {
        const i0 = Math.max(0, Math.ceil((xs[s] - x0) / cell - 1e-9))
        const i1 = Math.min(nx - 1, Math.floor((xs[s + 1] - x0) / cell + 1e-9))
        for (let i = i0; i <= i1; i++) {
          const idx = j * nx + i
          if (p.kind === 'land') mask[idx] = 1
          else if (mask[idx] === 0) mask[idx] = 2
        }
      }
    }
    // Sehr schmale Hindernisse: Zellen, deren Mitte im Polygon liegt, sind oben erfasst; zusätzlich Kanten
    // mit Punkten markieren, damit kleine Inseln nicht durch das Raster fallen.
    for (const ring of p.rings) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]
        const [bx, by] = ring[(i + 1) % ring.length]
        const len = Math.hypot(bx - ax, by - ay)
        const steps = Math.max(1, Math.ceil(len / (cell * 0.5)))
        for (let s = 0; s <= steps; s++) {
          const x = ax + ((bx - ax) * s) / steps
          const y = ay + ((by - ay) * s) / steps
          const i2 = Math.round((x - x0) / cell)
          const j2 = Math.round((y - y0) / cell)
          if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue
          const idx = j2 * nx + i2
          // Nur markieren, wenn die Zellmitte nah an der Kante liegt und das Polygon die Zelle wirklich belegt.
          if (Math.hypot(x0 + i2 * cell - x, y0 + j2 * cell - y) <= cell * 0.5 && pointInPoly(x0 + i2 * cell, y0 + j2 * cell, p)) {
            if (p.kind === 'land') mask[idx] = 1
            else if (mask[idx] === 0) mask[idx] = 2
          }
        }
      }
    }
  }
  return mask
}

/**
 * Berechnet das umgelenkte Strömungsfeld für eine Anströmung (ux, uy beliebig skaliert; nur die Richtung zählt,
 * das Ergebnis ist auf die Anströmgeschwindigkeit 1 normiert).
 */
export function computeDeflectedField(set: ObstacleSet | null, ux: number, uy: number, opts: GridOptions = {}): FlowGridField {
  const halfM = opts.halfM ?? 2400
  const cell = opts.cell ?? 30
  const iterations = opts.iterations ?? 260
  const n = Math.round((2 * halfM) / cell) + 1
  const nx = n
  const ny = n
  const x0 = -halfM
  const y0 = -halfM
  const mask = rasterize(set, nx, ny, cell, x0, y0)
  const speed = Math.hypot(ux, uy)
  const dirX = speed > 1e-9 ? ux / speed : 1
  const dirY = speed > 1e-9 ? uy / speed : 0
  const N = nx * ny
  const u = new Float32Array(N)
  const v = new Float32Array(N)
  let hasObstacles = false
  for (let k = 0; k < N; k++) if (mask[k]) hasObstacles = true

  if (!hasObstacles) {
    u.fill(dirX)
    v.fill(dirY)
    return { nx, ny, cell, x0, y0, mask, u, v, dirX, dirY, hasObstacles }
  }

  // Potential phi, Fernfeld phi = dir · x
  let phi: Float64Array = new Float64Array(N)
  let next: Float64Array = new Float64Array(N)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) phi[j * nx + i] = dirX * (x0 + i * cell) + dirY * (y0 + j * cell)
  next.set(phi)
  const solid = (i: number, j: number) => i < 0 || j < 0 || i >= nx || j >= ny ? false : mask[j * nx + i] !== 0
  for (let it = 0; it < iterations; it++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i
        if (mask[k]) continue
        let sum = 0
        // undurchlässiger Rand: Nachbar im Hindernis wird durch den eigenen Wert ersetzt (Nullgradient)
        sum += solid(i - 1, j) ? phi[k] : phi[k - 1]
        sum += solid(i + 1, j) ? phi[k] : phi[k + 1]
        sum += solid(i, j - 1) ? phi[k] : phi[k - nx]
        sum += solid(i, j + 1) ? phi[k] : phi[k + nx]
        next[k] = sum / 4
      }
    }
    const t = phi
    phi = next
    next = t
  }

  const val = (i: number, j: number, k: number) => (mask[j * nx + i] ? phi[k] : phi[j * nx + i])
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i
      if (mask[k]) continue
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) {
        u[k] = dirX
        v[k] = dirY
        continue
      }
      const left = solid(i - 1, j)
      const right = solid(i + 1, j)
      const down = solid(i, j - 1)
      const up = solid(i, j + 1)
      let gx: number
      let gy: number
      if (left && right) gx = 0
      else if (left) gx = (val(i + 1, j, k) - phi[k]) / cell
      else if (right) gx = (phi[k] - val(i - 1, j, k)) / cell
      else gx = (phi[k + 1] - phi[k - 1]) / (2 * cell)
      if (down && up) gy = 0
      else if (down) gy = (val(i, j + 1, k) - phi[k]) / cell
      else if (up) gy = (phi[k] - val(i, j - 1, k)) / cell
      else gy = (phi[k + nx] - phi[k - nx]) / (2 * cell)
      u[k] = gx
      v[k] = gy
    }
  }

  // Nachlauf: Sichtlinie gegen die Anströmung trifft ein Hindernis innerhalb von L.
  const L = 450
  const stepLen = cell * 0.5
  for (let j = 1; j < ny - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i
      if (mask[k]) continue
      const sp = Math.hypot(u[k], v[k])
      if (sp < 1e-6) continue
      let hitDist = -1
      for (let d = stepLen; d <= L; d += stepLen) {
        const x = x0 + i * cell - dirX * d
        const y = y0 + j * cell - dirY * d
        const ii = Math.round((x - x0) / cell)
        const jj = Math.round((y - y0) / cell)
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) break
        if (mask[jj * nx + ii]) {
          hitDist = d
          break
        }
      }
      if (hitDist < 0) continue
      // direkt hinter dem Hindernis am schwächsten (Faktor 0.3), nach L wieder frei
      const t = hitDist / L
      const factor = 0.3 + 0.7 * t * t
      u[k] *= factor
      v[k] *= factor
    }
  }

  // Begrenzen, damit Ecken keine unrealistischen Spitzen erzeugen.
  for (let k = 0; k < N; k++) {
    const sp = Math.hypot(u[k], v[k])
    if (sp > 2.2) {
      u[k] *= 2.2 / sp
      v[k] *= 2.2 / sp
    }
  }
  return { nx, ny, cell, x0, y0, mask, u, v, dirX, dirY, hasObstacles }
}

export function cellIndexAt(f: FlowGridField, x: number, y: number): number {
  const i = Math.round((x - f.x0) / f.cell)
  const j = Math.round((y - f.y0) / f.cell)
  if (i < 0 || j < 0 || i >= f.nx || j >= f.ny) return -1
  return j * f.nx + i
}

export function maskAt(f: FlowGridField, x: number, y: number): number {
  const k = cellIndexAt(f, x, y)
  return k < 0 ? 0 : f.mask[k]
}

/** Bilinear interpolierte, normierte Geschwindigkeit; im Hindernis null. */
export function sampleField(f: FlowGridField, x: number, y: number): { u: number; v: number } {
  const fx = (x - f.x0) / f.cell
  const fy = (y - f.y0) / f.cell
  const i = Math.floor(fx)
  const j = Math.floor(fy)
  if (i < 0 || j < 0 || i >= f.nx - 1 || j >= f.ny - 1) return { u: f.dirX, v: f.dirY }
  const tx = fx - i
  const ty = fy - j
  let su = 0
  let sv = 0
  let w = 0
  for (const [di, dj, ww] of [
    [0, 0, (1 - tx) * (1 - ty)],
    [1, 0, tx * (1 - ty)],
    [0, 1, (1 - tx) * ty],
    [1, 1, tx * ty],
  ]) {
    const k = (j + dj) * f.nx + (i + di)
    if (f.mask[k]) continue
    su += f.u[k] * ww
    sv += f.v[k] * ww
    w += ww
  }
  if (w < 1e-6) return { u: 0, v: 0 }
  return { u: su / w, v: sv / w }
}
