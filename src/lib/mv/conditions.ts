// Arbeitspaket C · Wetter und Meeresbedingungen (Open-Meteo GFS / ECMWF IFS + SMOC / Copernicus)
// Interne Zeiten strikt in UTC (ms), Anzeige in Indian/Maldives (UTC+5).
// Nullwerte niemals in 0 umwandeln; Wind AUS, Strömung NACH.

export const MV_TIMEZONE = 'Indian/Maldives'

export interface MvHourlyPoint {
  utcMs: number
  windGfsKn: number | null
  gustGfsKn: number | null
  windDirGfsDeg: number | null
  precipGfsMm: number | null
  windEcmwfKn: number | null
  gustEcmwfKn: number | null
  windDirEcmwfDeg: number | null
  precipEcmwfMm: number | null
  currentKn: number | null
  currentDirToDeg: number | null
  seaLevelMslM: number | null
  sstC: number | null
  waveHeightM: number | null
  wavePeriodS: number | null
  waveDirDeg: number | null
  swellHeightM: number | null
  swellPeriodS: number | null
  swellDirDeg: number | null
}

export interface MvConditionsBundle {
  siteId: string
  lat: number
  lon: number
  fetchedAtUtcMs: number
  weatherModelsAvailable: string[]
  marineAvailable: boolean
  points: MvHourlyPoint[]
  staleStatus: 'fresh' | 'stale' | 'historical'
  errorNote: string | null
  retryAfterSec: number | null
  fromCache: boolean
  attributions: string[]
}

export function safeNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export function kmhToKn(kmh: number | null | undefined): number | null {
  const n = safeNum(kmh)
  if (n === null) return null
  return n / 1.852
}

export function msToKn(ms: number | null | undefined): number | null {
  const n = safeNum(ms)
  if (n === null) return null
  return n * 1.9438444924406
}

export function toKnotsByUnit(val: unknown, unit: string | undefined): number | null {
  const n = safeNum(val)
  if (n === null) return null
  const u = String(unit || '').toLowerCase()
  if (u === 'kn' || u === 'kt' || u === 'knots') return n
  if (u === 'm/s' || u === 'ms-1') return msToKn(n)
  if (u === 'km/h' || u === 'kmh') return kmhToKn(n)
  return kmhToKn(n)
}

export function degToCompass(deg: number | null, lang: 'de' | 'en' = 'de'): string | null {
  const n = safeNum(deg)
  if (n === null) return null
  const norm = ((n % 360) + 360) % 360
  const dirsDe = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten']
  const dirsEn = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest']
  const idx = Math.round(norm / 45) % 8
  return (lang === 'de' ? dirsDe : dirsEn)[idx]
}

export function formatCurrentDescription(
  kn: number | null,
  dirToDeg: number | null,
  mvTimeLabel: string,
  lang: 'de' | 'en' = 'de'
): string {
  if (kn === null) {
    return lang === 'de'
      ? `Keine Strömungsdaten für ${mvTimeLabel}. Bedingungen vor Ort mit der Tauchbasis klären.`
      : `No current data for ${mvTimeLabel}. Verify local conditions with the dive centre.`
  }
  const speedText = kn === 0 ? '0 kn' : `${kn.toFixed(1)} kn`
  const compass = degToCompass(dirToDeg, lang)
  if (!compass) return speedText
  return lang === 'de'
    ? `${speedText} nach ${compass} (${Math.round(dirToDeg!)}°)`
    : `${speedText} toward ${compass} (${Math.round(dirToDeg!)}°)`
}

export function formatWindDescription(kn: number | null, dirFromDeg: number | null, lang: 'de' | 'en' = 'de'): string {
  if (kn === null) return lang === 'de' ? 'Keine Daten' : 'No data'
  const speedText = kn === 0 ? '0 kn' : `${kn.toFixed(1)} kn`
  const compass = degToCompass(dirFromDeg, lang)
  if (!compass) return speedText
  return lang === 'de'
    ? `${speedText} aus ${compass} (${Math.round(dirFromDeg!)}°)`
    : `${speedText} from ${compass} (${Math.round(dirFromDeg!)}°)`
}

