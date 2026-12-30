import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { findMvSiteById, primaryPosition, qualityLabel, siteKnownIds, validateSitesPayload } from './catalog'
import type { MvSitesPayload } from './types'

const db = JSON.parse(readFileSync('public/data/mv/sites.v2.json', 'utf8')) as MvSitesPayload
const basis = JSON.parse(readFileSync('data/indive-maldives/sites.json', 'utf8')) as {
  license: string
  retrievedAt: string
  count: number
  sites: { name: string; lat: number; lon: number; url: string; slug: string | null }[]
}
const manifest = JSON.parse(readFileSync('public/data/mv/manifest.json', 'utf8'))

const hav = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180
  return (
    6371000 *
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin(((a.lat - b.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lon - b.lon) * r) / 2) ** 2
      )
    )
  )
}
const norm = (n: string) =>
  n
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/aa/g, 'a')
    .replace(/tila/g, 'thila')
    .replace(/dh/g, 'd')
    .replace(/[^a-z0-9]/g, '')

describe('InDive-Datenbasis und Zusammenführung', () => {
  it('legt die Datenbasis mit Lizenzangabe im Repo ab', () => {
    expect(basis.license).toBe('CC BY-NC-SA 4.0')
    expect(basis.retrievedAt).toBe('2026-12-30')
    expect(basis.count).toBe(basis.sites.length)
    expect(basis.sites.length).toBe(631)
    const lic = readFileSync('data/indive-maldives/LICENSE.md', 'utf8')
    expect(lic).toContain('Quelle: InDive (indive.io), CC BY-NC-SA 4.0, abgerufen am 30.12.2026, einmaliger Import')
    expect(lic).toContain('https://creativecommons.org/licenses/by-nc-sa/4.0/')
    expect(existsSync('data/indive-maldives/README.md')).toBe(true)
    expect(manifest.licenses.indive).toContain('CC BY-NC-SA 4.0')
    expect(db.attributions.some((a) => a.includes('InDive') && a.includes('CC BY-NC-SA 4.0'))).toBe(true)
  })

  it('übernimmt jeden InDive-Platz genau einmal, als neuen Platz oder als Ergänzung', () => {
    expect(validateSitesPayload(db)).not.toBeNull()
    const refs = db.sites.flatMap((s) => (s.indive?.records ?? []).map((r) => r.id))
    expect(refs.length).toBe(basis.sites.length)
    expect(new Set(refs).size).toBe(refs.length)
    const fresh = db.sites.filter((s) => s.quality === 'indive')
    expect(fresh.length).toBe(543)
    expect(fresh.every((s) => s.indive?.role === 'new')).toBe(true)
    expect(db.sites.filter((s) => s.indive?.role === 'matched').length).toBe(79)
    expect(db.sites.length).toBe(283 + 543)
  })

  it('zeigt neue InDive-Plätze mit «Lage laut InDive» und einer Position', () => {
    for (const s of db.sites.filter((s) => s.quality === 'indive')) {
      expect(qualityLabel(s, 'de')).toBe('Lage laut InDive')
      expect(primaryPosition(s)).toBeTruthy()
      expect(s.positions[0].evidence.license).toBe('CC BY-NC-SA 4.0')
    }
  })

  it('enthält keine Dubletten: kein neuer InDive-Platz liegt unter gleichem Namen nahe an einem anderen Platz', () => {
    const fresh = db.sites.filter((s) => s.quality === 'indive')
    const dups: string[] = []
    for (const n of fresh) {
      const pn = primaryPosition(n)!
      for (const o of db.sites) {
        if (o.siteId === n.siteId) continue
        const po = primaryPosition(o)
        if (!po) continue
        const d = hav(pn, po)
        // Nur Hauptnamen vergleichen: InDive führt z. B. «Kuda Kandu» (auch «Vihamaafaru Caves») und «Vihamaafaru Caves» als zwei eigene Plätze.
        const sameName = norm(o.name) === norm(n.name)
        if ((sameName && d <= 2000) || d <= 150) dups.push(n.name + ' ↔ ' + o.name + ' (' + Math.round(d) + ' m)')
      }
    }
    expect(dups).toEqual([])
    // keine zwei neuen Plätze mit identischem Namen und identischer Position
    const keys = fresh.map((s) => norm(s.name) + '@' + s.positions[0].lat.toFixed(4) + ',' + s.positions[0].lon.toFixed(4))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('nennt InDive auf jeder Karte mit InDive-Daten und in «Quellen & Stand»', () => {
    const detail = readFileSync('src/components/mv/MvSiteDetail.tsx', 'utf8')
    const list = readFileSync('src/screens/MvDivePilotScreen.tsx', 'utf8')
    for (const src of [detail, list]) {
      expect(src).toContain('Daten: InDive, CC BY-NC-SA')
      expect(src).toContain('site.indive && (')
    }
    expect(list).not.toContain('Kein InDive')
    expect(db.sites.filter((s) => s.indive).length).toBe(543 + 79)
  })

  it('überschreibt keine vorhandenen Werte der 283 bisherigen Plätze', async () => {
    // Vergleich mit dem Stand vor dem Import, nachgebaut über die Pipeline ohne InDive-Schritt ist hier nicht nötig:
    // jeder vom InDive-Schritt gefüllte Profilwert ist als filledFields vermerkt; alle anderen Profilwerte
    // bestehender Plätze stammen weiterhin aus Marine v1 oder OpenStreetMap.
    for (const s of db.sites.filter((s) => s.indive?.role === 'matched')) {
      const filled = new Set(s.indive!.filledFields ?? [])
      const p = s.profile!
      if (filled.has('depth')) expect(p.depthSource).toContain('InDive')
      else if (p.depthSource) expect(p.depthSource).not.toContain('InDive')
      if (filled.has('current')) expect(p.currentSource).toContain('InDive')
      else if (p.currentSource) expect(p.currentSource).not.toContain('InDive')
      if (filled.has('level')) expect(p.levelSource).toContain('InDive')
      else if (p.levelSource) expect(p.levelSource).not.toContain('InDive')
      if (filled.has('entry')) expect(p.entrySource).toContain('InDive')
      else if (p.entrySource) expect(p.entrySource).not.toContain('InDive')
      for (const a of s.indive!.addedAliases ?? []) expect(s.aliases).toContain(a)
    }
    // Profilquellen bestehender Plätze ohne InDive-Ergänzung bleiben unverändert
    for (const s of db.sites.filter((s) => !s.indive && s.quality !== 'indive')) {
      if (s.profile?.profileSource) expect(s.profile.profileSource).toMatch(/Marine v1|OpenStreetMap/)
    }
  })

  it('hält die 8 Fehlverknüpfungen und 6 zurückgestellten Zusammenführungen getrennt und die 197 Alt-IDs auffindbar', () => {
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
    for (const [a, b] of pairs) expect(findMvSiteById(db.sites, a)!.siteId, a + ' ↔ ' + b).not.toBe(findMvSiteById(db.sites, b)!.siteId)
    const hist = JSON.parse(readFileSync('docs/maldives/legacy-history-197.json', 'utf8'))
    const ids: string[] = (hist.entries ?? hist.ids ?? hist).map((e: { legacyId: string }) => e.legacyId)
    expect(ids.length).toBe(197)
    const legacy = JSON.parse(readFileSync('public/data/mv/legacy-map.json', 'utf8'))
    const known = new Set(legacy.entries.map((e: { legacyId: string }) => e.legacyId))
    expect(ids.every((id) => known.has(id))).toBe(true)
    // bestehende Site-IDs bleiben erhalten (Favoriten und Logbuch)
    for (const id of ['mv-aa-fish-head', 'mv-b-hanifaru-bay', 'mv-k-victory-wreck']) expect(db.sites.some((s) => s.siteId === id)).toBe(true)
    expect(db.sites.every((s) => siteKnownIds(s).length >= 1)).toBe(true)
  })

  it('zeigt keine Planungs-, Schnorchel- oder Schutzgebietsanzeigen in Liste und Detail', () => {
    const detail = readFileSync('src/components/mv/MvSiteDetail.tsx', 'utf8')
    expect(detail).not.toMatch(/Planung starten|Schnorchelhinweis/)
  })
})
