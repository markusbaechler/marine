// Unterwasserströmungen, Gezeiten, Atoll-Analyse & Küsten-/Riff-Maskierung (Open-Meteo Marine + OSM Overpass, kostenlos)
import type { Lang } from './i18n'
import type { AtollSide, DiveSite } from './diveSites'

export type CurrentStrength = 'weak' | 'moderate' | 'strong' | 'very_strong'
export type TideState = 'rising' | 'falling' | 'slack'
export type FlowTrend = 'holds' | 'increasing' | 'decreasing'
export type VisibilityBand = 'gt20' | '10to20' | 'lt10'

export interface CurrentPoint {
  lat: number
  lon: number
  velocityKmh: number
  velocityKn: number
  velocityMs: number
  /** Richtung in Grad, IN DIE die Strömung fliesst (ozeanographische Konvention: 0=N, 90=O, 180=S, 270=W) */
  directionDeg: number
  strength: CurrentStrength
  time: string
}

export interface HourlyCurrentPoint {
  time: string
  velocityKn: number
  velocityMs: number
  directionDeg: number
  seaLevelM: number | null
  waveHeightM: number | null
  sstC: number | null
  strength: CurrentStrength
}

export interface TideExtremum {
  type: 'H' | 'L'
  time: string
  hourLabel: string
  heightM: number
  hourIndex: number
}

export interface TideSummary {
  state: TideState
  nextHigh: TideExtremum | null
  nextLow: TideExtremum | null
  extremaByDay: Record<string, TideExtremum[]>
}

export interface SiteCurrentForecast {
  lat: number
  lon: number
  fetchedAt: number
  current: CurrentPoint
  waveHeightM: number | null
  sstC: number | null
  hourly: HourlyCurrentPoint[]
  days: string[]
  tide: TideSummary
  flowTrend: FlowTrend
  source: string
}

export interface CurrentGridCell {
  lat: number
  lon: number
  velocityKn: number
  directionDeg: number
  valid: boolean
}

export interface ViewportCurrentGrid {
  cols: number
  rows: number
  south: number
  west: number
  north: number
  east: number
  cells: CurrentGridCell[]
  fetchedAt: number
  maxKn: number
  medianKn: number
}

export interface SkipperCurrentReport {
  siteId: string
  strength: CurrentStrength
  directionDeg: number
  visibility?: VisibilityBand
  reportedAt: number
}

export interface CoastAndReefData {
  /** Geschlossene Insel-/Land-Polygone als [lon, lat][] zum Ausmaskieren der Strömung */
  landPolygons: [number, number][][]
  /** Riff- & Küstenlinien als [lon, lat][] für dezente goldene Riff-Konturen */
  reefOutlines: [number, number][][]
  fetchedAt: number
}

export interface AtollFlowInfo {
  kind: 'incoming' | 'outgoing' | 'cross' | 'flood' | 'ebb'
  label: string
  detail: string
  tone: 'good' | 'warn' | 'info'
}

export interface DynamicDivePlan {
  level: 'good' | 'warn' | 'bad'
  badge: string
  comingFromDeg: number
  comingFromCard: string
  goingToCard: string
  entryAdvice: string
  recommendedGear: string[]
}

const CACHE_TTL_MS = 30 * 60 * 1000
const COAST_TTL_MS = 24 * 60 * 60 * 1000
const SITE_CACHE_PREFIX = 'marine:current-site-v1:'
const GRID_CACHE_PREFIX = 'marine:current-grid-v1:'
const COAST_CACHE_PREFIX = 'marine:coast-reef-v1:'
const REPORTS_KEY = 'marine:dive-current-reports-v1'

const memSiteCache = new Map<string, SiteCurrentForecast>()
const memGridCache = new Map<string, ViewportCurrentGrid>()
const memCoastCache = new Map<string, CoastAndReefData>()

/** Sofort verfügbare Fallback-Inselpolygone (South Ari Atoll) damit Inseln schon vor Overpass-Antwort sauber maskiert sind */
export const FALLBACK_LAND_POLYGONS: [number, number][][] = [
  // Dhigurah
  [
    [72.9288, 3.5364], [72.9308, 3.5356], [72.9296, 3.5315], [72.9272, 3.5262],
    [72.9242, 3.5205], [72.9212, 3.5150], [72.9182, 3.5112], [72.9168, 3.5122],
    [72.9195, 3.5175], [72.9225, 3.5238], [72.9255, 3.5305], [72.9275, 3.5352], [72.9288, 3.5364],
  ],
  // Dhangethi
  [
    [72.9532, 3.6118], [72.9565, 3.6105], [72.9570, 3.6062], [72.9545, 3.6032],
    [72.9518, 3.6048], [72.9515, 3.6095], [72.9532, 3.6118],
  ],
  // Kudarah
  [
    [72.9102, 3.5738], [72.9125, 3.5735], [72.9122, 3.5712], [72.9098, 3.5715], [72.9102, 3.5738],
  ],
]