export function formatMaldivesDateTime(utcMs: number, lang: 'de' | 'en' = 'de'): {
  dateLabel: string
  timeLabel: string
  fullLabel: string
} {
  const d = new Date(utcMs)
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: MV_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const day = get('day')
  const month = get('month')
  const year = get('year')
  const rawHour = get('hour')
  const hour = rawHour === '24' ? '00' : rawHour
  const minute = get('minute')
  const dateLabel = `${day}.${month}.${year}`
  const timeLabel = lang === 'de' ? `${hour}.${minute} Uhr` : `${hour}:${minute}`
  return { dateLabel, timeLabel, fullLabel: `${dateLabel}, ${timeLabel} (MVT, UTC+5)` }
}

export function computeStaleStatus(fetchedAtUtcMs: number, nowUtcMs = Date.now()): 'fresh' | 'stale' | 'historical' {
  const ageMs = nowUtcMs - fetchedAtUtcMs
  if (ageMs >= 6 * 3600 * 1000) return 'historical'
  if (ageMs >= 1 * 3600 * 1000) return 'stale'
  return 'fresh'
}

const BUDGET_KEY = 'marine-mv-om-budget-v1'
export const OM_PILOT_LIMITS = { perMinute: 30, perHour: 150, perDay: 1000, perMonth: 25000 }

interface BudgetRecord {
  events: { ts: number; weight: number }[]
  monthKey: string
  monthTotal: number
}

let memBudget: BudgetRecord | null = null

function readBudget(nowMs: number): BudgetRecord {
  const monthKey = new Date(nowMs).toISOString().slice(0, 7)
  const cutoff = nowMs - 24 * 3600 * 1000
  try {
    const raw = localStorage.getItem(BUDGET_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as BudgetRecord
      const events = Array.isArray(parsed.events) ? parsed.events.filter((e) => e.ts >= cutoff) : []
      return { events, monthKey, monthTotal: parsed.monthKey === monthKey ? parsed.monthTotal || 0 : 0 }
    }
  } catch {}
  if (memBudget) {
    return {
      events: memBudget.events.filter((e) => e.ts >= cutoff),
      monthKey,
      monthTotal: memBudget.monthKey === monthKey ? memBudget.monthTotal : 0,
    }
  }
  return { events: [], monthKey, monthTotal: 0 }
}

export function getOpenMeteoBudgetUsage(nowMs = Date.now()): {
  minute: number
  hour: number
  day: number
  month: number
  limits: typeof OM_PILOT_LIMITS
} {
  const b = readBudget(nowMs)
  const minute = b.events.filter((e) => e.ts >= nowMs - 60_000).reduce((s, e) => s + e.weight, 0)
  const hour = b.events.filter((e) => e.ts >= nowMs - 3600_000).reduce((s, e) => s + e.weight, 0)
  const day = b.events.reduce((s, e) => s + e.weight, 0)
  return { minute, hour, day, month: b.monthTotal, limits: OM_PILOT_LIMITS }
}

export function consumeOpenMeteoBudget(weight = 2, nowMs = Date.now()): { allowed: boolean; reason?: string } {
  const usage = getOpenMeteoBudgetUsage(nowMs)
  if (usage.minute + weight > OM_PILOT_LIMITS.perMinute) return { allowed: false, reason: 'Minutenbudget (30) erreicht' }
  if (usage.hour + weight > OM_PILOT_LIMITS.perHour) return { allowed: false, reason: 'Stundenbudget (150) erreicht' }
  if (usage.day + weight > OM_PILOT_LIMITS.perDay) return { allowed: false, reason: 'Tagesbudget (1000) erreicht' }
  if (usage.month + weight > OM_PILOT_LIMITS.perMonth) return { allowed: false, reason: 'Monatsbudget (25000) erreicht' }
  const b = readBudget(nowMs)
  b.events.push({ ts: nowMs, weight })
  b.monthTotal += weight
  memBudget = b
  try {
    localStorage.setItem(BUDGET_KEY, JSON.stringify(b))
  } catch {}
  return { allowed: true }
}

