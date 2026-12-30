// v50 · Strömungsanimation: Vektor-/Partikelrechnung, Reglerstunden, Raster-Interpolation.
import { describe, expect, it } from 'vitest'
import type { MvHourlyPoint } from './conditions'
import {
  buildFlowField,
  clampSliderIndex,
  compassShort,
  dirToOf,
  flowGridUrl,
  gridRequests,
  legendChipText,
  nextPlaybackIndex,
  parseFlowGridResponse,
  particleSpeedPxPerSec,
  particleStep,
  sampleFlowGrid,
  sliderHours,
  spatialVariation,
  speedOf,
  vectorFromSpeedDir,
  type FlowGrid,
} from './currentFlow'

const T0 = Date.UTC(2026, 11, 30, 0, 0)

function pt(i: number, kn: number | null, dir: number | null): MvHourlyPoint {
  return {
    utcMs: T0 + i * 3600_000,
    windGfsKn: null, gustGfsKn: null, windDirGfsDeg: null, precipGfsMm: null,
    windEcmwfKn: null, gustEcmwfKn: null, windDirEcmwfDeg: null, precipEcmwfMm: null,
    currentKn: kn, currentDirToDeg: dir, seaLevelMslM: null, sstC: null,
    waveHeightM: null, wavePeriodS: null, waveDirDeg: null,
    swellHeightM: null, swellPeriodS: null, swellDirDeg: null,
  }
}

describe('currentFlow v50 Vektoren', () => {
  it('wandelt Geschwindigkeit und Setzrichtung in u/v um', () => {
    const n = vectorFromSpeedDir(2, 0)!
    expect(n.u).toBeCloseTo(0)
    expect(n.v).toBeCloseTo(2)
    const e = vectorFromSpeedDir(1, 90)!
    expect(e.u).toBeCloseTo(1)
    expect(e.v).toBeCloseTo(0)
    const w = vectorFromSpeedDir(0.6, 270)!
    expect(w.u).toBeCloseTo(-0.6)
    expect(dirToOf(w)).toBeCloseTo(270)
    expect(speedOf(vectorFromSpeedDir(1.3, 215)!)).toBeCloseTo(1.3)
    expect(vectorFromSpeedDir(null, 90)).toBeNull()
    expect(vectorFromSpeedDir(1, null)).toBeNull()
    expect(vectorFromSpeedDir(0, null)).toEqual({ u: 0, v: 0 })
  })

  it('lässt Partikel in Setzrichtung treiben (Bildschirm: y nach unten)', () => {
    const east = particleStep(vectorFromSpeedDir(1, 90)!, 1)
    expect(east.dx).toBeGreaterThan(0)
    expect(east.dy).toBeCloseTo(0)
    const north = particleStep(vectorFromSpeedDir(1, 0)!, 1)
    expect(north.dy).toBeLessThan(0)
    const south = particleStep(vectorFromSpeedDir(1, 180)!, 1)
    expect(south.dy).toBeGreaterThan(0)
    const west = particleStep(vectorFromSpeedDir(1, 270)!, 1)
    expect(west.dx).toBeLessThan(0)
  })

  it('skaliert das Tempo mit kn und hat bei Stillwasser ein sichtbares Minimum', () => {
    expect(particleSpeedPxPerSec(0)).toBeGreaterThan(0)
    expect(particleSpeedPxPerSec(1)).toBeGreaterThan(particleSpeedPxPerSec(0.3))
    expect(particleSpeedPxPerSec(2)).toBeGreaterThan(particleSpeedPxPerSec(1))
    expect(particleSpeedPxPerSec(10)).toBeLessThanOrEqual(70)
    const slack = particleStep({ u: 0, v: 0 }, 1, 270)
    expect(Math.hypot(slack.dx, slack.dy)).toBeCloseTo(particleSpeedPxPerSec(0))
    expect(slack.dx).toBeLessThan(0)
    expect(particleStep({ u: 0, v: 0 }, 1, null)).toEqual({ dx: 0, dy: 0 })
    const fast = particleStep(vectorFromSpeedDir(2, 90)!, 1)
    const slow = particleStep(vectorFromSpeedDir(0.3, 90)!, 1)
    expect(fast.dx).toBeGreaterThan(slow.dx)
  })

  it('beschriftet die Legende kurz', () => {
    expect(legendChipText(0.6, 270, 'de')).toBe('0.6 kn → W')
    expect(legendChipText(0.6, 90, 'de')).toBe('0.6 kn → O')
    expect(legendChipText(0.6, 90, 'en')).toBe('0.6 kn → E')
    expect(compassShort(315, 'de')).toBe('NW')
    expect(legendChipText(null, 10, 'de')).toBeNull()
  })
})

