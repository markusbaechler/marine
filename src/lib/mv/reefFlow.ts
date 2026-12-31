// v53 · Strömungsbild um Riffe und Inseln als Stromlinien (Simulation, keine Messung).
// Verfahren: Stromfunktion psi auf einem Raster (Standard 128 x 128) über die Nahaufnahme.
// Laplace-Gleichung, Fernfeld psi = dx*y - dy*x (gleichförmige Anströmung), jedes Hindernis (Land und
// Riffkörper) ist undurchlässig und trägt einen konstanten psi-Wert. Daraus u = dpsi/dy, v = -dpsi/dx.
// Stromlinien sind Linien gleichen psi; sie teilen sich am Staupunkt vor dem Hindernis, laufen beidseitig
// herum und werden an den Kanten schneller. Weil die Potentialströmung vor und hinter einem Hindernis
// symmetrisch ist, wird der Nachlauf (Lee) zusätzlich abgeschwächt: dort langsam und dünn besetzt.
import { pointInPoly, pointInRing, type ObstacleSet } from './flowObstacles'

export interface ReefFlowField {
  n: number
  halfM: number
  cell: number
  /** 0 Wasser, 1 Land, 2 Riff */
  mask: Uint8Array
  u: Float32Array
  v: Float32Array
  psi: Float32Array
  dirX: number
  dirY: number
  hasReef: boolean
  hasLand: boolean
  /** Riffkörper innerhalb von nearM um den (Anzeige-)Pin */
  reefNearSite: boolean
  /** v54: kartiertes Riff irgendwo im Rechengebiet (sichtbarer Ausschnitt) */
  reefInDomain: boolean
  /** v54: Mittelpunkt des Rechengebiets in Metern relativ zum Anzeige-Pin */
  originX: number
  originY: number
  /** Staupunkte (Aufteilung) in Metern, stärkster zuerst */
  splits: { x: number; y: number }[]
  /** Lee-Zonen: Mittelpunkt hinter dem Hindernis */
  lees: { x: number; y: number }[]
  /** Luv-Seite des Haupthindernisses */
  exposed: { x: number; y: number } | null
}

export interface Streamline {
  pts: { x: number; y: number; s: number; speed: number }[]
  length: number
  meanSpeed: number
}

function rasterize(set: ObstacleSet | null, n: number, halfM: number): Uint8Array {
  const mask = new Uint8Array(n * n)
  if (!set) return mask
  const cell = (2 * halfM) / (n - 1)
  // Land zuletzt, damit Land Riff überschreibt.
  const order = [...set.polys.filter((p) => p.kind === 'reef'), ...set.polys.filter((p) => p.kind === 'land')]
  for (const p of order) {
    const mark = p.kind === 'land' ? 1 : 2
    let marked = 0
    let minY = Infinity
    let maxY = -Infinity
    for (const r of p.rings) for (const [, y] of r) {
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    const j0 = Math.max(0, Math.floor((minY + halfM) / cell) - 1)
    const j1 = Math.min(n - 1, Math.ceil((maxY + halfM) / cell) + 1)
    for (let j = j0; j <= j1; j++) {
      const y = -halfM + j * cell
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
        const i0 = Math.max(0, Math.ceil((xs[s] + halfM) / cell - 1e-9))
        const i1 = Math.min(n - 1, Math.floor((xs[s + 1] + halfM) / cell + 1e-9))
        for (let i = i0; i <= i1; i++) {
          mask[j * n + i] = mark
          marked++
        }
      }
    }
    // Schmale Hindernisse: Kantenpunkte, deren Zelle im Polygon liegt.
    for (const ring of p.rings) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]
        const [bx, by] = ring[(i + 1) % ring.length]
        const len = Math.hypot(bx - ax, by - ay)
        const steps = Math.max(1, Math.ceil(len / (cell * 0.5)))
        for (let s = 0; s <= steps; s++) {
          const x = ax + ((bx - ax) * s) / steps
          const y = ay + ((by - ay) * s) / steps
          const i2 = Math.round((x + halfM) / cell)
          const j2 = Math.round((y + halfM) / cell)
          if (i2 < 0 || j2 < 0 || i2 >= n || j2 >= n) continue
          if (pointInPoly(-halfM + i2 * cell, -halfM + j2 * cell, p)) {
            mask[j2 * n + i2] = mark
            marked++
          }
        }
      }
    }
    // v57: kleine Riffe, die kein Zellzentrum treffen, sonst beim Herauszoomen verschwinden.
    if (marked === 0) {
      for (const ring of p.rings) {
        for (let i = 0; i < ring.length; i++) {
          const [ax, ay] = ring[i]
          const [bx, by] = ring[(i + 1) % ring.length]
          const len = Math.hypot(bx - ax, by - ay)
          const steps = Math.max(1, Math.ceil(len / (cell * 0.5)))
          for (let s = 0; s <= steps; s++) {
            const x = ax + ((bx - ax) * s) / steps
            const y = ay + ((by - ay) * s) / steps
            const i2 = Math.floor((x + halfM) / cell)
            const j2 = Math.floor((y + halfM) / cell)
            if (i2 < 0 || j2 < 0 || i2 >= n || j2 >= n) continue
            mask[j2 * n + i2] = mark
          }
        }
      }
    }
  }
  return mask
}

