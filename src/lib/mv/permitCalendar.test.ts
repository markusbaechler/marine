import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { canPlanScubaDive, maldivesAccessDate } from './catalog'
import type { MvSitesPayload } from './types'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// Only a local test object. Never persist it or change real catalogue permissions.
function sample() {
  const db: MvSitesPayload = JSON.parse(readFileSync('public/data/mv/sites.v2.json', 'utf8'))
  const s = structuredClone(db.sites.find(x => x.siteId === 'mv-aa-fish-head')!)
  s.siteId = 'synthetic-mv-calendar'
  s.name = 'Synthetic calendar control'
  s.legacyIds = []
  s.conflicts = []
  s.positions[0].type = 'reef'
  s.positions[0].evidence.verificationStatus = 'confirmed'
  s.accessStatus = 'scuba_allowed'
  s.accessEvidence = {
    source: 'https://example.invalid/permit', checkedAt: '2026-12-29',
    validFrom: '2026-12-31', validUntil: '2026-12-31', conditionsMet: true
  }
  return s
}

it.each([
  ['2026-12-30T18:59:59Z', false],
  ['2026-12-30T19:00:00Z', true],
  ['2026-12-31T18:59:59Z', true],
  ['2026-12-31T19:00:00Z', false],
  ['2026-12-31T23:59:59Z', false],
  ['2027-01-01T00:00:00Z', false],
] as const)('checks the local Maldives access day at %s', (iso, expected) => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(iso))
  const s = sample()
  expect(canPlanScubaDive(s).allowed).toBe(expected)
  s.accessEvidence.conditionsMet = false
  expect(canPlanScubaDive(s).allowed).toBe(false)
})

describe('Kalendertag, geplantes Tauchdatum, Mitternacht, Zeitzone & fehlende Zeitbasis', () => {
  it('prüft ein geplantes Tauchdatum für den gewählten Zeitpunkt (Datum und UTC-Zeitstempel)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-30T10:00:00Z'))
    const s = sample()
    // Heute (30.12. MVT) ist gesperrt, aber Planung für den 31.12.2026 ist zulässig
    expect(canPlanScubaDive(s).allowed).toBe(false)
    expect(canPlanScubaDive(s, '2026-12-31').allowed).toBe(true)
    expect(canPlanScubaDive(s, '2027-01-01').allowed).toBe(false)
    expect(canPlanScubaDive(s, new Date('2026-12-30T19:00:00Z')).allowed).toBe(true)
    expect(canPlanScubaDive(s, new Date('2026-12-31T19:00:00Z')).allowed).toBe(false)
  })

  it('sperrt vorsorglich bei fehlender oder ungültiger Zeitbasis', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
    const s = sample()
    expect(canPlanScubaDive(s, new Date(Number.NaN)).allowed).toBe(false)
    expect(canPlanScubaDive(s, 'ungueltig').allowed).toBe(false)
    expect(canPlanScubaDive(s, '').allowed).toBe(false)
    expect(maldivesAccessDate(new Date(Number.NaN))).toBeNull()

    // Simulierter Ausfall von Intl.DateTimeFormat -> keine belastbare Zeitbasis -> gesperrt
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new RangeError('Invalid time zone')
    })
    expect(maldivesAccessDate()).toBeNull()
    expect(canPlanScubaDive(s).allowed).toBe(false)
  })

  it('aktualisiert Sperrstatus über Mitternacht MVT, nach Offline-Rückkehr und bei erneutem Planungsversuch', () => {
    vi.useFakeTimers()
    // 23:59:50 MVT am 31.12.2026 -> noch zulässig
    vi.setSystemTime(new Date('2026-12-31T18:59:50Z'))
    const s = sample()
    expect(canPlanScubaDive(s).allowed).toBe(true)
    // Geöffnete Ansicht über Mitternacht MVT (20 s später -> 00:00:10 MVT am 01.01.2027) -> sofort gesperrt
    vi.advanceTimersByTime(20_000)
    expect(canPlanScubaDive(s).allowed).toBe(false)
  })
})
