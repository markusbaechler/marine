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

describe('flowObstacles v50c Land hart, Riff weich', () => {
  const opts = { halfM: 1800, cell: 30, iterations: 400 }
  const speed = (f: ReturnType<typeof computeDeflectedField>, x: number, y: number) => {
    const g = sampleField(f, x, y)
    return Math.hypot(g.u, g.v)
  }

  it('lässt Partikel nie auf Land enden', () => {
    const set = obstaclesFromFile({ v: 1, sites: { t: { l: [[circle(0, 0, 300)]], r: [[circle(700, 500, 150)]] } } }, 't')!
    const f = computeDeflectedField(set, 0, 1, opts)
    let seed = 7
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const onLand = (x: number, y: number) => obstacleAt(set, x, y) === 'land' || maskAt(f, x, y) === 1
    let inside = 0
    let moved = 0
    for (let n = 0; n < 120; n++) {
      let x = (rnd() - 0.5) * 3000
      let y = -1500 + rnd() * 600
      if (onLand(x, y)) continue
      for (let k = 0; k < 400; k++) {
        const g = sampleField(f, x, y)
        const sp = Math.hypot(g.u, g.v)
        if (sp < 1e-6) break
        let nx = x + (g.u / sp) * 8
        let ny = y + (g.v / sp) * 8
        if (onLand(nx, ny)) {
          if (!onLand(nx, y)) ny = y
          else if (!onLand(x, ny)) nx = x
          else break
        }
        x = nx
        y = ny
        moved++
        if (onLand(x, y)) inside++
      }
    }
    expect(moved).toBeGreaterThan(1000)
    expect(inside).toBe(0)
    expect(sampleField(f, 0, 0)).toEqual({ u: 0, v: 0 })
  })

  it('bremst die Strömung im weichen Riff, lässt sie aber durch', () => {
    // Riff weit weg vom Platz (Mitte bei 900 m), damit es nicht als nah gilt
    const set = obstaclesFromFile({ v: 1, sites: { t: { r: [[circle(900, 0, 250)]] } } }, 't')!
    expect(set.polys[0].role).toBe('soft')
    const f = computeDeflectedField(set, 0, 1, opts)
    expect(maskAt(f, 900, 0)).toBe(2)
    const inside = speed(f, 900, 0)
    expect(inside).toBeGreaterThan(0.15)
    expect(inside).toBeLessThan(0.75)
  })

  it('teilt die Strömung vor einem weichen Riff und beschleunigt an den Seiten', () => {
    const set = obstaclesFromFile({ v: 1, sites: { t: { r: [[circle(900, 0, 250)]] } } }, 't')!
    const f = computeDeflectedField(set, 0, 1, opts)
    const left = sampleField(f, 780, -280)
    const right = sampleField(f, 1020, -280)
    expect(left.u).toBeLessThan(right.u)
    expect(speed(f, 600, 0)).toBeGreaterThan(speed(f, 900, 0))
  })

  it('behandelt ein Riff, das den Platz enthält, wie Wasser', () => {
    const set = obstaclesFromFile({ v: 1, sites: { t: { r: [[circle(0, 0, 400)]] } } }, 't')!
    expect(set.polys[0].role).toBe('ignored')
    const f = computeDeflectedField(set, 0, 1, opts)
    expect(maskAt(f, 0, 0)).toBe(0)
    const g = sampleField(f, 0, 0)
    expect(g.u).toBeCloseTo(0)
    expect(g.v).toBeCloseTo(1)
    expect(speed(f, 200, 100)).toBeCloseTo(1)
  })

  it('bremst ein Riff bis 150 m vom Platz nicht', () => {
    const set = obstaclesFromFile({ v: 1, sites: { t: { r: [[circle(0, 400, 280)]] } } }, 't')!
    expect(set.polys[0].role).toBe('near')
    const f = computeDeflectedField(set, 1, 0, opts)
    expect(maskAt(f, 0, 400)).toBe(3)
    expect(speed(f, 0, 400)).toBeGreaterThan(0.75)
  })

  it('sperrt Land auch innerhalb eines ignorierten Riffs', () => {
    const set = obstaclesFromFile({ v: 1, sites: { t: { r: [[circle(0, 0, 600)]], l: [[circle(200, 200, 80)]] } } }, 't')!
    const f = computeDeflectedField(set, 0, 1, opts)
    expect(maskAt(f, 200, 200)).toBe(1)
    expect(sampleField(f, 200, 200)).toEqual({ u: 0, v: 0 })
    expect(speed(f, 0, 0)).toBeGreaterThan(0.5)
  })
})