export interface ReefFlowOptions {
  n?: number
  halfM?: number
  iterations?: number
  nearM?: number
  /** v54: Mittelpunkt des Gebiets relativ zum Pin, Meter */
  originX?: number
  originY?: number
}

export function computeReefFlow(
  setIn: ObstacleSet | null,
  ux: number,
  uy: number,
  opts: ReefFlowOptions = {},
  lagoonsIn: [number, number][][] = []
): ReefFlowField {
  const originX = opts.originX ?? 0
  const originY = opts.originY ?? 0
  // v54: Hindernisse sind relativ zum Pin; das Gebiet kann um den sichtbaren Ausschnitt zentriert sein.
  const shiftRing = (r: [number, number][]) => r.map(([x, y]) => [x - originX, y - originY] as [number, number])
  const moved = originX !== 0 || originY !== 0
  const set: ObstacleSet | null =
    setIn && moved ? { ...setIn, polys: setIn.polys.map((p) => ({ ...p, rings: p.rings.map(shiftRing) })) } : setIn
  const lagoons = moved ? lagoonsIn.map(shiftRing) : lagoonsIn
  const n = opts.n ?? 128
  const halfM = opts.halfM ?? 1300
  const iterations = opts.iterations ?? 700
  const nearM = opts.nearM ?? 320
  const cell = (2 * halfM) / (n - 1)
  const mask = rasterize(set, n, halfM)
  const sp0 = Math.hypot(ux, uy)
  const dirX = sp0 > 1e-9 ? ux / sp0 : 1
  const dirY = sp0 > 1e-9 ? uy / sp0 : 0
  const N = n * n
  const solid = new Uint8Array(N)
  let hasReef = false
  let hasLand = false
  for (let k = 0; k < N; k++) {
    if (mask[k]) solid[k] = 1
    if (mask[k] === 2) hasReef = true
    if (mask[k] === 1) hasLand = true
  }
  const psi = new Float32Array(N)
  const X = (i: number) => -halfM + i * cell
  const Y = (j: number) => -halfM + j * cell
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) psi[j * n + i] = dirX * Y(j) - dirY * X(i)

  // Zusammenhängende Hindernisse: psi konstant = Fernfeldwert am Schwerpunkt
  const label = new Int32Array(N).fill(-1)
  const stack: number[] = []
  let comps = 0
  for (let k0 = 0; k0 < N; k0++) {
    if (!solid[k0] || label[k0] >= 0) continue
    const id = comps++
    let sx = 0
    let sy = 0
    let cnt = 0
    const cells: number[] = []
    stack.push(k0)
    label[k0] = id
    while (stack.length) {
      const k = stack.pop() as number
      cells.push(k)
      const i = k % n
      const j = (k - i) / n
      sx += X(i)
      sy += Y(j)
      cnt++
      if (i > 0 && solid[k - 1] && label[k - 1] < 0) { label[k - 1] = id; stack.push(k - 1) }
      if (i < n - 1 && solid[k + 1] && label[k + 1] < 0) { label[k + 1] = id; stack.push(k + 1) }
      if (j > 0 && solid[k - n] && label[k - n] < 0) { label[k - n] = id; stack.push(k - n) }
      if (j < n - 1 && solid[k + n] && label[k + n] < 0) { label[k + n] = id; stack.push(k + n) }
    }
    const val = dirX * (sy / cnt) - dirY * (sx / cnt)
    for (const k of cells) psi[k] = val
  }

  if (comps > 0) {
    let a: Float32Array = psi
    let b: Float32Array = new Float32Array(psi)
    for (let it = 0; it < iterations; it++) {
      for (let j = 1; j < n - 1; j++) {
        const row = j * n
        for (let i = 1; i < n - 1; i++) {
          const k = row + i
          if (solid[k]) continue
          b[k] = 0.25 * (a[k - 1] + a[k + 1] + a[k - n] + a[k + n])
        }
      }
      const t = a
      a = b
      b = t
    }
    if (a !== psi) psi.set(a)
  }

  const u = new Float32Array(N)
  const v = new Float32Array(N)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      if (solid[k]) continue
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1) {
        u[k] = dirX
        v[k] = dirY
        continue
      }
      // Nachbarn im Hindernis: einseitige Differenz, damit der Rand nicht verschmiert.
      const l = solid[k - 1]
      const r = solid[k + 1]
      const d = solid[k - n]
      const up = solid[k + n]
      let dpsiDy: number
      let dpsiDx: number
      if (d && up) dpsiDy = 0
      else if (d) dpsiDy = (psi[k + n] - psi[k]) / cell
      else if (up) dpsiDy = (psi[k] - psi[k - n]) / cell
      else dpsiDy = (psi[k + n] - psi[k - n]) / (2 * cell)
      if (l && r) dpsiDx = 0
      else if (l) dpsiDx = (psi[k + 1] - psi[k]) / cell
      else if (r) dpsiDx = (psi[k] - psi[k - 1]) / cell
      else dpsiDx = (psi[k + 1] - psi[k - 1]) / (2 * cell)
      u[k] = dpsiDy
      v[k] = -dpsiDx
    }
  }

  // Nachlauf: Sichtlinie gegen die Anströmung trifft ein Hindernis.
  const L = 520
  const stepLen = cell * 0.5
  if (comps > 0) {
    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i
        if (solid[k]) continue
        let hit = -1
        for (let dd = stepLen; dd <= L; dd += stepLen) {
          const x = X(i) - dirX * dd
          const y = Y(j) - dirY * dd
          const ii = Math.round((x + halfM) / cell)
          const jj = Math.round((y + halfM) / cell)
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) break
          if (solid[jj * n + ii]) { hit = dd; break }
        }
        if (hit < 0) continue
        const t = hit / L
        const f = 0.22 + 0.78 * t * t
        u[k] *= f
        v[k] *= f
      }
    }
  }

  // Begrenzen
  for (let k = 0; k < N; k++) {
    const s = Math.hypot(u[k], v[k])
    if (s > 2.4) {
      u[k] *= 2.4 / s
      v[k] *= 2.4 / s
    }
  }

  // Umschlossene Lagunen: kaum Durchströmung, Bänder dort langsam und blass.
  if (lagoons.length) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i
        if (solid[k]) continue
        const x = X(i)
        const y = Y(j)
        if (lagoons.some((ring) => pointInRing(x, y, ring))) {
          u[k] *= 0.12
          v[k] *= 0.12
          mask[k] = mask[k] || 3
        }
      }
    }
  }

  // Riff nahe am Pin?
  let reefNearSite = false
  let reefInDomain = false
  for (let k = 0; k < N; k++) if (mask[k] === 2) { reefInDomain = true; break }
  const rc = Math.ceil(nearM / cell)
  const c0 = Math.round((n - 1) / 2)
  for (let j = Math.max(0, c0 - rc); j <= Math.min(n - 1, c0 + rc) && !reefNearSite; j++)
    for (let i = Math.max(0, c0 - rc); i <= Math.min(n - 1, c0 + rc); i++)
      if (mask[j * n + i] === 2 && Math.hypot(X(i) + originX, Y(j) + originY) <= nearM) { reefNearSite = true; break }

  // Staupunkte: Wassierzellen neben einem Hindernis mit sehr kleiner Geschwindigkeit auf der Luvseite.
  const cand: { x: number; y: number; s: number; score: number }[] = []
  if (comps > 0) {
    for (let j = 2; j < n - 2; j++) {
      for (let i = 2; i < n - 2; i++) {
        const k = j * n + i
        if (solid[k]) continue
        const nb = solid[k - 1] || solid[k + 1] || solid[k - n] || solid[k + n]
        if (!nb) continue
        const s = Math.hypot(u[k], v[k])
        if (s > 0.35 || mask[k] === 3) continue
        // Luvseite: ein Stück gegen die Anströmung ist frei, in Strömungsrichtung liegt das Hindernis.
        const bx = X(i) + dirX * cell * 1.5
        const by = Y(j) + dirY * cell * 1.5
        const bi = Math.round((bx + halfM) / cell)
        const bj = Math.round((by + halfM) / cell)
        if (bi < 0 || bj < 0 || bi >= n || bj >= n || !solid[bj * n + bi]) continue
        const dist = Math.hypot(X(i), Y(j))
        cand.push({ x: X(i), y: Y(j), s, score: s + dist / 4000 })
      }
    }
  }
  cand.sort((a, b) => a.score - b.score)
  const splits: { x: number; y: number }[] = []
  for (const c of cand) {
    if (splits.every((p) => Math.hypot(p.x - c.x, p.y - c.y) > 260)) splits.push({ x: c.x, y: c.y })
    if (splits.length >= 1) break
  }

  // Lee und Luv des Hindernisses, das dem Pin am nächsten liegt
  let lees: { x: number; y: number }[] = []
  let exposed: { x: number; y: number } | null = null
  if (comps > 0) {
    let bestK = -1
    let bestD = Infinity
    for (let k = 0; k < N; k++) {
      if (!solid[k]) continue
      const i = k % n
      const j = (k - i) / n
      const dd = Math.hypot(X(i) + originX, Y(j) + originY)
      if (dd < bestD) { bestD = dd; bestK = k }
    }
    if (bestK >= 0 && bestD < 900) {
      const id = label[bestK]
      let sx = 0
      let sy = 0
      let cnt = 0
      let ext = 0
      for (let k = 0; k < N; k++) {
        if (label[k] !== id) continue
        const i = k % n
        const j = (k - i) / n
        sx += X(i)
        sy += Y(j)
        cnt++
      }
      sx /= cnt
      sy /= cnt
      for (let k = 0; k < N; k++) {
        if (label[k] !== id) continue
        const i = k % n
        const j = (k - i) / n
        const pr = (X(i) - sx) * dirX + (Y(j) - sy) * dirY
        ext = Math.max(ext, Math.abs(pr))
      }
      const off = Math.min(ext * 0.55 + 90, 420)
      lees = [{ x: sx + dirX * (ext + off * 0.6), y: sy + dirY * (ext + off * 0.6) }]
      exposed = { x: sx - dirX * (ext + off * 0.6), y: sy - dirY * (ext + off * 0.6) }
    }
  }

  return { n, halfM, cell, mask, u, v, psi, dirX, dirY, hasReef, hasLand, reefNearSite, reefInDomain, originX, originY, splits, lees, exposed }
}