export function resetOpenMeteoBudgetForTests(): void {
  memBudget = null
  try {
    localStorage.removeItem(BUDGET_KEY)
  } catch {}
}

const COND_CACHE_PREFIX = 'marine-mv-cond-v2-'
const CACHE_TTL_MS = 60 * 60 * 1000

function condCacheKey(siteId: string, lat: number, lon: number): string {
  return `${COND_CACHE_PREFIX}${siteId}:${lat.toFixed(3)},${lon.toFixed(3)}:48h:kn:gfs_ecmwf_smoc`
}

function readCachedCond(key: string): MvConditionsBundle | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as MvConditionsBundle
    if (!parsed || !Array.isArray(parsed.points)) return null
    return parsed
  } catch {
    return null
  }
}

function writeCachedCond(key: string, bundle: MvConditionsBundle): void {
  try {
    localStorage.setItem(key, JSON.stringify(bundle))
  } catch {}
}

export function mergeOpenMeteoSeries(
  siteId: string,
  lat: number,
  lon: number,
  weatherJson: Record<string, unknown> | null,
  marineJson: Record<string, unknown> | null,
  fetchedAtUtcMs: number
): MvConditionsBundle {
  const byTs = new Map<number, MvHourlyPoint>()
  const ensure = (utcMs: number): MvHourlyPoint => {
    let p = byTs.get(utcMs)
    if (!p) {
      p = {
        utcMs,
        windGfsKn: null, gustGfsKn: null, windDirGfsDeg: null, precipGfsMm: null,
        windEcmwfKn: null, gustEcmwfKn: null, windDirEcmwfDeg: null, precipEcmwfMm: null,
        currentKn: null, currentDirToDeg: null, seaLevelMslM: null, sstC: null,
        waveHeightM: null, wavePeriodS: null, waveDirDeg: null,
        swellHeightM: null, swellPeriodS: null, swellDirDeg: null,
      }
      byTs.set(utcMs, p)
    }
    return p
  }

  const weatherModelsAvailable: string[] = []
  if (weatherJson && typeof weatherJson.hourly === 'object' && weatherJson.hourly) {
    const h = weatherJson.hourly as Record<string, unknown[]>
    const units = (weatherJson.hourly_units || {}) as Record<string, string>
    const times = Array.isArray(h.time) ? h.time : []
    const hasGfs = Array.isArray(h.wind_speed_10m_gfs_seamless)
    const hasEcmwf = Array.isArray(h.wind_speed_10m_ecmwf_ifs025)
    if (hasGfs) weatherModelsAvailable.push('NOAA GFS')
    if (hasEcmwf) weatherModelsAvailable.push('ECMWF IFS')
    for (let i = 0; i < times.length; i++) {
      const sec = safeNum(times[i])
      if (sec === null) continue
      const p = ensure(sec * 1000)
      if (hasGfs) {
        p.windGfsKn = toKnotsByUnit(h.wind_speed_10m_gfs_seamless?.[i], units.wind_speed_10m_gfs_seamless || 'kn')
        p.gustGfsKn = toKnotsByUnit(h.wind_gusts_10m_gfs_seamless?.[i], units.wind_gusts_10m_gfs_seamless || 'kn')
        p.windDirGfsDeg = safeNum(h.wind_direction_10m_gfs_seamless?.[i])
        p.precipGfsMm = safeNum(h.precipitation_gfs_seamless?.[i])
      }
      if (hasEcmwf) {
        p.windEcmwfKn = toKnotsByUnit(h.wind_speed_10m_ecmwf_ifs025?.[i], units.wind_speed_10m_ecmwf_ifs025 || 'kn')
        p.gustEcmwfKn = toKnotsByUnit(h.wind_gusts_10m_ecmwf_ifs025?.[i], units.wind_gusts_10m_ecmwf_ifs025 || 'kn')
        p.windDirEcmwfDeg = safeNum(h.wind_direction_10m_ecmwf_ifs025?.[i])
        p.precipEcmwfMm = safeNum(h.precipitation_ecmwf_ifs025?.[i])
      }
    }
  }

  let marineAvailable = false
  if (marineJson && typeof marineJson.hourly === 'object' && marineJson.hourly) {
    const h = marineJson.hourly as Record<string, unknown[]>
    const units = (marineJson.hourly_units || {}) as Record<string, string>
    const times = Array.isArray(h.time) ? h.time : []
    if (times.length > 0) marineAvailable = true
    for (let i = 0; i < times.length; i++) {
      const sec = safeNum(times[i])
      if (sec === null) continue
      const p = ensure(sec * 1000)
      p.currentKn = toKnotsByUnit(h.ocean_current_velocity?.[i], units.ocean_current_velocity)
      p.currentDirToDeg = safeNum(h.ocean_current_direction?.[i])
      p.seaLevelMslM = safeNum(h.sea_level_height_msl?.[i])
      p.sstC = safeNum(h.sea_surface_temperature?.[i])
      p.waveHeightM = safeNum(h.wave_height?.[i])
      p.wavePeriodS = safeNum(h.wave_period?.[i])
      p.waveDirDeg = safeNum(h.wave_direction?.[i])
      p.swellHeightM = safeNum(h.swell_wave_height?.[i])
      p.swellPeriodS = safeNum(h.swell_wave_period?.[i])
      p.swellDirDeg = safeNum(h.swell_wave_direction?.[i])
    }
  }

  const points = [...byTs.values()].sort((a, b) => a.utcMs - b.utcMs)
  return {
    siteId,
    lat,
    lon,
    fetchedAtUtcMs,
    weatherModelsAvailable,
    marineAvailable,
    points,
    staleStatus: computeStaleStatus(fetchedAtUtcMs),
    errorNote: null,
    retryAfterSec: null,
    fromCache: false,
    attributions: [
      'Open-Meteo.com (CC BY 4.0, nicht kommerziell): NOAA GFS & ECMWF IFS',
      'Generated using E.U. Copernicus Marine Service Information (DOI: 10.48670/moi-00016, 10.48670/moi-00017; Météo-France SMOC ~8 km)',
    ],
  }
}

