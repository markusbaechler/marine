// v60 · Bildschirm-Potentialströmung um sichtbare Riffe (Satellitenbild + Polygone) und gleichmässige Partikel.
// Koordinaten: x nach rechts (Ost), y nach unten (Süd), Einheiten in Zellen bzw. CSS-Pixeln.
// Richtungskonvention: dirToDeg ist die Richtung, IN DIE die Strömung setzt (0° = Nord, 90° = Ost, 225° = SW).
import type { ObstaclePoly } from './flowObstacles'

export interface ScreenFlowField {
  width: number
  height: number
  cssWidth: number
  cssHeight: number
  cellPxX: number
  cellPxY: number
  dirToDeg: number
  /** Einheitlicher Fernfeldvektor in Bildschirmkoordinaten (+x Ost, +y Süd) */
  farU: number
  farV: number
  /** 0 = Wasser, 1 = Hindernis (Polygon + sichtbares Riff + Puffer) */
  mask: Uint8Array
  /** Debug-Maske: 0 Wasser, 1 nur Polygon, 2 nur Bild, 3 beide, 4 Puffer */
  debugMask: Uint8Array
  /** Geschwindigkeit in Vielfachen der Fernfeldgeschwindigkeit */
  u: Float32Array
  v: Float32Array
  psi: Float32Array
  /** Alle Wasserzellen-Indizes für gleichmässiges Säen */
  waterCells: Int32Array
  binWater: Uint16Array
  leftWaterCount: number
  rightWaterCount: number
  obstacleCount: number
  solveMs: number
}

export interface ScreenStreamline {
  pts: { x: number; y: number; speed: number }[]
}

export interface FlowParticle {
  x: number
  y: number
  age: number
  maxAge: number
  /** Ältester Punkt zuerst (Schweif), neuester zuletzt (Kopf in Strömungsrichtung) */
  trail: { x: number; y: number; speed: number }[]
}

export interface FlowMetrics {
  steps: number
  totalSamples: number
  maskHits: number
  meanAngleDeg: number
  targetAngleDeg: number
  angleErrorDeg: number
  leftDensity: number
  rightDensity: number
  leftRightDensityRatio: number
}

/** Open-Meteo ocean_current_direction (Wohin, 0° N, 90° O) -> Bildschirmvektor (+x rechts, +y unten). */
export function screenDirFromBearing(dirToDeg: number): { u: number; v: number } {
  const rad = (dirToDeg * Math.PI) / 180
  return { u: Math.sin(rad), v: -Math.cos(rad) }
}

/** Bildschirmvektor (+x rechts, +y unten) -> Kompassrichtung 0..360° (0° N, 90° O). */
export function bearingFromScreenVec(vx: number, vy: number): number {
  const d = (Math.atan2(vx, -vy) * 180) / Math.PI
  return ((d % 360) + 360) % 360
}

export function angularDiffDeg(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180)
  return d
}

/**
 * Erkennt flache Riffe, Sandbänke und Inseln direkt im gerenderten Satellitenbild.
 * Tiefes Wasser in Esri/EOx ist dunkelblau bis fast schwarz; Riffe sind helles Türkis, Cyan,
 * Sand oder Grün. Danach werden Einzelpixel entfernt und kleine Lücken geschlossen.
 */