/** km/h -> Knoten (1 kn = 1.852 km/h) */
export function kmhToKn(kmh: number): number {
  if (!Number.isFinite(kmh) || kmh < 0) return 0
  return kmh / 1.852
}

/** km/h -> m/s (1 m/s = 3.6 km/h) */
export function kmhToMs(kmh: number): number {
  if (!Number.isFinite(kmh) || kmh < 0) return 0
  return kmh / 3.6
}

export function knToMs(kn: number): number {
  if (!Number.isFinite(kn) || kn < 0) return 0
  return (kn * 1.852) / 3.6
}

export function classifyCurrentStrength(kn: number): CurrentStrength {
  if (!Number.isFinite(kn) || kn < 0.3) return 'weak'
  if (kn < 0.8) return 'moderate'
  if (kn < 1.5) return 'strong'
  return 'very_strong'
}

export function strengthMeta(
  strength: CurrentStrength,
  lang: Lang = 'de'
): {
  label: string
  color: string
  ringColor: string
  pillBg: string
  pillText: string
} {
  switch (strength) {
    case 'weak':
      return {
        label: lang === 'de' ? 'Schwach' : 'Weak',
        color: '#22d3ee',
        ringColor: '#38bdf8',
        pillBg: 'rgba(14, 116, 144, 0.90)',
        pillText: '#ecfeff',
      }
    case 'moderate':
      return {
        label: lang === 'de' ? 'Mässig' : 'Moderate',
        color: '#2dd4bf',
        ringColor: '#2dd4bf',
        pillBg: 'rgba(13, 148, 136, 0.92)',
        pillText: '#f0fdfa',
      }
    case 'strong':
      return {
        label: lang === 'de' ? 'Stark' : 'Strong',
        color: '#f59e0b',
        ringColor: '#fbbf24',
        pillBg: 'rgba(180, 83, 9, 0.92)',
        pillText: '#fffbeb',
      }
    case 'very_strong':
      return {
        label: lang === 'de' ? 'Sehr stark' : 'Very strong',
        color: '#fb7185',
        ringColor: '#f43f5e',
        pillBg: 'rgba(190, 18, 60, 0.92)',
        pillText: '#fff1f2',
      }
  }
}

const CARDINALS_DE = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
const CARDINALS_EN = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

export function cardinalDirection(deg: number, lang: Lang = 'de'): string {
  const norm = ((deg % 360) + 360) % 360
  const idx = Math.round(norm / 22.5) % 16
  return (lang === 'de' ? CARDINALS_DE : CARDINALS_EN)[idx]
}

export function oceanDirToUV(velocityKn: number, directionDeg: number): { u: number; v: number } {
  const rad = (((directionDeg % 360) + 360) % 360) * (Math.PI / 180)
  return {
    u: velocityKn * Math.sin(rad),
    v: velocityKn * Math.cos(rad),
  }
}

export function uvToDirDeg(u: number, v: number): number {
  const deg = (Math.atan2(u, v) * 180) / Math.PI
  return ((deg % 360) + 360) % 360
}

/**
 * Bestimmt für Atoll-Tauchplätze, ob die Strömung ins Atoll einströmt (klares Ozeanwasser & Grossfisch)
 * oder aus dem Atoll ausströmt (evtl. geringere Sicht), bzw. Flut-/Ebbstrom im offenen Meer.
 */
export function classifyAtollFlow(
  directionDeg: number,
  atollSide: AtollSide | undefined,
  tideState: TideState,
  lang: Lang = 'de'
): AtollFlowInfo {
  const norm = ((directionDeg % 360) + 360) % 360
  const isWestward = norm >= 200 && norm <= 340
  const isEastward = norm >= 20 && norm <= 160

  if (atollSide === 'east') {
    if (isWestward) {
      return {
        kind: 'incoming',
        label: lang === 'de' ? 'Einströmend' : 'Incoming',
        detail: lang === 'de' ? 'Klares Ozeanwasser & Grossfisch-Aktivität' : 'Clear ocean water & active pelagics',
        tone: 'good',
      }
    }
    if (isEastward) {
      return {
        kind: 'outgoing',
        label: lang === 'de' ? 'Ausströmend' : 'Outgoing',
        detail: lang === 'de' ? 'Lagunenwasser – evtl. geringere Sicht' : 'Lagoon water – potentially lower visibility',
        tone: 'warn',
      }
    }
    return {
      kind: 'cross',
      label: lang === 'de' ? 'Querströmung' : 'Cross-current',
      detail: lang === 'de' ? 'Parallel zur Atollkante' : 'Running along the atoll rim',
      tone: 'info',
    }
  }

  if (atollSide === 'west') {
    if (isEastward) {
      return {
        kind: 'incoming',
        label: lang === 'de' ? 'Einströmend' : 'Incoming',
        detail: lang === 'de' ? 'Klares Ozeanwasser ins Atoll' : 'Clear ocean water into the atoll',
        tone: 'good',
      }
    }
    if (isWestward) {
      return {
        kind: 'outgoing',
        label: lang === 'de' ? 'Ausströmend' : 'Outgoing',
        detail: lang === 'de' ? 'Lagunenwasser – evtl. geringere Sicht' : 'Lagoon water – potentially lower visibility',
        tone: 'warn',
      }
    }
    return {
      kind: 'cross',
      label: lang === 'de' ? 'Querströmung' : 'Cross-current',
      detail: lang === 'de' ? 'Parallel zur Atollkante' : 'Running along the atoll rim',
      tone: 'info',
    }
  }

  if (atollSide === 'channel') {
    const incoming = tideState === 'rising'
    return {
      kind: incoming ? 'incoming' : 'outgoing',
      label: incoming ? (lang === 'de' ? 'Einströmend (Kanal)' : 'Incoming (channel)') : (lang === 'de' ? 'Ausströmend (Kanal)' : 'Outgoing (channel)'),
      detail: incoming
        ? lang === 'de' ? 'Flut drückt frisches Wasser in den Kanal' : 'Rising tide pushes fresh water into channel'
        : lang === 'de' ? 'Ebbe zieht aus dem Kanal – Achtung Abdrift' : 'Falling tide draws out of channel – watch drift',
      tone: incoming ? 'good' : 'warn',
    }
  }

  const isFlood = tideState === 'rising'
  return {
    kind: isFlood ? 'flood' : 'ebb',
    label: isFlood ? (lang === 'de' ? 'Flutstrom' : 'Flood current') : (lang === 'de' ? 'Ebbstrom' : 'Ebb current'),
    detail: lang === 'de' ? 'Offene Küstenströmung' : 'Open coastal flow',
    tone: 'info',
  }
}

