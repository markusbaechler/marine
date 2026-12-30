import { openMeteoFetch } from './mv/conditions'
/**
 * Lago-Maggiore-Briefing: Antworten auf die 4 Skipper-Fragen
 * 1) Seewetter aktuell  2) Windentwicklung heute  3) Niederschlag & Gewitter  4) Prognose naechste Tage
 * Daten: Open-Meteo (MeteoSwiss ICON-CH2, kostenlos ohne API-Key); Tage 6-7 aus Open-Meteo Best Match,
 * weil ICON-CH2 nur rund 5 Tage reicht.
 */
import { cardinal } from './liveData'

const LAGO_LAT = 46.05
const LAGO_LON = 8.72
const ICON_CH2 = 'meteoswiss_icon_ch2'

export interface BriefingHour {
  time: string // lokale Zeit am See, 'YYYY-MM-DDTHH:MM'
  tempC: number | null
  precipMm: number | null
  precipProb: number | null
  weatherCode: number | null
  windKn: number | null
  gustKn: number | null
  windDir: number | null
  cape: number | null
}

export interface BriefingDay {
  date: string
  weatherCode: number | null
  tMax: number | null
  tMin: number | null
  precipMm: number | null
  precipProb: number | null
  windMaxKn: number | null
  gustMaxKn: number | null
  /** true, wenn mindestens eine Stunde des Tages einen Gewitter-Code (95-99) hat */
  thunder: boolean
  source: 'icon-ch2' | 'best-match'
}

export interface LagoBriefingData {
  nowLocal: string
  current: {
    tempC: number | null
    weatherCode: number | null
    windKn: number | null
    gustKn: number | null
    windDir: number | null
  }
  hourly: BriefingHour[]
  daily: BriefingDay[]
}

type Num = number | null | undefined
const num = (v: Num): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const rnd = (v: Num): number | null => (num(v) == null ? null : Math.round(v as number))

export const isThunderCode = (code: Num) => typeof code === 'number' && code >= 95 && code <= 99
export const isRainCode = (code: Num) => typeof code === 'number' && code >= 51 && code <= 86

/** Aktuelle Ortszeit am Lago (Europe/Zurich) als 'YYYY-MM-DDTHH:MM' */
export function lagoNowLocal(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`
}

export const hourLabel = (time: string) => time.slice(11, 16)

interface RawForecast {
  current?: Record<string, number | string>
  hourly?: Record<string, (number | null)[] | string[]>
  daily?: Record<string, (number | null)[] | string[]>
}

function parseHourly(raw: RawForecast): BriefingHour[] {
  const h = raw.hourly ?? {}
  const times = (h.time ?? []) as string[]
  const col = (k: string) => (h[k] ?? []) as (number | null)[]
  return times.map((t, i) => ({
    time: t,
    tempC: num(col('temperature_2m')[i]),
    precipMm: num(col('precipitation')[i]),
    precipProb: num(col('precipitation_probability')[i]),
    weatherCode: num(col('weather_code')[i]),
    windKn: num(col('wind_speed_10m')[i]),
    gustKn: num(col('wind_gusts_10m')[i]),
    windDir: num(col('wind_direction_10m')[i]),
    cape: num(col('cape')[i]),
  }))
}

function parseDaily(raw: RawForecast, source: BriefingDay['source']): BriefingDay[] {
  const d = raw.daily ?? {}
  const dates = (d.time ?? []) as string[]
  const col = (k: string) => (d[k] ?? []) as (number | null)[]
  return dates.map((date, i) => ({
    date,
    weatherCode: num(col('weather_code')[i]),
    tMax: rnd(col('temperature_2m_max')[i]),
    tMin: rnd(col('temperature_2m_min')[i]),
    precipMm: num(col('precipitation_sum')[i]),
    precipProb: num(col('precipitation_probability_max')[i]),
    windMaxKn: rnd(col('wind_speed_10m_max')[i]),
    gustMaxKn: rnd(col('wind_gusts_10m_max')[i]),
    thunder: isThunderCode(num(col('weather_code')[i])),
    source,
  }))
}

/** Fuegt ICON-CH2 (vorne) und Best Match (hinten) zu einer Tagesliste zusammen */
export function mergeDaily(primary: BriefingDay[], fallback: BriefingDay[], hourly: BriefingHour[]): BriefingDay[] {
  const fb = new Map(fallback.map((d) => [d.date, d]))
  const thunderDays = new Set(hourly.filter((h) => isThunderCode(h.weatherCode)).map((h) => h.time.slice(0, 10)))
  return primary
    .map((d) => {
      const missing = d.weatherCode == null && d.tMax == null
      const base = missing && fb.has(d.date) ? { ...(fb.get(d.date) as BriefingDay), source: 'best-match' as const } : d
      return { ...base, thunder: base.thunder || thunderDays.has(base.date) }
    })
    .filter((d) => d.weatherCode != null || d.tMax != null)
}

const FIELDS_H = 'temperature_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cape'
const FIELDS_D = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max'

export async function fetchLagoBriefing(signal?: AbortSignal): Promise<LagoBriefingData> {
  const base = `https://api.open-meteo.com/v1/forecast?latitude=${LAGO_LAT}&longitude=${LAGO_LON}&wind_speed_unit=kn&timezone=auto&forecast_days=7`
  const [ch2, bm] = await Promise.allSettled([
    openMeteoFetch(
      `${base}&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&hourly=${FIELDS_H}&daily=${FIELDS_D}&models=${ICON_CH2}`,
      { signal },
    ).then((r) => {
      if (!r.ok) throw new Error(`Open-Meteo ${r.status}`)
      return r.json() as Promise<RawForecast>
    }),
    openMeteoFetch(`${base}&hourly=weather_code&daily=${FIELDS_D}`, { signal }).then((r) => {
      if (!r.ok) throw new Error(`Open-Meteo ${r.status}`)
      return r.json() as Promise<RawForecast>
    }),
  ])
  if (ch2.status === 'rejected' && bm.status === 'rejected') throw new Error('Briefing nicht verfuegbar')
  const primary = ch2.status === 'fulfilled' ? ch2.value : null
  const fallback = bm.status === 'fulfilled' ? bm.value : null
  const src = primary ?? (fallback as RawForecast)
  const hourly = parseHourly(primary ?? (fallback as RawForecast))
  const daysPrimary = primary ? parseDaily(primary, 'icon-ch2') : parseDaily(fallback as RawForecast, 'best-match')
  const daysFallback = fallback ? parseDaily(fallback, 'best-match') : []
  const cur = (src.current ?? {}) as Record<string, number>
  return {
    nowLocal: lagoNowLocal(),
    current: {
      tempC: rnd(cur.temperature_2m),
      weatherCode: num(cur.weather_code),
      windKn: rnd(cur.wind_speed_10m),
      gustKn: rnd(cur.wind_gusts_10m),
      windDir: num(cur.wind_direction_10m),
    },
    hourly,
    daily: mergeDaily(daysPrimary, daysFallback, hourly),
  }
}

