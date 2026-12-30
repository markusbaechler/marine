// Laden, Validieren, Filtern und Legacy-Zuordnung für den Malediven-Tauchpiloten
import type {
  MvAccessStatus,
  MvDifficulty,
  MvLegacyMapEntry,
  MvLegacyMapPayload,
  MvManifest,
  MvOpenCasesPayload,
  MvSite,
  MvSiteType,
  MvSitesPayload,
  MvSpeciesPayload,
} from './types'

const PILOT_FLAG_KEY = 'marine-mv-pilot-enabled'
const CACHE_KEY_PREFIX = 'marine-mv-cache-v2-'

export function isMvPilotEnabled(): boolean {
  try {
    const raw = localStorage.getItem(PILOT_FLAG_KEY)
    if (raw === '0' || raw === 'false') return false
    return true
  } catch {
    return true
  }
}

export function setMvPilotEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PILOT_FLAG_KEY, enabled ? '1' : '0')
  } catch {}
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)))
}

export function primaryPosition(
  site: MvSite
): { lat: number; lon: number; accuracyM: number | null; type: string } | null {
  if (site.positions && site.positions.length > 0) {
    const p = site.positions[0]
    if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) return p
  }
  // Karten ohne eigene Position: vorhandener Altbestandspunkt, sonst vorhandener Referenzpunkt.
  const refs = site.locationRefs ?? []
  const ref = refs.find((r) => r.role === 'legacy_point') ?? refs[0]
  if (ref && Number.isFinite(ref.lat) && Number.isFinite(ref.lon))
    return { lat: ref.lat, lon: ref.lon, accuracyM: null, type: ref.role === 'legacy_point' ? 'approximate' : ref.role }
  if (site.legacyMarker && Number.isFinite(site.legacyMarker.lat) && Number.isFinite(site.legacyMarker.lon))
    return { lat: site.legacyMarker.lat, lon: site.legacyMarker.lon, accuracyM: null, type: 'approximate' }
  return null
}

/** Alle IDs, unter denen ein Platz bekannt ist (Site-ID, Alt-IDs, Alias-IDs). */
export function siteKnownIds(site: MvSite): string[] {
  return [site.siteId, ...site.legacyIds, ...(site.aliasIds ?? [])]
}

export function findMvSiteById(sites: MvSite[], id: string): MvSite | undefined {
  return sites.find((s) => s.siteId === id) ?? sites.find((s) => siteKnownIds(s).includes(id))
}

export function qualityLabel(site: MvSite, lang: 'de' | 'en' = 'de'): string | null {
  if (site.quality === 'approximate') return lang === 'de' ? 'Lage ungefähr' : 'Approximate location'
  if (site.quality === 'unverified') return lang === 'de' ? 'Ungeprüft' : 'Unverified'
  if (site.quality === 'indive') return lang === 'de' ? 'Lage laut InDive' : 'Location according to InDive'
  return null
}

const MONTHS_DE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function monthsLabel(months: number[], lang: 'de' | 'en'): string {
  const names = lang === 'de' ? MONTHS_DE : MONTHS_EN
  const m = [...new Set(months)].filter((x) => x >= 1 && x <= 12).sort((a, b) => a - b)
  if (m.length === 12) return lang === 'de' ? 'ganzjährig' : 'all year'
  // zusammenhängende Spanne (auch über den Jahreswechsel)
  const set = new Set(m)
  for (const start of m) {
    let len = 0
    while (len < m.length && set.has(((start - 1 + len) % 12) + 1)) len++
    if (len === m.length) {
      const end = ((start - 1 + len - 1) % 12) + 1
      return names[start - 1] + '–' + names[end - 1]
    }
  }
  return m.map((x) => names[x - 1]).join(', ')
}

