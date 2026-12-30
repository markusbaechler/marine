import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DiveConditionsSheet } from '../components/DiveConditionsSheet'
import { ReefSplitDiagram } from '../components/ReefSplitDiagram'
import fs from 'node:fs'
import path from 'node:path'
import { isPointOnLand, type WorldLandRing } from './worldLand'
import { describe, expect, it } from 'vitest'
import {
  analyzeFlowTrend,
  analyzeTides,
  buildDivePlan,
  cardinalDirection,
  classifyAtollFlow,
  classifyCurrentStrength,
  computeReefSplit,
  currentConfidence,
  pointInPolygon,
  smoothCurrentCells,
  kmhToKn,
  kmhToMs,
  oceanDirToUV,
  sampleCurrentGridAt,
  FALLBACK_LAND_POLYGONS,
  getSmoothedCellsForHour,
  currentSpeedColor,
  currentLegendStops,
  currentWashRgba,
  currentFilamentColors,
  uvToDirDeg,
  type HourlyCurrentPoint,
  type ViewportCurrentGrid,
} from './oceanCurrents'
import { CURATED_DIVE_SITES, dedupeDiveSites, searchDiveSites, type DiveSite } from './diveSites'

function makeHour(hour: number, velKn: number, seaLevelM: number): HourlyCurrentPoint {
  const hh = String(hour).padStart(2, '0')
  return {
    time: '2026-12-27T' + hh + ':00',
    velocityKn: velKn,
    velocityMs: (velKn * 1.852) / 3.6,
    directionDeg: 270,
    seaLevelM,
    waveHeightM: 0.7,
    sstC: 29.1,
    strength: classifyCurrentStrength(velKn),
  }
}

