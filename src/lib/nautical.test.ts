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
import { AIS_DROP_MS, AIS_STALE_MS, classifyVessel, isStaleVessel, isStaticAisEvent, mergeAisVessel, parseAisRecord, pruneVessels } from './ais'
import { sampleGridAt, windSpeedColor, type ViewportWeatherGrid } from './windField'
import type { Entry } from './types'

describe('Nautical geo helpers', () => {
  it('auto-detects Lago Maggiore bounds accurately', () => {
    expect(isInLagoMaggiore(46.152, 8.768)).toBe(true)
    expect(isInLagoMaggiore(45.88, 8.54)).toBe(true)
    expect(isInLagoMaggiore(43.3867, 16.2083)).toBe(false)
    expect(isInLagoMaggiore(54.368, 10.15)).toBe(false)
  })

  it('computes nautical distance and reciprocal course', () => {
    const nm = distNm({ lat: 43.0, lon: 16.0 }, { lat: 44.0, lon: 16.0 })
    expect(nm).toBeCloseTo(60, 0)
    expect(reciprocalDeg(45)).toBe(225)
    expect(reciprocalDeg(270)).toBe(90)
  })

  it('computes cross-track error sign and magnitude', () => {
    const start = { lat: 43.0, lon: 16.0 }
    const end = { lat: 44.0, lon: 16.0 }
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
    expect(relativeWind(0, 10).pointKey).toBe('rel0')
    expect(relativeWind(0, 90)).toMatchObject({ pointKey: 'rel2', side: 'stbd' })
    expect(relativeWind(0, 270)).toMatchObject({ pointKey: 'rel2', side: 'port' })
    expect(relativeWind(0, 180).pointKey).toBe('rel4')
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
    expect(exportEntriesCsv(entries)).toContain('Ascona;Brissago;410.5')
    expect(JSON.parse(exportEntriesJson(entries)).count).toBe(1)
  })
})

describe('AIS Open Waters schema, classification & expiry', () => {
  it('parses Open Waters seen/nav_status/type fields and prunes expired vessels', () => {
    const now = Date.parse('2026-12-21T06:45:00Z')
    const fresh = parseAisRecord(
      {
        mmsi: 211265610,
        name: 'BREIHOLZ',
        lat: 54.244,
        lon: 9.614,
        sog: 8.5,
        cog: 238.5,
        heading: 240,
        nav_status: 0,
        type: 70,
        flag: 'DE',
        seen: '2026-12-21T06:41:38Z',
      },
      now
    )
    expect(fresh).not.toBeNull()
    expect(fresh!.category).toBe('cargo')
    expect(fresh!.status).toBe('In Fahrt (Motor)')
    expect(isStaleVessel(fresh!, now)).toBe(false)

    const stale = parseAisRecord({ mmsi: '269123457', name: 'OLD', lat: 54.2, lon: 10.1, ts: now - AIS_STALE_MS - 10_000 }, now)
    const expired = parseAisRecord({ mmsi: '269123458', name: 'GONE', lat: 54.2, lon: 10.1, ts: now - AIS_DROP_MS - 10_000 }, now)
    expect(isStaleVessel(stale!, now)).toBe(true)

    const map = new Map([
      [fresh!.mmsi, fresh!],
      [stale!.mmsi, stale!],
      [expired!.mmsi, expired!],
    ])
    expect(pruneVessels(map, now).map((v) => v.mmsi)).toEqual(['211265610', '269123457'])
    expect(classifyVessel(80, 'vessel').category).toBe('tanker')
    expect(classifyVessel(36, 'vessel').category).toBe('pleasure')
  })
})

describe('Wind field bilinear interpolation', () => {
  it('interpolates wind vector and maps speeds to colours', () => {
    const grid: ViewportWeatherGrid = {
      cols: 2,
      rows: 2,
      south: 54,
      west: 10,
      north: 55,
      east: 11,
      times: ['2026-12-21T06:00'],
      model: 'best_match',
      cells: [
        { lat: 54, lon: 10, windKn: [10], windDir: [180], precipMm: [0], cloudPct: [50], times: ['2026-12-21T06:00'] },
        { lat: 54, lon: 11, windKn: [20], windDir: [180], precipMm: [2], cloudPct: [100], times: ['2026-12-21T06:00'] },
        { lat: 55, lon: 10, windKn: [10], windDir: [180], precipMm: [0], cloudPct: [50], times: ['2026-12-21T06:00'] },
        { lat: 55, lon: 11, windKn: [20], windDir: [180], precipMm: [2], cloudPct: [100], times: ['2026-12-21T06:00'] },
      ],
    }
    const mid = sampleGridAt(grid, 54.5, 10.5, 0)
    expect(mid.speedKn).toBeCloseTo(15, 1)
    expect(mid.precipMm).toBeCloseTo(1, 1)
    expect(mid.cloudPct).toBeCloseTo(75, 1)
    expect(windSpeedColor(3)).toBe('#38bdf8')
    expect(windSpeedColor(35)).toBe('#ef4444')
  })
})