/** Kompakte Profilangaben für Karte und Detail; nur Felder mit Wert. */
export function profileChips(site: MvSite, lang: 'de' | 'en' = 'de'): string[] {
  const p = site.profile
  if (!p) return []
  const de = lang === 'de'
  const out: string[] = []
  if (p.depthMinM !== null && p.depthMaxM !== null) out.push(p.depthMinM + '–' + p.depthMaxM + ' m')
  else if (p.depthMaxM !== null) out.push((de ? 'max. ' : 'max. ') + p.depthMaxM + ' m')
  if (p.level) out.push({ beginner: de ? 'Anfänger' : 'Beginner', intermediate: de ? 'Mittel' : 'Intermediate', advanced: de ? 'Fortgeschritten' : 'Advanced' }[p.level])
  if (p.current)
    out.push(
      (de ? 'Strömung ' : 'Current ') +
        { low: de ? 'schwach' : 'low', medium: de ? 'mittel' : 'medium', high: de ? 'stark' : 'strong' }[p.current]
    )
  if (p.entry) out.push(p.entry === 'boat' ? (de ? 'Boot' : 'Boat') : de ? 'Land' : 'Shore')
  if (p.diveTypes?.length) out.push(p.diveTypes.join(', '))
  if (p.bestMonths?.length) out.push((de ? 'Beste Zeit ' : 'Best ') + monthsLabel(p.bestMonths, lang))
  const area = de ? p.areaDe : p.areaEn
  if (area) out.push(area)
  const hi = de ? p.highlightsDe : p.highlightsEn
  if (hi?.length) out.push(hi.slice(0, 3).join(', '))
  return out
}

/** Gruppiert die Liste nach Atoll (alphabetisch), innerhalb nach Name. */
export function groupSitesByAtoll(sites: MvSite[]): { atoll: string; sites: MvSite[] }[] {
  const map = new Map<string, MvSite[]>()
  for (const s of sites) {
    const list = map.get(s.atoll) ?? []
    list.push(s)
    map.set(s.atoll, list)
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([atoll, list]) => ({ atoll, sites: [...list].sort((a, b) => a.name.localeCompare(b.name)) }))
}

// A date-only permit covers the local calendar day in the Maldives (UTC+5).
export function maldivesAccessDate(at: Date = new Date()): string | null {
  try {
    if (!(at instanceof Date) || !Number.isFinite(at.getTime())) return null
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Indian/Maldives',
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(at)
    const part = (key: string) => parts.find((p) => p.type === key)?.value
    const day = [part('year'), part('month'), part('day')].join('-')
    return date(day) ? day : null
  } catch {
    return null
  }
}

function resolvePlannedAccessDay(plannedAt?: Date | string | null): string | null {
  if (plannedAt === undefined || plannedAt === null) return maldivesAccessDate()
  if (typeof plannedAt === 'string') {
    const trimmed = plannedAt.trim()
    if (!trimmed) return null
    if (date(trimmed)) return trimmed
    const parsed = new Date(trimmed)
    return maldivesAccessDate(parsed)
  }
  return maldivesAccessDate(plannedAt)
}

export function canPlanScubaDive(
  site: MvSite,
  plannedAt?: Date | string | null
): { allowed: boolean; reasonDe: string; reasonEn: string } {
  if (site.accessStatus === 'snorkel_only') {
    return {
      allowed: false,
      reasonDe: 'Nur Schnorcheln — Gerätetauchen ist in diesem Gebiet untersagt. Keine Tauchplanung möglich.',
      reasonEn: 'Snorkel only — scuba diving is prohibited here. Dive planning is blocked.',
    }
  }
  if (site.accessStatus === 'closed') {
    return {
      allowed: false,
      reasonDe: 'Gebiet gesperrt — kein Tauchgang zulässig.',
      reasonEn: 'Area closed — diving not permitted.',
    }
  }
  const today = maldivesAccessDate()
  const targetDay = resolvePlannedAccessDay(plannedAt)
  if (!today || !targetDay) {
    return {
      allowed: false,
      reasonDe: 'Keine belastbare Zeitbasis (Indian/Maldives) — Geräteplanung vorsorglich gesperrt.',
      reasonEn: 'No reliable time base (Indian/Maldives) — scuba planning is blocked.',
    }
  }
  const a = site.accessEvidence
  if (
    site.accessStatus !== 'scuba_allowed' ||
    site.siteId === 'mv-b-hanifaru-bay' ||
    !a ||
    !url(a.source) ||
    !date(a.checkedAt) ||
    a.checkedAt > today ||
    !date(a.validFrom) ||
    a.validFrom > targetDay ||
    (a.validUntil !== null && (!date(a.validUntil) || targetDay > a.validUntil)) ||
    a.conditionsMet !== true ||
    (site.accessBreakdown && site.accessBreakdown.conditionFulfilled !== 'met')
  ) {
    return {
      allowed: false,
      reasonDe: 'Geräteplanung gesperrt. Eine gültige Freigabe mit erfüllten Auflagen fehlt.',
      reasonEn: 'Scuba planning is blocked until permission and all conditions are verified.',
    }
  }
  if (
    !validSite(site) ||
    !primaryPosition(site) ||
    site.positions[0].type === 'approximate' ||
    site.positions[0].type === 'mpa_reference' ||
    site.positions[0].evidence.verificationStatus !== 'confirmed' ||
    site.conflicts.length > 0
  ) {
    return {
      allowed: false,
      reasonDe: 'Ungeklärter Standort — keine Navigation oder Planung ohne bestätigte Position.',
      reasonEn: 'Unverified location — no navigation or planning without confirmed coordinates.',
    }
  }
  return { allowed: true, reasonDe: '', reasonEn: '' }
}

