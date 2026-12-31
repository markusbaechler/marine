import { describe, expect, it } from 'vitest'
import {
  angularDiffDeg,
  bearingFromScreenVec,
  combineAndDilateMask,
  createParticles,
  detectVisualReefMask,
  evaluateFlowMetrics,
  isSolidPx,
  rasterizeScreenPolygons,
  sampleVelocityPx,
  screenDirFromBearing,
  solveScreenPotentialFlow,
  stepParticles,
  traceScreenStreamlines,
} from './screenFlow'

describe('v60 Bildschirm-Potentialströmung & Riffmaske', () => {
  it('Richtungskonvention: 0° Nord, 90° Ost, 225° SW, 270° West stimmt in Bildschirmkoordinaten', () => {
    const sw = screenDirFromBearing(225)
    expect(sw.u).toBeLessThan(-0.7) // nach links (West)
    expect(sw.v).toBeGreaterThan(0.7) // nach unten (Süd)
    expect(bearingFromScreenVec(sw.u, sw.v)).toBeCloseTo(225, 3)

    for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const vec = screenDirFromBearing(deg)
      expect(angularDiffDeg(bearingFromScreenVec(vec.u, vec.v), deg)).toBeLessThan(0.01)
    }
  })

  it('erkennt helle Türkis-, Sand- und Grün-Riffe im Satellitenbild und ignoriert dunkles Tiefwasser', () => {
    const w = 40
    const h = 40
    const rgba = new Uint8ClampedArray(w * h * 4)
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = (j * w + i) * 4
        // Tiefes Ozeanblau als Hintergrund
        rgba[k] = 8
        rgba[k + 1] = 20
        rgba[k + 2] = 32
        rgba[k + 3] = 255
        // Türkises Riff in der Mitte (Radius 6)
        if (Math.hypot(i - 20, j - 20) <= 6) {
          rgba[k] = 48
          rgba[k + 1] = 148
          rgba[k + 2] = 140
        }
        // Kleiner Sandfleck oben links (3x3)
        if (i >= 5 && i <= 8 && j >= 5 && j <= 8) {
          rgba[k] = 175
          rgba[k + 1] = 165
          rgba[k + 2] = 135
        }
      }
    }
    // Einzelpixel-Rauschen (Bootsgischt) im Tiefwasser
    const nk = (35 * w + 5) * 4
    rgba[nk] = 220
    rgba[nk + 1] = 220
    rgba[nk + 2] = 220

    const mask = detectVisualReefMask(rgba, w, h)
    expect(mask[20 * w + 20]).toBe(1) // Mitte des Türkis-Riffs
    expect(mask[6 * w + 6]).toBe(1) // Sandfleck
    expect(mask[2 * w + 2]).toBe(0) // Tiefwasser
    expect(mask[35 * w + 5]).toBe(0) // Einzelpixel-Rauschen entfernt
  })

  it('umströmt eine Riffkette (Fish-Head-Muster), beschleunigt in Lücken und hält alle 3 Kennzahlen ein', () => {
    const w = 128
    const h = 204
    const base = new Uint8Array(w * h)
    // Nord-Süd-Kette aus 5 Riffen in der Mitte mit Kanälen (Kandus) dazwischen
    const centersY = [32, 70, 108, 146, 180]
    for (const cy of centersY) {
      for (let j = cy - 11; j <= cy + 11; j++) {
        for (let i = 58; i <= 76; i++) {
          if (j >= 0 && j < h && Math.hypot((i - 67) / 9, (j - cy) / 11) <= 1) {
            base[j * w + i] = 1
          }
        }
      }
    }
    const { mask, debugMask } = combineAndDilateMask(null, base, w, h, 1)
    const field = solveScreenPotentialFlow(mask, w, h, 225, {
      cssWidth: 366,
      cssHeight: 580,
      debugMask,
    })

    // Kanal-Beschleunigung in einer Lücke zwischen zwei Riffen (bei y = 89)
    const gapVel = sampleVelocityPx(field, (67 / w) * 366, (89 / h) * 580)
    expect(gapVel.speed).toBeGreaterThan(1.05)

    // 2000 Schritte Partikelprüfung
    const m = evaluateFlowMetrics(field, 2000, 120)
    expect(m.maskHits).toBe(0)
    expect(m.angleErrorDeg).toBeLessThan(20)
    expect(m.leftRightDensityRatio).toBeGreaterThanOrEqual(0.7)
    expect(m.leftRightDensityRatio).toBeLessThanOrEqual(1.4)

    // Führungslinien treffen niemals die Maske
    const lines = traceScreenStreamlines(field, 22)
    expect(lines.length).toBeGreaterThan(15)
    for (const l of lines) {
      for (const p of l.pts) {
        expect(isSolidPx(field, p.x, p.y)).toBe(false)
      }
    }

    // Schweif -> Kopf zeigt bei SW (225°) nach links unten (+y, -x)
    const pts = createParticles(field, 40, 7)
    for (let s = 0; s < 15; s++) stepParticles(field, pts, 1 / 60, 40, 16)
    let dx = 0
    let dy = 0
    for (const p of pts) {
      if (p.trail.length < 4) continue
      const tail = p.trail[0]
      const head = p.trail[p.trail.length - 1]
      dx += head.x - tail.x
      dy += head.y - tail.y
    }
    expect(dx).toBeLessThan(0) // West
    expect(dy).toBeGreaterThan(0) // Süd
    expect(angularDiffDeg(bearingFromScreenVec(dx, dy), 225)).toBeLessThan(20)
  })

  it('vereinigt Polygon-Maske und visuelle Maske korrekt', () => {
    const polyMask = rasterizeScreenPolygons(
      [{ kind: 'reef', rings: [[[0, 0], [10, 0], [10, 10], [0, 10]]] }],
      40,
      40,
      (x, y) => ({ x: 10 + x, y: 10 + y })
    )
    expect(polyMask[15 * 40 + 15]).toBe(1)
    expect(polyMask[2 * 40 + 2]).toBe(0)
    const vis = new Uint8Array(40 * 40)
    vis[30 * 40 + 30] = 1
    const { mask, debugMask } = combineAndDilateMask(polyMask, vis, 40, 40, 1)
    expect(mask[15 * 40 + 15]).toBe(1)
    expect(mask[30 * 40 + 30]).toBe(1)
    expect(debugMask[15 * 40 + 15]).toBe(1)
    expect(debugMask[30 * 40 + 30]).toBe(2)
    expect(debugMask[30 * 40 + 31]).toBe(4) // Puffer
  })
})