describe('oceanCurrents unit conversion & classification', () => {
  it('converts km/h accurately to kn and m/s', () => {
    expect(kmhToKn(1.852)).toBeCloseTo(1.0, 4)
    expect(kmhToMs(3.6)).toBeCloseTo(1.0, 4)
    expect(kmhToKn(-5)).toBe(0)
  })

  it('classifies realistic dive current strengths', () => {
    expect(classifyCurrentStrength(0.1)).toBe('weak')
    expect(classifyCurrentStrength(0.3)).toBe('moderate')
    expect(classifyCurrentStrength(0.79)).toBe('moderate')
    expect(classifyCurrentStrength(0.8)).toBe('strong')
    expect(classifyCurrentStrength(1.49)).toBe('strong')
    expect(classifyCurrentStrength(1.5)).toBe('very_strong')
  })

  it('maps oceanographic toward direction to (u, v) and compass labels', () => {
    const west = oceanDirToUV(1.0, 270)
    expect(west.u).toBeCloseTo(-1.0, 4)
    expect(west.v).toBeCloseTo(0, 4)
    expect(uvToDirDeg(west.u, west.v)).toBeCloseTo(270, 2)
    expect(cardinalDirection(315, 'de')).toBe('NW')
    expect(cardinalDirection(90, 'de')).toBe('O')
    expect(cardinalDirection(90, 'en')).toBe('E')
  })

  it('classifies incoming vs outgoing atoll flow on east & west rims', () => {
    const eastIn = classifyAtollFlow(256, 'east', 'rising', 'de')
    expect(eastIn.kind).toBe('incoming')
    expect(eastIn.label).toBe('Einströmend')
    const eastOut = classifyAtollFlow(95, 'east', 'falling', 'de')
    expect(eastOut.kind).toBe('outgoing')
    const westIn = classifyAtollFlow(90, 'west', 'rising', 'de')
    expect(westIn.kind).toBe('incoming')
  })

  it('builds actionable dynamic dive plan with opposite entry edge & gear', () => {
    const kudarah = CURATED_DIVE_SITES.find((s) => s.id === 'mv-sa-kudarah-thila')!
    const plan = buildDivePlan(kudarah, 256, 1.1, 'de')
    expect(plan.comingFromCard).toBe('ONO')
    expect(plan.goingToCard).toBe('WSW')
    expect(plan.entryAdvice).toContain('ONO')
    expect(plan.entryAdvice).toContain('WSW')
    expect(plan.recommendedGear).toContain('SMB (Boje)')
    expect(plan.recommendedGear).toContain('Strömungshaken')
    const conf = currentConfidence(kudarah, 'de')
    expect(conf.segments).toBe(2)
  })

  it('detects tide highs, lows and rising/falling state', () => {
    const msl = [0.6, 0.78, 0.88, 0.92, 0.85, 0.7, 0.5, 0.35, 0.25, 0.2, 0.3, 0.48, 0.68, 0.84, 0.95, 0.88, 0.72, 0.5, 0.32, 0.22, 0.18, 0.28, 0.45, 0.62]
    const hourly = msl.map((m, i) => makeHour(i, 0.9, m))
    const tide = analyzeTides(hourly, 10)
    expect(tide.state).toBe('rising')
    expect(tide.nextHigh?.hourLabel).toBe('14:00')
    expect(tide.nextLow?.hourLabel).toBe('20:00')
    expect(tide.extremaByDay['2026-12-27']?.length).toBeGreaterThanOrEqual(3)
  })

  it('computes flow trend accurately', () => {
    const inc = [0.4, 0.4, 0.5, 0.9, 1.0, 1.1, 1.2, 1.2, 1.2].map((v, i) => makeHour(i, v, 0.5))
    expect(analyzeFlowTrend(inc, 0)).toBe('increasing')
    const dec = [1.3, 1.2, 1.2, 0.7, 0.6, 0.5, 0.5, 0.5, 0.4].map((v, i) => makeHour(i, v, 0.5))
    expect(analyzeFlowTrend(dec, 0)).toBe('decreasing')
    const hold = [0.9, 0.95, 0.9, 0.92, 0.95, 0.9, 0.88, 0.9, 0.92].map((v, i) => makeHour(i, v, 0.5))
    expect(analyzeFlowTrend(hold, 0)).toBe('holds')
  })

  it('bilinearly interpolates viewport current grid', () => {
    const grid: ViewportCurrentGrid = {
      cols: 2,
      rows: 2,
      south: 3.5,
      west: 72.9,
      north: 3.6,
      east: 73.0,
      fetchedAt: Date.now(),
      maxKn: 1.0,
      medianKn: 1.0,
      cells: [
        { lat: 3.5, lon: 72.9, velocityKn: 1.0, directionDeg: 270, valid: true },
        { lat: 3.5, lon: 73.0, velocityKn: 1.0, directionDeg: 270, valid: true },
        { lat: 3.6, lon: 72.9, velocityKn: 1.0, directionDeg: 270, valid: true },
        { lat: 3.6, lon: 73.0, velocityKn: 1.0, directionDeg: 270, valid: true },
      ],
    }
    const s = sampleCurrentGridAt(grid, 3.55, 72.95)
    expect(s).not.toBeNull()
    expect(s!.speedKn).toBeCloseTo(1.0, 3)
    expect(s!.directionDeg).toBeCloseTo(270, 2)
  })
})

describe('curated dive sites & enriched metadata', () => {
  it('includes Dhigurah & South Ari Atoll sites with depth, difficulty & highlights', () => {
    const names = CURATED_DIVE_SITES.map((s) => s.name)
    for (const req of [
      'Dhangethi Thila',
      'Thinfushi Ethere Thila',
      'Kudarah Thila',
      'Broken Rock',
      'Dhigurah Thila',
      'Dhigurah Arches',
      'Dhigurah Corner',
      'Dhigurah Beyru (Whale Shark Reef)',
      'Hudhu Thila',
      'Maaya Thila',
    ]) {
      expect(names).toContain(req)
    }
    for (const s of CURATED_DIVE_SITES) {
      expect(s.topDepthM).toBeGreaterThan(0)
      expect(s.maxDepthM).toBeGreaterThanOrEqual(s.topDepthM)
      expect(s.highlightsDe.length).toBeGreaterThanOrEqual(3)
      expect(s.highlightsEn.length).toBeGreaterThanOrEqual(3)
    }
  })

  it('finds worldwide sites but never bypasses the Maldives pilot via v1 search', () => {
    expect(searchDiveSites('Bali').length).toBeGreaterThan(0)
    expect(searchDiveSites('Dhangethi')).toEqual([])
    expect(searchDiveSites('Kudarah')).toEqual([])
    expect(searchDiveSites('Dhigurah')).toEqual([])
  })
})

