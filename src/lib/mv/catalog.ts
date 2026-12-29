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

export function primaryPosition(site: MvSite): { lat: number; lon: number; accuracyM: number; type: string } | null {
  if (!site.positions || site.positions.length === 0) return null
  const p = site.positions[0]
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null
  return p
}

export function canPlanScubaDive(site: MvSite): { allowed: boolean; reasonDe: string; reasonEn: string } {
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
  if (site.accessStatus === 'unknown') {
    return {
      allowed: false,
      reasonDe: 'Lokale Klärung nötig — Zugangsstatus ist nicht belegt.',
      reasonEn: 'Local clarification required — access status is unverified.',
    }
  }
  if (!primaryPosition(site)) {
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
    closed: ['Gesperrt', 'Closed'],
    unknown: ['Lokale Klärung nötig', 'Local clarification needed'],
  }
  return map[status][lang === 'de' ? 0 : 1]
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
  if (parts.length === 0) {
    return lang === 'de' ? 'Tiefe unbekannt' : 'Depth unknown'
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
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

export function filterMvSites(sites: MvSite[], opts: MvFilterOptions): MvSite[] {
  const q = opts.query ? normSearch(opts.query) : ''
  const qNoSpace = q.replace(/\s+/g, '')
  const sp = opts.speciesQuery ? normSearch(opts.speciesQuery) : ''

  return sites.filter((site) => {
    if (opts.favoritesOnly && opts.favoriteIds && !opts.favoriteIds.has(site.siteId)) return false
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
        (a) => siteAtollLower.includes(a.toLowerCase()) || a.toLowerCase().includes(siteAtollLower) || (siteAtollLower.includes('baa') && a.toLowerCase().includes('baa'))
      )
      if (!hasAtoll) return false
    }

    if (q) {
      const haystack = normSearch(
        [site.name, ...site.aliases, site.atoll, site.adminRegion, site.nearestIsland, site.siteId, ...site.legacyIds].join(' ')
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

export function validateSitesPayload(raw: unknown): MvSitesPayload | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Partial<MvSitesPayload>
  if (p.v !== 2 || p.region !== 'MV' || !Array.isArray(p.sites) || p.sites.length === 0) return null
  for (const s of p.sites) {
    if (!s || typeof s.siteId !== 'string' || typeof s.name !== 'string' || !Array.isArray(s.positions)) return null
  }
  return p as MvSitesPayload
}

async function fetchJsonWithFallback<T>(
  key: string,
  url: string,
  validate: (raw: unknown) => T | null
): Promise<{ data: T | null; fromCache: boolean; error: string | null }> {
  try {
    const res = await fetch(url, { cache: 'no-cache' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const parsed = await res.json()
    const valid = validate(parsed)
    if (!valid) throw new Error('Ungültige oder beschädigte Datenversion')
    try {
      localStorage.setItem(CACHE_KEY_PREFIX + key, JSON.stringify(valid))
    } catch {}
    return { data: valid, fromCache: false, error: null }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    try {
      const cached = localStorage.getItem(CACHE_KEY_PREFIX + key)
      if (cached) {
        const valid = validate(JSON.parse(cached))
        if (valid) return { data: valid, fromCache: true, error: msg }
      }
    } catch {}
    return { data: null, fromCache: false, error: msg }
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

export async function loadMvPilotBundle(): Promise<MvBundleResult> {
  const [sitesR, legacyR, openR, speciesR, manifestR] = await Promise.all([
    fetchJsonWithFallback('sites', '/data/mv/sites.v2.json', validateSitesPayload),
    fetchJsonWithFallback<MvLegacyMapPayload>('legacy', '/data/mv/legacy-map.json', (r) =>
      r && typeof r === 'object' && Array.isArray((r as MvLegacyMapPayload).entries) ? (r as MvLegacyMapPayload) : null
    ),
    fetchJsonWithFallback<MvOpenCasesPayload>('open', '/data/mv/open-cases.v2.json', (r) =>
      r && typeof r === 'object' && Array.isArray((r as MvOpenCasesPayload).cases) ? (r as MvOpenCasesPayload) : null
    ),
    fetchJsonWithFallback<MvSpeciesPayload>('species', '/data/mv/species-summary.json', (r) =>
      r && typeof r === 'object' && Array.isArray((r as MvSpeciesPayload).species) ? (r as MvSpeciesPayload) : null
    ),
    fetchJsonWithFallback<MvManifest>('manifest', '/data/mv/manifest.json', (r) =>
      r && typeof r === 'object' && (r as MvManifest).v === 2 ? (r as MvManifest) : null
    ),
  ])

  return {
    sites: sitesR.data,
    legacyMap: legacyR.data,
    openCases: openR.data,
    species: speciesR.data,
    manifest: manifestR.data,
    offlineFallback: sitesR.fromCache || speciesR.fromCache,
    error: sitesR.data ? null : sitesR.error || 'Malediven-Datenbestand konnte nicht geladen werden.',
  }
}
