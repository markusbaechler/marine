import { describe, expect, it } from 'vitest'
import { formatPoiDistance, LAGO_SHORE_RULE, LAGO_SKIPPER_POIS, SEA_SKIPPER_POIS, windShelterHint } from './skipperPois'
import { bboxForRouteOrView, LAGO_OFFLINE_BBOX, tilesForBbox, tileUrlsForCoords } from './offlinePack'
import { buildTripLogbookPrefill, formatElapsed } from './tripHelpers'

describe('skipperPois', () => {
  it('contains Lago fuel docks and guest restaurants plus 300m shore rule', () => {
    expect(LAGO_SKIPPER_POIS.filter((p) => p.category === 'fuel').length).toBeGreaterThanOrEqual(5)
    expect(LAGO_SKIPPER_POIS.filter((p) => p.category === 'gast').length).toBeGreaterThanOrEqual(5)
    expect(LAGO_SHORE_RULE.zoneMeters).toBe(300)
    expect(LAGO_SHORE_RULE.maxSpeedKmh).toBe(10)
  })
  it('computes wind shelter hints for Mediterranean anchorages', () => {
    const campo = SEA_SKIPPER_POIS.find((p) => p.id === 'sea-elba-campo')!
    expect(windShelterHint(campo, 315, true)).toContain('Geschützt bei NW')
    expect(windShelterHint(campo, 180, true)).toContain('Offen bei aktuellem Wind (S)')
  })
  it('formats Lago distance in km and Sea distance in sm', () => {
    const ascona = { lat: 46.156, lon: 8.773 }
    const cannobio = LAGO_SKIPPER_POIS.find((p) => p.id === 'lago-gast-cannobio')!
    expect(formatPoiDistance(ascona, cannobio, true)).toMatch(/km$/)
    const elba = { lat: 42.814, lon: 10.331 }
    const campo = SEA_SKIPPER_POIS.find((p) => p.id === 'sea-elba-campo')!
    expect(formatPoiDistance(elba, campo, true)).toMatch(/sm$/)
  })
})

describe('offlinePack', () => {
  it('generates capped tile coordinates and dual basemap+seamark URLs', () => {
    const tiles = tilesForBbox(LAGO_OFFLINE_BBOX, 10, 12, 55)
    expect(tiles.length).toBeGreaterThan(5)
    expect(tiles.length).toBeLessThanOrEqual(55)
    const urls = tileUrlsForCoords(tiles)
    expect(urls.length).toBe(tiles.length * 2)
    expect(urls[0]).toContain('tile.openstreetmap.org')
    expect(urls[1]).toContain('tiles.openseamap.org/seamark')
  })
  it('computes padded bounding box from route waypoints or fallback center', () => {
    const routeBox = bboxForRouteOrView([{ id: '1', name: 'A', lat: 42.8, lon: 10.3 }, { id: '2', name: 'B', lat: 42.5, lon: 10.6 }], { lat: 42.8, lon: 10.3 })
    expect(routeBox.minLat).toBeLessThan(42.5)
    expect(routeBox.maxLon).toBeGreaterThan(10.6)
    const viewBox = bboxForRouteOrView([], { lat: 42.814, lon: 10.331 })
    expect(viewBox.maxLat - viewBox.minLat).toBeCloseTo(0.36, 2)
  })
})

describe('tripHelpers', () => {
  it('formats elapsed seconds as MM:SS and HH:MM:SS', () => {
    expect(formatElapsed(72)).toBe('01:12')
    expect(formatElapsed(3665)).toBe('01:01:05')
  })
  it('builds LogbookPrefill with GPS and gracefully without GPS', () => {
    const withGps = buildTripLogbookPrefill({ summary: { distanceM: 4200, distanceKm: 4.2, distanceNm: 2.27, durationMin: 35, avgSpeedKn: 3.9, maxSpeedKn: 14, startHarbor: 'Ascona', endHarbor: 'Cannobio' }, elapsedSec: 2100, pointCount: 40 })
    expect(withGps.harborFrom).toBe('Ascona')
    expect(withGps.harborTo).toBe('Cannobio')
    expect(withGps.notes).toContain('4,2 km')
    const noGps = buildTripLogbookPrefill({ summary: { distanceM: 0, distanceKm: 0, distanceNm: 0, durationMin: 0, avgSpeedKn: 0, maxSpeedKn: 0, startHarbor: null, endHarbor: null }, elapsedSec: 1800, pointCount: 0 })
    expect(noGps.harborFrom).toBe('Ascona, Porto Patriziale')
    expect(noGps.notes).toContain('ohne GPS-Track')
    expect(noGps.notes).toContain('Dauer 30 min')
  })
})