/** Stunden des heutigen Tages am See (00-23 Uhr) */
export function todayHours(hourly: BriefingHour[], nowLocal: string): BriefingHour[] {
  const day = nowLocal.slice(0, 10)
  return hourly.filter((h) => h.time.slice(0, 10) === day)
}

/** Index der aktuellen Stunde innerhalb der Tagesstunden */
export function currentHourIndex(hours: BriefingHour[], nowLocal: string): number {
  const hh = nowLocal.slice(11, 13)
  const i = hours.findIndex((h) => h.time.slice(11, 13) === hh)
  return i < 0 ? 0 : i
}

export interface WindTodaySummary {
  headline: string
  level: 'calm' | 'fresh' | 'strong' | 'storm'
  peakWindKn: number | null
  peakGustKn: number | null
  peakTime: string | null
  peakDir: string | null
}

/** Headline zur Windentwicklung heute (ab aktueller Stunde bis Mitternacht) */
export function summarizeWindToday(hours: BriefingHour[], nowLocal: string, de = true): WindTodaySummary {
  const from = currentHourIndex(hours, nowLocal)
  const rest = hours.slice(from).filter((h) => h.windKn != null || h.gustKn != null)
  if (!rest.length) {
    return {
      headline: de ? 'Keine Windprognose fuer heute verfuegbar' : 'No wind forecast for today',
      level: 'calm',
      peakWindKn: null,
      peakGustKn: null,
      peakTime: null,
      peakDir: null,
    }
  }
  let peak = rest[0]
  for (const h of rest) if ((h.windKn ?? 0) > (peak.windKn ?? 0)) peak = h
  const peakWind = Math.round(peak.windKn ?? 0)
  const peakGust = Math.round(Math.max(...rest.map((h) => h.gustKn ?? 0)))
  const peakTime = hourLabel(peak.time)
  const peakDir = peak.windDir != null ? cardinal(peak.windDir) : null
  const startWind = Math.round(rest[0].windKn ?? 0)
  const sev = hourSeverity(peakWind, peakGust)
  const level: WindTodaySummary['level'] = sev === 'storm' ? 'storm' : sev === 'strong' ? 'strong' : (peakWind - startWind >= 5 && peakWind >= 11 && peak !== rest[0]) || (peakGust >= 22 && peakWind >= 11) ? 'fresh' : 'calm'
  const later = rest.indexOf(peak) > 0
  const dirTxt = peakDir ? ` (${peakDir})` : ''
  let headline: string
  if (de) {
    if (level === 'storm') headline = `Sturm heute: Böen bis ${peakGust} kn um ${peakTime} Uhr${dirTxt} · Mittelwind bis ${peakWind} kn`
    else if (level === 'strong') headline = `Starkwind heute: bis ${peakWind} kn (Böen ${peakGust} kn) um ${peakTime} Uhr${dirTxt}`
    else if (level === 'fresh') headline = `Auffrischend${later ? ' im Tagesverlauf' : ''} bis ${peakWind} kn um ${peakTime} Uhr (Böen ${peakGust} kn)${dirTxt}`
    else if (peakWind <= 10) headline = `Heute ruhig, Maximum ${peakWind} kn um ${peakTime} Uhr${dirTxt}`
    else headline = `Heute leichter Wind, Maximum ${peakWind} kn um ${peakTime} Uhr (Böen ${peakGust} kn)${dirTxt}`
  } else {
    if (level === 'storm') headline = `Storm today: gusts up to ${peakGust} kn at ${peakTime}${dirTxt} · mean wind up to ${peakWind} kn`
    else if (level === 'strong') headline = `Strong wind today: up to ${peakWind} kn (gusts ${peakGust} kn) at ${peakTime}${dirTxt}`
    else if (level === 'fresh') headline = `Freshening to ${peakWind} kn at ${peakTime} (gusts ${peakGust} kn)${dirTxt}`
    else headline = `Max ${peakWind} kn at ${peakTime} (gusts ${peakGust} kn)${dirTxt}`
  }
  return { headline, level, peakWindKn: peakWind, peakGustKn: peakGust, peakTime, peakDir }
}