/** Berechnet dynamischen Tauchplan & Einstiegsempfehlung aus Live-Strömung & Tauchplatz-Typ */
export function buildDivePlan(
  site: DiveSite,
  directionDeg: number,
  velocityKn: number,
  lang: Lang = 'de'
): DynamicDivePlan {
  const strength = classifyCurrentStrength(velocityKn)
  const goingToDeg = ((directionDeg % 360) + 360) % 360
  const comingFromDeg = (goingToDeg + 180) % 360
  const comingFromCard = cardinalDirection(comingFromDeg, lang)
  const goingToCard = cardinalDirection(goingToDeg, lang)
  const fromPad = String(Math.round(comingFromDeg)).padStart(3, '0')

  let level: 'good' | 'warn' | 'bad' = 'good'
  let badge = lang === 'de' ? 'Ideal tauchbar' : 'Great dive conditions'
  if (strength === 'very_strong' || (strength === 'strong' && site.currentExposure === 'high')) {
    level = strength === 'very_strong' ? 'bad' : 'warn'
    badge =
      strength === 'very_strong'
        ? lang === 'de' ? 'Sehr stark – nur für Erfahrene' : 'Very strong – experienced only'
        : lang === 'de' ? 'Anspruchsvoll – SMB & Haken' : 'Challenging – SMB & hook'
  } else if (strength === 'strong') {
    level = 'warn'
    badge = lang === 'de' ? 'Sportlicher Drift – SMB & Haken' : 'Brisk drift – SMB & hook'
  }

  const entryAdvice =
    lang === 'de'
      ? 'Strömung kommt aus ' +
        comingFromCard +
        ' (' +
        fromPad +
        '°) → Einstieg an der ' +
        comingFromCard +
        '-Kante (Luv), am Riff entlang Richtung ' +
        goingToCard +
        ' driften und im Stromschatten der ' +
        goingToCard +
        '-Seite austauchen.'
      : 'Current comes from ' +
        comingFromCard +
        ' (' +
        fromPad +
        '°) → Drop in on the ' +
        comingFromCard +
        ' (up-current) edge, drift along the reef toward ' +
        goingToCard +
        ' and ascend in the ' +
        goingToCard +
        ' lee.'

  const recommendedGear: string[] = [lang === 'de' ? 'SMB (Boje)' : 'DSM / SMB']
  if (velocityKn >= 0.8 || site.currentExposure === 'high' || site.siteType === 'channel') {
    recommendedGear.push(lang === 'de' ? 'Strömungshaken' : 'Reef hook')
  }
  if (site.siteType === 'cave' || site.siteType === 'wreck') {
    recommendedGear.push(lang === 'de' ? 'Tauchlampe' : 'Dive torch')
  }

  return {
    level,
    badge,
    comingFromDeg,
    comingFromCard,
    goingToCard,
    entryAdvice,
    recommendedGear,
  }
}

/** 4-stufige Modell-Konfidenz (ehrlicher Hinweis zu ~8 km SMOC-Auflösung an Riffen/Kanälen) */
export function currentConfidence(site: DiveSite, lang: Lang = 'de'): { segments: number; label: string; note: string } {
  const isLocalReef = site.siteType === 'thila' || site.siteType === 'channel'
  if (isLocalReef) {
    return {
      segments: 2,
      label: lang === 'de' ? 'Mittel' : 'Medium',
      note: lang === 'de' ? 'Globales ~8-km-Modell (SMOC) – Riffe & Kanäle können lokal ablenken.' : 'Global ~8 km model (SMOC) – reefs & channels can deflect flow locally.',
    }
  }
  return {
    segments: 3,
    label: lang === 'de' ? 'Gut' : 'Good',
    note: lang === 'de' ? 'Offene Lage – gutes Signal aus Meteo-France SMOC.' : 'Open exposure – reliable Meteo-France SMOC signal.',
  }
}