export function detectVisualReefMask(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const N = width * height
  const raw = new Uint8Array(N)
  if (rgba.length < N * 4 || N === 0) return raw

  // Grundhelligkeit des tiefen Wassers über das 25.-Perzentil der Luminanz schätzen.
  const hist = new Uint32Array(256)
  let valid = 0
  for (let i = 0; i < N; i++) {
    const a = rgba[i * 4 + 3]
    if (a < 128) continue
    const r = rgba[i * 4]
    const g = rgba[i * 4 + 1]
    const b = rgba[i * 4 + 2]
    const lum = Math.min(255, Math.round(0.299 * r + 0.587 * g + 0.114 * b))
    hist[lum]++
    valid++
  }
  if (valid === 0) return raw

  const target = Math.floor(valid * 0.25)
  let acc = 0
  let lumBg = 22
  for (let l = 0; l < 256; l++) {
    acc += hist[l]
    if (acc >= target) {
      lumBg = l
      break
    }
  }
  // Tiefwasser-Referenz im sinnvollen Bereich klemmen (falls das ganze Bild helles Riff wäre).
  lumBg = Math.max(10, Math.min(44, lumBg))

  // Typisches R, G, B der dunklen Wasserpixel bestimmen.
  let sumR = 0
  let sumG = 0
  let sumB = 0
  let darkCnt = 0
  const darkCap = lumBg + 10
  for (let i = 0; i < N; i++) {
    if (rgba[i * 4 + 3] < 128) continue
    const r = rgba[i * 4]
    const g = rgba[i * 4 + 1]
    const b = rgba[i * 4 + 2]
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    if (lum <= darkCap) {
      sumR += r
      sumG += g
      sumB += b
      darkCnt++
    }
  }
  const rBg = darkCnt > 0 ? Math.min(30, sumR / darkCnt) : 12
  const gBg = darkCnt > 0 ? Math.min(42, sumG / darkCnt) : 24
  const bBg = darkCnt > 0 ? Math.min(54, sumB / darkCnt) : 34

  const lumThr = Math.max(52, lumBg + 24)
  const gThr = Math.max(46, gBg + 20)
  const rThr = Math.max(40, rBg + 20)

  for (let i = 0; i < N; i++) {
    if (rgba[i * 4 + 3] < 128) continue
    const r = rgba[i * 4]
    const g = rgba[i * 4 + 1]
    const b = rgba[i * 4 + 2]
    const lum = 0.299 * r + 0.587 * g + 0.114 * b

    // Ganz dunkles Tiefwasser sofort ausschliessen.
    if (lum < 34 && r < 26 && b >= g - 2) continue

    const brightShallow = lum >= lumThr && !(b > g + 22 && r < 30 && lum < 68)
    const turquoiseOrGreen = g >= gThr && g >= b - 14 && (g - r >= 6 || r >= 38)
    const warmSandOrCoral = r >= rThr && g >= r - 18 && lum >= Math.max(40, lumBg + 15)
    const islandGreen = g >= 38 && g > b + 4 && g >= r + 4 && lum >= 32
    const cyanReef = g >= gBg + 18 && b >= bBg + 16 && lum >= lumBg + 18 && g >= b - 10

    if (brightShallow || turquoiseOrGreen || warmSandOrCoral || islandGreen || cyanReef) {
      raw[i] = 1
    }
  }

  // 1) Einzelpixel-Rauschen entfernen (mindestens 2 von 8 Nachbarn müssen gesetzt sein).
  const clean = new Uint8Array(N)
  for (let j = 1; j < height - 1; j++) {
    const row = j * width
    for (let i = 1; i < width - 1; i++) {
      const k = row + i
      if (!raw[k]) continue
      const nb =
        raw[k - 1] +
        raw[k + 1] +
        raw[k - width] +
        raw[k + width] +
        raw[k - width - 1] +
        raw[k - width + 1] +
        raw[k + width - 1] +
        raw[k + width + 1]
      if (nb >= 2) clean[k] = 1
    }
  }

  // 2) Morphologisches Schliessen (Dilate 2, Erode 2), damit Riffringe und Flecken sauber schliessen.
  const closed = morphErode(morphDilate(clean, width, height, 2), width, height, 2)
  return closed
}

export function morphDilate(src: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return new Uint8Array(src)
  // Separabel mit 8-Nachbarschaft (bzw. Kreis-ähnlich bei radius <= 2)
  let cur = new Uint8Array(src)
  for (let step = 0; step < radius; step++) {
    const next = new Uint8Array(cur.length)
    for (let j = 0; j < height; j++) {
      const row = j * width
      const j0 = Math.max(0, j - 1)
      const j1 = Math.min(height - 1, j + 1)
      for (let i = 0; i < width; i++) {
        if (cur[row + i]) {
          next[row + i] = 1
          continue
        }
        const i0 = Math.max(0, i - 1)
        const i1 = Math.min(width - 1, i + 1)
        let hit = 0
        for (let jj = j0; jj <= j1 && !hit; jj++) {
          const r2 = jj * width
          for (let ii = i0; ii <= i1; ii++) {
            if (cur[r2 + ii]) {
              hit = 1
              break
            }
          }
        }
        next[row + i] = hit
      }
    }
    cur = next
  }
  return cur
}

export function morphErode(src: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return new Uint8Array(src)
  let cur = new Uint8Array(src)
  for (let step = 0; step < radius; step++) {
    const next = new Uint8Array(cur.length)
    for (let j = 1; j < height - 1; j++) {
      const row = j * width
      for (let i = 1; i < width - 1; i++) {
        const k = row + i
        if (!cur[k]) continue
        if (
          cur[k - 1] &&
          cur[k + 1] &&
          cur[k - width] &&
          cur[k + width] &&
          cur[k - width - 1] &&
          cur[k - width + 1] &&
          cur[k + width - 1] &&
          cur[k + width + 1]
        ) {
          next[k] = 1
        }
      }
    }
    cur = next
  }
  return cur
}

/**
 * Rasterisiert Riff- und Landpolygone (in Metern relativ zum Pin) direkt in das Bildschirmraster.
 */
