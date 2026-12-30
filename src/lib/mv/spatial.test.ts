import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  canPlanScubaDive,
  accessStatusLabel,
  accessCategoryLabel,
  accessCategory,
  formatMvDepthSummary,
  validateSitesPayload,
} from './catalog'
import { relate, type LatLon } from './spatial'
import type { MvSite, MvSitesPayload, MvLegacyMapPayload } from './types'

const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, 'utf8'))
const db = readJson<MvSitesPayload>('public/data/mv/sites.v2.json')
const legacy = readJson<MvLegacyMapPayload>('public/data/mv/legacy-map.json')
const history197 = readJson<{
  count: number
  entries: {
    legacyId: string
    originalDecision: string
    currentDecision: string
    currentTargetSiteId: string
    history: { stage: string; decision: string; targetSiteId: string }[]
  }[]
}>('docs/maldives/legacy-history-197.json')

const site = (id: string): MvSite => db.sites.find((s) => s.siteId === id)!

// Synthetische Testpolygone (keine rohen ERA-Grenzpolygone wegen ungeklärter Weitergaberechte).
const SYNTH_OUTER: LatLon[][] = [
  [
    [5.158, 73.116],
    [5.158, 73.128],
    [5.166, 73.128],
    [5.166, 73.116],
  ],
]
const SYNTH_CORE: LatLon[][] = [
  [
    [5.160, 73.120],
    [5.160, 73.124],
    [5.163, 73.124],
    [5.163, 73.120],
  ],
]

describe('Räumliche Geometrieprüfung mit synthetischen Grenzflächen', () => {
  it('trennt Innenlage, Aussenlage, Randlage und Kernzone sauber', () => {
    const insideOuter = relate([5.1612, 73.1219], SYNTH_OUTER)
    expect(insideOuter.inside).toBe(true)
    expect(insideOuter.boundaryDistanceM).toBeGreaterThan(250)

    const insideCore = relate([5.1612, 73.1219], SYNTH_CORE)
    expect(insideCore.inside).toBe(true)
    expect(insideCore.boundaryDistanceM).toBeGreaterThan(80)

    // Punkt ~285 m westlich des synthetischen Aussenrands (analog Kontrollfall)
    const outsideWest = relate([5.161, 73.11343], SYNTH_OUTER)
    expect(outsideWest.inside).toBe(false)
    expect(outsideWest.boundaryDistanceM).toBeGreaterThanOrEqual(275)
    expect(outsideWest.boundaryDistanceM).toBeLessThanOrEqual(295)

    // Punkt direkt auf der Grenze gilt nicht als ausserhalb
    const onEdge = relate([5.158, 73.122], SYNTH_OUTER)
    expect(onEdge.inside).toBe(true)
    expect(onEdge.boundaryDistanceM).toBe(0)
  })

  it('führt keinen Schutzgebiets-Referenzpunkt als Riffposition, Taucheinstieg oder bestätigte Position', () => {
    for (const s of db.sites) {
      for (const p of s.positions) {
        if (p.type === 'mpa_reference') expect(p.evidence.verificationStatus).not.toBe('confirmed')
        expect(p.type).not.toBe('entry')
      }
      expect(s.locationRefs?.some((r) => r.role === 'dive_entry')).toBe(false)
      expect(s.diveEntry?.status).toBe('unverified')
      expect(s.diveEntry?.noteDe).toContain('Taucheinstieg nicht belegt')
      expect(s.diveEntry?.noteEn).toContain('Dive entry not evidenced')
      for (const r of (s.locationRefs ?? []).filter((x) => x.role === 'mpa_reference')) {
        expect(r.labelDe).toContain('keine Riffposition, kein Taucheinstieg')
        expect(r.labelEn).toContain('not a reef position, not a dive entry')
      }
    }
    expect(
      db.sites.some((s) => s.positions.some((p) => p.evidence.verificationStatus === 'confirmed'))
    ).toBe(false)
  })

  it('lehnt einen als bestätigt markierten Schutzgebiets-Referenzpunkt ab', () => {
    const clone = structuredClone(db)
    const v = clone.sites.find((s) => s.siteId === 'mv-k-victory-wreck')!
    v.positions[0].evidence.verificationStatus = 'confirmed'
    expect(validateSitesPayload(clone)).toBeNull()
  })
})