export function analyzeTides(hourly: HourlyCurrentPoint[], nowIdx = 0): TideSummary {
  const extremaByDay: Record<string, TideExtremum[]> = {}
  const allExtrema: TideExtremum[] = []

  const vals = hourly.map((p) => p.seaLevelM)
  for (let i = 1; i < vals.length - 1; i++) {
    const prev = vals[i - 1]
    const cur = vals[i]
    const next = vals[i + 1]
    if (prev == null || cur == null || next == null) continue

    const isHigh = cur >= prev && cur > next
    const isLow = cur <= prev && cur < next
    if (!isHigh && !isLow) continue

    const last = allExtrema[allExtrema.length - 1]
    if (last && last.type === (isHigh ? 'H' : 'L') && i - last.hourIndex < 4) {
      if ((isHigh && cur > last.heightM) || (isLow && cur < last.heightM)) {
        const day = hourly[i].time.slice(0, 10)
        const updated: TideExtremum = {
          type: isHigh ? 'H' : 'L',
          time: hourly[i].time,
          hourLabel: hourly[i].time.slice(11, 16),
          heightM: cur,
          hourIndex: i,
        }
        allExtrema[allExtrema.length - 1] = updated
        const arr = extremaByDay[day]
        if (arr && arr.length > 0) arr[arr.length - 1] = updated
      }
      continue
    }

    const day = hourly[i].time.slice(0, 10)
    const ex: TideExtremum = {
      type: isHigh ? 'H' : 'L',
      time: hourly[i].time,
      hourLabel: hourly[i].time.slice(11, 16),
      heightM: cur,
      hourIndex: i,
    }
    allExtrema.push(ex)
    if (!extremaByDay[day]) extremaByDay[day] = []
    extremaByDay[day].push(ex)
  }

  const safeIdx = Math.max(0, Math.min(nowIdx, Math.max(0, vals.length - 1)))
  const curVal = vals[safeIdx]
  const nextVal = vals[Math.min(vals.length - 1, safeIdx + 1)]
  const prevVal = vals[Math.max(0, safeIdx - 1)]

  let state: TideState = 'slack'
  if (curVal != null && nextVal != null && Math.abs(nextVal - curVal) >= 0.015) {
    state = nextVal > curVal ? 'rising' : 'falling'
  } else if (curVal != null && prevVal != null && Math.abs(curVal - prevVal) >= 0.015) {
    state = curVal > prevVal ? 'rising' : 'falling'
  }

  const nextHigh = allExtrema.find((e) => e.type === 'H' && e.hourIndex >= safeIdx) ?? null
  const nextLow = allExtrema.find((e) => e.type === 'L' && e.hourIndex >= safeIdx) ?? null

  return { state, nextHigh, nextLow, extremaByDay }
}

export function analyzeFlowTrend(hourly: HourlyCurrentPoint[], nowIdx = 0): FlowTrend {
  if (hourly.length < 4) return 'holds'
  const start = Math.max(0, Math.min(nowIdx, hourly.length - 1))
  const near = hourly.slice(start, Math.min(hourly.length, start + 3))
  const later = hourly.slice(Math.min(hourly.length - 1, start + 3), Math.min(hourly.length, start + 9))
  if (!near.length || !later.length) return 'holds'

  const avgNear = near.reduce((s, p) => s + p.velocityKn, 0) / near.length
  const avgLater = later.reduce((s, p) => s + p.velocityKn, 0) / later.length
  const diff = avgLater - avgNear

  if (diff >= 0.2) return 'increasing'
  if (diff <= -0.2) return 'decreasing'
  return 'holds'
}

function roundGridCoord(v: number): string {
  return (Math.round(v * 20) / 20).toFixed(2)
}

function readLocalCache<T extends { fetchedAt: number }>(key: string, ttlMs: number, allowStale = false): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as T
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null
    if (!allowStale && Date.now() - parsed.fetchedAt > ttlMs) return null
    return parsed
  } catch {
    return null
  }
}

function writeLocalCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

function findCurrentHourIndex(times: string[], currentIso?: string): number {
  if (!times.length) return 0
  if (currentIso) {
    const prefix = currentIso.slice(0, 13)
    const idx = times.findIndex((t) => t.startsWith(prefix))
    if (idx >= 0) return idx
  }
  const nowPrefix = new Date().toISOString().slice(0, 13)
  const idx = times.findIndex((t) => t.startsWith(nowPrefix))
  return idx >= 0 ? idx : 0
}