export function maskAtM(f: ReefFlowField, x: number, y: number): number {
  const i = Math.round((x + f.halfM) / f.cell)
  const j = Math.round((y + f.halfM) / f.cell)
  if (i < 0 || j < 0 || i >= f.n || j >= f.n) return 0
  return f.mask[j * f.n + i]
}

export function velocityAt(f: ReefFlowField, x: number, y: number): { u: number; v: number } {
  const fx = (x + f.halfM) / f.cell
  const fy = (y + f.halfM) / f.cell
  const i = Math.floor(fx)
  const j = Math.floor(fy)
  if (i < 0 || j < 0 || i >= f.n - 1 || j >= f.n - 1) return { u: f.dirX, v: f.dirY }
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
  ] as const) {
    const k = (j + dj) * f.n + (i + di)
    if (f.mask[k] === 1 || f.mask[k] === 2) continue
    su += f.u[k] * ww
    sv += f.v[k] * ww
    w += ww
  }
  if (w < 1e-6) return { u: 0, v: 0 }
  return { u: su / w, v: sv / w }
}

/**
 * Stromlinien: Startpunkte gleichmässig entlang der Eintrittskante, Integration mit RK2.
 * endet am Rand, im Hindernis oder im Stillstand.
 */
export function traceStreamlines(f: ReefFlowField, count = 18): Streamline[] {
  const { halfM, dirX, dirY } = f
  const px = -dirY
  const py = dirX
  const L = halfM * 0.97
  const h = f.cell * 0.45
  const out: Streamline[] = []
  for (let s = 0; s < count; s++) {
    const jitter = ((((s * 17) % 7) - 3) / 7) * ((2 * L) / count) * 0.38
    const t = -L + (2 * L * (s + 0.5)) / count + jitter
    let x = -dirX * L + px * t
    let y = -dirY * L + py * t
    if (maskAtM(f, x, y)) continue
    const pts: Streamline['pts'] = []
    let len = 0
    let sum = 0
    let v0 = velocityAt(f, x, y)
    pts.push({ x, y, s: 0, speed: Math.hypot(v0.u, v0.v) })
    for (let step = 0; step < 1400; step++) {
      const a = velocityAt(f, x, y)
      const sa = Math.hypot(a.u, a.v)
      if (sa < 0.025) break
      const mx = x + (a.u / sa) * h * 0.5
      const my = y + (a.v / sa) * h * 0.5
      const b = velocityAt(f, mx, my)
      const sb = Math.hypot(b.u, b.v)
      if (sb < 0.025) break
      const nx = x + (b.u / sb) * h
      const ny = y + (b.v / sb) * h
      if (Math.abs(nx) > halfM || Math.abs(ny) > halfM) break
      if (maskAtM(f, nx, ny)) break
      len += h
      x = nx
      y = ny
      const sp = Math.hypot(velocityAt(f, x, y).u, velocityAt(f, x, y).v)
      pts.push({ x, y, s: len, speed: sp })
      sum += sp
    }
    v0 = velocityAt(f, x, y)
    if (pts.length > 6) out.push({ pts, length: len, meanSpeed: sum / pts.length })
  }
  return out
}