export function accessStatusLabel(status: MvAccessStatus, lang: 'de' | 'en' = 'de'): string {
  const map: Record<MvAccessStatus, [string, string]> = {
    scuba_allowed: ['Gerätetauchen zulässig', 'Scuba allowed'],
    permit_required: ['Bewilligung nötig', 'Permit required'],
    snorkel_only: ['Nur Schnorcheln', 'Snorkel only'],
    closed: ['Tauchverbot · Gesperrt', 'Diving prohibited · Closed'],
    unknown: ['Lokale Klärung nötig', 'Local clarification needed'],
  }
  return (map[status] ?? map.unknown)[lang === 'de' ? 0 : 1]
}

/** Übergeordnete Zugangskategorie, damit Bewilligungspflicht, Tauchverbot und ungeklärter Zugang getrennt erkennbar sind. */
export type MvAccessCategory = 'scuba_allowed' | 'permit_required' | 'diving_prohibited' | 'access_unclear'

export function accessCategory(status: MvAccessStatus): MvAccessCategory {
  if (status === 'snorkel_only' || status === 'closed') return 'diving_prohibited'
  if (status === 'permit_required') return 'permit_required'
  if (status === 'scuba_allowed') return 'scuba_allowed'
  return 'access_unclear'
}

export function accessCategoryLabel(status: MvAccessStatus, lang: 'de' | 'en' = 'de'): string {
  const map: Record<MvAccessCategory, [string, string]> = {
    scuba_allowed: ['Gerätetauchen zulässig', 'Scuba allowed'],
    permit_required: ['Bewilligungspflicht', 'Permit required'],
    diving_prohibited: ['Tauchverbot', 'Diving prohibited'],
    access_unclear: ['Zugang ungeklärt', 'Access unclear'],
  }
  return map[accessCategory(status)][lang === 'de' ? 0 : 1]
}

/** Tiefenbereich aus den Profilfeldern (z. B. InDive), falls keine andere Tiefenangabe vorliegt. */
export function profileDepthRange(site: MvSite): string | null {
  const p = site.profile
  if (!p) return null
  // Ein dokumentierter Tiefenwiderspruch (z. B. Kudarah Thila) bleibt «Keine Daten».
  if (site.conflicts?.some((c) => c.field === 'depth')) return null
  if (p.depthMinM !== null && p.depthMaxM !== null) return p.depthMinM + '–' + p.depthMaxM + ' m'
  if (p.depthMaxM !== null) return 'max. ' + p.depthMaxM + ' m'
  if (p.depthMinM !== null) return 'ab ' + p.depthMinM + ' m'
  return null
}