export async function fetchSiteCurrentForecast(
  lat: number,
  lon: number,
  opts?: { force?: boolean }
): Promise<SiteCurrentForecast> {
  const key = SITE_CACHE_PREFIX + roundGridCoord(lat) + ',' + roundGridCoord(lon)

  if (!opts?.force) {
    const mem = memSiteCache.get(key)
    if (mem && Date.now() - mem.fetchedAt <= CACHE_TTL_MS) return mem
    const disk = readLocalCache<SiteCurrentForecast>(key, CACHE_TTL_MS, false)
    if (disk) {
      memSiteCache.set(key, disk)
      return disk
    }
  }

  const url =
    'https://marine-api.open-meteo.com/v1/marine?latitude=' + lat.toFixed(4) + '&longitude=' + lon.toFixed(4) +
    '&current=ocean_current_velocity,ocean_current_direction,wave_height,sea_surface_temperature' +
    '&hourly=ocean_current_velocity,ocean_current_direction,sea_level_height_msl,wave_height,sea_surface_temperature' +
    '&forecast_days=5&timezone=auto'

  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error('Open-Meteo Marine ' + res.status)
    const d = await res.json()

    const h = d.hourly ?? {}
    const times: string[] = Array.isArray(h.time) ? h.time : []
    const velArr: (number | null)[] = h.ocean_current_velocity ?? []
    const dirArr: (number | null)[] = h.ocean_current_direction ?? []
    const mslArr: (number | null)[] = h.sea_level_height_msl ?? []
    const waveArr: (number | null)[] = h.wave_height ?? []
    const sstArr: (number | null)[] = h.sea_surface_temperature ?? []

    const hourly: HourlyCurrentPoint[] = times.map((time, i) => {
      const kmh = Number(velArr[i] ?? 0)
      const kn = kmhToKn(kmh)
      return {
        time,
        velocityKn: kn,
        velocityMs: kmhToMs(kmh),
        directionDeg: Number(dirArr[i] ?? 0),
        seaLevelM: mslArr[i] != null ? Number(mslArr[i]) : null,
        waveHeightM: waveArr[i] != null ? Number(waveArr[i]) : null,
        sstC: sstArr[i] != null ? Number(sstArr[i]) : null,
        strength: classifyCurrentStrength(kn),
      }
    })

    const days = Array.from(new Set(times.map((t) => t.slice(0, 10)))).slice(0, 5)
    const curKmh = Number(d.current?.ocean_current_velocity ?? velArr[0] ?? 0)
    const curKn = kmhToKn(curKmh)
    const curDir = Number(d.current?.ocean_current_direction ?? dirArr[0] ?? 0)
    const curTime = String(d.current?.time ?? times[0] ?? new Date().toISOString())
    const nowIdx = findCurrentHourIndex(times, curTime)

    const forecast: SiteCurrentForecast = {
      lat,
      lon,
      fetchedAt: Date.now(),
      current: {
        lat,
        lon,
        velocityKmh: curKmh,
        velocityKn: curKn,
        velocityMs: kmhToMs(curKmh),
        directionDeg: curDir,
        strength: classifyCurrentStrength(curKn),
        time: curTime,
      },
      waveHeightM: d.current?.wave_height != null ? Number(d.current.wave_height) : hourly[nowIdx]?.waveHeightM ?? null,
      sstC: d.current?.sea_surface_temperature != null ? Number(d.current.sea_surface_temperature) : hourly[nowIdx]?.sstC ?? null,
      hourly,
      days,
      tide: analyzeTides(hourly, nowIdx),
      flowTrend: analyzeFlowTrend(hourly, nowIdx),
      source: 'Open-Meteo · Meteo-France SMOC',
    }

    memSiteCache.set(key, forecast)
    writeLocalCache(key, forecast)
    return forecast
  } catch (err) {
    const stale = memSiteCache.get(key) ?? readLocalCache<SiteCurrentForecast>(key, CACHE_TTL_MS, true)
    if (stale) return stale
    throw err
  }
}