export interface RainHour extends BriefingHour {
  wet: boolean
  thunder: boolean
}

export interface RainTodaySummary {
  verdict: string
  level: 'dry' | 'rain' | 'thunder'
  hours: RainHour[]
  firstRainTime: string | null
  thunderWindow: string | null
  totalMm: number
}

const isWet = (h: BriefingHour) =>
  (h.precipMm ?? 0) >= 0.1 || ((h.precipProb ?? 0) >= 50 && isRainCode(h.weatherCode)) || isRainCode(h.weatherCode)

const isStormy = (h: BriefingHour) => isThunderCode(h.weatherCode)

const fmtMm = (mm: number, de: boolean) => {
  const s = mm < 10 ? mm.toFixed(1) : String(Math.round(mm))
  return de ? s.replace('.', ',') : s
}

function rainWord(code: Num, de: boolean): string {
  if (typeof code !== 'number') return de ? 'Niederschlag' : 'Precipitation'
  if (code >= 71 && code <= 77) return de ? 'Schnee' : 'Snow'
  if (code === 85 || code === 86) return de ? 'Schneeschauer' : 'Snow showers'
  if (code >= 80 && code <= 82) return de ? 'Schauer' : 'Showers'
  if (code >= 51 && code <= 57) return de ? 'Nieselregen' : 'Drizzle'
  if (code >= 95) return de ? 'Gewitter' : 'Thunderstorm'
  return de ? 'Regen' : 'Rain'
}

/** Niederschlag & Gewitter heute (Stunden ab aktueller Stunde) */
export function summarizeRainToday(hours: BriefingHour[], nowLocal: string, de = true): RainTodaySummary {
  const from = currentHourIndex(hours, nowLocal)
  const rest: RainHour[] = hours.slice(from).map((h) => ({ ...h, wet: isWet(h), thunder: isStormy(h) }))
  const wetHours = rest.filter((h) => h.wet)
  const stormHours = rest.filter((h) => h.thunder)
  const totalMm = Math.round(rest.reduce((s, h) => s + (h.precipMm ?? 0), 0) * 10) / 10
  const maxCape = Math.max(0, ...rest.map((h) => h.cape ?? 0))
  const maxProb = Math.max(0, ...rest.map((h) => h.precipProb ?? 0))

  let thunderWindow: string | null = null
  if (stormHours.length) {
    const a = hourLabel(stormHours[0].time)
    const lastIdx = hours.findIndex((h) => h.time === stormHours[stormHours.length - 1].time)
    const endH = String(Math.min(24, Number(hours[lastIdx].time.slice(11, 13)) + 1)).padStart(2, '0')
    thunderWindow = stormHours.length === 1 ? `${a}` : `${a}–${endH}:00`
  }

  let rainPart: string
  const first = wetHours[0]
  if (!first) {
    rainPart = maxProb >= 30 ? (de ? `Heute meist trocken (max. ${maxProb} %)` : `Mostly dry today (max. ${maxProb} %)`) : de ? 'Heute trocken' : 'Dry today'
  } else {
    const ongoing = first === rest[0]
    const t = hourLabel(first.time)
    const word = rainWord(first.weatherCode, de)
    const prob = first.precipProb != null ? `${Math.round(first.precipProb)} %` : null
    const mm = totalMm > 0 ? `${fmtMm(totalMm, de)} mm` : null
    const detail = [prob, mm].filter(Boolean).join(', ')
    rainPart = de
      ? `${word} ${ongoing ? 'aktuell' : `ab ${t} Uhr`}${detail ? ` (${detail})` : ''}`
      : `${word} ${ongoing ? 'now' : `from ${t}`}${detail ? ` (${detail})` : ''}`
  }

  let thunderPart: string
  let level: RainTodaySummary['level'] = first ? 'rain' : 'dry'
  if (stormHours.length) {
    level = 'thunder'
    thunderPart = de ? `Gewitter möglich (${thunderWindow} Uhr)` : `Thunderstorm possible (${thunderWindow})`
  } else if (maxCape >= 1000 && (first || maxProb >= 30)) {
    level = 'rain'
    thunderPart = de ? `Gewitterrisiko erhöht (CAPE ${Math.round(maxCape)} J/kg)` : `Elevated thunderstorm risk (CAPE ${Math.round(maxCape)} J/kg)`
  } else {
    thunderPart = de ? 'kein Gewitterrisiko' : 'no thunderstorm risk'
  }

  return {
    verdict: `${rainPart} · ${thunderPart}`,
    level,
    hours: rest,
    firstRainTime: first ? hourLabel(first.time) : null,
    thunderWindow,
    totalMm,
  }
}