describe('reef splits & land polygon masking', () => {
  it('computes split point, both split flanks and lee accurately from live current', () => {
    const kudarah = CURATED_DIVE_SITES.find((s) => s.id === 'mv-sa-kudarah-thila')!
    const sp = computeReefSplit(270, 0.9, kudarah, 'de')
    expect(sp.incomingFromDeg).toBe(90)
    expect(sp.splitPointCard).toBe('O')
    expect(sp.leeCard).toBe('W')
    expect(sp.leftSplitDeg).toBe(215)
    expect(sp.rightSplitDeg).toBe(325)
    expect(sp.splitIntensity).toBe('strong')
    expect(sp.leftSplitLabel).toContain('-Split')
    expect(sp.rightSplitLabel).toContain('-Split')
  })

  it('detects points inside vs outside an island polygon', () => {
    const sq: [number, number][] = [[72.91, 3.51], [72.93, 3.51], [72.93, 3.53], [72.91, 3.53], [72.91, 3.51]]
    expect(pointInPolygon(72.92, 3.52, sq)).toBe(true)
    expect(pointInPolygon(72.95, 3.52, sq)).toBe(false)
  })
})

describe('vector-field smoothing & dive-site spatial deduplication', () => {
  it('smooths noisy opposite lagoon cells into a coherent regional current', () => {
    const raw = [
      { lat: 3.5, lon: 72.85, velocityKn: 0.7, directionDeg: 250, valid: true },
      { lat: 3.5, lon: 72.95, velocityKn: 0.5, directionDeg: 270, valid: true },
      { lat: 3.5, lon: 73.05, velocityKn: 0.65, directionDeg: 300, valid: true },
      { lat: 3.6, lon: 72.85, velocityKn: 0.6, directionDeg: 260, valid: true },
      // Ein einzelner schwacher verrauschter Gegen-Wirbel mitten im Atoll:
      { lat: 3.6, lon: 72.95, velocityKn: 0.2, directionDeg: 90, valid: true },
      { lat: 3.6, lon: 73.05, velocityKn: 0.55, directionDeg: 290, valid: true },
      { lat: 3.7, lon: 72.85, velocityKn: 0.5, directionDeg: 265, valid: true },
      { lat: 3.7, lon: 72.95, velocityKn: 0.5, directionDeg: 275, valid: true },
      { lat: 3.7, lon: 73.05, velocityKn: 0.55, directionDeg: 285, valid: true },
    ]
    const smoothed = smoothCurrentCells(raw, 3, 3)
    // Alle 9 Zellen zeigen jetzt kohaerent nach Westen (220°..320°), kein 90°-Ausreisser mehr!
    for (const c of smoothed) {
      expect(c.directionDeg).toBeGreaterThanOrEqual(220)
      expect(c.directionDeg).toBeLessThanOrEqual(320)
    }
  })

  it('deduplicates OSM dive sites near curated sites and near each other', () => {
    const curated = CURATED_DIVE_SITES.slice(0, 2)
    const osmDup: DiveSite = { ...curated[0], id: 'osm-1', name: 'Duplicate Nearby', lat: curated[0].lat + 0.001, lon: curated[0].lon, source: 'osm' }
    const osmFar1: DiveSite = { ...curated[0], id: 'osm-2', name: 'Far Reef A', lat: 3.40, lon: 72.70, source: 'osm' }
    const osmFar2: DiveSite = { ...curated[0], id: 'osm-3', name: 'Far Reef B', lat: 3.4005, lon: 72.7005, source: 'osm' }
    const out = dedupeDiveSites(curated, [osmDup, osmFar1, osmFar2])
    expect(out.map((s) => s.id)).toEqual([curated[0].id, curated[1].id, 'osm-2'])
  })
})

