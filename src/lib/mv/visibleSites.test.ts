import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { findMvSiteById, primaryPosition, qualityLabel, siteKnownIds, validateSitesPayload } from './catalog'
import type { MvLegacyMapPayload, MvSitesPayload } from './types'

const db = JSON.parse(readFileSync('public/data/mv/sites.v2.json', 'utf8')) as MvSitesPayload
const legacy = JSON.parse(readFileSync('public/data/mv/legacy-map.json', 'utf8')) as MvLegacyMapPayload

describe('Sichtbarer Malediven-Bestand', () => {
  it('zeigt alle Alt-IDs ausser den 6 Ein-/Ausstiegspunkten und bleibt gültig', () => {
    expect(validateSitesPayload(db)).not.toBeNull()
    const shown = new Set(db.sites.flatMap((s) => siteKnownIds(s)))
    const missing = legacy.entries.filter((e) => !shown.has(e.legacyId))
    expect(missing.map((e) => e.legacyId).sort()).toEqual(
      ['osm-519024092', 'osm-519024102', 'osm-519024107', 'osm-682245357', 'osm-682245383', 'osm-786623659'].sort()
    )
    expect(missing.every((e) => e.decision === 'exclude')).toBe(true)
    expect(db.sites.length).toBe(826)
    expect(db.count).toBe(826)
    expect(db.sites.filter((s) => !s.catalogEntry)).toHaveLength(31)
  })

  it('jeder sichtbare Platz hat eine Kartenposition', () => {
    expect(db.sites.filter((s) => !primaryPosition(s))).toHaveLength(0)
  })

  it('Qualitätslabel nur «Lage ungefähr», «Ungeprüft» oder «Lage laut InDive» bei Altbestand/OSM/InDive', () => {
    for (const s of db.sites) {
      const label = qualityLabel(s, 'de')
      if (s.catalogEntry === 'listed') expect(['Lage ungefähr', 'Ungeprüft', 'Lage laut InDive']).toContain(label)
      else expect(label).toBeNull()
    }
  })

  it('hält die 8 Fehlverknüpfungen und 6 zurückgestellten Zusammenführungen als eigene Plätze getrennt', () => {
    const pairs: [string, string][] = [
      ['osm-9555754853', 'mv-sa-dhigurah-beyru'],
      ['osm-8584458552', 'mv-na-bathala-maaga'],
      ['osm-14345794223', 'mv-sm-guraidhoo-corner'],
      ['osm-7158528485', 'mv-na-maaya-fushi'],
      ['osm-8584208531', 'mv-ra-caves'],
      ['osm-663869948', 'mv-sm-medhu-faru'],
      ['osm-663869910', 'mv-sm-rannaalhi-thila'],
      ['osm-7151743385', 'mv-vv-miyaru-kandu'],
      ['osm-7156015285', 'mv-sa-maamigili-beyru'],
      ['osm-7156015485', 'mv-sa-rangali-madivaru'],
      ['osm-8584302415', 'mv-sa-rangali-madivaru'],
      ['osm-9516447813', 'mv-fu-farikede'],
      ['osm-9526089945', 'mv-fu-tiger-zoo'],
    ]
    for (const [a, b] of pairs) {
      const sa = findMvSiteById(db.sites, a)
      const sb = findMvSiteById(db.sites, b)
      expect(sa, a).toBeTruthy()
      expect(sb, b).toBeTruthy()
      expect(sa!.siteId, a + ' ↔ ' + b).not.toBe(sb!.siteId)
    }
    // osm-663869951 ist selbst der Ort Embudu Kandu und bleibt von Embudu Express getrennt
    expect(findMvSiteById(db.sites, 'osm-663869951')!.siteId).not.toBe(findMvSiteById(db.sites, 'mv-sm-embudu-express')!.siteId)
  })

  it('führt Dubletten gleichen Namens innerhalb von 500 m zusammen und behält beide IDs', () => {
    const house = findMvSiteById(db.sites, 'osm-1563574505')!
    expect(siteKnownIds(house)).toEqual(expect.arrayContaining(['osm-1563574505', 'osm-1563574507', 'osm-1563574516']))
    expect(db.sites.filter((s) => siteKnownIds(s).includes('osm-1563574507'))).toHaveLength(1)
    // «Five rocks» (OSM) bleibt getrennt von Hudhu Thila, obwohl Hudhu den Alias «Five rocks» trägt
    expect(findMvSiteById(db.sites, 'osm-10173028869')!.siteId).not.toBe('mv-sa-hudhu-thila')
  })

  it('zeigt keine pauschalen OSM-Standardtiefen 6–25 m als Tiefe', () => {
    for (const s of db.sites.filter((s) => s.catalogEntry === 'listed')) {
      expect(s.depths.legacyUnverifiedRange ?? '').not.toMatch(/^6–25 m · osm-/)
      expect(s.depths.legacyUnverifiedRange ?? '').not.toMatch(/^7–28 m · osm-/)
    }
  })
})

describe('Quellenrecherche und Profilfelder', () => {
  it('zeigt nach dem einmaligen InDive-Import 826 sichtbare Plätze', () => {
    expect(db.sites.length).toBe(826)
    expect(db.count).toBe(826)
    expect(new Set(db.sites.map((s) => s.siteId)).size).toBe(826)
  })

  it('hat für jeden Platz Profilfelder, gefüllt nur aus Marine v1, OpenStreetMap oder InDive', () => {
    for (const s of db.sites) {
      expect(s.profile, s.siteId).toBeTruthy()
      const src = s.profile!.profileSource
      if (src !== null) expect(src).toMatch(/Marine v1|OpenStreetMap|InDive/)
      expect(s.profile!.rating).toBeNull()
      if (s.profile!.bestMonths) for (const m of s.profile!.bestMonths) expect(m >= 1 && m <= 12).toBe(true)
    }
    expect(db.sites.filter((s) => s.profile!.depthMaxM !== null).length).toBeGreaterThanOrEqual(131)
    expect(db.sites.filter((s) => s.profile!.entry === 'boat').length).toBeGreaterThan(100)
  })

  it('gruppiert die Liste nach Atoll', async () => {
    const { groupSitesByAtoll, profileChips } = await import('./catalog')
    const groups = groupSitesByAtoll(db.sites)
    expect(groups.reduce((n, g) => n + g.sites.length, 0)).toBe(826)
    expect(groups.map((g) => g.atoll)).toEqual([...groups.map((g) => g.atoll)].sort((a, b) => a.localeCompare(b)))
    const fish = db.sites.find((s) => s.siteId === 'mv-aa-fish-head')!
    expect(profileChips(fish, 'de').some((c) => / m$/.test(c))).toBe(true)
  })
})