const WD_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** 'Heute', 'Morgen', sonst Wochentag */
export function dayLabel(date: string, today: string, de = true): string {
  if (date === today) return de ? 'Heute' : 'Today'
  const t = new Date(today + 'T12:00:00Z')
  const d = new Date(date + 'T12:00:00Z')
  const diff = Math.round((d.getTime() - t.getTime()) / 86400000)
  if (diff === 1) return de ? 'Morgen' : 'Tomorrow'
  return (de ? WD_DE : WD_EN)[d.getUTCDay()]
}

const WMO_DE: [number[], string][] = [
  [[0], 'Klar'],
  [[1], 'Meist klar'],
  [[2], 'Leicht bewölkt'],
  [[3], 'Bedeckt'],
  [[45, 48], 'Nebel'],
  [[51, 53, 55], 'Nieselregen'],
  [[56, 57], 'Gefrierender Niesel'],
  [[61], 'Leichter Regen'],
  [[63], 'Regen'],
  [[65], 'Starker Regen'],
  [[66, 67], 'Gefrierender Regen'],
  [[71], 'Leichter Schnee'],
  [[73], 'Schnee'],
  [[75, 77], 'Starker Schnee'],
  [[80], 'Leichte Schauer'],
  [[81], 'Schauer'],
  [[82], 'Kräftige Schauer'],
  [[85, 86], 'Schneeschauer'],
  [[95], 'Gewitter'],
  [[96, 99], 'Gewitter mit Hagel'],
]
const WMO_EN: [number[], string][] = [
  [[0], 'Clear'],
  [[1], 'Mostly clear'],
  [[2], 'Partly cloudy'],
  [[3], 'Overcast'],
  [[45, 48], 'Fog'],
  [[51, 53, 55], 'Drizzle'],
  [[56, 57], 'Freezing drizzle'],
  [[61], 'Light rain'],
  [[63], 'Rain'],
  [[65], 'Heavy rain'],
  [[66, 67], 'Freezing rain'],
  [[71], 'Light snow'],
  [[73], 'Snow'],
  [[75, 77], 'Heavy snow'],
  [[80], 'Light showers'],
  [[81], 'Showers'],
  [[82], 'Violent showers'],
  [[85, 86], 'Snow showers'],
  [[95], 'Thunderstorm'],
  [[96, 99], 'Thunderstorm with hail'],
]

export function weatherLabel(code: Num, de = true): string {
  if (typeof code !== 'number') return '–'
  const hit = (de ? WMO_DE : WMO_EN).find(([codes]) => codes.includes(code))
  return hit ? hit[1] : de ? 'Wechselhaft' : 'Changeable'
}

/* ---------------------------------------------------------------------------
 * Einheitlicher Skipper-Ausblick fuer heute:
 * Hero-Pille, Skipper-Fenster, MeteoSwiss-Streifen und "Windentwicklung heute"
 * werden alle aus derselben Bewertung abgeleitet (aktuell + Rest des Tages / naechste 24 h).
 * ------------------------------------------------------------------------- */

export type OutlookLevel = 'calm' | 'strong' | 'storm'

