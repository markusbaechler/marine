
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { computeReefFlow, domainCoversView, domainForView, traceStreamlines, maskAtM } from './reefFlow'
import { obstaclesFromTiles, parseTile, parseTileIndex, tilesForBounds, metresPerDegLon } from './reefTiles'
import { readFileSync as rf } from 'node:fs'

const dir = 'public/data/mv/reef-tiles'
const index = parseTileIndex(JSON.parse(readFileSync(dir + '/index.json', 'utf8')))!

function tilesAround(lat: number, lon: number, halfM: number) {
  const kx = metresPerDegLon(lat)
  const b = { west: lon - halfM / kx, east: lon + halfM / kx, south: lat - halfM / 110540, north: lat + halfM / 110540 }
  const keys = tilesForBounds(index, b)
  return { b, tiles: keys.map((k) => parseTile(JSON.parse(readFileSync(dir + '/' + k + '.json', 'utf8')))) }
}

describe('v54 Strömung über das ganze Bild', () => {
  it('Rechengebiet deckt den sichtbaren Ausschnitt bei Zoom 14.1 und beim Herauszoomen ab', () => {
    // 390x844, Bild ca. 68 % der Höhe: etwa 366 x 570 px. MapLibre-Zoom 14.1 entspricht rund 4.6 m/px.
    const mpp = 4.6
    const view = { west: -183 * mpp, east: 183 * mpp, south: -285 * mpp, north: 285 * mpp }
    const d = domainForView(view)
    expect(domainCoversView(d, view, 0)).toBe(true)
    expect(d.halfM).toBeGreaterThan(1300)
    // Herauszoomen um zwei Stufen: Ausschnitt viermal so gross
    const wide = { west: view.west * 4, east: view.east * 4, south: view.south * 4, north: view.north * 4 }
    expect(domainCoversView(d, wide, 0)).toBe(false)
    const d2 = domainForView(wide)
    expect(domainCoversView(d2, wide, 0)).toBe(true)
    // Verschoben: Gebiet folgt dem Ausschnitt
    const panned = { west: 2000, east: 2000 + 1680, south: -1000, north: 1600 }
    const d3 = domainForView(panned)
    expect(d3.cx).toBeCloseTo(2840, 0)
    expect(domainCoversView(d3, panned, 0)).toBe(true)
  })

  it('Fish Head: Riffe weiter als 320 m vom Pin sind im Gebiet enthalten und lenken die Strömung um', () => {
    const lat = 3.94452
    const lon = 72.93182
    const { b, tiles } = tilesAround(lat, lon, 3000)
    expect(tiles.length).toBeGreaterThan(0)
    const { set } = obstaclesFromTiles('osm-663869884', tiles, lat, lon, b)
    const reefs = set.polys.filter((p) => p.kind === 'reef')
    expect(reefs.length).toBeGreaterThan(0)
    const distToReef = (ring: [number, number][]) => Math.min(...ring.map(([x, y]) => Math.hypot(x, y)))
    const beyond = reefs.filter((p) => distToReef(p.rings[0]) > 320)
    expect(beyond.length).toBeGreaterThan(0)
    const view = { west: -900, east: 900, south: -1400, north: 1400 }
    const d = domainForView(view)
    const f = computeReefFlow(set, 0.3, -1, { halfM: d.halfM, originX: d.cx, originY: d.cy })
    expect(f.reefInDomain).toBe(true)
    expect(f.reefNearSite).toBe(false)
    // Stromlinien reichen bis an den Bildrand: Punkte nahe allen vier Rändern des Ausschnitts
    const lines = traceStreamlines(f, 80)
    const pts = lines.flatMap((l) => l.pts.map((p) => ({ x: p.x + f.originX, y: p.y + f.originY })))
    expect(pts.some((p) => p.x < view.west + 120)).toBe(true)
    expect(pts.some((p) => p.x > view.east - 120)).toBe(true)
    expect(pts.some((p) => p.y < view.south + 120)).toBe(true)
    expect(pts.some((p) => p.y > view.north - 120)).toBe(true)
    // Land wird nicht durchströmt
    for (const l of lines) for (const p of l.pts) expect(maskAtM(f, p.x, p.y)).not.toBe(1)
  })

  it('Kacheln bleiben klein genug für das Nachladen', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json')
    expect(files.length).toBeGreaterThan(100)
    const max = Math.max(...files.map((f) => rf(dir + '/' + f).length))
    expect(max).toBeLessThan(200_000)
  })

  it('kein eigener Ring am Aufteilungspunkt', () => {
    const src = readFileSync('src/components/mv/MvReefFlowOverlay.tsx', 'utf8')
    expect(src).not.toContain('pulsierender Ring')
    expect(src).not.toMatch(/arc\(p\.x, p\.y, 8 \+ pulse/)
    expect(src).not.toContain('strokeStyle = \'rgba(255,255,255,0.95)\'')
  })
})