describe('Kontrollfälle Dharavandhoo Thila, SAMPA und Miyaru Kandu (Einzelfakten)', () => {
  it('Dharavandhoo Thila: Marine-v1-Punkt ~285 m ausserhalb, OSM 9180047752 innerhalb vorgeschlagener Kernzone', () => {
    const s = site('mv-b-dharavandhoo-thila')
    const legacyPoint = s.locationRefs!.find((r) => r.role === 'legacy_point')!
    expect([legacyPoint.lat, legacyPoint.lon]).toEqual([5.1585, 73.1125])
    expect(legacyPoint.mpa?.inside).toBe(false)
    expect(legacyPoint.mpa?.boundaryDistanceM).toBeGreaterThanOrEqual(280)
    expect(legacyPoint.mpa?.boundaryDistanceM).toBeLessThanOrEqual(290)
    expect(legacyPoint.coreArea?.inside).toBe(false)

    const reef = s.locationRefs!.find((r) => r.role === 'reef')!
    expect(reef.sourceUrl).toBe('https://www.openstreetmap.org/node/9180047752')
    expect(reef.mpa?.inside).toBe(true)
    expect(reef.coreArea?.inside).toBe(true)
    expect(s.accessStatus).toBe('permit_required')
    expect(canPlanScubaDive(s).allowed).toBe(false)
  })

  it('SAMPA: Referenzpunkt liegt nach Verfügung 01.02.2025 innen; OSM 7156015285 nicht zusammengeführt', () => {
    const s = site('mv-ad-maamigili-beyru')
    const ref = s.locationRefs!.find((r) => r.role === 'mpa_reference')!
    expect(ref.mpa?.inside).toBe(true)
    expect(ref.mpa?.boundaryDistanceM).toBeGreaterThan(200)
    expect(s.legacyIds).not.toContain('osm-7156015285')
    const e = legacy.entries.find((x) => x.legacyId === 'osm-7156015285')!
    expect(e.decision).toBe('hold')
    expect(e.targetSiteId).toBe('')
  })

  it('Miyaru Kandu: OSM 7151743385 reversibel zurückgestellt (getrennt von mv-v-miyaru-kandu)', () => {
    const s = site('mv-v-miyaru-kandu')
    expect(s.legacyIds).not.toContain('osm-7151743385')
    const leg = s.locationRefs!.find((r) => r.role === 'legacy_point')!
    expect(leg.mpa?.inside).toBe(true)
    const e = legacy.entries.find((x) => x.legacyId === 'osm-7151743385')!
    expect(e.decision).toBe('hold')
    expect(e.targetSiteId).toBe('')
  })
})