export function formatMvDepthSummary(site: MvSite, lang: 'de' | 'en' = 'de'): string {
  const parts: string[] = []
  if (site.depths.reefTopM) {
    parts.push(
      lang === 'de'
        ? `Riffdach ${site.depths.reefTopM.value} ${site.depths.reefTopM.unit}`
        : `Reef top ${site.depths.reefTopM.value} ${site.depths.reefTopM.unit}`
    )
  }
  if (site.depths.bottomDepthM) {
    parts.push(
      lang === 'de'
        ? `Grund ${site.depths.bottomDepthM.value} ${site.depths.bottomDepthM.unit}`
        : `Bottom ${site.depths.bottomDepthM.value} ${site.depths.bottomDepthM.unit}`
    )
  }
  if (site.depths.observedMaxDepthM) {
    parts.push(
      lang === 'de'
        ? `Einzelwert max. ${site.depths.observedMaxDepthM.value} ${site.depths.observedMaxDepthM.unit} (OSM)`
        : `Single value max ${site.depths.observedMaxDepthM.value} ${site.depths.observedMaxDepthM.unit} (OSM)`
    )
  }
  if (parts.length === 0 && site.depths.legacyUnverifiedRange) {
    const range = site.depths.legacyUnverifiedRange.split(' · ')[0]
    return lang === 'de' ? `${range} (Altbestand, ungeprüft)` : `${range} (legacy, unverified)`
  }
  if (parts.length === 0 && profileDepthRange(site)) {
    return profileDepthRange(site)!
  }
  if (parts.length === 0) {
    return lang === 'de' ? 'Keine Daten' : 'No data'
  }
  return parts.join(' · ')
}

export interface MvFilterOptions {
  query?: string
  atoll?: string
  siteType?: MvSiteType | 'all'
  accessStatus?: MvAccessStatus | 'all'
  difficulty?: MvDifficulty | 'all'
  speciesQuery?: string
  maxDistKm?: number | null
  refPos?: { lat: number; lon: number } | null
  favoritesOnly?: boolean
  favoriteIds?: Set<string>
  speciesAtollsByTaxon?: Map<string, Set<string>>
}

function normSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function filterMvSites(sites: MvSite[], opts: MvFilterOptions): MvSite[] {
  const q = opts.query ? normSearch(opts.query) : ''
  const qNoSpace = q.replace(/\s+/g, '')
  const sp = opts.speciesQuery ? normSearch(opts.speciesQuery) : ''

  return sites.filter((site) => {
    if (opts.favoritesOnly && opts.favoriteIds && !siteKnownIds(site).some((id) => opts.favoriteIds!.has(id)))
    return false
    if (opts.atoll && opts.atoll !== 'all' && site.atoll !== opts.atoll && site.adminRegion !== opts.atoll) return false
    if (opts.siteType && opts.siteType !== 'all' && site.siteType !== opts.siteType) return false
    if (opts.accessStatus && opts.accessStatus !== 'all' && site.accessStatus !== opts.accessStatus) return false
    if (opts.difficulty && opts.difficulty !== 'all' && site.difficulty !== opts.difficulty) return false

    if (opts.maxDistKm && opts.refPos) {
      const pos = primaryPosition(site)
      if (!pos) return false
      if (haversineKm(opts.refPos.lat, opts.refPos.lon, pos.lat, pos.lon) > opts.maxDistKm) return false
    }

    if (sp && opts.speciesAtollsByTaxon) {
      const matchingAtolls = opts.speciesAtollsByTaxon.get(sp)
      if (!matchingAtolls) return false
      const siteAtollLower = site.atoll.toLowerCase()
      const hasAtoll = [...matchingAtolls].some(
        (a) =>
          siteAtollLower.includes(a.toLowerCase()) ||
          a.toLowerCase().includes(siteAtollLower) ||
          (siteAtollLower.includes('baa') && a.toLowerCase().includes('baa'))
      )
      if (!hasAtoll) return false
    }

    if (q) {
      const haystack = normSearch(
        [
          site.name,
          ...site.aliases,
          site.atoll,
          site.adminRegion,
          site.nearestIsland,
          site.siteId,
          ...site.legacyIds,
          ...(site.aliasIds ?? []),
        ].join(' ')
      )
      const haystackNoSpace = haystack.replace(/\s+/g, '')
      if (!haystack.includes(q) && !haystackNoSpace.includes(qNoSpace)) return false
    }

    return true
  })
}

export interface LegacyResolution {
  legacyId: string
  status: 'resolved' | 'needs_clarification' | 'excluded' | 'unknown'
  targetSiteId: string | null
  entry: MvLegacyMapEntry | null
}