export function rasterizeScreenPolygons(
  polys: ObstaclePoly[] | null | undefined,
  width: number,
  height: number,
  projectMeterToGrid: (xm: number, ym: number) => { x: number; y: number }
): Uint8Array {
  const mask = new Uint8Array(width * height)
  if (!polys || polys.length === 0) return mask

  for (const poly of polys) {
    const screenRings: [number, number][][] = []
    let minY = Infinity
    let maxY = -Infinity
    let minX = Infinity
    let maxX = -Infinity
    for (const ring of poly.rings) {
      if (ring.length < 3) continue
      const sr: [number, number][] = []
      for (const [xm, ym] of ring) {
        const p = projectMeterToGrid(xm, ym)
        sr.push([p.x, p.y])
        if (p.x < minX) minX = p.x
        if (p.x > maxX) maxX = p.x
        if (p.y < minY) minY = p.y
        if (p.y > maxY) maxY = p.y
      }
      screenRings.push(sr)
    }
    if (screenRings.length === 0 || maxX < 0 || minX >= width || maxY < 0 || minY >= height) continue

    const j0 = Math.max(0, Math.floor(minY))
    const j1 = Math.min(height - 1, Math.ceil(maxY))
    for (let j = j0; j <= j1; j++) {
      const y = j + 0.5
      const xs: number[] = []
      for (const ring of screenRings) {
        for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
          const [xi, yi] = ring[i]
          const [xk, yk] = ring[k]
          if (yi > y !== yk > y) {
            xs.push(((xk - xi) * (y - yi)) / (yk - yi) + xi)
          }
        }
      }
      xs.sort((a, b) => a - b)
      for (let s = 0; s + 1 < xs.length; s += 2) {
        const i0 = Math.max(0, Math.ceil(xs[s] - 0.5))
        const i1 = Math.min(width - 1, Math.floor(xs[s + 1] - 0.5))
        const row = j * width
        for (let i = i0; i <= i1; i++) mask[row + i] = 1
      }
    }

    // Kanten nachziehen, damit sehr kleine Riffe nicht verloren gehen.
    for (const ring of screenRings) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]
        const [bx, by] = ring[(i + 1) % ring.length]
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 1.5))
        for (let s = 0; s <= steps; s++) {
          const gx = Math.floor(ax + ((bx - ax) * s) / steps)
          const gy = Math.floor(ay + ((by - ay) * s) / steps)
          if (gx >= 0 && gx < width && gy >= 0 && gy < height) {
            mask[gy * width + gx] = 1
          }
        }
      }
    }
  }
  return mask
}

/** Vereinigt Polygon-Maske und visuelle Riff-Maske und erweitert um einen kleinen Sicherheitsrand. */
export function combineAndDilateMask(
  polyMask: Uint8Array | null,
  visualMask: Uint8Array | null,
  width: number,
  height: number,
  dilateRadius = 1
): { mask: Uint8Array; debugMask: Uint8Array } {
  const N = width * height
  const base = new Uint8Array(N)
  const debugMask = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    const p = polyMask ? polyMask[i] : 0
    const v = visualMask ? visualMask[i] : 0
    if (p || v) {
      base[i] = 1
      debugMask[i] = p && v ? 3 : p ? 1 : 2
    }
  }
  const mask = morphDilate(base, width, height, dilateRadius)
  for (let i = 0; i < N; i++) {
    if (mask[i] && !debugMask[i]) debugMask[i] = 4
  }
  return { mask, debugMask }
}

interface Component {
  cells: Int32Array
  /** Eindeutige Nachbar-Wasserzellen für die Null-Zirkulations-Aktualisierung */
  waterNeighbors: Int32Array
  initPsi: number
}

function findComponents(mask: Uint8Array, width: number, height: number, farU: number, farV: number): Component[] {
  const N = width * height
  const seen = new Uint8Array(N)
  const stack: number[] = []
  const comps: Component[] = []
  const nbMark = new Int32Array(N).fill(-1)

  for (let k0 = 0; k0 < N; k0++) {
    if (!mask[k0] || seen[k0]) continue
    const compId = comps.length
    const cells: number[] = []
    const waterNb: number[] = []
    let sx = 0
    let sy = 0
    stack.push(k0)
    seen[k0] = 1
    while (stack.length) {
      const k = stack.pop()!
      cells.push(k)
      const i = k % width
      const j = (k - i) / width
      sx += i
      sy += j
      if (i > 0) {
        const nk = k - 1
        if (mask[nk]) {
          if (!seen[nk]) { seen[nk] = 1; stack.push(nk) }
        } else if (nbMark[nk] !== compId) { nbMark[nk] = compId; waterNb.push(nk) }
      }
      if (i < width - 1) {
        const nk = k + 1
        if (mask[nk]) {
          if (!seen[nk]) { seen[nk] = 1; stack.push(nk) }
        } else if (nbMark[nk] !== compId) { nbMark[nk] = compId; waterNb.push(nk) }
      }
      if (j > 0) {
        const nk = k - width
        if (mask[nk]) {
          if (!seen[nk]) { seen[nk] = 1; stack.push(nk) }
        } else if (nbMark[nk] !== compId) { nbMark[nk] = compId; waterNb.push(nk) }
      }
      if (j < height - 1) {
        const nk = k + width
        if (mask[nk]) {
          if (!seen[nk]) { seen[nk] = 1; stack.push(nk) }
        } else if (nbMark[nk] !== compId) { nbMark[nk] = compId; waterNb.push(nk) }
      }
    }
    const cx = sx / cells.length
    const cy = sy / cells.length
    comps.push({
      cells: Int32Array.from(cells),
      waterNeighbors: Int32Array.from(waterNb),
      initPsi: farU * cy - farV * cx,
    })
  }
  return comps
}

