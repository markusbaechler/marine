import { describe, expect, it } from 'vitest'
import {
  buildPegelReferences,
  envelopeForDate,
  isLeapYear,
  pegelYDomain,
  previousYearDeltaCm,
  previousYearValue,
  zurichDateParts,
  type PegelHistoryFile,
} from './lakeHistory'

const hist: PegelHistoryFile = {
  generatedAt: '2026-12-22T00:00:00Z',
  source: 'test',
  station: '2022',
  histFrom: 1970,
  histTo: 2025,
  envelope: {
    '02-28': [193.5, 2001, 192.6, 1990],
    '02-29': [193.4, 2004, 192.7, 2012],
    '03-01': [193.6, 1999, 192.5, 1990],
    '10-17': [197.483, 2000, 192.217, 1989],
    '12-22': [194.418, 2019, 192.187, 2005],
  },
  years: {
    '2023': [
      ['02-28', 193.1],
      ['03-01', 193.3],
      ['12-22', 193.0],
    ],
    '2024': [
      ['02-28', 193.2],
      ['02-29', 193.25],
      ['03-01', 193.4],
      ['10-17', 193.8],
      ['12-30', 193.5],
    ],
    '2025': [
      ['02-28', 192.9],
      ['03-01', 192.95],
      ['10-17', 193.6],
      ['12-22', 193.1],
    ],
  },
}

describe('Seepegel-Referenzkurven', () => {
  it('ordnet historische Hoechst-/Tiefstwerte per MM-DD zu, inkl. Jahr', () => {
    expect(envelopeForDate(hist, 10, 17)).toEqual({ max: 197.483, maxYear: 2000, min: 192.217, minYear: 1989 })
    expect(envelopeForDate(hist, 2, 29)).toEqual({ max: 193.4, maxYear: 2004, min: 192.7, minYear: 2012 })
    expect(envelopeForDate(hist, 7, 4)).toBeNull()
  })

  it('erkennt Schaltjahre korrekt', () => {
    expect(isLeapYear(2024)).toBe(true)
    expect(isLeapYear(2025)).toBe(false)
    expect(isLeapYear(2000)).toBe(true)
    expect(isLeapYear(1900)).toBe(false)
  })

  it('liefert den Vorjahreswert zum gleichen Kalendertag', () => {
    expect(previousYearValue(hist, 2026, 12, 22)).toEqual({ v: 193.1, year: 2025, m: 12, d: 22 })
    // 29.02.2025 -> Vorjahr 2024 ist ein Schaltjahr und hat den 29.02.
    expect(previousYearValue(hist, 2025, 2, 29)).toEqual({ v: 193.25, year: 2024, m: 2, d: 29 })
  })

  it('behandelt den 29. Februar, wenn das Vorjahr kein Schaltjahr ist', () => {
    // 29.02.2024 -> Vorjahr 2023 (kein Schaltjahr): Mittel aus 28.02. und 01.03.2023
    const v = previousYearValue(hist, 2024, 2, 29)
    expect(v).not.toBeNull()
    expect(v!.year).toBe(2023)
    expect(v!.v).toBeCloseTo(193.2, 3)
    // 01.03.2024 -> Vorjahr 2023 normal
    expect(previousYearValue(hist, 2024, 3, 1)!.v).toBe(193.3)
  })

  it('gibt null zurueck, wenn kein Vorjahreswert vorhanden ist', () => {
    expect(previousYearValue(hist, 2026, 6, 15)).toBeNull()
    expect(previousYearValue(hist, 2023, 12, 22)).toBeNull()
  })

  it('bestimmt das Kalenderdatum in Europe/Zurich', () => {
    // 2026-12-21T23:30Z = 22.12.2026 00:30 in Zuerich
    expect(zurichDateParts(Date.parse('2026-12-21T23:30:00Z'))).toEqual({ y: 2026, m: 12, d: 22 })
    // Sommerzeit
    expect(zurichDateParts(Date.parse('2026-07-01T22:30:00Z'))).toEqual({ y: 2026, m: 7, d: 2 })
  })

  it('richtet Referenzkurven am angezeigten Zeitfenster aus (auch ueber den Jahreswechsel)', () => {
    const pts = [
      { t: Date.parse('2025-12-30T12:00:00Z'), v: 192.8 },
      { t: Date.parse('2026-10-17T12:00:00Z'), v: 193.2 },
      { t: Date.parse('2026-12-22T12:00:00Z'), v: 192.72 },
    ]
    const refs = buildPegelReferences(pts, hist)
    expect(refs).toHaveLength(3)
    expect(refs[0].prev?.year).toBe(2024)
    expect(refs[1].env?.maxYear).toBe(2000)
    expect(refs[2].prev?.v).toBe(193.1)
    expect(refs[2].env?.minYear).toBe(2005)
    expect(buildPegelReferences(pts, null)).toEqual([])
  })

  it('skaliert die Y-Achse nur mit eingeschalteten Referenzkurven', () => {
    const refs = buildPegelReferences([{ t: Date.parse('2026-10-17T12:00:00Z'), v: 193.2 }], hist)
    const all = pegelYDomain([193.0, 193.4], refs, { prev: true, max: true, min: true })
    expect(all.vmax).toBeGreaterThan(197.483)
    const noMax = pegelYDomain([193.0, 193.4], refs, { prev: true, max: false, min: true })
    expect(noMax.vmax).toBeLessThan(194.5)
    expect(noMax.vmin).toBeLessThan(192.217)
    const none = pegelYDomain([193.0, 193.4], refs, { prev: false, max: false, min: false })
    expect(none.vmin).toBeCloseTo(192.95, 5)
    expect(none.vmax).toBeCloseTo(193.45, 5)
  })

  it('berechnet die Abweichung zum Vorjahr in cm', () => {
    expect(previousYearDeltaCm(192.72, 193.1)).toBe(-38)
    expect(previousYearDeltaCm(193.1, 192.72)).toBe(38)
    expect(previousYearDeltaCm(193, 193)).toBe(0)
  })
})