describe('global land mask & strict null-land-cell handling', () => {
  it('never fills invalid (land) cells during smoothCurrentCells and returns null in sampleCurrentGridAt', () => {
    const cells = [
      { lat: 10, lon: 60, velocityKn: 0.8, directionDeg: 250, valid: true },
      { lat: 10, lon: 70, velocityKn: 0, directionDeg: 0, valid: false },
      { lat: 20, lon: 60, velocityKn: 0, directionDeg: 0, valid: false },
      { lat: 20, lon: 70, velocityKn: 0, directionDeg: 0, valid: false },
    ]
    const smoothed = smoothCurrentCells(cells, 2, 2)
    expect(smoothed[0].valid).toBe(true)
    expect(smoothed[1].valid).toBe(false)
    expect(smoothed[1].velocityKn).toBe(0)
    expect(smoothed[3].valid).toBe(false)
    const grid: ViewportCurrentGrid = {
      cols: 2, rows: 2, south: 10, west: 60, north: 20, east: 70,
      cells: smoothed, fetchedAt: Date.now(), maxKn: 0.8, medianKn: 0.8,
    }
    // Coastal point near valid water corner interpolates cleanly (no 300km coastal dead zone!)
    expect(sampleCurrentGridAt(grid, 12, 62)?.speedKn).toBeGreaterThan(0.5)
    // All-land grid still strictly returns null
    const allLand: ViewportCurrentGrid = {
      ...grid,
      cells: grid.cells.map((c) => ({ ...c, valid: false, velocityKn: 0 })),
    }
    expect(sampleCurrentGridAt(allLand, 15, 65)).toBeNull()
  })

  it('accurately detects continents (Iran, India, Saudi Arabia, Switzerland) vs open ocean', () => {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'public/data/world-land-50m.json'), 'utf8')
    const rings = JSON.parse(raw) as WorldLandRing[]
    expect(rings.length).toBeGreaterThan(500)
    expect(isPointOnLand(32.0, 53.0, [], rings)).toBe(true) // Iran
    expect(isPointOnLand(21.0, 78.0, [], rings)).toBe(true) // India
    expect(isPointOnLand(24.0, 45.0, [], rings)).toBe(true) // Saudi Arabia
    expect(isPointOnLand(46.8, 8.2, [], rings)).toBe(true)  // Switzerland
    expect(isPointOnLand(12.0, 65.0, [], rings)).toBe(false) // Arabian Sea
    expect(isPointOnLand(3.55, 72.95, [], rings)).toBe(false) // Maldives
  })

  it('detects Dhigurah town streets as land and places ZERO curated dive sites on land', () => {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'public/data/world-land-50m.json'), 'utf8')
    const worldRings = JSON.parse(raw) as WorldLandRing[]
    expect(isPointOnLand(3.5335, 72.9275, FALLBACK_LAND_POLYGONS, worldRings)).toBe(true)
    expect(isPointOnLand(3.5432, 72.9348, FALLBACK_LAND_POLYGONS, worldRings)).toBe(false)
    for (const site of CURATED_DIVE_SITES) {
      expect(
        isPointOnLand(site.lat, site.lon, FALLBACK_LAND_POLYGONS, worldRings),
        `Dive site ${site.id} (${site.name}) at (${site.lat}, ${site.lon}) must not sit on land`
      ).toBe(false)
    }
  })

  it('renders DiveConditionsSheet and ReefSplitDiagram cleanly even for minimal/legacy OSM dive sites with missing optional fields', () => {
    const legacyOsmSite = {
      id: 'osm-legacy-1',
      name: 'Legacy OSM Reef',
      region: 'OpenStreetMap',
      lat: 3.55,
      lon: 72.93,
      siteType: 'reef',
      depthRange: '5–25 m',
      topDepthM: undefined,
      maxDepthM: undefined,
      difficulty: 'intermediate',
      currentExposure: 'medium',
      highlightsDe: undefined,
      highlightsEn: undefined,
      noteDe: '',
      noteEn: '',
    } as unknown as DiveSite

    const sheetHtml = renderToStaticMarkup(
      createElement(DiveConditionsSheet, {
        site: legacyOsmSite,
        onClose: () => {},
        onAddToRoute: () => {},
        lang: 'de',
      })
    )
    expect(sheetHtml).toContain('Legacy OSM Reef')

    const splitHtml = renderToStaticMarkup(
      createElement(ReefSplitDiagram, {
        site: legacyOsmSite,
        directionDeg: Number.NaN,
        velocityKn: Number.NaN,
        strength: 'weak',
        lang: 'de',
      })
    )
    expect(splitHtml).toContain('svg')
    expect(splitHtml).not.toContain('NaN')
  })

  it('smooths 48h hourly grid slices while strictly preserving null land cells and returns basemap-aware speed colors', () => {
    const h0 = [
      { lat: 10, lon: 60, velocityKn: 0.6, directionDeg: 250, valid: true },
      { lat: 10, lon: 70, velocityKn: 0, directionDeg: 0, valid: false },
      { lat: 20, lon: 60, velocityKn: 0.7, directionDeg: 260, valid: true },
      { lat: 20, lon: 70, velocityKn: 0.65, directionDeg: 255, valid: true },
    ]
    const h12 = [
      { lat: 10, lon: 60, velocityKn: 1.4, directionDeg: 90, valid: true },
      { lat: 10, lon: 70, velocityKn: 0, directionDeg: 0, valid: false },
      { lat: 20, lon: 60, velocityKn: 1.2, directionDeg: 100, valid: true },
      { lat: 20, lon: 70, velocityKn: 1.3, directionDeg: 95, valid: true },
    ]
    const grid: ViewportCurrentGrid = {
      cols: 2, rows: 2, south: 10, west: 60, north: 20, east: 70,
      cells: smoothCurrentCells(h0, 2, 2),
      fetchedAt: Date.now(), maxKn: 0.7, medianKn: 0.65,
      hours: ['2026-12-27T22:00', '2026-12-28T10:00'],
      hourlyCells: [h0, h12],
    }
    const s0 = getSmoothedCellsForHour(grid, 0)
    const s1 = getSmoothedCellsForHour(grid, 1)
    expect(s0[1].valid).toBe(false)
    expect(s1[1].valid).toBe(false)
    expect(s1[0].velocityKn).toBeGreaterThan(1.0)
    // Valid-corner coastal interpolation avoids coastal dead zones while preserving land cell valid=false
    expect(sampleCurrentGridAt(grid, 11, 69.5, 1)?.speedKn).toBeGreaterThan(0.5)
    expect(currentWashRgba(1.0, false)[3]).toBeGreaterThan(30)
    expect(currentFilamentColors(1.2, true).dot).toBe('#f0f9ff')
    expect(sampleCurrentGridAt(grid, 12, 61, 1)?.speedKn).toBeGreaterThan(1.0)

    expect(currentSpeedColor(0.3, false)).toBe('#0ea5e9')
    expect(currentSpeedColor(0.8, false)).toBe('#0d9488')
    expect(currentSpeedColor(1.2, false)).toBe('#2563eb')
    expect(currentSpeedColor(1.8, false)).toBe('#7c3aed')
    expect(currentSpeedColor(0.3, true)).toBe('#7dd3fc')
    expect(currentSpeedColor(1.8, true)).toBe('#c084fc')
    expect(currentLegendStops(false).length).toBe(4)
  })
})