/** Glättet gueltige Wasserzellen im (u, v)-Raum. Landzellen (valid=false / null) bleiben STRIKT Land und werden NIE aufgefuellt! */
export function smoothCurrentCells(cells: CurrentGridCell[], cols: number, rows: number): CurrentGridCell[] {
  if (cells.length !== cols * rows || cells.length === 0) return cells
  let cur = cells.map((c) => {
    if (!c.valid) return { ...c, u: 0, v: 0, velocityKn: 0 }
    const uv = oceanDirToUV(c.velocityKn, c.directionDeg)
    return { ...c, u: uv.u, v: uv.v }
  })

  const validOnly = cur.filter((c) => c.valid)
  if (validOnly.length === 0) return cells

  let sumU = 0
  let sumV = 0
  let sumW = 0
  for (const c of validOnly) {
    const w = 0.25 + c.velocityKn
    sumU += c.u * w
    sumV += c.v * w
    sumW += w
  }
  const meanU = sumW > 0 ? sumU / sumW : 0
  const meanV = sumW > 0 ? sumV / sumW : 0

  // Bei kleinen 3x3-Regionalrastern leichtes regionales Mittel gegen Atoll-Rauschen; bei 5x5-Ozeanrastern lokal bleiben
  const regionalBlend = cols <= 3 ? 0.30 : 0.08

  for (let pass = 0; pass < 2; pass++) {
    cur = cur.map((c, idx) => {
      if (!c.valid) return c
      const r = Math.floor(idx / cols)
      const col = idx % cols
      let accU = 0
      let accV = 0
      let accW = 0
      for (let dr = -1; dr <= 1; dr++) {
        const nr = r + dr
        if (nr < 0 || nr >= rows) continue
        for (let dc = -1; dc <= 1; dc++) {
          const nc = col + dc
          if (nc < 0 || nc >= cols) continue
          const nb = cur[nr * cols + nc]
          if (!nb.valid) continue
          const spatialW = dr === 0 && dc === 0 ? 1.8 : Math.abs(dr) + Math.abs(dc) === 1 ? 1.1 : 0.65
          const speedW = 0.35 + nb.velocityKn
          const w = spatialW * speedW
          accU += nb.u * w
          accV += nb.v * w
          accW += w
        }
      }
      const localU = accW > 0 ? accU / accW : c.u
      const localV = accW > 0 ? accV / accW : c.v
      const u = localU * (1 - regionalBlend) + meanU * regionalBlend
      const v = localV * (1 - regionalBlend) + meanV * regionalBlend
      return {
        ...c,
        u,
        v,
        velocityKn: Math.hypot(u, v),
        directionDeg: Math.hypot(u, v) > 0.001 ? uvToDirDeg(u, v) : c.directionDeg,
      }
    })
  }

  return cur.map(({ u: _u, v: _v, ...rest }) => rest)
}
export async function fetchViewportCurrentGrid(
  bounds: {
    south: number
    west: number
    north: number
    east: number
  },
  opts?: { zoom?: number }
): Promise<ViewportCurrentGrid> {
  const dLat = Math.max(0.06, bounds.north - bounds.south)
  const dLon = Math.max(0.06, bounds.east - bounds.west)
  const isWide = (opts?.zoom != null && opts.zoom < 7) || dLat > 6 || dLon > 6
  const cols = isWide ? 5 : 3
  const rows = isWide ? 5 : 3
  const south = bounds.south
  const west = bounds.west
  const north = south + dLat
  const east = west + dLon

  const cacheKey =
    GRID_CACHE_PREFIX + cols + 'x' + rows + ':' +
    [roundGridCoord(south), roundGridCoord(west), roundGridCoord(north), roundGridCoord(east)].join(',')

  const mem = memGridCache.get(cacheKey)
  if (mem && Date.now() - mem.fetchedAt <= CACHE_TTL_MS) return mem
  const disk = readLocalCache<ViewportCurrentGrid>(cacheKey, CACHE_TTL_MS, false)
  if (disk) {
    memGridCache.set(cacheKey, disk)
    return disk
  }

  const pts: { lat: number; lon: number }[] = []
  for (let r = 0; r < rows; r++) {
    const lat = south + (r / (rows - 1)) * dLat
    for (let c = 0; c < cols; c++) {
      const lon = west + (c / (cols - 1)) * dLon
      pts.push({ lat, lon })
    }
  }

  const latStr = pts.map((p) => p.lat.toFixed(3)).join(',')
  const lonStr = pts.map((p) => p.lon.toFixed(3)).join(',')
  const url =
    'https://marine-api.open-meteo.com/v1/marine?latitude=' + latStr + '&longitude=' + lonStr +
    '&current=ocean_current_velocity,ocean_current_direction'

  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error('Open-Meteo Marine Grid ' + res.status)
    const raw = await res.json()
    const arr = Array.isArray(raw) ? raw : [raw]

    const rawCells: CurrentGridCell[] = pts.map((p, i) => {
      const cur = arr[i]?.current
      const vel = cur?.ocean_current_velocity
      const dir = cur?.ocean_current_direction
      if (vel == null || dir == null || !Number.isFinite(Number(vel)) || !Number.isFinite(Number(dir))) {
        return { lat: p.lat, lon: p.lon, velocityKn: 0, directionDeg: 0, valid: false }
      }
      return {
        lat: p.lat,
        lon: p.lon,
        velocityKn: kmhToKn(Number(vel)),
        directionDeg: Number(dir),
        valid: true,
      }
    })

    // Landzellen (valid=false / null) STRIKT als Land behalten – niemals ueber Land auffuellen!
    const smoothedCells = smoothCurrentCells(rawCells, cols, rows)
    const validSmoothed = smoothedCells.filter((c) => c.valid)
    const speeds = validSmoothed.map((c) => c.velocityKn).sort((a, b) => a - b)
    const maxKn = speeds.length ? speeds[speeds.length - 1] : 0
    const medianKn = speeds.length ? speeds[Math.floor(speeds.length / 2)] : 0

    const grid: ViewportCurrentGrid = {
      cols,
      rows,
      south,
      west,
      north,
      east,
      cells: smoothedCells,
      fetchedAt: Date.now(),
      maxKn,
      medianKn,
    }

    memGridCache.set(cacheKey, grid)
    writeLocalCache(cacheKey, grid)
    return grid
  } catch (err) {
    const stale = memGridCache.get(cacheKey) ?? readLocalCache<ViewportCurrentGrid>(cacheKey, CACHE_TTL_MS, true)
    if (stale) return stale
    throw err
  }
}