function runRedBlackSOR(
  psi: Float32Array,
  mask: Uint8Array,
  comps: Component[],
  width: number,
  height: number,
  iterations: number,
  omega: number,
  updateCompEvery: number
) {
  for (let it = 0; it < iterations; it++) {
    for (let parity = 0; parity < 2; parity++) {
      for (let j = 1; j < height - 1; j++) {
        const row = j * width
        let i = 1 + ((j + parity) & 1)
        for (; i < width - 1; i += 2) {
          const k = row + i
          if (mask[k]) continue
          const avg = 0.25 * (psi[k - 1] + psi[k + 1] + psi[k - width] + psi[k + width])
          psi[k] += omega * (avg - psi[k])
        }
      }
    }
    if (updateCompEvery > 0 && (it + 1) % updateCompEvery === 0) {
      for (const comp of comps) {
        const nbs = comp.waterNeighbors
        if (nbs.length === 0) continue
        let sum = 0
        for (let m = 0; m < nbs.length; m++) sum += psi[nbs[m]]
        const val = sum / nbs.length
        const cells = comp.cells
        for (let m = 0; m < cells.length; m++) psi[cells[m]] = val
      }
    }
  }
}

export interface SolveScreenFlowOptions {
  cssWidth: number
  cssHeight: number
  debugMask?: Uint8Array
  coarseIterations?: number
  fineIterations?: number
}

/**
 * Löst Laplace(psi) = 0 mit 2-Ebenen-Grobgitter-Start + Red-Black-SOR auf dem Bildschirmraster.
 * Hindernisse sind feste Stromlinien (undurchlässig, Null-Zirkulation), Fernfeld ist einheitlich in dirToDeg.
 */
