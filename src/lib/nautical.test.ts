import { describe, expect, it } from 'vitest'
import {
  crossTrackErrorNm,
  distNm,
  formatLatLon,
  isInLagoMaggiore,
  parseCoords,
  reciprocalDeg,
  relativeWind,
} from './geo'
import {
  exportEntriesCsv,
  exportEntriesJson,
  exportRouteGpx,
  exportRouteJson,
  exportTrackGpx,
  parseRouteImport,
} from './gpx'
import { AIS_DROP_MS, AIS_STALE_MS, isStaleVessel, parseAisRecord, pruneVessels } from './ais'
import type { Entry } from './types'

describe('Nautical geo helpers', () => {
  it('auto-detects Lago Maggiore bounds accurately', () => {
    expect(isInLagoMaggiore(46.152, 8.768)).toBe(true) // Ascona
    expect(isInLagoMaggiore(45.88, 8.54)).toBe(true) // Stresa
    expect(isInLagoMaggiore(43.3867, 16.2083)).toBe(false) // Split
    expect(isInLagoMaggiore(54.368, 10.15)).toBe(false) // Kieler Förde
  })

  it('computes nautical distance and reciprocal course', () => {
    const nm = distNm({ lat: 43.0, lon: 16.0 }, { lat: 44.0, lon: 16.0 })
    expect(nm).toBeCloseTo(60, 0)
    expect(reciprocalDeg(45)).toBe(225)
    expect(reciprocalDeg(270)).toBe(90)
  })

  it('computes cross-track error sign and magnitude', () => {
    const start = { lat: 43.0, lon: 16.0 }
    const end = { lat: 44.0, lon: 16.0 } // due North
    const eastOfTrack = { lat: 43.5, lon: 16.02 }
    const westOfTrack = { lat: 43.5, lon: 15.98 }
    expect(crossTrackErrorNm(eastOfTrack, start, end)).toBeGreaterThan(0.5)
    expect(crossTrackErrorNm(westOfTrack, start, end)).toBeLessThan(-0.5)
  })

  it('parses decimal and degree-minute coordinates', () => {
    expect(parseCoords('46.152, 8.768')).toEqual({ lat: 46.152, lon: 8.768 })
    const dm = parseCoords("54°22.2' N 10°09.0' E")
    expect(dm).not.toBeNull()
    expect(dm!.lat).toBeCloseTo(54.37, 2)
    expect(dm!.lon).toBeCloseTo(10.15, 2)
    expect(formatLatLon(46.152, 8.768, 'dd')).toContain('46.15200° N')
  })

  it('calculates relative wind point of sail', () => {
    expect(relativeWind(0, 10).pointKey).toBe('rel0') // headwind
    expect(relativeWind(0, 90)).toMatchObject({ pointKey: 'rel2', side: 'stbd' })
    expect(relativeWind(0, 270)).toMatchObject({ pointKey: 'rel2', side: 'port' })
    expect(relativeWind(0, 180).pointKey).toBe('rel4') // running
  })
})

describe('GPX, JSON & CSV import/export', () => {
  const wps = [
    { id: '1', name: 'Ascona', lat: 46.152, lon: 8.768 },
    { id: '2', name: 'Brissago', lat: 46.118, lon: 8.71 },
  ]

  it('round-trips routes through GPX and JSON', () => {
    const gpx = exportRouteGpx(wps, 'Test Route')
    expect(gpx).toContain('<rtept')
    const parsedGpx = parseRouteImport(gpx)
    expect(parsedGpx).toHaveLength(2)
    expect(parsedGpx[0].name).toBe('Ascona')
    expect(parsedGpx[1].lat).toBeCloseTo(46.118, 3)

    const json = exportRouteJson(wps)
    const parsedJson = parseRouteImport(json)
    expect(parsedJson).toHaveLength(2)
    expect(parsedJson[1].name).toBe('Brissago')
  })

  it('exports track GPX and logbook CSV/JSON', () => {
    const trk = exportTrackGpx([{ lat: 46.15, lon: 8.77, ts: 1700000000000 }])
    expect(trk).toContain('<trkpt')

    const entries: Entry[] = [
      {
        id: 'e1',
        createdAt: '2026-06-01T10:00:00Z',
        updatedAt: '2026-06-01T10:00:00Z',
        date: '2026-06-01',
        harborFrom: 'Ascona',
        harborTo: 'Brissago',
        engineHours: 410.5,
        fuelLiters: 120,
        fuelCostChf: 240,
        paidBy: 'Markus',
        notes: 'Ruhiger See',
        weatherTempC: 24,
        weatherWindKn: 6,
        weatherWindDir: 180,
        weatherDesc: 'Sonnig',
      },
    ]
    const csv = exportEntriesCsv(entries)
    expect(csv).toContain('Ascona;Brissago;410.5')
    const json = exportEntriesJson(entries)
    expect(JSON.parse(json).count).toBe(1)
  })
})

describe('AIS parsing and expiry', () => {
  it('parses vessel records and prunes stale/expired vessels', () => {
    const now = 1_700_000_000_000
    const fresh = parseAisRecord({ mmsi: '269123456', name: 'SEELUFT', lat: 43.4, lon: 16.2, sog: 12.5, ts: now - 60_000 }, now)
    const stale = parseAisRecord({ mmsi: '269123457', name: 'OLD', lat: 43.4, lon: 16.2, ts: now - AIS_STALE_MS - 10_000 }, now)
    const expired = parseAisRecord({ mmsi: '269123458', name: 'GONE', lat: 43.4, lon: 16.2, ts: now - AIS_DROP_MS - 10_000 }, now)
    expect(fresh).not.toBeNull()
    expect(isStaleVessel(fresh!, now)).toBe(false)
    expect(isStaleVessel(stale!, now)).toBe(true)

    const map = new Map([
      [fresh!.mmsi, fresh!],
      [stale!.mmsi, stale!],
      [expired!.mmsi, expired!],
    ])
    const remaining = pruneVessels(map, now)
    expect(remaining.map((v) => v.mmsi)).toEqual(['269123456', '269123457'])
  })
})
