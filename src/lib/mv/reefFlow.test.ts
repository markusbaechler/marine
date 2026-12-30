import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { computeReefFlow, traceStreamlines, maskAtM, velocityAt } from './reefFlow'
import { reefShapesFromFile, combineObstacles, shiftObstacles, metresBetween } from './reefShapes'
import { obstaclesFromFile, type ObstacleSet } from './flowObstacles'

const reefFile = JSON.parse(readFileSync('public/data/mv/reef-shapes.json', 'utf8'))
const osmFile = JSON.parse(readFileSync('public/data/mv/flow-obstacles.json', 'utf8'))
const sites = JSON.parse(readFileSync('public/data/mv/sites.v2.json', 'utf8')).sites as {
  siteId: string
  name: string
  quality?: string
  siteType?: string
  positions: { lat: number; lon: number }[]
}[]

function setFor(siteId: string): ObstacleSet {
  return combineObstacles(siteId, obstaclesFromFile(osmFile, siteId), reefShapesFromFile(reefFile, siteId))
}

describe('v53 Riffströmung', () => {
  it('Stromlinien teilen sich an einem Riff und laufen beidseitig herum', () => {
    const set: ObstacleSet = {
      siteId: 'test',
      polys: [{ kind: 'reef', rings: [Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * Math.PI * 2) * 220, Math.sin((i / 40) * Math.PI * 2) * 160] as [number, number])] }],
      hasReef: true,
      hasLand: false,
      siteInReef: false,
      siteOnLand: false,
    }
    const f = computeReefFlow(set, 0, -1, { n: 96, halfM: 1200 })
    const lines = traceStreamlines(f, 30)
    expect(lines.length).toBeGreaterThan(15)
    // Beide Seiten des Riffs werden umströmt
    const left = lines.some((l) => l.pts.some((p) => p.x < -240 && Math.abs(p.y) < 160))
    const right = lines.some((l) => l.pts.some((p) => p.x > 240 && Math.abs(p.y) < 160))
    expect(left && right).toBe(true)
    // Keine Stromlinie läuft durch das Riff
    for (const l of lines) for (const p of l.pts) expect(Math.hypot(p.x / 220, p.y / 160)).toBeGreaterThan(0.9)
    // Staupunkt auf der Luvseite (Anströmung nach Süden, also Norden des Riffs)
    expect(f.splits.length).toBe(1)
    expect(f.splits[0].y).toBeGreaterThan(80)
    // An den Flanken schneller als die Anströmung
    const flank = Math.max(Math.hypot(velocityAt(f, -260, 0).u, velocityAt(f, -260, 0).v), Math.hypot(velocityAt(f, 260, 0).u, velocityAt(f, 260, 0).v))
    expect(flank).toBeGreaterThan(1.1)
    // Lee hinter dem Riff abgeschwächt
    const lee = velocityAt(f, 0, -260)
    expect(Math.hypot(lee.u, lee.v)).toBeLessThan(0.8)
  })

  it('Land wird nie durchströmt (Maayafushi Kandu, Fesdhoo, Fish Head)', () => {
    for (const id of ['mv-na-maaya-fushi', 'osm-10185709789', 'osm-663869884']) {
      const set = setFor(id)
      for (const [ux, uy] of [[0, -1], [1, 0], [-0.7, 0.7]]) {
        const f = computeReefFlow(set, ux, uy)
        for (const l of traceStreamlines(f, 40)) for (const p of l.pts) expect(maskAtM(f, p.x, p.y)).not.toBe(1)
      }
    }
  })

  it('Fish Head: Riff nicht kartiert in der Nähe des Pins, kein verschobener Pin', () => {
    const r = reefShapesFromFile(reefFile, 'osm-663869884')
    expect(r).not.toBeNull()
    expect(r!.snap).toBeNull()
    const f = computeReefFlow(setFor('osm-663869884'), 0.5, 0.8)
    expect(f.reefNearSite).toBe(false)
  })

  it('Pin-Korrektur: nur ungefähre Lagen, 40–300 m, nur Riff/Thila, Originalkoordinaten bleiben', () => {
    const snaps = reefFile.snap as Record<string, [number, number, number]>
    expect(Object.keys(snaps).length).toBeGreaterThan(0)
    for (const [id, s] of Object.entries(snaps)) {
      const site = sites.find((x) => x.siteId === id)!
      expect(site, id).toBeTruthy()
      expect(site.quality).toBe('approximate')
      expect(['thila', 'reef']).toContain(site.siteType)
      expect(s[2]).toBeGreaterThanOrEqual(40)
      expect(s[2]).toBeLessThanOrEqual(300)
      const d = metresBetween(site.positions[0].lat, site.positions[0].lon, s[0], s[1])
      expect(Math.hypot(d.dx, d.dy)).toBeGreaterThan(20)
      expect(Math.hypot(d.dx, d.dy)).toBeLessThan(330)
    }
    // Originalposition von Fesdhoo thila unverändert in den Daten
    const fes = sites.find((x) => x.siteId === 'osm-10185709789')!
    expect(fes.positions[0].lat).toBeCloseTo(3.999581, 5)
    expect(fes.positions[0].lon).toBeCloseTo(72.785736, 5)
    expect(snaps['osm-10185709789']).toBeTruthy()
  })

  it('Verschiebung der Hindernisse auf den Anzeige-Pin', () => {
    const set: ObstacleSet = { siteId: 'x', polys: [{ kind: 'land', rings: [[[0, 0], [10, 0], [10, 10]]] }], hasReef: false, hasLand: true, siteInReef: false, siteOnLand: false }
    const moved = shiftObstacles(set, 5, -3)
    expect(moved.polys[0].rings[0][0]).toEqual([-5, 3])
    expect(set.polys[0].rings[0][0]).toEqual([0, 0])
  })
})