/** Laedt OSM-Insel-/Kuestenpolygone (Land-Maske) und Riff-Umrisse (goldene Kontur) fuer den Viewport */
export async function fetchViewportCoastAndReefs(bounds: {
  south: number
  west: number
  north: number
  east: number
}): Promise<CoastAndReefData> {
  if (bounds.north - bounds.south > 1.2 || bounds.east - bounds.west > 1.2) {
    return { landPolygons: FALLBACK_LAND_POLYGONS, reefOutlines: [], fetchedAt: Date.now() }
  }
  const pad = 0.03
  const s = bounds.south - pad
  const w = bounds.west - pad
  const n = bounds.north + pad
  const e = bounds.east + pad
  const key = COAST_CACHE_PREFIX + [s, w, n, e].map((v) => (Math.round(v * 10) / 10).toFixed(1)).join(',')

  const mem = memCoastCache.get(key)
  if (mem && Date.now() - mem.fetchedAt <= COAST_TTL_MS) return mem
  const disk = readLocalCache<CoastAndReefData>(key, COAST_TTL_MS, false)
  if (disk) {
    memCoastCache.set(key, disk)
    return disk
  }

  const bbox = s.toFixed(3) + ',' + w.toFixed(3) + ',' + n.toFixed(3) + ',' + e.toFixed(3)
  const query =
    '[out:json][timeout:10];(' +
    'way["natural"="coastline"](' + bbox + ');' +
    'way["place"="island"](' + bbox + ');' +
    'way["natural"="reef"](' + bbox + ');' +
    ');out geom 80;'

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'data=' + encodeURIComponent(query),
    })
    if (!res.ok) throw new Error('Overpass ' + res.status)
    const json = await res.json()
    const els: Array<{ tags?: Record<string, string>; geometry?: Array<{ lat: number; lon: number }> }> = json.elements ?? []
    const landPolygons: [number, number][][] = [...FALLBACK_LAND_POLYGONS]
    const reefOutlines: [number, number][][] = []
    for (const el of els) {
      const geom = el.geometry
      if (!geom || geom.length < 3) continue
      const ring: [number, number][] = geom.map((p) => [p.lon, p.lat])
      const isReef = el.tags?.natural === 'reef'
      const isLand = el.tags?.natural === 'coastline' || el.tags?.place === 'island'
      if (isReef) {
        reefOutlines.push(ring)
      } else if (isLand) {
        reefOutlines.push(ring)
        const first = ring[0]
        const last = ring[ring.length - 1]
        const closed = Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.008
        if (closed) landPolygons.push(ring)
      }
    }
    const data: CoastAndReefData = { landPolygons, reefOutlines, fetchedAt: Date.now() }
    memCoastCache.set(key, data)
    writeLocalCache(key, data)
    return data
  } catch {
    const stale = readLocalCache<CoastAndReefData>(key, COAST_TTL_MS, true)
    if (stale) return stale
    return { landPolygons: FALLBACK_LAND_POLYGONS, reefOutlines: [], fetchedAt: Date.now() }
  }
}

