import { describe, expect, it } from 'vitest'
import {
  alignedDayOfYear,
  compareYoy,
  dailyMeansByYear,
  levelFluxQuery,
  parseInfluxCsv,
  pickComparisonYears,
  seriesStats,
  splitGaps,
  toYoySeries,
  valueAtX,
} from './lakeHistory'

describe('Seepegel-Archiv', () => {
  it('parst Influx annotated CSV', () => {
    const csv = [
      '#datatype,string,long,dateTime:RFC3339,double',
      '#group,false,false,false,false',
      '#default,_result,,,',
      ',result,table,_time,_value',
      ',_result,0,2026-12-20T00:00:00+01:00,192.71',
      ',_result,0,2026-12-19T00:00:00+01:00,192.73',
      ',_result,0,2026-12-21T00:00:00+01:00,',
      '',
    ].join('\n')
    const pts = parseInfluxCsv(csv)
    expect(pts).toHaveLength(2)
    expect(pts[0].v).toBe(192.73)
    expect(pts[1].v).toBe(192.71)
  })

  it('liefert leere Liste bei leerer Antwort', () => {
    expect(parseInfluxCsv('')).toEqual([])
  })

  it('waehlt Stunden- bzw. Tagesmittel je Zeitraum', () => {
    expect(levelFluxQuery(30)).toContain('every: 1h')
    expect(levelFluxQuery(90)).toContain('every: 1d')
    expect(levelFluxQuery(360)).toContain('range(start: -360d)')
    expect(levelFluxQuery(360)).toContain('"2022"')
  })

  it('berechnet Statistik', () => {
    const s = seriesStats([
      { t: 1, v: 193.0 },
      { t: 2, v: 192.5 },
      { t: 3, v: 193.4 },
      { t: 4, v: 192.8 },
    ])!
    expect(s.min.v).toBe(192.5)
    expect(s.max.v).toBe(193.4)
    expect(s.current.v).toBe(192.8)
    expect(s.delta).toBeCloseTo(-0.2, 9)
    expect(seriesStats([])).toBeNull()
  })

  it('teilt Luecken auf', () => {
    const h = 3600000
    const segs = splitGaps(
      [
        { t: 0, v: 1 },
        { t: h, v: 1 },
        { t: 10 * h, v: 1 },
      ],
      3 * h,
    )
    expect(segs.map((s) => s.length)).toEqual([2, 1])
  })
})

describe('Wassertemperatur Jahresvergleich', () => {
  it('bildet Tagesmittel je Jahr', () => {
    const years = dailyMeansByYear(
      ['2025-06-01T01:00:00Z', '2025-06-01T13:00:00Z', '2025-06-02T01:00:00Z', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'],
      [20, 22, null, 8.5, 8.1],
    )
    expect(years['2025']).toEqual([{ m: 6, d: 1, v: 21 }])
    expect(years['2026']).toHaveLength(2)
  })

  it('richtet Schaltjahre auf gemeinsamer Achse aus', () => {
    expect(alignedDayOfYear(2024, 3, 1)).toBe(61)
    expect(alignedDayOfYear(2025, 3, 1)).toBe(61)
    expect(alignedDayOfYear(2025, 2, 28)).toBe(59)
    expect(alignedDayOfYear(2024, 2, 29)).toBe(60)
    expect(alignedDayOfYear(2025, 12, 31)).toBe(366)
    expect(alignedDayOfYear(2024, 12, 31)).toBe(366)
  })

  it('bestimmt aktuelles und vergangenes Jahr aus den Daten', () => {
    expect(pickComparisonYears({ '2025': [{ m: 1, d: 1, v: 8 }], '2026': [{ m: 1, d: 1, v: 8 }] })).toEqual({
      current: 2026,
      previous: 2025,
    })
    expect(pickComparisonYears({})).toBeNull()
  })

  it('vergleicht mit dem Vorjahr am gleichen Kalendertag', () => {
    const cur = toYoySeries(2026, [
      { m: 7, d: 1, v: 24 },
      { m: 12, d: 21, v: 10.9 },
    ])
    const prev = toYoySeries(2025, [
      { m: 8, d: 1, v: 26 },
      { m: 12, d: 21, v: 10.2 },
    ])
    const c = compareYoy(cur, prev)!
    expect(c.current.v).toBe(10.9)
    expect(c.previous?.v).toBe(10.2)
    expect(c.delta).toBeCloseTo(0.7, 9)
    expect(c.curMax.v).toBe(24)
  })

  it('schreibt Vorjahreswerte nicht ueber grosse Luecken fort', () => {
    const prev = toYoySeries(2025, [{ m: 1, d: 1, v: 8 }])
    expect(valueAtX(prev, 100)).toBeNull()
    expect(valueAtX(prev, 2)?.v).toBe(8)
  })
})