export function resolveLegacyId(legacyId: string, legacyMap: MvLegacyMapPayload | null): LegacyResolution {
  if (!legacyMap) return { legacyId, status: 'unknown', targetSiteId: null, entry: null }
  const entry = legacyMap.entries.find((e) => e.legacyId === legacyId) ?? null
  if (!entry) return { legacyId, status: 'unknown', targetSiteId: null, entry: null }
  if ((entry.decision === 'keep' || entry.decision === 'merge') && entry.targetSiteId) {
    return { legacyId, status: 'resolved', targetSiteId: entry.targetSiteId, entry }
  }
  if (entry.decision === 'hold') {
    return { legacyId, status: 'needs_clarification', targetSiteId: null, entry }
  }
  return { legacyId, status: 'excluded', targetSiteId: null, entry }
}

export function getSiteGap(gaps: MvSitesPayload['coverageGaps'], query: string) {
  const q = normSearch(query)
  if (!q) return null
  const hit = gaps.filter((g) => [g.atoll, g.adminRegion].some((name) => normSearch(name).includes(q)))
  return hit.find((g) => normSearch(g.adminRegion.split('(')[0]) === q) ?? (hit.length === 1 ? hit[0] : null)
}

export function formatPosition(lat: number, lon: number) {
  return `${Math.abs(lat).toFixed(4)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(4)}° ${lon < 0 ? 'W' : 'E'}`
}

function date(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}
const present = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const url = (v: unknown) => present(v) && /^https:\/\/[a-z\d.-]+\/\S+$/i.test(v)
const unique = (xs: string[]) => xs.every(present) && new Set(xs).size === xs.length
const version = (v: { v: number; region: string }) => v?.v === 2 && v.region === 'MV'
const coord = (lat: number, lon: number) =>
  Number.isFinite(lat) && Number.isFinite(lon) && lat >= -1 && lat <= 8 && lon >= 72 && lon <= 75