export function solveScreenPotentialFlow(
  mask: Uint8Array,
  width: number,
  height: number,
  dirToDeg: number,
  opts: SolveScreenFlowOptions
): ScreenFlowField {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const { u: farU, v: farV } = screenDirFromBearing(dirToDeg)
  const N = width * height
  const psi = new Float32Array(N)
  const debugMask = opts.debugMask ?? new Uint8Array(mask)

  // Fernfeld setzen: psi = farU * y - farV * x -> dpsi/dy = farU, -dpsi/dx = farV.
  for (let j = 0; j < height; j++) {
    const row = j * width
    const uy = farU * j
    for (let i = 0; i < width; i++) {
      psi[row + i] = uy - farV * i
    }
  }

  const comps = findComponents(mask, width, height, farU, farV)
  if (comps.length > 0) {
    // Ebene 1: Grobgitter (halbe Auflösung) für schnelle langreichweitige Konvergenz.
    const cw = Math.max(16, Math.ceil(width / 2))
    const ch = Math.max(16, Math.ceil(height / 2))
    const cMask = new Uint8Array(cw * ch)
    for (let cj = 0; cj < ch; cj++) {
      const fj = Math.min(height - 1, cj * 2)
      const fj1 = Math.min(height - 1, fj + 1)
      for (let ci = 0; ci < cw; ci++) {
        const fi = Math.min(width - 1, ci * 2)
        const fi1 = Math.min(width - 1, fi + 1)
        if (mask[fj * width + fi] || mask[fj * width + fi1] || mask[fj1 * width + fi] || mask[fj1 * width + fi1]) {
          cMask[cj * cw + ci] = 1
        }
      }
    }
    const cPsi = new Float32Array(cw * ch)
    const sx = (width - 1) / Math.max(1, cw - 1)
    const sy = (height - 1) / Math.max(1, ch - 1)
    for (let cj = 0; cj < ch; cj++) {
      const row = cj * cw
      const fy = cj * sy
      for (let ci = 0; ci < cw; ci++) {
        cPsi[row + ci] = farU * fy - farV * (ci * sx)
      }
    }
    const cComps = findComponents(cMask, cw, ch, farU * sy, farV * sx)
    for (const c of cComps) {
      for (let m = 0; m < c.cells.length; m++) cPsi[c.cells[m]] = c.initPsi
    }
    runRedBlackSOR(cPsi, cMask, cComps, cw, ch, opts.coarseIterations ?? 80, 1.82, 10)

    // Bilinear ins Feingitter hochskalieren (Ränder bleiben Fernfeld).
    for (let j = 1; j < height - 1; j++) {
      const fy = j / sy
      const j0 = Math.min(ch - 2, Math.floor(fy))
      const ty = fy - j0
      const row = j * width
      const r0 = j0 * cw
      const r1 = (j0 + 1) * cw
      for (let i = 1; i < width - 1; i++) {
        const k = row + i
        if (mask[k]) continue
        const fx = i / sx
        const i0 = Math.min(cw - 2, Math.floor(fx))
        const tx = fx - i0
        const v00 = cPsi[r0 + i0]
        const v10 = cPsi[r0 + i0 + 1]
        const v01 = cPsi[r1 + i0]
        const v11 = cPsi[r1 + i0 + 1]
        psi[k] = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty
      }
    }

    // Komponentenwerte im Feingitter auf den Mittelwert ihrer Wassernachbarn setzen.
    for (const comp of comps) {
      let val = comp.initPsi
      if (comp.waterNeighbors.length > 0) {
        let sum = 0
        for (let m = 0; m < comp.waterNeighbors.length; m++) sum += psi[comp.waterNeighbors[m]]
        val = sum / comp.waterNeighbors.length
      }
      for (let m = 0; m < comp.cells.length; m++) psi[comp.cells[m]] = val
    }

    // Ebene 2: Feingitter-Glättung mit Red-Black-SOR.
    runRedBlackSOR(psi, mask, comps, width, height, opts.fineIterations ?? 55, 1.85, 15)
  }

  // Geschwindigkeit u = dpsi/dy, v = -dpsi/dx mit einseitigen Differenzen an Hindernisrändern.
  const u = new Float32Array(N)
  const v = new Float32Array(N)
  const waterList: number[] = []
  let leftWaterCount = 0
  let rightWaterCount = 0
  const halfX = width / 2

  for (let j = 0; j < height; j++) {
    const row = j * width
    for (let i = 0; i < width; i++) {
      const k = row + i
      if (mask[k]) continue
      waterList.push(k)
      if (i < halfX) leftWaterCount++
      else rightWaterCount++

      if (i === 0 || j === 0 || i === width - 1 || j === height - 1) {
        u[k] = farU
        v[k] = farV
        continue
      }
      const l = mask[k - 1]
      const r = mask[k + 1]
      const up = mask[k - width]
      const dn = mask[k + width]
      let dpsiDy: number
      let dpsiDx: number
      if (up && dn) dpsiDy = 0
      else if (up) dpsiDy = psi[k + width] - psi[k]
      else if (dn) dpsiDy = psi[k] - psi[k - width]
      else dpsiDy = 0.5 * (psi[k + width] - psi[k - width])

      if (l && r) dpsiDx = 0
      else if (l) dpsiDx = psi[k + 1] - psi[k]
      else if (r) dpsiDx = psi[k] - psi[k - 1]
      else dpsiDx = 0.5 * (psi[k + 1] - psi[k - 1])

      let ux = dpsiDy
      let vy = -dpsiDx
      const sp = Math.hypot(ux, vy)
      if (sp > 2.6) {
        const s = 2.6 / sp
        ux *= s
        vy *= s
      }
      u[k] = ux
      v[k] = vy
    }
  }

  const binWater = new Uint16Array(6 * 10)
  for (let m = 0; m < waterList.length; m++) {
    const k = waterList[m]
    const i = k % width
    const j = (k - i) / width
    const bx = Math.min(5, Math.floor((i / width) * 6))
    const by = Math.min(9, Math.floor((j / height) * 10))
    binWater[by * 6 + bx]++
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  return {
    width,
    height,
    cssWidth: opts.cssWidth,
    cssHeight: opts.cssHeight,
    cellPxX: opts.cssWidth / width,
    cellPxY: opts.cssHeight / height,
    dirToDeg,
    farU,
    farV,
    mask,
    debugMask,
    u,
    v,
    psi,
    waterCells: Int32Array.from(waterList),
    binWater,
    leftWaterCount,
    rightWaterCount,
    obstacleCount: comps.length,
    solveMs: t1 - t0,
  }
}

export function isSolidPx(f: ScreenFlowField, xPx: number, yPx: number): boolean {
  const gx = Math.floor(xPx / f.cellPxX)
  const gy = Math.floor(yPx / f.cellPxY)
  if (gx < 0 || gy < 0 || gx >= f.width || gy >= f.height) return true
  return f.mask[gy * f.width + gx] !== 0
}

export function sampleVelocityPx(f: ScreenFlowField, xPx: number, yPx: number): { u: number; v: number; speed: number } {
  const fx = xPx / f.cellPxX - 0.5
  const fy = yPx / f.cellPxY - 0.5
  const i = Math.floor(fx)
  const j = Math.floor(fy)
  if (i < 0 || j < 0 || i >= f.width - 1 || j >= f.height - 1) {
    const gx = Math.max(0, Math.min(f.width - 1, Math.round(fx)))
    const gy = Math.max(0, Math.min(f.height - 1, Math.round(fy)))
    if (f.mask[gy * f.width + gx]) return { u: 0, v: 0, speed: 0 }
    return { u: f.farU, v: f.farV, speed: 1 }
  }
  const tx = fx - i
  const ty = fy - j
  let su = 0
  let sv = 0
  let w = 0
  const k00 = j * f.width + i
  const k10 = k00 + 1
  const k01 = k00 + f.width
  const k11 = k01 + 1
  if (!f.mask[k00]) { const ww = (1 - tx) * (1 - ty); su += f.u[k00] * ww; sv += f.v[k00] * ww; w += ww }
  if (!f.mask[k10]) { const ww = tx * (1 - ty); su += f.u[k10] * ww; sv += f.v[k10] * ww; w += ww }
  if (!f.mask[k01]) { const ww = (1 - tx) * ty; su += f.u[k01] * ww; sv += f.v[k01] * ww; w += ww }
  if (!f.mask[k11]) { const ww = tx * ty; su += f.u[k11] * ww; sv += f.v[k11] * ww; w += ww }
  if (w < 1e-6) return { u: 0, v: 0, speed: 0 }
  const ux = su / w
  const vy = sv / w
  return { u: ux, v: vy, speed: Math.hypot(ux, vy) }
}

/** Deterministischer Zufallsgenerator für gleichmässige Verteilung und reproduzierbare Tests. */
function makeRng(seed = 1337) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function randomWaterPoint(f: ScreenFlowField, rng: () => number): { x: number; y: number } | null {
  const n = f.waterCells.length
  if (n === 0) return null
  const k = f.waterCells[Math.floor(rng() * n)]
  const i = k % f.width
  const j = (k - i) / f.width
  return {
    x: (i + 0.15 + rng() * 0.7) * f.cellPxX,
    y: (j + 0.15 + rng() * 0.7) * f.cellPxY,
  }
}

/**
 * Säet Partikel gleichmässig über die gesamte Wasserfläche (Jitter-Raster über Wasserzellen).
 */
export function createParticles(f: ScreenFlowField, targetCount = 120, seed = 42): FlowParticle[] {
  const rng = makeRng(seed)
  if (f.waterCells.length === 0) return []
  const waterFrac = f.waterCells.length / (f.width * f.height)
  const count = Math.max(24, Math.round(targetCount * Math.max(0.35, waterFrac)))
  const aspect = f.cssWidth / Math.max(1, f.cssHeight)
  const cols = Math.max(6, Math.round(Math.sqrt((count / Math.max(0.2, waterFrac)) * aspect)))
  const rows = Math.max(8, Math.round(cols / aspect))
  const stepX = f.cssWidth / cols
  const stepY = f.cssHeight / rows
  const out: FlowParticle[] = []

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.15 + rng() * 0.7) * stepX
      const y = (r + 0.15 + rng() * 0.7) * stepY
      if (isSolidPx(f, x, y)) continue
      const vel = sampleVelocityPx(f, x, y)
      if (vel.speed < 0.04) continue
      const maxAge = 3.2 + rng() * 3.0
      out.push({
        x,
        y,
        age: rng() * maxAge,
        maxAge,
        trail: [{ x, y, speed: vel.speed }],
      })
    }
  }
  while (out.length < count) {
    const pt = randomWaterPoint(f, rng)
    if (!pt) break
    const vel = sampleVelocityPx(f, pt.x, pt.y)
    const maxAge = 3.2 + rng() * 3.0
    out.push({ x: pt.x, y: pt.y, age: rng() * maxAge, maxAge, trail: [{ x: pt.x, y: pt.y, speed: vel.speed }] })
  }
  return out
}

