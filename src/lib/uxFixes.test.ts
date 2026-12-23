import { describe, expect, it } from 'vitest'
import { latestAlplakesDaily } from './waterTemp'
import { filterRoutesByWorld, inferRouteWorld, routeWorld, upsertSavedRoute, type SavedRoute } from './savedRoutes'
import { pegelMaxGapMs, splitGaps, type WaterTempHistory } from './lakeHistory'

const hist: WaterTempHistory = {
  generatedAt: '2026-12-23T03:00:00Z',
  source: 'test',
  depthM: 1,
  unit: 'degC',
  latest: null,
  years: {
    '2025': [{ m: 12, d: 31, v: 9.5 }],
    '2026': [
      { m: 12, d: 21, v: 10.91 },
      { m: 12, d: 22, v: 10.83 },
      { m: 12, d: 23, v: 10.75 },
      { m: 12, d: 24, v: 10.69 },
      { m: 12, d: 26, v: 10.58 },
    ],
  },
}

describe('Gemeinsame Alplakes-Wassertemperatur', () => {
  it('nimmt den juengsten echten Tageswert bis heute, keine Vorhersage und keine Schaetzung', () => {
    const r = latestAlplakesDaily(hist, { y: 2026, m: 12, d: 23 })
    expect(r).toEqual({ value: 10.75, date: '2026-12-23' })
    expect(r!.value).not.toBe(8)
  })

  it('faellt auf den letzten Tag des Vorjahres zurueck, wenn das aktuelle Jahr noch leer ist', () => {
    const r = latestAlplakesDaily({ ...hist, years: { '2025': hist.years['2025'] } }, { y: 2026, m: 1, d: 1 })
    expect(r?.value).toBe(9.5)
  })

  it('liefert null, wenn keine Alplakes-Daten vorhanden sind', () => {
    expect(latestAlplakesDaily({ ...hist, years: {} }, { y: 2026, m: 12, d: 23 })).toBeNull()
  })
})

describe('Gespeicherte Toerns nach Revier', () => {
  const lago = [
    { id: 'a', name: 'Ascona', lat: 46.154, lon: 8.773 },
    { id: 'b', name: 'Brissago', lat: 46.12, lon: 8.71 },
  ]
  const sea = [
    { id: 'm', name: 'Male', lat: 4.1755, lon: 73.5093 },
    { id: 'k', name: 'Kiel', lat: 54.32, lon: 10.14 },
  ]

  it('leitet das Revier aus dem ersten Wegpunkt ab', () => {
    expect(inferRouteWorld(lago)).toBe('lake')
    expect(inferRouteWorld(sea)).toBe('sea')
    expect(inferRouteWorld([])).toBe('sea')
  })

  it('nutzt gespeichertes world, sonst die Ableitung (alte Eintraege)', () => {
    const legacy: SavedRoute = { id: '1', name: 'alt', updatedAt: 1, waypoints: lago }
    expect(routeWorld(legacy)).toBe('lake')
    expect(routeWorld({ ...legacy, world: 'sea' })).toBe('sea')
  })

  it('speichert das Revier und filtert Dieses Revier vs. Alle', () => {
    const r1 = upsertSavedRoute([], { waypoints: lago, now: 1000 }).routes
    const r2 = upsertSavedRoute(r1, { waypoints: sea, now: 2000 }).routes
    expect(r2.find((r) => r.waypoints[0].id === 'a')?.world).toBe('lake')
    expect(filterRoutesByWorld(r2, 'sea')).toHaveLength(1)
    expect(filterRoutesByWorld(r2, 'lake')).toHaveLength(1)
    expect(filterRoutesByWorld(r2, 'all')).toHaveLength(2)
  })
})

describe('Seepegel: kurze Sensorluecken ueberbruecken', () => {
  const h = 3600000
  const pts = [
    { t: 0, v: 192.6 },
    { t: 1 * h, v: 192.6 },
    { t: 30 * h, v: 192.5 },
    { t: 31 * h, v: 192.5 },
    { t: 100 * h, v: 192.4 },
  ]

  it('verbindet in 30 T Luecken bis 48 h und trennt nur mehrtaegige Ausfaelle', () => {
    expect(pegelMaxGapMs(30)).toBe(48 * h)
    const segs = splitGaps(pts, pegelMaxGapMs(30))
    expect(segs).toHaveLength(2)
    expect(segs[0]).toHaveLength(4)
  })

  it('behaelt fuer 90/360 T die bisherige Schwelle von 3 Tagen', () => {
    expect(pegelMaxGapMs(90)).toBe(3 * 86400000)
    expect(pegelMaxGapMs(360)).toBe(3 * 86400000)
  })
})