/** Starkwind: Mittelwind >= 16 kn oder Boeen >= 25 kn */
export const OUTLOOK_STRONG_WIND = 16
export const OUTLOOK_STRONG_GUST = 25
/** Sturm: Boeen >= 33 kn */
export const OUTLOOK_STORM_GUST = 33
/** "Jetzt ruhig" nur, wenn die aktuellen Boeen unter 22 kn liegen */
export const OUTLOOK_NOW_CALM_GUST = 22

export function hourSeverity(windKn: number | null, gustKn: number | null): OutlookLevel {
  const w = windKn ?? 0
  const g = gustKn ?? 0
  if (g >= OUTLOOK_STORM_GUST) return 'storm'
  if (w >= OUTLOOK_STRONG_WIND || g >= OUTLOOK_STRONG_GUST) return 'strong'
  return 'calm'
}

const LEVEL_RANK: Record<OutlookLevel, number> = { calm: 0, strong: 1, storm: 2 }
const maxLevel = (a: OutlookLevel, b: OutlookLevel): OutlookLevel => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a)

function addHoursLocal(time: string, hours: number): string {
  const d = new Date(time.slice(0, 16) + ':00Z')
  d.setUTCHours(d.getUTCHours() + hours)
  return d.toISOString().slice(0, 16)
}

function daypart(time: string, today: string, de: boolean): string {
  const h = Number(time.slice(11, 13))
  const tomorrow = time.slice(0, 10) !== today
  if (de) {
    if (tomorrow) return h < 6 ? 'nachts' : h < 11 ? 'morgen früh' : h < 14 ? 'morgen Mittag' : h < 18 ? 'morgen Nachmittag' : 'morgen Abend'
    return h < 6 ? 'nachts' : h < 11 ? 'am Morgen' : h < 14 ? 'am Mittag' : h < 18 ? 'am Nachmittag' : 'abends'
  }
  if (tomorrow) return h < 6 ? 'overnight' : h < 11 ? 'tomorrow morning' : h < 14 ? 'tomorrow midday' : h < 18 ? 'tomorrow afternoon' : 'tomorrow evening'
  return h < 6 ? 'overnight' : h < 11 ? 'in the morning' : h < 14 ? 'at midday' : h < 18 ? 'in the afternoon' : 'this evening'
}

function daypartCap(time: string, today: string, de: boolean): string {
  const d = daypart(time, today, de)
  if (!de) return d.charAt(0).toUpperCase() + d.slice(1)
  if (d === 'abends') return 'Abends'
  if (d === 'nachts') return 'Nachts'
  if (d.startsWith('morgen ')) return 'Morgen ' + d.slice(7)
  return d.charAt(0).toUpperCase() + d.slice(1)
}

export interface SkipperOutlookInput {
  hourly: BriefingHour[]
  nowLocal: string
  /** aktueller Wind (Messung/aktuell); faellt auf die aktuelle Modellstunde zurueck */
  nowWindKn: number | null
  nowGustKn: number | null
  /** aktuell an einer SMN-Station (MAG/OTL) gemessene Boeen */
  stationGustKn?: number | null
  stationLabel?: string | null
  thunderNow?: boolean
  de?: boolean
}

export interface SkipperOutlook {
  tone: 'good' | 'warn' | 'bad'
  nowLevel: OutlookLevel
  laterLevel: OutlookLevel
  pill: string
  windowLine: string
  stormLevel: OutlookLevel
  stormTitle: string
  stormDetail: string
  peakGustKn: number | null
  peakGustTime: string | null
  peakWindKn: number | null
  firstStrongTime: string | null
}