/**
 * Bewegt alle Partikel um dt Sekunden (RK2). Kein Partikel darf jemals auf einer Maskenzelle landen.
 */
export function stepParticles(
  f: ScreenFlowField,
  particles: FlowParticle[],
  dtSec: number,
  pxPerSec: number,
  maxTrail = 20,
  rng: () => number = Math.random
): void {
  if (f.waterCells.length === 0) return
  const dt = Math.min(0.05, Math.max(0.001, dtSec))
  // Grobes Dichteraster (6x10), damit abgetriebene Partikel bevorzugt in dünner besetztem Wasser neu starten.
  const bCols = 6
  const bRows = 10
  const binCount = new Uint16Array(bCols * bRows)
  const binWater = f.binWater
  for (let idx = 0; idx < particles.length; idx++) {
    const p = particles[idx]
    const bx = Math.max(0, Math.min(bCols - 1, Math.floor((p.x / f.cssWidth) * bCols)))
    const by = Math.max(0, Math.min(bRows - 1, Math.floor((p.y / f.cssHeight) * bRows)))
    binCount[by * bCols + bx]++
  }

  const respawn = (p: FlowParticle) => {
    let bestPt: { x: number; y: number; speed: number; bin: number } | null = null
    let bestScore = Infinity
    for (let tries = 0; tries < 8; tries++) {
      const pt = randomWaterPoint(f, rng)
      if (!pt || isSolidPx(f, pt.x, pt.y)) continue
      const vel = sampleVelocityPx(f, pt.x, pt.y)
      if (vel.speed < 0.04) continue
      const bx = Math.max(0, Math.min(bCols - 1, Math.floor((pt.x / f.cssWidth) * bCols)))
      const by = Math.max(0, Math.min(bRows - 1, Math.floor((pt.y / f.cssHeight) * bRows)))
      const bin = by * bCols + bx
      const water = Math.max(1, binWater[bin])
      const score = binCount[bin] / water
      if (score < bestScore) {
        bestScore = score
        bestPt = { x: pt.x, y: pt.y, speed: vel.speed, bin }
      }
    }
    if (bestPt) {
      binCount[bestPt.bin]++
      p.x = bestPt.x
      p.y = bestPt.y
      p.age = 0
      p.maxAge = 2.8 + rng() * 2.6
      p.trail = [{ x: bestPt.x, y: bestPt.y, speed: bestPt.speed }]
      return
    }
    p.trail = []
  }

  for (let idx = 0; idx < particles.length; idx++) {
    const p = particles[idx]
    p.age += dt
    if (p.age >= p.maxAge || isSolidPx(f, p.x, p.y)) {
      respawn(p)
      continue
    }
    const v1 = sampleVelocityPx(f, p.x, p.y)
    if (v1.speed < 0.04) {
      respawn(p)
      continue
    }
    const mx = p.x + v1.u * pxPerSec * dt * 0.5
    const my = p.y + v1.v * pxPerSec * dt * 0.5
    if (mx < 0 || my < 0 || mx >= f.cssWidth || my >= f.cssHeight || isSolidPx(f, mx, my)) {
      respawn(p)
      continue
    }
    const v2 = sampleVelocityPx(f, mx, my)
    if (v2.speed < 0.04) {
      respawn(p)
      continue
    }
    const nx = p.x + v2.u * pxPerSec * dt
    const ny = p.y + v2.v * pxPerSec * dt
    if (nx < 0 || ny < 0 || nx >= f.cssWidth || ny >= f.cssHeight || isSolidPx(f, nx, ny)) {
      respawn(p)
      continue
    }
    p.x = nx
    p.y = ny
    p.trail.push({ x: nx, y: ny, speed: v2.speed })
    if (p.trail.length > maxTrail) p.trail.shift()
  }
}

