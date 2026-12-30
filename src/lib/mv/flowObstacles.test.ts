// v50b · Hindernisse (OSM) und umgelenkte Strömung: nie über Land/Riff, Aufteilung, Nachlauf, Rückfall.
import { describe, expect, it } from 'vitest'
import {
  computeDeflectedField,
  decodeRing,
  maskAt,
  obstacleAt,
  obstaclesFromFile,
  pointInPoly,
  sampleField,
  type ObstacleSet,
} from './flowObstacles'

function circle(cx: number, cy: number, r: number, n = 48): number[] {
  const flat: number[] = []
  let px = 0
  let py = 0
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI
    const x = Math.round(cx + r * Math.cos(a))
    const y = Math.round(cy + r * Math.sin(a))
    flat.push(x - px, y - py)
    px = x
    py = y
  }
  return flat
}

function square(cx: number, cy: number, h: number): number[] {
  const pts = [
    [cx - h, cy - h],
    [cx + h, cy - h],
    [cx + h, cy + h],
    [cx - h, cy + h],
  ]
  const flat: number[] = []
  let px = 0
  let py = 0
  for (const [x, y] of pts) {
    flat.push(x - px, y - py)
    px = x
    py = y
  }
  return flat
}

const file = {
  v: 1,
  sites: {
    reefsite: { r: [[circle(0, 0, 250)]], l: [[square(900, 600, 150)]] },
    landonly: { l: [[square(-500, 0, 200)]] },
    empty: {},
  },
}

describe('flowObstacles Dekodierung', () => {
  it('dekodiert Delta-Koordinaten in Metern', () => {
    expect(decodeRing([10, 20, 5, -5, -15, 0])).toEqual([
      [10, 20],
      [15, 15],
      [0, 15],
    ])
  })

  it('erkennt Land und Riff und den Platz im Riff', () => {
    const s = obstaclesFromFile(file, 'reefsite')!
    expect(s.hasReef).toBe(true)
    expect(s.hasLand).toBe(true)
    expect(s.siteInReef).toBe(true)
    expect(obstacleAt(s, 900, 600)).toBe('land')
    expect(obstacleAt(s, 0, 600)).toBeNull()
    const l = obstaclesFromFile(file, 'landonly')!
    expect(l.hasReef).toBe(false)
    expect(l.hasLand).toBe(true)
  })

  it('fällt ohne Hindernisdaten sauber zurück', () => {
    expect(obstaclesFromFile(null, 'x')).toBeNull()
    const e = obstaclesFromFile(file, 'unknown')!
    expect(e.polys).toHaveLength(0)
    expect(e.hasReef).toBe(false)
    const f = computeDeflectedField(e, 0, 1)
    expect(f.hasObstacles).toBe(false)
    const g = sampleField(f, 100, 100)
    expect(g.u).toBeCloseTo(0)
    expect(g.v).toBeCloseTo(1)
    const none = computeDeflectedField(null, 1, 0)
    expect(sampleField(none, 0, 0).u).toBeCloseTo(1)
  })
})

describe('flowObstacles Umlenkung', () => {
  const set: ObstacleSet = obstaclesFromFile(
    { v: 1, sites: { t: { r: [[circle(0, 0, 300)]] } } },
    't'
  )!
  // Anströmung nach Norden
  const f = computeDeflectedField(set, 0, 1, { halfM: 1800, cell: 30, iterations: 400 })

  it('lässt Partikel nie im Hindernis enden (Simulation vieler Schritte)', () => {
    let seed = 7
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    let inside = 0
    let moved = 0
    for (let n = 0; n < 120; n++) {
      let x = (rnd() - 0.5) * 3000
      let y = -1500 + rnd() * 600
      for (let k = 0; k < 400; k++) {
        const g = sampleField(f, x, y)
        const sp = Math.hypot(g.u, g.v)
        if (sp < 1e-6) break
        const nx = x + (g.u / sp) * 8
        const ny = y + (g.v / sp) * 8
        if (obstacleAt(set, nx, ny) || maskAt(f, nx, ny)) {
          // wie im Overlay: abgleiten oder neu starten
          if (!obstacleAt(set, nx, y) && !maskAt(f, nx, y)) y = y
          else if (!obstacleAt(set, x, ny) && !maskAt(f, x, ny)) x = x
          else break
          if (!obstacleAt(set, nx, y) && !maskAt(f, nx, y)) x = nx
          else if (!obstacleAt(set, x, ny) && !maskAt(f, x, ny)) y = ny
          continue
        }
        x = nx
        y = ny
        moved++
        if (set.polys.some((p) => pointInPoly(x, y, p))) inside++
      }
    }
    expect(moved).toBeGreaterThan(1000)
    expect(inside).toBe(0)
  })

  it('teilt die Strömung vor dem Riff auf beide Seiten', () => {
    // kurz vor dem Riff (südlich), links und rechts der Mitte
    const left = sampleField(f, -120, -330)
    const right = sampleField(f, 120, -330)
    expect(left.u).toBeLessThan(-0.05)
    expect(right.u).toBeGreaterThan(0.05)
    // seitlich neben dem Riff fliesst es weiter
    expect(sampleField(f, -420, 0).v).toBeGreaterThan(0.3)
    expect(sampleField(f, 420, 0).v).toBeGreaterThan(0.3)
  })

  it('beschleunigt seitlich am Riff gegenüber dem Nachlauf', () => {
    const side = Math.hypot(sampleField(f, -380, 0).u, sampleField(f, -380, 0).v)
    const lee = Math.hypot(sampleField(f, 0, 380).u, sampleField(f, 0, 380).v)
    expect(side).toBeGreaterThan(1)
    expect(lee).toBeLessThan(0.6)
  })

  it('hat im Nachlauf hinter dem Riff eine reduzierte Geschwindigkeit', () => {
    const lee = Math.hypot(sampleField(f, 0, 420).u, sampleField(f, 0, 420).v)
    const far = Math.hypot(sampleField(f, 0, 1500).u, sampleField(f, 0, 1500).v)
    expect(lee).toBeLessThan(far * 0.7)
  })

  it('setzt die Geschwindigkeit im Hindernis auf null', () => {
    expect(maskAt(f, 0, 0)).toBe(2)
    expect(sampleField(f, 0, 0)).toEqual({ u: 0, v: 0 })
  })
})