describe('currentFlow v50 Regler', () => {
  const points = Array.from({ length: 48 }, (_, i) => pt(i, 0.5, 250))
  it('bildet den Regler auf die Stunden ab jetzt bis +24 h ab', () => {
    const h = sliderHours(points, T0 + 5 * 3600_000 + 10 * 60_000)
    expect(h).toHaveLength(25)
    expect(h[0].utcMs).toBe(T0 + 5 * 3600_000)
    expect(h[24].utcMs).toBe(T0 + 29 * 3600_000)
    expect(clampSliderIndex(0, h.length)).toBe(0)
    expect(clampSliderIndex(7, h.length)).toBe(7)
    expect(clampSliderIndex(99, h.length)).toBe(24)
    expect(clampSliderIndex(-3, h.length)).toBe(0)
  })

  it('spielt bis zum Ende und springt dann auf jetzt zurück', () => {
    expect(nextPlaybackIndex(0, 25)).toEqual({ index: 1, stop: false })
    expect(nextPlaybackIndex(23, 25)).toEqual({ index: 24, stop: false })
    expect(nextPlaybackIndex(24, 25)).toEqual({ index: 0, stop: true })
  })
})

describe('currentFlow v50 Raster', () => {
  const mk = (lat: number, lon: number, kn: number[], dir: number[]) => ({
    latitude: lat,
    longitude: lon,
    hourly_units: { ocean_current_velocity: 'km/h', ocean_current_direction: '°' },
    hourly: { time: [T0 / 1000, T0 / 1000 + 3600], ocean_current_velocity: kn, ocean_current_direction: dir },
  })

  it('fragt 9 Punkte gebündelt ab', () => {
    expect(gridRequests(4, 72.8)).toHaveLength(9)
    const url = flowGridUrl(4, 72.8)
    expect(url.split('latitude=')[1].split('&')[0].split(',')).toHaveLength(9)
  })

  it('fasst doppelte Modellzellen zusammen und rechnet km/h in kn um', () => {
    const g = parseFlowGridResponse([mk(4, 72.8, [1.852, 1.852], [90, 90]), mk(4, 72.8, [1.852, 1.852], [90, 90])], 's', 4, 72.8, T0)!
    expect(g.cells).toHaveLength(1)
    expect(g.cells[0].kn[0]).toBeCloseTo(1)
  })

  it('interpoliert bilinear zwischen Zellmitten', () => {
    const json = [
      mk(4.1, 72.8, [1.852, 1.852], [90, 90]),
      mk(4.1, 72.9, [3.704, 3.704], [90, 90]),
      mk(4.0, 72.8, [1.852, 1.852], [90, 90]),
      mk(4.0, 72.9, [3.704, 3.704], [90, 90]),
    ]
    const g = parseFlowGridResponse(json, 's', 4.05, 72.85, T0)!
    const mid = sampleFlowGrid(g, 4.05, 72.85, T0)!
    expect(mid.u).toBeCloseTo(1.5)
    expect(sampleFlowGrid(g, 4.05, 72.8, T0)!.u).toBeCloseTo(1)
    expect(sampleFlowGrid(g, 4.05, 72.9, T0)!.u).toBeCloseTo(2)
    // ausserhalb auf den Rand begrenzt
    expect(sampleFlowGrid(g, 4.05, 72.0, T0)!.u).toBeCloseTo(1)
    const v = spatialVariation(g, [T0])
    expect(v.varies).toBe(true)
  })

  it('erkennt ein einheitliches Feld', () => {
    const json = [mk(4.1, 72.8, [1.852, 1.852], [90, 90]), mk(4.0, 72.9, [1.852, 1.852], [90, 90])]
    const g = parseFlowGridResponse(json, 's', 4.05, 72.85, T0)!
    expect(spatialVariation(g, [T0]).varies).toBe(false)
    expect(spatialVariation(null, [T0]).varies).toBe(false)
  })

  it('nimmt am Platz genau den Wert der Strömungsbox und fällt ohne Raster auf ein einheitliches Feld zurück', () => {
    const cond = {
      siteId: 's', lat: 4.05, lon: 72.85, fetchedAtUtcMs: T0, weatherModelsAvailable: [], marineAvailable: true,
      points: [pt(0, 0.8, 270)], staleStatus: 'fresh' as const, errorNote: null, retryAfterSec: null, fromCache: false, attributions: [],
    }
    const grid: FlowGrid = parseFlowGridResponse(
      [mk(4.1, 72.8, [1.852, 1.852], [90, 90]), mk(4.1, 72.9, [3.704, 3.704], [90, 90]), mk(4.0, 72.8, [1.852, 1.852], [90, 90]), mk(4.0, 72.9, [3.704, 3.704], [90, 90])],
      's', 4.05, 72.85, T0
    )!
    const f = buildFlowField(cond, grid, T0, 4.05, 72.85, true)
    expect(f.mode).toBe('interpolated')
    const at = f.sample(4.05, 72.85)!
    expect(at.u).toBeCloseTo(-0.8)
    expect(at.v).toBeCloseTo(0)
    // Gradient bleibt erhalten: östlich stärker nach Osten verschoben
    expect(f.sample(4.05, 72.9)!.u).toBeGreaterThan(f.sample(4.05, 72.8)!.u)
    const u = buildFlowField(cond, grid, T0, 4.05, 72.85, false)
    expect(u.mode).toBe('uniform')
    expect(u.sample(4.2, 73)).toEqual(u.site)
    const none = buildFlowField({ ...cond, points: [pt(0, null, null)] }, grid, T0, 4.05, 72.85, true)
    expect(none.mode).toBe('none')
  })
})