export function computeSkipperOutlook(input: SkipperOutlookInput): SkipperOutlook {
  const de = input.de ?? true
  const today = input.nowLocal.slice(0, 10)
  const nowHour = input.nowLocal.slice(0, 13) + ':00'
  const horizon = addHoursLocal(nowHour, 24)
  const hours = input.hourly.filter((h) => h.time >= nowHour && h.time <= horizon)
  const curModel = input.hourly.find((h) => h.time === nowHour) ?? null

  const nowWind = input.nowWindKn ?? curModel?.windKn ?? null
  const nowGust = input.nowGustKn ?? curModel?.gustKn ?? null
  const stationGust = input.stationGustKn ?? null
  const gustNow = Math.max(nowGust ?? 0, stationGust ?? 0)

  let nowLevel: OutlookLevel = 'calm'
  if (gustNow >= OUTLOOK_STORM_GUST) nowLevel = 'storm'
  else if ((nowWind ?? 0) >= OUTLOOK_STRONG_WIND || gustNow >= OUTLOOK_NOW_CALM_GUST || input.thunderNow) nowLevel = 'strong'

  const later = hours.filter((h) => h.time > nowHour)
  let laterLevel: OutlookLevel = 'calm'
  let firstStrong: BriefingHour | null = null
  for (const h of later) {
    const sev = hourSeverity(h.windKn, h.gustKn)
    laterLevel = maxLevel(laterLevel, sev)
    if (!firstStrong && sev !== 'calm') firstStrong = h
  }

  let peakGust: number | null = null
  let peakGustAt: string | null = null
  let peakWind: number | null = null
  let peakGustHour: BriefingHour | null = null
  for (const h of hours) {
    if (h.gustKn != null && (peakGust == null || h.gustKn > peakGust)) {
      peakGust = h.gustKn
      peakGustAt = h.time
      peakGustHour = h
    }
    if (h.windKn != null && (peakWind == null || h.windKn > peakWind)) peakWind = h.windKn
  }
  const peakGustKn = peakGust != null ? Math.round(peakGust) : null
  const peakWindKn = peakWind != null ? Math.round(peakWind) : null
  const peakGustTime = peakGustAt ? hourLabel(peakGustAt) : null

  const stormLevel = maxLevel(nowLevel, laterLevel)
  const tone: SkipperOutlook['tone'] = nowLevel === 'storm' ? 'bad' : stormLevel !== 'calm' ? 'warn' : 'good'
  const word = (lvl: OutlookLevel) => (lvl === 'storm' ? (de ? 'Sturm' : 'storm') : de ? 'Starkwind' : 'strong wind')
  const thunderOnly =
    Boolean(input.thunderNow) && (nowWind ?? 0) < OUTLOOK_STRONG_WIND && gustNow < OUTLOOK_NOW_CALM_GUST

  let pill: string
  if (nowLevel === 'storm') pill = de ? 'Sturm jetzt' : 'Storm now'
  else if (nowLevel === 'strong') pill = thunderOnly ? (de ? 'Gewitter' : 'Thunderstorm') : de ? 'Starkwind jetzt' : 'Strong wind now'
  else if (laterLevel !== 'calm') pill = de ? 'Jetzt ruhig · Später ' + word(laterLevel) : 'Calm now · ' + word(laterLevel) + ' later'
  else pill = de ? 'Gute Bedingungen' : 'Good conditions'

  const peakDir = peakGustHour?.windDir != null ? cardinal(peakGustHour.windDir) : null
  const dirTxt = peakDir ? ' (' + peakDir + ')' : ''
  let windowLine: string
  if (nowLevel !== 'calm') {
    const base = de
      ? 'Aktuell ' + Math.round(nowWind ?? 0) + ' kn · Böen ' + Math.round(gustNow) + ' kn'
      : 'Now ' + Math.round(nowWind ?? 0) + ' kn · gusts ' + Math.round(gustNow) + ' kn'
    windowLine = peakGustKn != null && peakGustKn > gustNow + 2 ? base + (de ? ' · später Böen bis ' : ' · later gusts up to ') + peakGustKn + ' kn' : base
  } else if (laterLevel !== 'calm' && firstStrong) {
    const until = hourLabel(firstStrong.time)
    const part = daypartCap(peakGustAt ?? firstStrong.time, today, de)
    windowLine = de
      ? 'Ruhig bis ' + until + ' Uhr · ' + part + ' Böen bis ' + (peakGustKn ?? '–') + ' kn' + dirTxt
      : 'Calm until ' + until + ' · ' + part.toLowerCase() + ' gusts up to ' + (peakGustKn ?? '–') + ' kn' + dirTxt
  } else {
    windowLine = de
      ? 'Ganzer Tag ruhig' + (peakGustKn != null ? ' · Böen bis ' + peakGustKn + ' kn' : '')
      : 'Calm all day' + (peakGustKn != null ? ' · gusts up to ' + peakGustKn + ' kn' : '')
  }

  let stormTitle: string
  if (nowLevel === 'storm') stormTitle = de ? 'Sturm-Anzeichen aktuell' : 'Storm signs now'
  else if (nowLevel === 'strong') stormTitle = de ? 'Starkwind-Anzeichen aktuell' : 'Strong-wind signs now'
  else if (laterLevel !== 'calm') {
    const part = daypart(peakGustAt ?? firstStrong?.time ?? nowHour, today, de)
    stormTitle = (laterLevel === 'storm' ? (de ? 'Sturm-Anzeichen ' : 'Storm signs ') : de ? 'Starkwind-Anzeichen ' : 'Strong-wind signs ') + part
  } else stormTitle = de ? 'Keine Sturm-Anzeichen' : 'No storm signs'

  const detail: string[] = []
  if (stationGust != null && input.stationLabel) {
    detail.push(input.stationLabel + (de ? ' aktuell Böen ' : ' now gusts ') + Math.round(stationGust) + ' kn')
  }
  if (peakGustKn != null) {
    detail.push('ICON-CH2 ' + (de ? 'bis ' : 'up to ') + peakGustKn + ' kn' + (peakGustTime ? ' (' + peakGustTime + ')' : ''))
  }

  return {
    tone,
    nowLevel,
    laterLevel,
    pill,
    windowLine,
    stormLevel,
    stormTitle,
    stormDetail: detail.join(' · '),
    peakGustKn,
    peakGustTime,
    peakWindKn,
    firstStrongTime: firstStrong ? hourLabel(firstStrong.time) : null,
  }
}

