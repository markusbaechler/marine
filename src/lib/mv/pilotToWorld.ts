// Konvertiert die 826 Malediven-Pilot-Tauchplaetze in das globale DiveSite-Format
// fuer die weltweite Karte und Liste (dedupliziert ueber die mv-pilot:-ID).
import type { DiveDifficulty, DiveSite } from '../diveSites'
import { loadMvPilotBundle, primaryPosition, profileChips } from './catalog'
import type { MvSite } from './types'

function numOrNull(v: string | number | null | undefined): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return null
}

function mapDifficulty(site: MvSite): { value: DiveDifficulty; known: boolean } {
  if (site.profile?.level) return { value: site.profile.level, known: true }
  if (site.difficulty !== 'unknown') return { value: site.difficulty, known: true }
  return { value: 'intermediate', known: false }
}

export function mvSiteToDiveSite(site: MvSite): DiveSite | null {
  const pos = primaryPosition(site)
  if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) return null

  const minD =
    site.profile?.depthMinM ??
    numOrNull(site.depths.reefTopM?.value) ??
    null
  const maxD =
    site.profile?.depthMaxM ??
    numOrNull(site.depths.observedMaxDepthM?.value) ??
    numOrNull(site.depths.bottomDepthM?.value) ??
    null
  const depthKnown = minD != null || maxD != null
  const topDepthM = minD ?? (maxD != null ? Math.min(8, maxD) : 8)
  const maxDepthM = maxD ?? (minD != null ? Math.max(minD + 10, 25) : 25)
  const depthRange = depthKnown
    ? minD != null && maxD != null
      ? `${Math.round(minD)}–${Math.round(maxD)} m`
      : maxD != null
        ? `bis ${Math.round(maxD)} m`
        : `ab ${Math.round(minD!)} m`
    : '8–25 m'

  const diff = mapDifficulty(site)
  const currentKnown = site.profile?.current != null
  const currentExposure = site.profile?.current ?? 'medium'
  const highlightsDe = site.profile?.highlightsDe?.length
    ? site.profile.highlightsDe
    : profileChips(site, 'de')
  const highlightsEn = site.profile?.highlightsEn?.length
    ? site.profile.highlightsEn
    : profileChips(site, 'en')

  return {
    id: 'mv-pilot:' + site.siteId,
    mvPilotId: site.siteId,
    name: site.name,
    aliases: site.aliases?.length ? site.aliases : undefined,
    region: site.atoll,
    country: 'Malediven',
    lat: pos.lat,
    lon: pos.lon,
    siteType: site.siteType,
    siteTypeKnown: true,
    depthRange,
    topDepthM,
    maxDepthM,
    depthKnown,
    difficulty: diff.value,
    difficultyKnown: diff.known,
    currentExposure,
    currentKnown,
    atollSide: 'open',
    bestMonths: site.profile?.bestMonths ?? undefined,
    entry: site.profile?.entry ?? undefined,
    diveTypes: site.profile?.diveTypes ?? undefined,
    highlightsDe,
    highlightsEn,
    noteDe: site.briefingDe,
    noteEn: site.briefingEn,
    source: site.indive ? 'indive' : 'curated',
    indiveData: !!site.indive,
  }
}

let cachedPromise: Promise<DiveSite[]> | null = null
let cachedSites: DiveSite[] | null = null

export function getCachedMvPilotDiveSites(): DiveSite[] {
  return cachedSites ?? []
}

export async function loadMvPilotDiveSites(): Promise<DiveSite[]> {
  if (cachedSites) return cachedSites
  if (!cachedPromise) {
    cachedPromise = loadMvPilotBundle()
      .then((res) => {
        const list = (res.sites?.sites ?? [])
          .map(mvSiteToDiveSite)
          .filter((s): s is DiveSite => s !== null)
        if (list.length > 0) cachedSites = list
        else cachedPromise = null
        return list
      })
      .catch(() => {
        cachedPromise = null
        return []
      })
  }
  return cachedPromise
}
