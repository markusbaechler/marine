import { describe, expect, it } from 'vitest'
import { computeWaypointEtas, matchForecastHourIndex, summarizePassageWeather, type PassageWeatherPoint } from './routeWeather'
import { isWakeLockSupported, shouldKeepScreenAwake } from './wakeLock'
import { cogVectorLengthForZoomNm } from './navCourse'

describe('routeWeather ETA & Stunden-Zuordnung', () => {
  const wps = [
    { id: '1', name: 'Start', lat: 43.0, lon: 16.0 },
    { id: '2', name: 'Mitte', lat: 43.1, lon: 16.0 }, // ~6 nm Nord
    { id: '3', name: 'Ziel', lat: 43.2, lon: 16.0 },  // ~12 nm Nord
  ]

  it('berechnet kumulierte Distanz und ETA bei 6 kn korrekt', () => {
    const start = Date.parse('2026-12-22T08:00:00Z')
    const etas = computeWaypointEtas(wps, start, 6)
    expect(etas).toHaveLength(3)
    expect(etas[0].cumNm).toBe(0)
    expect(etas[0].etaMs).toBe(start)
    expect(etas[1].cumNm).toBeCloseTo(6.0, 1)
    expect((etas[1].etaMs - start) / 3600000).toBeCloseTo(1.0, 1)
    expect((etas[2].etaMs - start) / 3600000).toBeCloseTo(2.0, 1)
    expect(Math.round(etas[1].courseDeg)).toBe(0)
  })

  it('ordnet ETA der naechsten Prognosestunde zu und erkennt > 72 h', () => {
    const times = ['2026-12-22T08:00', '2026-12-22T09:00', '2026-12-22T10:00']
    expect(matchForecastHourIndex(times, Date.parse('2026-12-22T09:20'))).toEqual({ idx: 1, beyond72h: false })
    expect(matchForecastHourIndex(times, Date.parse('2026-12-22T09:40'))).toEqual({ idx: 2, beyond72h: false })
    expect(matchForecastHourIndex(times, Date.parse('2026-12-25T15:00')).beyond72h).toBe(true)
  })

  it('bildet Gesamturteil fuer den Toern', () => {
    const base: PassageWeatherPoint = {
      index: 0,
      id: '1',
      name: 'WP 1',
      lat: 43,
      lon: 16,
      legNm: 0,
      cumNm: 12,
      courseDeg: 90,
      etaMs: 0,
      eta: new Date(0),
      beyond72h: false,
      windKn: 10,
      gustKn: 14,
      windDir: 90,
      waveHeightM: 0.6,
      wavePeriodS: 5,
      precipMm: 0.2,
      tempC: 20,
      flagged: false,
    }
    expect(summarizePassageWeather([base], 6).verdict).toBe('good')
    expect(summarizePassageWeather([{ ...base, gustKn: 23 }], 6).verdict).toBe('moderate')
    expect(summarizePassageWeather([{ ...base, waveHeightM: 2.3 }], 6).verdict).toBe('caution')
  })
})

describe('wakeLock & cogVectorLengthForZoomNm', () => {
  it('prueft Wake-Lock-Bedingungen und Browser-Support ohne Absturz', () => {
    expect(isWakeLockSupported({})).toBe(false)
    expect(isWakeLockSupported({ wakeLock: { request: async () => ({} as WakeLockSentinel) } as WakeLock })).toBe(true)
    expect(shouldKeepScreenAwake({ userPref: false, anchorWatching: true, tripRecording: false })).toBe(true)
    expect(shouldKeepScreenAwake({ userPref: true, anchorWatching: false, tripRecording: false })).toBe(true)
    expect(shouldKeepScreenAwake({ userPref: false, anchorWatching: false, tripRecording: false })).toBe(false)
  })

  it('skaliert COG-Vektor dynamisch mit dem Zoom', () => {
    const far = cogVectorLengthForZoomNm(9, 43, 6)
    const near = cogVectorLengthForZoomNm(14, 43, 6)
    expect(far).toBeGreaterThan(near * 10)
    expect(near).toBeGreaterThan(0.1)
  })
})