/** Punkt auf einer Stromlinie bei Bogenlänge s (linear interpoliert). */
export function pointAlong(line: Streamline, s: number): { x: number; y: number; speed: number } {
  const pts = line.pts
  if (s <= 0) return pts[0]
  if (s >= line.length) return pts[pts.length - 1]
  let lo = 0
  let hi = pts.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (pts[mid].s <= s) lo = mid
    else hi = mid
  }
  const a = pts[lo]
  const b = pts[hi]
  const t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, speed: a.speed + (b.speed - a.speed) * t }
}

export interface FlowDomain {
  /** Mittelpunkt relativ zum Anzeige-Pin, Meter */
  cx: number
  cy: number
  halfM: number
}

export interface ViewExtentM {
  /** Sichtbarer Ausschnitt in Metern relativ zum Anzeige-Pin */
  west: number
  east: number
  south: number
  north: number
}

/** v54: quadratisches Rechengebiet, das den sichtbaren Ausschnitt mit Rand abdeckt. */
export function domainForView(v: ViewExtentM, margin = 1.18, minHalfM = 900, maxHalfM = 24000): FlowDomain {
  const cx = (v.west + v.east) / 2
  const cy = (v.south + v.north) / 2
  const halfW = (v.east - v.west) / 2
  const halfH = (v.north - v.south) / 2
  // Das Quadrat ist achsenparallel; die Diagonale des Ausschnitts muss auch bei schräger Anströmung
  // innerhalb liegen, damit die Startkante der Stromlinien ausserhalb des Bildes liegt.
  const half = Math.hypot(halfW, halfH) * margin
  return { cx, cy, halfM: Math.min(maxHalfM, Math.max(minHalfM, half)) }
}

/** Liegt der Ausschnitt vollständig im Gebiet (mit kleinem Rand)? */
export function domainCoversView(d: FlowDomain, v: ViewExtentM, inset = 0.02): boolean {
  const h = d.halfM * (1 - inset)
  return v.west >= d.cx - h && v.east <= d.cx + h && v.south >= d.cy - h && v.north <= d.cy + h
}

/** Anzahl Stromlinien, damit die Dichte über ein grösseres Gebiet etwa gleich bleibt. */
export function streamlineCount(halfM: number): number {
  return Math.round(Math.min(68, Math.max(28, (30 * halfM) / 1300)))
}