/* ---------------------------------------------------------------------------
 * Neue einheitliche Lago-Briefing-Helfer (v26):
 * 24-Stunden-Fahrfenster, Klartext-Fazit ohne Modell-Jargon,
 * einheitliche Spitzenboee (Hero = 7-Tage Heute), Seepegel- & Wind-Einordnung.
 * ------------------------------------------------------------------------- */

export type WindowBand = 'calm' | 'fresh' | 'strong'
export type HeroSky = 'clear' | 'partly' | 'overcast' | 'night'

/** Naechste 24 Stunden ab der aktuellen Stunde (inkl. Jetzt) */
export function next24Hours(hourly: BriefingHour[], nowLocal: string): BriefingHour[] {
  const nowHour = nowLocal.slice(0, 13) + ':00'
  const idx = hourly.findIndex((h) => h.time >= nowHour)
  if (idx < 0) return hourly.slice(-24)
  return hourly.slice(idx, idx + 24)
}

/**
 * Farbband fuer die 24h-Fahrfenster-Leiste:
 * calm (gruen) < 12 kn, fresh (amber) 12-19 kn, strong (rot/korall) >= 20 kn (oder Boeen >= 25 kn)
 */
export function hourWindowBand(windKn: number | null, gustKn: number | null): WindowBand {
  const w = windKn ?? 0
  const g = gustKn ?? 0
  if (w >= 20 || g >= 25) return 'strong'
  if (w >= 12 || g >= 20) return 'fresh'
  return 'calm'
}

/** Adaptiver Himmels-/See-Farbton fuer den Hero im Hell-/Daemmerungsmodus */
export function pickHeroSky(weatherCode: number | null, nowLocal: string): HeroSky {
  const h = Number(nowLocal.slice(11, 13))
  if (Number.isFinite(h) && (h < 6 || h >= 20)) return 'night'
  if (weatherCode == null || weatherCode <= 1) return 'clear'
  if (weatherCode === 2) return 'partly'
  return 'overcast'
}

export interface LagoHeroVerdict {
  verdict: string
  hasStormSignal: boolean
  peakGustKn: number | null
  severity: 'calm' | 'fresh' | 'strong' | 'storm'
}

/**
 * Ein einziger, klarer Skipper-Satz fuer den Hero — ohne Modell-Jargon (kein ICON-CH2, kein Magadino).
 * Liefert gleichzeitig die eine einheitliche Spitzenboee (peakGustKn), die auch fuer Heute in der
 * 7-Tage-Vorschau genutzt wird, damit nirgends widerspruechliche Zahlen stehen.
 */