const enumAccess = ['scuba_allowed', 'permit_required', 'snorkel_only', 'closed', 'unknown']
const enumRole = ['mpa_reference', 'reef', 'legacy_point', 'dive_entry']
function validLocationRefs(s: MvSite): boolean {
  if (s.locationRefs !== undefined) {
    if (!Array.isArray(s.locationRefs)) return false
    for (const r of s.locationRefs) {
      if (!r || !enumRole.includes(r.role) || !coord(r.lat, r.lon)) return false
      if (![r.labelDe, r.labelEn, r.source, r.sourceUrl].every(present)) return false
      // Ein Taucheinstieg darf nur mit eigenem Beleg geführt werden; aktuell ist keiner belegt.
      if (r.role === 'dive_entry' && r.verificationStatus !== 'confirmed') return false
    }
  }
  if (s.diveEntry !== undefined && s.diveEntry.status !== 'unverified') return false
  // Ein Schutzgebiets-Referenzpunkt ist nie eine bestätigte Riffposition.
  if (s.positions.some((p) => p.type === 'mpa_reference' && p.evidence.verificationStatus === 'confirmed')) return false
  return true
}
function validSite(s: MvSite) {
  const a = s?.accessEvidence,
    p = s?.protectedStatus
  if (
    !s ||
    !present(s.siteId) ||
    !present(s.atoll) ||
    !present(s.name) ||
    !present(s.adminRegion) ||
    !(url(s.identitySource) || (s.catalogEntry === 'listed' && present(s.identitySource))) ||
    !(s.aliasIds === undefined || (Array.isArray(s.aliasIds) && s.aliasIds.every(present))) ||
    !Array.isArray(s.aliases) ||
    !s.aliases.every(present) ||
    !Array.isArray(s.legacyIds) ||
    !unique(s.legacyIds) ||
    !Array.isArray(s.positions) ||
    !Array.isArray(s.conflicts) ||
    !enumAccess.includes(s.accessStatus) ||
    !['reef', 'thila', 'wall', 'channel', 'wreck', 'cave', 'manta', 'muck'].includes(s.siteType) ||
    !['beginner', 'intermediate', 'advanced', 'unknown'].includes(s.difficulty) ||
    ![s.accessNoteDe, s.accessNoteEn, s.briefingDe, s.briefingEn].every(present) ||
    !p ||
    ![true, false, null].includes(p.isProtected) ||
    !date(p.checkedAt) ||
    (p.isProtected && !url(p.authorityUrl)) ||
    !a ||
    !date(a.checkedAt) ||
    typeof a.conditionsMet !== 'boolean' ||
    (a.source !== null && !url(a.source)) ||
    (s.accessStatus !== 'unknown' && !url(a.source)) ||
    (a.validFrom !== null && !date(a.validFrom)) ||
    (a.validUntil !== null && !date(a.validUntil)) ||
    (s.accessStatus === 'scuba_allowed' && (!a.validFrom || (a.validUntil !== null && a.validFrom > a.validUntil))) ||
    (a.internalReviewDate !== undefined && a.internalReviewDate !== null && !date(a.internalReviewDate)) ||
    !s.depths ||
    !['reefTopM', 'bottomDepthM', 'observedMaxDepthM'].every((key) => Object.hasOwn(s.depths, key))
  )
    return false
  if (s.legacyMarker && (!coord(s.legacyMarker.lat, s.legacyMarker.lon) || !present(s.legacyMarker.source)))
    return false
  if (s.siteId === 'mv-b-hanifaru-bay' && !['snorkel_only', 'closed', 'unknown'].includes(s.accessStatus)) return false
  const validEvidence = (e: MvSite['positions'][number]['evidence']) =>
    e &&
    present(e.sourceIdOrUrl) &&
    present(e.source) &&
    present(e.license) &&
    date(e.fetchedAt) &&
    ['confirmed', 'single_source', 'editorial', 'unverified', 'conflict'].includes(e.verificationStatus)
  return (
    s.positions.every(
      (v) =>
        coord(v.lat, v.lon) &&
        ['reef', 'entry', 'exit', 'mooring', 'approximate', 'mpa_reference'].includes(v.type) &&
        (v.accuracyM === null || (Number.isFinite(v.accuracyM) && v.accuracyM >= 0)) &&
        validEvidence(v.evidence)
    ) &&
    [s.depths.reefTopM, s.depths.bottomDepthM, s.depths.observedMaxDepthM].every(
      (v) => v === null || (validEvidence(v) && v.unit === 'm' && (present(v.value) || Number.isFinite(v.value)))
    ) &&
    s.conflicts.every(
      (c) =>
        present(c.summaryDe) &&
        present(c.summaryEn) &&
        Array.isArray(c.records) &&
        c.records.every((r) => present(r.source) && present(r.value) && present(r.url))
    )
  )
}
export function validateSitesPayload(raw: unknown): MvSitesPayload | null {
  const p = raw as MvSitesPayload
  try {
    if (
      !version(p) ||
      !date(p.reviewDate) ||
      !Array.isArray(p.sites) ||
      !p.sites.length ||
      p.count !== p.sites.length ||
      !p.sites.every(validSite) ||
      !unique(p.sites.map((s) => s.siteId)) ||
      !unique(p.sites.flatMap((s) => s.legacyIds)) ||
      !p.sites.every(validLocationRefs) ||
      !Array.isArray(p.attributions) ||
      !p.attributions.every(present) ||
      !Array.isArray(p.coverageGaps) ||
      !p.coverageGaps.every((g) => present(g.atoll) && present(g.adminRegion) && present(g.noteDe) && present(g.noteEn))
    )
      return null
    return p
  } catch {
    return null
  }
}

export interface MvBundleResult {
  sites: MvSitesPayload | null
  legacyMap: MvLegacyMapPayload | null
  openCases: MvOpenCasesPayload | null
  species: MvSpeciesPayload | null
  manifest: MvManifest | null
  offlineFallback: boolean
  error: string | null
}