describe('Open Waters AIS WebSocket event parsing & merging', () => {
  it('parses nested message.* fields and never treats type="event" as shipType', () => {
    const now = Date.parse('2026-12-21T07:10:00Z')
    const baseSnapshot = parseAisRecord(
      {
        mmsi: 211197960,
        lat: 54.368,
        lon: 10.136,
        name: 'REGAL 2750',
        type: 37,
        destination: 'KIEL',
        flag: 'DE',
        length: 12,
        sog: 8.5,
        cog: 100,
        heading: 98,
        seen: '2026-12-21T07:05:00Z',
      },
      now
    )!
    expect(baseSnapshot.name).toBe('REGAL 2750')
    expect(baseSnapshot.category).toBe('pleasure')

    // Live PositionReport WS event: has type="event" and nested message.*
    const posEvent = {
      type: 'event',
      time: '2026-12-21T07:06:00Z',
      mmsi: 211197960,
      msg_type: 'PositionReport',
      lat: 54.371,
      lon: 10.142,
      message: {
        MessageID: 1,
        UserID: 211197960,
        NavigationalStatus: 0,
        Sog: 9.2,
        Cog: 105,
        TrueHeading: 511, // sentinel -> unavailable
      },
    }
    const parsedPos = parseAisRecord(posEvent, now)!
    expect(parsedPos.shipType).not.toBe('event')
    expect(parsedPos.sog).toBe(9.2)
    expect(parsedPos.cog).toBe(105)
    expect(parsedPos.heading).toBeNull()
    expect(parsedPos.status).toBe('In Fahrt (Motor)')

    const mergedAfterPos = mergeAisVessel(baseSnapshot, parsedPos, { isStaticReport: isStaticAisEvent(posEvent) })
    expect(mergedAfterPos.name).toBe('REGAL 2750')
    expect(mergedAfterPos.dest).toBe('KIEL')
    expect(mergedAfterPos.category).toBe('pleasure')
    expect(mergedAfterPos.shipTypeCode).toBe(37)
    expect(mergedAfterPos.lat).toBe(54.371)
    expect(mergedAfterPos.lon).toBe(10.142)
    expect(mergedAfterPos.sog).toBe(9.2)
    expect(mergedAfterPos.cog).toBe(105)
    expect(mergedAfterPos.heading).toBe(98)

    // Synthesized ShipStaticData WS event: updates static fields, must NOT roll back fresher position
    const staticEvent = {
      type: 'event',
      time: '2026-12-21T07:06:30Z',
      mmsi: 211197960,
      msg_type: 'ShipStaticData',
      lat: 54.35, // older synthesized position
      lon: 10.11,
      synthesized: true,
      message: {
        MessageID: 5,
        Name: 'PILOT LABOE@@@',
        CallSign: 'DBLG@@',
        Type: 51,
        Destination: 'LABOE',
        MaximumStaticDraught: 1.4,
        Dimension: { A: 13, B: 4, C: 3, D: 3 },
      },
    }
    const parsedStatic = parseAisRecord(staticEvent, now)!
    expect(parsedStatic.name).toBe('PILOT LABOE')
    expect(parsedStatic.callsign).toBe('DBLG')
    expect(parsedStatic.length).toBe(17)
    expect(parsedStatic.draught).toBe(1.4)
    expect(parsedStatic.category).toBe('sar')

    const mergedAfterStatic = mergeAisVessel(mergedAfterPos, parsedStatic, {
      isStaticReport: isStaticAisEvent(staticEvent),
    })
    expect(mergedAfterStatic.lat).toBe(54.371) // kept fresher position!
    expect(mergedAfterStatic.lon).toBe(10.142)
    expect(mergedAfterStatic.name).toBe('PILOT LABOE')
    expect(mergedAfterStatic.dest).toBe('LABOE')
    expect(mergedAfterStatic.category).toBe('sar')

    // Ignores welcome control frame
    expect(parseAisRecord({ type: 'welcome', sub: 'anon' }, now)).toBeNull()
  })

  it('prunes vessels outside viewport bounds with padding', () => {
    const now = Date.now()
    const inView = parseAisRecord({ mmsi: '1', lat: 54.35, lon: 10.15, seen: now }, now)!
    const farAway = parseAisRecord({ mmsi: '2', lat: 46.0, lon: 8.7, seen: now }, now)!
    const map = new Map([
      ['1', inView],
      ['2', farAway],
    ])
    const kept = pruneVessels(map, now, { south: 54.2, west: 10.0, north: 54.5, east: 10.3 })
    expect(kept.map((v) => v.mmsi)).toEqual(['1'])
  })
})