const inFlight = new Map<string, Promise<MvConditionsBundle>>()

export async function fetchMvConditions(
  siteId: string,
  lat: number | null,
  lon: number | null,
  options?: { signal?: AbortSignal; forceRefresh?: boolean; fetchImpl?: typeof fetch }
): Promise<MvConditionsBundle> {
  if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return {
      siteId, lat: NaN, lon: NaN, fetchedAtUtcMs: Date.now(), weatherModelsAvailable: [], marineAvailable: false,
      points: [], staleStatus: 'fresh',
      errorNote: 'Keine bestätigte Platzposition — es werden keine Ersatzkoordinaten verwendet.',
      retryAfterSec: null, fromCache: false, attributions: [],
    }
  }

  const key = condCacheKey(siteId, lat, lon)
  const cached = readCachedCond(key)
  const nowMs = Date.now()
  if (cached && !options?.forceRefresh && nowMs - cached.fetchedAtUtcMs < CACHE_TTL_MS) {
    return { ...cached, staleStatus: computeStaleStatus(cached.fetchedAtUtcMs, nowMs), fromCache: true }
  }

  if (inFlight.has(key) && !options?.forceRefresh) return inFlight.get(key)!

  const fetcher = options?.fetchImpl ?? fetch
  const run = (async (): Promise<MvConditionsBundle> => {
    const budget = consumeOpenMeteoBudget(2, nowMs)
    if (!budget.allowed) {
      if (cached) {
        return {
          ...cached,
          staleStatus: computeStaleStatus(cached.fetchedAtUtcMs, nowMs),
          fromCache: true,
          errorNote: `Pilot-Abrufgrenze erreicht (${budget.reason}). Gespeicherte Werte werden angezeigt.`,
        }
      }
      return {
        siteId, lat, lon, fetchedAtUtcMs: nowMs, weatherModelsAvailable: [], marineAvailable: false, points: [],
        staleStatus: 'stale', errorNote: `Pilot-Abrufgrenze erreicht (${budget.reason}).`, retryAfterSec: null, fromCache: false, attributions: [],
      }
    }

    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&timezone=GMT&timeformat=unixtime&forecast_hours=48&wind_speed_unit=kn&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,weather_code&models=gfs_seamless,ecmwf_ifs025`
    const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&timezone=GMT&timeformat=unixtime&forecast_hours=48&hourly=ocean_current_velocity,ocean_current_direction,sea_level_height_msl,sea_surface_temperature,wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_direction,swell_wave_period`

    let weatherJson: Record<string, unknown> | null = null
    let marineJson: Record<string, unknown> | null = null
    let retryAfterSec: number | null = null
    const errs: string[] = []

    const [wRes, mRes] = await Promise.allSettled([
      fetcher(weatherUrl, { signal: options?.signal }),
      fetcher(marineUrl, { signal: options?.signal }),
    ])

    if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')

    if (wRes.status === 'fulfilled') {
      if (wRes.value.status === 429) {
        const ra = Number(wRes.value.headers.get('retry-after'))
        if (Number.isFinite(ra) && ra > 0) retryAfterSec = ra
        errs.push('Wetter-API: HTTP 429 (Limit erreicht)')
      } else if (wRes.value.ok) {
        weatherJson = (await wRes.value.json()) as Record<string, unknown>
      } else {
        errs.push(`Wetter-API: HTTP ${wRes.value.status}`)
      }
    } else {
      errs.push('Wetter-API nicht erreichbar')
    }

    if (mRes.status === 'fulfilled') {
      if (mRes.value.status === 429) {
        const ra = Number(mRes.value.headers.get('retry-after'))
        if (Number.isFinite(ra) && ra > 0) retryAfterSec = Math.max(retryAfterSec ?? 0, ra)
        errs.push('Meeres-API: HTTP 429 (Limit erreicht)')
      } else if (mRes.value.ok) {
        marineJson = (await mRes.value.json()) as Record<string, unknown>
      } else {
        errs.push(`Meeres-API: HTTP ${mRes.value.status}`)
      }
    } else {
      errs.push('Meeres-API nicht erreichbar')
    }

    if (!weatherJson && !marineJson) {
      if (cached) {
        return {
          ...cached,
          staleStatus: computeStaleStatus(cached.fetchedAtUtcMs, nowMs),
          fromCache: true,
          retryAfterSec,
          errorNote: `Abruf fehlgeschlagen (${errs.join('; ')}). Zeige gespeicherte Werte.`,
        }
      }
      return {
        siteId, lat, lon, fetchedAtUtcMs: nowMs, weatherModelsAvailable: [], marineAvailable: false, points: [],
        staleStatus: 'stale', errorNote: errs.join('; ') || 'Keine Verbindung zu Open-Meteo', retryAfterSec, fromCache: false, attributions: [],
      }
    }

    const merged = mergeOpenMeteoSeries(siteId, lat, lon, weatherJson, marineJson, Date.now())
    if (errs.length > 0) {
      merged.errorNote = errs.join('; ')
      merged.retryAfterSec = retryAfterSec
    }
    writeCachedCond(key, merged)
    return merged
  })()

  inFlight.set(key, run)
  try {
    return await run
  } finally {
    inFlight.delete(key)
  }
}