const names = ['sites.v2.json', 'legacy-map.json', 'open-cases.v2.json', 'species-summary.json']
const key = CACHE_KEY_PREFIX + 'atomic-1'
type Bundle = { manifest: MvManifest; raw: string[] }
function validSeason(days: number, years: number, months: number[] | null) {
  return (
    Number.isInteger(days) &&
    days >= 0 &&
    Number.isInteger(years) &&
    years >= 0 &&
    years <= days &&
    (days >= 10 && years >= 2
      ? Array.isArray(months) &&
        months.length === 12 &&
        months.every((n) => Number.isInteger(n) && n >= 0) &&
        months.reduce((a, b) => a + b, 0) === days
      : months === null)
  )
}
async function validateBundle({ manifest: m, raw }: Bundle): Promise<MvBundleResult> {
  const invalid = () => new Error('Invalid Maldives snapshot')
  if (
    !version(m) ||
    !Number.isFinite(Date.parse(m.generatedAt)) ||
    !/^([a-f0-9]{64})$/.test(m.globalDbV1Sha256) ||
    m.schema !== 'marine-mv-pilot-v2' ||
    !date(m.reviewDate) ||
    !m.files ||
    Object.keys(m.files).length !== names.length ||
    !Array.isArray(raw) ||
    raw.length !== names.length ||
    !m.licenses ||
    !Object.values(m.licenses).every(present)
  )
    throw invalid()
  await Promise.all(
    names.map(async (name, i) => {
      const bytes = new TextEncoder().encode(raw[i]),
        meta = m.files[name]
      if (!meta || bytes.byteLength !== meta.bytes) throw invalid()
      const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
        n.toString(16).padStart(2, '0')
      ).join('')
      if (sha !== meta.sha256) throw invalid()
    })
  )
  const sites = validateSitesPayload(JSON.parse(raw[0]))
  const legacyMap: MvLegacyMapPayload = JSON.parse(raw[1]),
    openCases: MvOpenCasesPayload = JSON.parse(raw[2]),
    species: MvSpeciesPayload = JSON.parse(raw[3])
  if (
    !sites ||
    sites.generatedAt !== m.generatedAt ||
    !Number.isFinite(Date.parse(species.generatedAt)) ||
    ![legacyMap, openCases, species].every(version) ||
    ![sites, legacyMap, openCases].every((v) => v.reviewDate === m.reviewDate) ||
    legacyMap.sourceGlobalDbSha256 !== m.globalDbV1Sha256 ||
    m.counts.approvedSites !== sites.count ||
    m.counts.legacyTotal !== legacyMap.entries.length ||
    legacyMap.totalLegacyIds !== legacyMap.entries.length ||
    m.counts.openCases !== openCases.cases.length ||
    openCases.count !== openCases.cases.length ||
    !unique(legacyMap.entries.map((e) => e.legacyId)) ||
    !unique(openCases.cases.map((c) => c.caseId)) ||
    JSON.stringify(sites.coverageGaps) !== JSON.stringify(m.coverageGaps)
  )
    throw invalid()
  const byId = new Map(sites.sites.map((s) => [s.siteId, s]))
  const links = new Map(legacyMap.entries.map((e) => [e.legacyId, e]))
  const held = openCases.cases.filter((c) => c.legacyId !== null).map((c) => c.legacyId!)
  const atolls = new Set(sites.sites.map((s) => s.atoll))
  if (
    !unique(held) ||
    held.length !== legacyMap.counts.hold ||
    Object.keys(m.counts.byAtoll).length !== atolls.size ||
    [...atolls].some((a) => m.counts.byAtoll[a] !== sites.sites.filter((s) => s.atoll === a).length)
  )
    throw invalid()
  for (const s of sites.sites) if (s.legacyIds.some((id) => links.get(id)?.targetSiteId !== s.siteId)) throw invalid()
  for (const d of ['keep', 'merge', 'hold', 'exclude'] as const) {
    const n = legacyMap.entries.filter((e) => e.decision === d).length
    if (m.counts.legacyDecisions[d] !== n || legacyMap.counts[d] !== n) throw invalid()
  }
  for (const e of legacyMap.entries) {
    if (
      !present(e.reason) ||
      !present(e.legacyName) ||
      !date(e.reviewDate) ||
      !['keep', 'merge', 'hold', 'exclude'].includes(e.decision) ||
      (['keep', 'merge'].includes(e.decision)
        ? !byId.get(e.targetSiteId)?.legacyIds.includes(e.legacyId)
        : e.targetSiteId !== '')
    )
      throw invalid()
  }
  for (const c of openCases.cases) {
    if (
      c.decision !== 'hold' ||
      !present(c.name) ||
      !present(c.missingEvidenceDe) ||
      !present(c.missingEvidenceEn) ||
      (c.legacyId !== null && links.get(c.legacyId)?.decision !== 'hold') ||
      (c.relatedSiteId !== null && !byId.has(c.relatedSiteId))
    )
      throw invalid()
  }
  if (
    !species.species.length ||
    species.stats.taxaChecked !== species.species.length ||
    !unique(species.species.map((s) => s.scientificName)) ||
    !present(species.source.attribution)
  )
    throw invalid()
  for (const e of species.species) {
    if (
      !Array.isArray(e.licenses) ||
      e.licenses.some(
        (lic) =>
          !/^https?:\/\/creativecommons\.org\/(publicdomain\/zero\/1\.0|licenses\/by\/4\.0)(\/legalcode)?\/?$/.test(lic)
      ) ||
      !present(e.commonDe) ||
      !present(e.commonEn) ||
      typeof e.sensitive !== 'boolean' ||
      !Array.isArray(e.localPoints) ||
      (e.sensitive && e.localPoints.length !== 0) ||
      !validSeason(e.observationDays, e.yearsObserved, e.monthlyObservationDays) ||
      e.seasonEligible !== (e.monthlyObservationDays !== null) ||
      !e.regionalByAtoll ||
      Array.isArray(e.regionalByAtoll) ||
      !e.localPoints.every(([lat, lon, u, day]) => coord(lat, lon) && Number.isFinite(u) && u >= 0 && date(day)) ||
      !Object.values(e.regionalByAtoll).every(
        (r) => validSeason(r.observationDays, r.yearsObserved, r.monthlyObservationDays) && r.count >= r.observationDays
      )
    )
      throw invalid()
  }
  return { sites, legacyMap, openCases, species, manifest: m, offlineFallback: false, error: null }
}