describe('Zugangsregeln: Farikede, Victory, Rasdhoo, closed, Hanifaru & Tiefenhinweise', () => {
  it('Farikede: bleibt auch mit synthetisch bestätigter Riffposition gesperrt (ungeklärte Sonderbewilligung)', () => {
    const f = structuredClone(site('mv-gn-farikede'))
    expect(f.accessStatus).toBe('permit_required')
    expect(f.accessEvidence.conditionsMet).toBe(false)
    expect(f.accessBreakdown?.conditionFulfilled).toBe('unclear')
    expect(f.accessBreakdown?.visitorConditionDe).toContain('Sonderbewilligung')
    // Auch wenn nachträglich eine bestätigte Riffposition vorliegt, bleibt die Planung gesperrt:
    f.positions[0].type = 'reef'
    f.positions[0].evidence.verificationStatus = 'confirmed'
    expect(canPlanScubaDive(f).allowed).toBe(false)
  })

  it('unabhängiger positiver Test mit vollständigem synthetischem Nachweis erlaubt die Planung', () => {
    const s = structuredClone(site('mv-aa-fish-head'))
    s.siteId = 'synthetic-mv-positive'
    s.legacyIds = []
    s.conflicts = []
    s.positions[0].type = 'reef'
    s.positions[0].evidence.verificationStatus = 'confirmed'
    s.accessStatus = 'scuba_allowed'
    s.accessEvidence = {
      source: 'https://example.invalid/official-directive',
      checkedAt: '2026-12-29',
      validFrom: '2026-01-01',
      validUntil: '2027-12-31',
      conditionsMet: true,
    }
    s.accessBreakdown = {
      areaActivityDe: 'Gerätetauchen zulässig',
      areaActivityEn: 'Scuba diving permitted',
      visitorConditionDe: 'Keine offene Sonderbewilligung',
      visitorConditionEn: 'No unresolved special permit',
      conditionFulfilled: 'met',
    }
    expect(canPlanScubaDive(s, '2026-12-30').allowed).toBe(true)
  })

  it('Victory Wreck & Rasdhoo: kein internes Prüfdatum als amtliches Ablaufdatum; Planung ohne Riffbeleg gesperrt', () => {
    for (const id of ['mv-k-victory-wreck', 'mv-aa-rasdhoo-madivaru']) {
      const s = site(id)
      expect(s.accessStatus).toBe('scuba_allowed')
      expect(s.accessEvidence.validUntil).toBeNull()
      expect(s.accessEvidence.internalReviewDate).toBe('2027-12-31')
      expect(s.positions[0].type).toBe('mpa_reference')
      expect(canPlanScubaDive(s).allowed).toBe(false)
    }
  })

  it('Tiefenangaben 37 m (Victory) und 35–60 m (Farikede) erscheinen ohne Zusatz «keine empfohlene Tauchtiefe» (v48)', () => {
    const vDe = formatMvDepthSummary(site('mv-k-victory-wreck'), 'de')
    const vEn = formatMvDepthSummary(site('mv-k-victory-wreck'), 'en')
    const fDe = formatMvDepthSummary(site('mv-gn-farikede'), 'de')
    const fEn = formatMvDepthSummary(site('mv-gn-farikede'), 'en')
    expect(vDe).toContain('37')
    expect(vDe).not.toContain('keine empfohlene Tauchtiefe')
    expect(vEn).not.toContain('not a recommended dive depth')
    expect(fDe).toContain('35–60')
    expect(fDe).not.toContain('keine empfohlene Tauchtiefe')
    expect(fEn).not.toContain('not a recommended dive depth')
  })

  it('synthetischer Fall closed erscheint nicht als «Nur Schnorcheln» und sperrt die Planung', () => {
    const closedSite = structuredClone(site('mv-aa-fish-head'))
    closedSite.siteId = 'synthetic-mv-closed'
    closedSite.accessStatus = 'closed'
    closedSite.positions[0].type = 'reef'
    closedSite.positions[0].evidence.verificationStatus = 'confirmed'
    expect(canPlanScubaDive(closedSite).allowed).toBe(false)
    expect(accessStatusLabel('closed', 'de')).toBe('Tauchverbot · Gesperrt')
    expect(accessStatusLabel('closed', 'en')).toBe('Diving prohibited · Closed')
    expect(accessStatusLabel('closed', 'de')).not.toContain('Schnorcheln')
    expect(accessStatusLabel('closed', 'en')).not.toContain('Snorkel')
    expect(accessCategory('closed')).toBe('diving_prohibited')
    expect(accessCategoryLabel('closed', 'de')).toBe('Tauchverbot')
  })

  it('Hanifaru Bay nennt Besuchendenkategorie «Resort» neben 310 + 310 MVR getrennt von CHF 0 App-Kosten', () => {
    const h = site('mv-b-hanifaru-bay')
    expect(h.accessStatus).toBe('snorkel_only')
    expect(h.accessNoteDe).toContain('Resort')
    expect(h.accessNoteDe).toContain('310')
    expect(h.accessNoteDe).toContain('CHF 0')
    expect(h.accessNoteEn).toContain('Resort')
    expect(h.accessNoteEn).toContain('310')
    expect(h.accessNoteEn).toContain('CHF 0')
    expect(canPlanScubaDive(h).allowed).toBe(false)
  })

  it('erhält alle 197 ursprünglich zurückgestellten Alt-IDs samt Entscheidungshistorie', () => {
    expect(history197.count).toBe(197)
    expect(history197.entries).toHaveLength(197)
    for (const e of history197.entries) {
      expect(e.originalDecision).toBe('hold')
      expect(e.history[0].decision).toBe('hold')
      expect(legacy.entries.some((x) => x.legacyId === e.legacyId)).toBe(true)
    }
    // Die 6 zurückgestellten Zusammenführungen zeigen den Verlauf hold -> merge -> hold
    for (const reverted of [
      'osm-7151743385',
      'osm-7156015285',
      'osm-7156015485',
      'osm-8584302415',
      'osm-9516447813',
      'osm-9526089945',
    ]) {
      const h = history197.entries.find((x) => x.legacyId === reverted)!
      expect(h.currentDecision).toBe('hold')
      expect(h.history.some((st) => st.decision === 'merge')).toBe(true)
      expect(h.history[h.history.length - 1].decision).toBe('hold')
    }
  })
})