export function buildHeroVerdict(input: {
  hours24: BriefingHour[]
  nowWindKn: number | null
  nowGustKn: number | null
  stationGustKn?: number | null
  thunderNow?: boolean
  de?: boolean
}): LagoHeroVerdict {
  const de = input.de ?? true
  const hours = input.hours24
  const nowWind = input.nowWindKn ?? hours[0]?.windKn ?? 0
  const nowGust = Math.max(input.nowGustKn ?? hours[0]?.gustKn ?? 0, input.stationGustKn ?? 0)

  let peakGustRaw = nowGust
  for (const h of hours) {
    if ((h.gustKn ?? 0) > peakGustRaw) peakGustRaw = h.gustKn ?? 0
  }
  const peakGustKn = hours.length || input.nowGustKn != null ? Math.round(peakGustRaw) : null

  const nowStrong = nowWind >= 16 || nowGust >= 25 || Boolean(input.thunderNow)
  const nowStorm = nowGust >= 33

  const later = hours.slice(1)
  const firstFreshIdx = later.findIndex((h) => hourWindowBand(h.windKn, h.gustKn) !== 'calm')
  const firstStrongIdx = later.findIndex((h) => (h.windKn ?? 0) >= 16 || (h.gustKn ?? 0) >= 25)
  const firstStormIdx = later.findIndex((h) => (h.gustKn ?? 0) >= 33)

  const hasStormSignal =
    nowStrong ||
    firstStrongIdx >= 0 ||
    (peakGustKn != null && peakGustKn >= 25) ||
    Boolean(input.thunderNow)

  const severity: LagoHeroVerdict['severity'] =
    nowStorm || firstStormIdx >= 0 || (peakGustKn != null && peakGustKn >= 33)
      ? 'storm'
      : nowStrong || firstStrongIdx >= 0
        ? 'strong'
        : firstFreshIdx >= 0 || nowWind >= 12 || nowGust >= 20
          ? 'fresh'
          : 'calm'

  let verdict: string
  if (nowStorm) {
    verdict = de
      ? `Sturmwarnung · Böen bis ${peakGustKn ?? Math.round(nowGust)} kn`
      : `Storm warning · gusts up to ${peakGustKn ?? Math.round(nowGust)} kn`
  } else if (nowStrong) {
    verdict = input.thunderNow && nowWind < 16 && nowGust < 25
      ? de ? 'Gewittergefahr · Ausfahrt verschieben' : 'Thunderstorm risk · delay departure'
      : de
        ? `Aktuell Starkwind · Böen bis ${peakGustKn ?? Math.round(nowGust)} kn`
        : `Strong wind now · gusts up to ${peakGustKn ?? Math.round(nowGust)} kn`
  } else if (firstStormIdx >= 0) {
    const calmUntilHour = firstFreshIdx >= 0 && firstFreshIdx < firstStormIdx
      ? later[firstFreshIdx]
      : firstStrongIdx >= 0 && firstStrongIdx < firstStormIdx
        ? later[firstStrongIdx]
        : later[firstStormIdx]
    const stormStart = later[firstStormIdx]
    const untilTxt = hourLabel(calmUntilHour.time)
    const stormTxt = hourLabel(stormStart.time)
    verdict = de
      ? `Gut fahrbar bis ${untilTxt} · Ab ${stormTxt} Sturm bis ${peakGustKn} kn`
      : `Good boating until ${untilTxt} · Storm from ${stormTxt} up to ${peakGustKn} kn`
  } else if (firstStrongIdx >= 0) {
    const calmUntilHour = firstFreshIdx >= 0 && firstFreshIdx < firstStrongIdx ? later[firstFreshIdx] : later[firstStrongIdx]
    const strongStart = later[firstStrongIdx]
    const untilTxt = hourLabel(calmUntilHour.time)
    const strongTxt = hourLabel(strongStart.time)
    verdict = de
      ? `Gut fahrbar bis ${untilTxt} · Ab ${strongTxt} Starkwind bis ${peakGustKn} kn`
      : `Good boating until ${untilTxt} · Strong wind from ${strongTxt} up to ${peakGustKn} kn`
  } else if (firstFreshIdx >= 0) {
    const freshStart = later[firstFreshIdx]
    verdict = de
      ? `Ruhig bis ${hourLabel(freshStart.time)} · Später auffrischend bis ${peakGustKn} kn`
      : `Calm until ${hourLabel(freshStart.time)} · Freshening later up to ${peakGustKn} kn`
  } else {
    verdict = de
      ? 'Ganzer Tag ruhig · Gut fahrbar'
      : 'Calm all day · Good boating'
  }

  return { verdict, hasStormSignal, peakGustKn, severity }
}

/** Seepegel-Einordnung fuer den Lago Maggiore (BAFU Station 2022 Locarno) */
export function pegelStatusBadge(levelMasl: number | null, de = true): { label: string; tone: 'good' | 'warn' | 'bad' } | null {
  if (levelMasl == null) return null
  if (levelMasl >= 195.0) return { label: de ? 'Hochwasser' : 'High water', tone: 'bad' }
  if (levelMasl >= 194.3) return { label: de ? 'Hoch' : 'High', tone: 'warn' }
  if (levelMasl < 192.2) return { label: de ? 'Niedrig' : 'Low', tone: 'warn' }
  return { label: de ? 'Normal' : 'Normal', tone: 'good' }
}

/** Kurze Einordnung des aktuellen Winds anhand des 7-Tage-Schnitts (Rueckblick -> Gegenwart) */
export function formatWindBenchmark(
  currentWindKn: number | null,
  avg7dKn: number | null,
  max72hKn: number | null,
  de = true,
): string | null {
  if (currentWindKn != null && avg7dKn != null) {
    const avgRnd = Math.round(avg7dKn)
    const diff = currentWindKn - avg7dKn
    if (diff <= -1.5) return de ? `Ruhiger als Ø 7 T (${avgRnd} kn)` : `Calmer than 7d avg (${avgRnd} kn)`
    if (diff >= 1.5) return de ? `Stärker als Ø 7 T (${avgRnd} kn)` : `Stronger than 7d avg (${avgRnd} kn)`
    return de ? `Etwa wie Ø 7 T (${avgRnd} kn)` : `Near 7d avg (${avgRnd} kn)`
  }
  if (max72hKn != null) {
    return de ? `72 h Max: ${Math.round(max72hKn)} kn` : `72 h max: ${Math.round(max72hKn)} kn`
  }
  return null
}