/**
 * Gleichmässig über die gesamte Wasserfläche verteilte, feine Führungslinien (vorwärts & rückwärts integriert).
 * Respektieren die Maske strikt und lassen keine Seite des Riffs leer.
 */
export function traceScreenStreamlines(f: ScreenFlowField, spacingPx = 22): ScreenStreamline[] {
  if (f.waterCells.length === 0) return []
  const occW = Math.max(8, Math.ceil(f.cssWidth / (spacingPx * 0.65)))
  const occH = Math.max(8, Math.ceil(f.cssHeight / (spacingPx * 0.65)))
  const occ = new Uint8Array(occW * occH)
  const occX = f.cssWidth / occW
  const occY = f.cssHeight / occH
  const step = Math.max(2.5, Math.min(f.cellPxX, f.cellPxY) * 0.9)
  const maxSteps = Math.ceil(Math.max(f.cssWidth, f.cssHeight) / step)
  const lines: ScreenStreamline[] = []

  const markOcc = (x: number, y: number) => {
    const ox = Math.floor(x / occX)
    const oy = Math.floor(y / occY)
    if (ox >= 0 && oy >= 0 && ox < occW && oy < occH) occ[oy * occW + ox] = 1
  }
  const isOcc = (x: number, y: number) => {
    const ox = Math.floor(x / occX)
    const oy = Math.floor(y / occY)
    if (ox < 0 || oy < 0 || ox >= occW || oy >= occH) return true
    return occ[oy * occW + ox] !== 0
  }

  const integrate = (x0: number, y0: number, sign: 1 | -1) => {
    const pts: { x: number; y: number; speed: number }[] = []
    let x = x0
    let y = y0
    for (let s = 0; s < maxSteps; s++) {
      const v1 = sampleVelocityPx(f, x, y)
      if (v1.speed < 0.06) break
      const ux1 = (v1.u / v1.speed) * sign
      const vy1 = (v1.v / v1.speed) * sign
      const mx = x + ux1 * step * 0.5
      const my = y + vy1 * step * 0.5
      if (isSolidPx(f, mx, my)) break
      const v2 = sampleVelocityPx(f, mx, my)
      if (v2.speed < 0.06) break
      const ux2 = (v2.u / v2.speed) * sign
      const vy2 = (v2.v / v2.speed) * sign
      const nx = x + ux2 * step
      const ny = y + vy2 * step
      if (nx < 1 || ny < 1 || nx >= f.cssWidth - 1 || ny >= f.cssHeight - 1) break
      if (isSolidPx(f, nx, ny)) break
      if (s > 3 && isOcc(nx, ny)) break
      x = nx
      y = ny
      pts.push({ x, y, speed: v2.speed })
    }
    return pts
  }

  const cols = Math.max(4, Math.floor(f.cssWidth / spacingPx))
  const rows = Math.max(6, Math.floor(f.cssHeight / spacingPx))
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sx = (c + 0.5 + (((r * 7 + c * 13) % 5) - 2) * 0.1) * (f.cssWidth / cols)
      const sy = (r + 0.5 + (((c * 11 + r * 5) % 5) - 2) * 0.1) * (f.cssHeight / rows)
      if (isSolidPx(f, sx, sy) || isOcc(sx, sy)) continue
      const v0 = sampleVelocityPx(f, sx, sy)
      if (v0.speed < 0.06) continue
      const back = integrate(sx, sy, -1).reverse()
      const fwd = integrate(sx, sy, 1)
      const pts = [...back, { x: sx, y: sy, speed: v0.speed }, ...fwd]
      if (pts.length < 8) continue
      for (const p of pts) markOcc(p.x, p.y)
      lines.push({ pts })
    }
  }
  return lines
}

