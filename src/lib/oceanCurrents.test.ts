import { describe, expect, it } from 'vitest'
import {
  analyzeFlowTrend,
  analyzeTides,
  cardinalDirection,
  classifyCurrentStrength,
  kmhToKn,
  kmhToMs,
  oceanDirToUV,
  sampleCurrentGridAt,
  uvToDirDeg,
  type HourlyCurrentPoint,
  type ViewportCurrentGrid,
} from './oceanCurrents'
import { CURATED_DIVE_SITES, searchDiveSites } from './diveSites'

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
    expect(s.speedKn).toBeCloseTo(1.0, 3)
    expect(s.directionDeg).toBeCloseTo(270, 2)
  })
})

describe('curated dive sites & search', () => {
  it('includes all South Ari Atoll sites from screenshot plus Mediterranean and Red Sea', () => {
    const names = CURATED_DIVE_SITES.map((s) => s.name)
    for (const req of [
      'Dhangethi Thila',
      'Thinfushi Ethere Thila',
      'Kudarah Thila',
      'Broken Rock',
      'Dhigurah Thila',
      'Dhigurah Arches',
      'Maaya Thila',
    ]) {
      expect(names).toContain(req)
    }
    const southAri = CURATED_DIVE_SITES.filter((s) => s.region === 'South Ari Atoll')
    expect(southAri.length).toBeGreaterThanOrEqual(18)
  })

  it('finds dive sites by name and region', () => {
    expect(searchDiveSites('Dhangethi')[0]?.name).toBe('Dhangethi Thila')
    expect(searchDiveSites('Kudarah')[0]?.name).toBe('Kudarah Thila')
    expect(searchDiveSites('Broken Rock')[0]?.name).toBe('Broken Rock')
    expect(searchDiveSites('Elba').length).toBeGreaterThanOrEqual(2)
  })
})