/** Bilineare Interpolation nur ueber gueltige Wasserzellen – gibt null zurueck, wenn die Stelle auf Land liegt */
export function sampleCurrentGridAt(
  grid: ViewportCurrentGrid,
  lat: number,
  lon: number
): { u: number; v: number; speedKn: number; directionDeg: number } | null {
  const fx = Math.max(0, Math.min(1, (lon - grid.west) / Math.max(1e-6, grid.east - grid.west))) * (grid.cols - 1)
  const fy = Math.max(0, Math.min(1, (lat - grid.south) / Math.max(1e-6, grid.north - grid.south))) * (grid.rows - 1)

  const c0 = Math.floor(fx)
  const r0 = Math.floor(fy)
  const c1 = Math.min(grid.cols - 1, c0 + 1)
  const r1 = Math.min(grid.rows - 1, r0 + 1)
  const tx = fx - c0
  const ty = fy - r0

  const cell = (r: number, c: number) => grid.cells[r * grid.cols + c]
  const cl00 = cell(r0, c0)
  const cl10 = cell(r0, c1)
  const cl01 = cell(r1, c0)
  const cl11 = cell(r1, c1)

  // Naechste Zelle oder mehr als 1 Ecke auf Land -> Land (null)!
  const nearest = cell(ty < 0.5 ? r0 : r1, tx < 0.5 ? c0 : c1)
  if (!nearest?.valid) return null
  const corners = [
    { cl: cl00, w: (1 - tx) * (1 - ty) },
    { cl: cl10, w: tx * (1 - ty) },
    { cl: cl01, w: (1 - tx) * ty },
    { cl: cl11, w: tx * ty },
  ]
  const invalidCount = corners.filter((x) => !x.cl?.valid).length
  if (invalidCount > 1) return null

  let sumU = 0
  let sumV = 0
  let sumW = 0
  for (const { cl, w } of corners) {
    if (!cl?.valid || w <= 0) continue
    const uv = oceanDirToUV(cl.velocityKn, cl.directionDeg)
    sumU += uv.u * w
    sumV += uv.v * w
    sumW += w
  }
  if (sumW <= 0) return null
  const u = sumU / sumW
  const v = sumV / sumW
  const speedKn = Math.hypot(u, v)
  const directionDeg = speedKn > 0.001 ? uvToDirDeg(u, v) : nearest.directionDeg

  return { u, v, speedKn, directionDeg }
}
/** Ruhige, aquatische Strömungsfarbe (Meergrün/Cyan statt grellem Wind-Weiss) */
export function currentStreamColor(speedKn: number, nightMode = false): string {
  if (nightMode) {
    if (speedKn >= 1.5) return 'rgba(255, 75, 75, 0.72)'
    if (speedKn >= 0.8) return 'rgba(229, 57, 53, 0.62)'
    return 'rgba(198, 40, 40, 0.45)'
  }
  if (speedKn >= 1.5) return 'rgba(251, 113, 133, 0.70)'
  if (speedKn >= 0.8) return 'rgba(45, 212, 191, 0.66)'
  if (speedKn >= 0.3) return 'rgba(94, 234, 212, 0.56)'
  return 'rgba(148, 240, 236, 0.44)'
}

export function readAllCurrentReports(): Record<string, SkipperCurrentReport> {
  try {
    const raw = localStorage.getItem(REPORTS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function getCurrentReport(siteId: string): SkipperCurrentReport | null {
  const all = readAllCurrentReports()
  return all[siteId] ?? null
}

export function saveCurrentReport(
  siteId: string,
  strength: CurrentStrength,
  directionDeg: number,
  visibility?: VisibilityBand
): SkipperCurrentReport {
  const report: SkipperCurrentReport = {
    siteId,
    strength,
    directionDeg: ((directionDeg % 360) + 360) % 360,
    visibility,
    reportedAt: Date.now(),
  }
  const all = readAllCurrentReports()
  all[siteId] = report
  try {
    localStorage.setItem(REPORTS_KEY, JSON.stringify(all))
  } catch {}
  return report
}


export interface ReefSplitAnalysis {
  /** Richtung, aus der die Strömung auf das Riff trifft (Split-Punkt / Luv) */
  incomingFromDeg: number
  /** Richtung hinter das Riff (Stromschatten / Lee) */
  leeDeg: number
  /** Linker Split-Ast (Blick stromabwärts links / Backbord-Flanke) */
  leftSplitDeg: number
  /** Rechter Split-Ast (Blick stromabwärts rechts / Steuerbord-Flanke) */
  rightSplitDeg: number
  splitIntensity: 'calm' | 'clear' | 'strong'
  splitPointCard: string
  leeCard: string
  leftSplitCard: string
  rightSplitCard: string
  splitPointLabel: string
  leftSplitLabel: string
  rightSplitLabel: string
  leeLabel: string
}

/** Berechnet Split-Punkt, beide Riff-Flanken-Splits und Stromschatten (Lee) aus der Live-Strömung */
export function computeReefSplit(
  directionDeg: number,
  velocityKn: number,
  _site: DiveSite,
  lang: Lang = 'de'
): ReefSplitAnalysis {
  const leeDeg = ((directionDeg % 360) + 360) % 360
  const incomingFromDeg = (leeDeg + 180) % 360
  const leftSplitDeg = (leeDeg - 55 + 360) % 360
  const rightSplitDeg = (leeDeg + 55) % 360

  const splitPointCard = cardinalDirection(incomingFromDeg, lang)
  const leeCard = cardinalDirection(leeDeg, lang)
  const leftSplitCard = cardinalDirection(leftSplitDeg, lang)
  const rightSplitCard = cardinalDirection(rightSplitDeg, lang)

  const splitIntensity: 'calm' | 'clear' | 'strong' =
    velocityKn >= 0.8 ? 'strong' : velocityKn >= 0.3 ? 'clear' : 'calm'

  return {
    incomingFromDeg,
    leeDeg,
    leftSplitDeg,
    rightSplitDeg,
    splitIntensity,
    splitPointCard,
    leeCard,
    leftSplitCard,
    rightSplitCard,
    splitPointLabel: (lang === 'de' ? 'Split-Punkt ' : 'Split point ') + splitPointCard,
    leftSplitLabel: leftSplitCard + '-Split',
    rightSplitLabel: rightSplitCard + '-Split',
    leeLabel: (lang === 'de' ? 'Lee · ' : 'Lee · ') + leeCard,
  }
}

/** Schneller Ray-Casting Point-in-Polygon Test für Land-/Insel-Maskierung */
export function pointInPolygon(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}