/**
 * Automatisierte Qualitätsprüfung: läuft N Schritte der Partikelanimation und prüft
 * Masken-Treffer (muss 0 sein), mittlere Richtung im Fernfeld und Links/Rechts-Dichte.
 */
export function evaluateFlowMetrics(f: ScreenFlowField, steps = 2000, particleCount = 120): FlowMetrics {
  const rng = makeRng(2026)
  const particles = createParticles(f, particleCount, 99)
  let maskHits = 0
  let totalSamples = 0
  let sumVx = 0
  let sumVy = 0
  let leftHits = 0
  let rightHits = 0
  const halfCss = f.cssWidth / 2
  const dt = 1 / 60
  const pxPerSec = 36

  for (let s = 0; s < steps; s++) {
    stepParticles(f, particles, dt, pxPerSec, 16, rng)
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i]
      totalSamples++
      if (isSolidPx(f, p.x, p.y)) maskHits++
      if (p.x < halfCss) leftHits++
      else rightHits++
      // Geschwindigkeit im Fernfeld (mindestens 2 Zellen von jedem Hindernis entfernt)
      const gx = Math.floor(p.x / f.cellPxX)
      const gy = Math.floor(p.y / f.cellPxY)
      if (gx >= 3 && gy >= 3 && gx < f.width - 3 && gy < f.height - 3) {
        const nearObs =
          f.mask[gy * f.width + gx - 2] ||
          f.mask[gy * f.width + gx + 2] ||
          f.mask[(gy - 2) * f.width + gx] ||
          f.mask[(gy + 2) * f.width + gx]
        if (!nearObs) {
          const vel = sampleVelocityPx(f, p.x, p.y)
          sumVx += vel.u
          sumVy += vel.v
        }
      }
    }
  }

  const meanAngleDeg = Math.hypot(sumVx, sumVy) > 1e-6 ? bearingFromScreenVec(sumVx, sumVy) : f.dirToDeg
  const angleErrorDeg = angularDiffDeg(meanAngleDeg, f.dirToDeg)
  const leftDensity = f.leftWaterCount > 0 ? leftHits / f.leftWaterCount : 0
  const rightDensity = f.rightWaterCount > 0 ? rightHits / f.rightWaterCount : 0
  const leftRightDensityRatio = rightDensity > 0 ? leftDensity / rightDensity : 1

  return {
    steps,
    totalSamples,
    maskHits,
    meanAngleDeg,
    targetAngleDeg: f.dirToDeg,
    angleErrorDeg,
    leftDensity,
    rightDensity,
    leftRightDensityRatio,
  }
}