async function fetchSnapshot(cache: RequestCache): Promise<Bundle> {
  const get = async (name: string) => {
    const res = await fetch('/data/mv/' + name, {
      cache,
      // Some browsers normalise request.cache before the worker sees the request.
      headers: cache === 'no-store' ? { 'X-Marine-Refresh': '1' } : undefined,
    })
    if (!res.ok) throw Error('HTTP ' + res.status)
    return res.text()
  }
  const manifest = JSON.parse(await get('manifest.json'))
  return { manifest, raw: await Promise.all(names.map(get)) }
}

let active: Promise<MvBundleResult> | undefined
async function loadSnapshot(): Promise<MvBundleResult> {
  // Nur ein tatsächlich gescheiterter Netzabruf (offline, Netzfehler, HTTP-Fehler) gilt als Offline-Rückfall.
  // Scheitert nur die Prüfung des geladenen Stands, ist das Gerät online: kein Offline-Banner.
  let networkFailed = false
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      networkFailed = true
      throw Error('Offline')
    }
    let fresh: Bundle
    try {
      fresh = await fetchSnapshot('no-store')
    } catch (err) {
      networkFailed = true
      throw err
    }
    const checked = await validateBundle(fresh)
    const last = localStorage.getItem(key)
    if (last) {
      try {
        const prior = await validateBundle(JSON.parse(last))
        if (Date.parse(prior.manifest!.generatedAt) > Date.parse(fresh.manifest.generatedAt))
          return { ...prior, offlineFallback: false }
      } catch {
        /* Replace corrupt storage only with a complete checked bundle. */
      }
    }
    try {
      localStorage.setItem(key, JSON.stringify(fresh))
    } catch {
      // Speicher voll (grosser Katalog): Netzdaten trotzdem als aktuell anzeigen.
      // Offline greift der Service-Worker-Cache (force-cache) als Rückfall.
      try {
        localStorage.removeItem(key)
      } catch {
        /* ignore */
      }
    }
    return checked
  } catch {
    try {
      const last = localStorage.getItem(key)
      if (last) return { ...(await validateBundle(JSON.parse(last))), offlineFallback: networkFailed }
    } catch {
      /* A damaged record is never used. */
    }
    try {
      // On the first offline visit use the version installed with this worker.
      const installed = await fetchSnapshot('force-cache')
      return { ...(await validateBundle(installed)), offlineFallback: networkFailed }
    } catch {
      return {
        sites: null,
        legacyMap: null,
        openCases: null,
        species: null,
        manifest: null,
        offlineFallback: false,
        error: 'MV_UNAVAILABLE',
      }
    }
  }
}
export function loadMvPilotBundle(): Promise<MvBundleResult> {
  active ??= loadSnapshot().finally(() => {
    active = undefined
  })
  return active
}
