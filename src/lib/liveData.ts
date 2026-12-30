import { openMeteoFetch } from './mv/conditions'
// Live-Wetter-, Pegel-, Gezeiten-, Radar- und Geocode-Daten für Meer & Lago Maggiore

export interface Spot {
  lat: number
  lon: number
  hydroStation: string
}

export const LOCARNO: Spot = { lat: 46.166, lon: 8.795, hydroStation: '2022' }
export const ASCONA: Spot = { lat: 46.152, lon: 8.768, hydroStation: '2022' }

// Schwellen für Lago Maggiore (Motorboot): Böen 22 / 32 kn, Mittelwind 16 / 22 kn
export const WIND_WARN = 16
export const WIND_BAD = 22
export const GUST_WARN = 22
export const GUST_BAD = 32
export const HW_LEVEL_MASL = 195.75
const LAGO_MODEL = 'meteoswiss_icon_ch2'

export type WindLevel = 'good' | 'warn' | 'bad'

export interface WindNow {
  windKn: number
  gustKn: number
  beaufort: number
  directionDeg: number
  cardinal: string
  thunder: boolean
  windForecast: number[]
  gustForecast: number[]
  level: WindLevel
  headline: string
  subline: string
  localContext: string | null
}

export interface LakeNow {
  levelMasl: number | null
}

const CARDINALS = ['N','NNO','NO','ONO','O','OSO','SO','SSO','S','SSW','SW','WSW','W','WNW','NW','NNW']
export const cardinal = (deg: number) => CARDINALS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16]

export function beaufort(kn: number): number {
  const t = [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64]
  return t.reduce((b, x) => (kn >= x ? b + 1 : b), 0)
}

const isThunder = (code: number) => code >= 95 && code <= 99

function localContext(deg: number): string | null {
  if (deg >= 135 && deg <= 225) return 'Inverna-Lage (baut nachmittags auf)'
  if (deg <= 45 || deg >= 315) return 'Tramontana/Maggiore möglich (morgens)'
  return null
}

export async function fetchWind(spot: Spot = LOCARNO): Promise<WindNow> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${spot.lat}&longitude=${spot.lon}` +
    `&current=weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m` +
    `&hourly=wind_speed_10m,wind_gusts_10m,weather_code&forecast_hours=12&wind_speed_unit=kn&timezone=auto` +
    `&models=${LAGO_MODEL}`

  const res = await openMeteoFetch(url)
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const d = await res.json()

  const windKn = Math.round(d.current.wind_speed_10m)
  const gustKn = Math.round(d.current.wind_gusts_10m)
  const directionDeg = d.current.wind_direction_10m as number
  const windForecast: number[] = (d.hourly?.wind_speed_10m ?? []).slice(0, 12).map(Math.round)
  const gustForecast: number[] = (d.hourly?.wind_gusts_10m ?? []).slice(0, 12).map(Math.round)
  const thunder =
    isThunder(d.current.weather_code) ||
    (d.hourly?.weather_code ?? []).some(isThunder)

  let level: WindLevel = 'good'
  let headline = 'Gute Bedingungen'
  let subline = 'Ruhiges Fahrwasser'
  if (windKn >= WIND_BAD || gustKn >= GUST_BAD) {
    level = 'bad'
    headline = 'Warnung'
    subline = 'Kräftiger Wind / starke Böen — Ausfahrt prüfen'
  } else if (windKn >= WIND_WARN || gustKn >= GUST_WARN) {
    level = 'warn'
    headline = 'Vorsicht'
    subline = 'Auffrischender Wind'
  }
  if (thunder) {
    level = 'bad'
    headline = 'Gewitter'
    subline = 'Gewittergefahr in den nächsten Stunden'
  }

  return {
    windKn,
    gustKn,
    beaufort: beaufort(windKn),
    directionDeg,
    cardinal: cardinal(directionDeg),
    thunder,
    windForecast,
    gustForecast,
    level,
    headline,
    subline,
    localContext: thunder ? null : localContext(directionDeg),
  }
}

export async function fetchLake(spot: Spot = LOCARNO): Promise<LakeNow> {
  const url =
    `https://api.existenz.ch/apiv1/hydro/latest?locations=${spot.hydroStation}` +
    `&parameters=height&app=marine-mb73&version=1.0`

  const res = await openMeteoFetch(url)
  if (!res.ok) throw new Error(`existenz.ch ${res.status}`)
  const d = await res.json()

  const pick = (par: string) =>
    (d.payload ?? []).find((p: { loc?: string; par?: string; val?: number }) => p.loc === spot.hydroStation && p.par === par)?.val ?? null

  return { levelMasl: pick('height') ?? pick('level') }
}

export function estimateWaterTemp(date = new Date()): number {
  return [6, 6, 8, 11, 15, 19, 23, 24, 21, 16, 11, 8][date.getMonth()]
}

export interface LakeCondition {
  name: string
  lat: number
  lon: number
  tempC: number
  weatherCode: number
  precipMm: number
  windKn: number
  gustKn: number
  dirDeg: number
}

export const LAKE_POINTS = [
  { name: 'Locarno', lat: 46.17, lon: 8.8 },
  { name: 'Brissago', lat: 46.12, lon: 8.72 },
  { name: 'Cannobio', lat: 46.06, lon: 8.7 },
  { name: 'Luino', lat: 46.0, lon: 8.74 },
  { name: 'Verbania', lat: 45.93, lon: 8.57 },
  { name: 'Stresa', lat: 45.88, lon: 8.54 },
]

export async function fetchLakeConditions(): Promise<LakeCondition[]> {
  const lat = LAKE_POINTS.map((p) => p.lat).join(',')
  const lon = LAKE_POINTS.map((p) => p.lon).join(',')
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=weather_code,temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m` +
    `&wind_speed_unit=kn&timezone=auto&models=${LAGO_MODEL}`

  const res = await openMeteoFetch(url)
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const d = await res.json()
  const arr = Array.isArray(d) ? d : [d]

  return arr.map((o: Record<string, Record<string, number>>, i: number) => ({
    name: LAKE_POINTS[i]?.name ?? '',
    lat: LAKE_POINTS[i]?.lat ?? 0,
    lon: LAKE_POINTS[i]?.lon ?? 0,
    tempC: Math.round(o.current?.temperature_2m ?? 0),
    weatherCode: o.current?.weather_code ?? 0,
    precipMm: o.current?.precipitation ?? 0,
    windKn: Math.round(o.current?.wind_speed_10m ?? 0),
    gustKn: Math.round(o.current?.wind_gusts_10m ?? 0),
    dirDeg: o.current?.wind_direction_10m ?? 0,
  }))
}

export interface ForecastHour {
  time: string
  tempC: number
  precipProb: number
  weatherCode: number
  windKn: number
  gustKn: number
  windDir?: number
  precipMm?: number
  cloudCover?: number
}

export interface ForecastDay {
  date: string
  weatherCode: number
  tMax: number
  tMin: number
  precipMm: number
  precipProb: number
  windMaxKn: number
  gustMaxKn: number
}

export interface LakeForecast {
  hourly: ForecastHour[]
  daily: ForecastDay[]
}

export async function fetchLakeForecast(): Promise<LakeForecast> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=46.05&longitude=8.72` +
    `&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max` +
    `&forecast_days=3&wind_speed_unit=kn&timezone=auto&models=${LAGO_MODEL}`

  const res = await openMeteoFetch(url)
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const d = await res.json()

  const times: string[] = d.hourly?.time ?? []
  const now = Date.now()
  let start = times.findIndex((t) => new Date(t).getTime() >= now - 30 * 60 * 1000)
  if (start < 0) start = 0
  const hourly: ForecastHour[] = times.slice(start, start + 12).map((t, k) => {
    const i = start + k
    return {
      time: t,
      tempC: Math.round(d.hourly.temperature_2m[i]),
      precipProb: d.hourly.precipitation_probability?.[i] ?? 0,
      weatherCode: d.hourly.weather_code?.[i] ?? 0,
      windKn: Math.round(d.hourly.wind_speed_10m?.[i] ?? 0),
      gustKn: Math.round(d.hourly.wind_gusts_10m?.[i] ?? 0),
      windDir: d.hourly.wind_direction_10m?.[i] ?? 0,
    }
  })

  const dd = d.daily ?? {}
  const daily: ForecastDay[] = (dd.time ?? []).map((date: string, i: number) => ({
    date,
    weatherCode: dd.weather_code?.[i] ?? 0,
    tMax: Math.round(dd.temperature_2m_max?.[i] ?? 0),
    tMin: Math.round(dd.temperature_2m_min?.[i] ?? 0),
    precipMm: dd.precipitation_sum?.[i] ?? 0,
    precipProb: dd.precipitation_probability_max?.[i] ?? 0,
    windMaxKn: Math.round(dd.wind_speed_10m_max?.[i] ?? 0),
    gustMaxKn: Math.round(dd.wind_gusts_10m_max?.[i] ?? 0),
  }))

  return { hourly, daily }
}

// ---------------------------------------------------------------------------
// Meer-Modus: 6 Wettermodelle, 72h Simulation, Wellen, Gezeiten, Regenradar
// ---------------------------------------------------------------------------

export type SeaWeatherModel =
  | 'best_match'
  | 'icon_seamless'
  | 'ecmwf_ifs025'
  | 'gfs_seamless'
  | 'meteofrance_seamless'
  | 'ukmo_seamless'
  | 'gem_seamless'

export const SEA_WEATHER_MODELS: { id: SeaWeatherModel; label: string }[] = [
  { id: 'best_match', label: 'Auto (Best Match)' },
  { id: 'icon_seamless', label: 'DWD ICON' },
  { id: 'ecmwf_ifs025', label: 'ECMWF IFS 0.25°' },
  { id: 'gfs_seamless', label: 'NOAA GFS' },
  { id: 'meteofrance_seamless', label: 'Météo-France' },
  { id: 'ukmo_seamless', label: 'UK Met Office' },
  { id: 'gem_seamless', label: 'CMC GEM' },
]

export interface SeaWeatherHour {
  time: string
  tempC: number
  windKn: number
  gustKn: number
  windDir: number
  precipMm: number
  precipProb?: number | null
  cloudCover: number
  weatherCode: number
  pressureHpa: number | null
  waveHeightM: number | null
  wavePeriodS: number | null
  waveDir: number | null
  swellHeightM?: number | null
  swellPeriodS?: number | null
  swellDir?: number | null
}

export interface SeaWeatherDay {
  date: string
  weatherCode: number | null
  tMin: number | null
  tMax: number | null
  precipProb: number | null
  precipMm: number | null
  windMaxKn: number | null
  gustMaxKn: number | null
  windDir: number | null
}

export interface SeaWeatherData {
  lat: number
  lon: number
  model: SeaWeatherModel
  fetchedAt: number
  nowLocal?: string
  current: {
    tempC: number
    windKn: number
    gustKn: number
    windDir: number
    weatherCode: number
    pressureHpa: number | null
    waveHeightM: number | null
    wavePeriodS: number | null
    waveDir: number | null
    swellHeightM?: number | null
    swellPeriodS?: number | null
    swellDir?: number | null
    seaTempC?: number | null
  }
  hourly: SeaWeatherHour[] // bis 72h ab aktueller Stunde
  daily?: SeaWeatherDay[] // bis 7 Tage
}

export async function fetchSeaWeather(
  lat: number,
  lon: number,
  model: SeaWeatherModel = 'best_match'
): Promise<SeaWeatherData> {
  const modelParam = model === 'best_match' ? '' : `&models=${model}`
  const wxUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl` +
    `&hourly=temperature_2m,precipitation,precipitation_probability,cloud_cover,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl` +
    `&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant` +
    `&forecast_days=7&wind_speed_unit=kn&timezone=auto${modelParam}`

  const marineUrl =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature` +
    `&hourly=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction&forecast_hours=72&timezone=auto`

  const [wxRes, marRes] = await Promise.allSettled([openMeteoFetch(wxUrl), openMeteoFetch(marineUrl)])
  if (wxRes.status !== 'fulfilled' || !wxRes.value.ok) {
    throw new Error('Open-Meteo Wetter nicht erreichbar')
  }
  const wx = await wxRes.value.json()
  let mar: Record<string, Record<string, unknown>> | null = null
  if (marRes.status === 'fulfilled' && marRes.value.ok) {
    try {
      mar = await marRes.value.json()
    } catch {
      mar = null
    }
  }

  const times: string[] = wx.hourly?.time ?? []
  const curTimeRaw: string = typeof wx.current?.time === 'string' ? wx.current.time : (times[0] ?? '')
  const curHourKey = curTimeRaw ? `${curTimeRaw.slice(0, 13)}:00` : ''
  const foundStart = curHourKey ? times.findIndex((t) => t >= curHourKey) : 0
  const startIdx = foundStart >= 0 ? foundStart : 0

  const marHourly = mar?.hourly as Record<string, (number | null)[] | string[]> | undefined
  const marTimes = (marHourly?.time as string[] | undefined) ?? []
  const marIdxByTime = new Map<string, number>()
  marTimes.forEach((t, idx) => marIdxByTime.set(t, idx))
  const marNum = (key: string, time: string, fallbackIdx: number): number | null => {
    const arr = marHourly?.[key] as (number | null)[] | undefined
    if (!arr) return null
    const idx = marIdxByTime.get(time) ?? fallbackIdx
    const v = arr[idx]
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  }

  const hourly: SeaWeatherHour[] = []
  for (let offset = 0; offset < 72 && startIdx + offset < times.length; offset++) {
    const i = startIdx + offset
    const time = times[i]
    const probRaw = wx.hourly.precipitation_probability?.[i]
    hourly.push({
      time,
      tempC: Math.round(wx.hourly.temperature_2m?.[i] ?? 0),
      windKn: Math.round(wx.hourly.wind_speed_10m?.[i] ?? 0),
      gustKn: Math.round(wx.hourly.wind_gusts_10m?.[i] ?? 0),
      windDir: Math.round(wx.hourly.wind_direction_10m?.[i] ?? 0),
      precipMm: Number(wx.hourly.precipitation?.[i] ?? 0),
      precipProb: typeof probRaw === 'number' ? Math.round(probRaw) : null,
      cloudCover: Math.round(wx.hourly.cloud_cover?.[i] ?? 0),
      weatherCode: Number(wx.hourly.weather_code?.[i] ?? 0),
      pressureHpa: typeof wx.hourly.pressure_msl?.[i] === 'number' ? Math.round(wx.hourly.pressure_msl[i] * 10) / 10 : null,
      waveHeightM: marNum('wave_height', time, offset),
      wavePeriodS: marNum('wave_period', time, offset),
      waveDir: marNum('wave_direction', time, offset),
      swellHeightM: marNum('swell_wave_height', time, offset),
      swellPeriodS: marNum('swell_wave_period', time, offset),
      swellDir: marNum('swell_wave_direction', time, offset),
    })
  }

  const dTimes: string[] = wx.daily?.time ?? []
  const daily: SeaWeatherDay[] = dTimes.slice(0, 7).map((date, i) => ({
    date,
    weatherCode: typeof wx.daily.weather_code?.[i] === 'number' ? wx.daily.weather_code[i] : null,
    tMin: typeof wx.daily.temperature_2m_min?.[i] === 'number' ? Math.round(wx.daily.temperature_2m_min[i]) : null,
    tMax: typeof wx.daily.temperature_2m_max?.[i] === 'number' ? Math.round(wx.daily.temperature_2m_max[i]) : null,
    precipProb: typeof wx.daily.precipitation_probability_max?.[i] === 'number' ? Math.round(wx.daily.precipitation_probability_max[i]) : null,
    precipMm: typeof wx.daily.precipitation_sum?.[i] === 'number' ? Math.round(wx.daily.precipitation_sum[i] * 10) / 10 : null,
    windMaxKn: typeof wx.daily.wind_speed_10m_max?.[i] === 'number' ? Math.round(wx.daily.wind_speed_10m_max[i]) : null,
    gustMaxKn: typeof wx.daily.wind_gusts_10m_max?.[i] === 'number' ? Math.round(wx.daily.wind_gusts_10m_max[i]) : null,
    windDir: typeof wx.daily.wind_direction_10m_dominant?.[i] === 'number' ? Math.round(wx.daily.wind_direction_10m_dominant[i]) : null,
  }))

  const marCur = mar?.current as Record<string, number | null> | undefined
  const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    lat,
    lon,
    model,
    fetchedAt: Date.now(),
    nowLocal: curTimeRaw || hourly[0]?.time,
    current: {
      tempC: Math.round(wx.current?.temperature_2m ?? 0),
      windKn: Math.round(wx.current?.wind_speed_10m ?? 0),
      gustKn: Math.round(wx.current?.wind_gusts_10m ?? 0),
      windDir: Math.round(wx.current?.wind_direction_10m ?? 0),
      weatherCode: Number(wx.current?.weather_code ?? 0),
      pressureHpa: typeof wx.current?.pressure_msl === 'number' ? Math.round(wx.current.pressure_msl * 10) / 10 : null,
      waveHeightM: numOrNull(marCur?.wave_height),
      wavePeriodS: numOrNull(marCur?.wave_period),
      waveDir: numOrNull(marCur?.wave_direction),
      swellHeightM: numOrNull(marCur?.swell_wave_height),
      swellPeriodS: numOrNull(marCur?.swell_wave_period),
      swellDir: numOrNull(marCur?.swell_wave_direction),
      seaTempC: numOrNull(marCur?.sea_surface_temperature),
    },
    hourly,
    daily,
  }
}

export interface TideExtreme {
  time: string
  level: number
  type: 'high' | 'low'
}

export interface TideData {
  source: 'openwaters' | 'open-meteo-marine'
  stationName: string
  distanceKm: number | null
  datum: string
  extremes: TideExtreme[]
  timeline: { time: string; level: number }[]
}

export async function fetchTides(lat: number, lon: number): Promise<TideData | null> {
  const start = new Date()
  const end = new Date(start.getTime() + 24 * 3600 * 1000)
  const q = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    start: start.toISOString(),
    end: end.toISOString(),
  })

  try {
    const [tRes, eRes] = await Promise.all([
      fetch(`https://api.openwaters.io/tides/timeline?${q}`),
      fetch(`https://api.openwaters.io/tides/extremes?${q}`),
    ])
    if (tRes.ok && eRes.ok) {
      const tJson = await tRes.json()
      const eJson = await eRes.json()
      const timeline = (tJson.timeline ?? []).map((p: { time?: string; level?: number; height?: number }) => ({
        time: p.time ?? '',
        level: Number(p.level ?? p.height ?? 0),
      }))
      const extremes: TideExtreme[] = (eJson.extremes ?? []).map(
        (x: { time?: string; level?: number; height?: number; type?: string; high?: boolean }) => ({
          time: x.time ?? '',
          level: Number(x.level ?? x.height ?? 0),
          type: x.type === 'high' || x.high === true ? 'high' : 'low',
        })
      )
      if (timeline.length || extremes.length) {
        return {
          source: 'openwaters',
          stationName: tJson.station?.name ?? 'Pegelstation',
          distanceKm: typeof tJson.distance === 'number' ? tJson.distance : null,
          datum: tJson.datum ?? 'MSL',
          extremes,
          timeline,
        }
      }
    }
  } catch {
    // Fallback auf Open-Meteo Marine
  }

  try {
    const mUrl =
      `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&hourly=sea_level_height_msl&forecast_hours=24&timezone=auto`
    const mRes = await openMeteoFetch(mUrl)
    if (!mRes.ok) return null
    const m = await mRes.json()
    const times: string[] = m.hourly?.time ?? []
    const vals: (number | null)[] = m.hourly?.sea_level_height_msl ?? []
    const timeline = times
      .map((time, i) => ({ time, level: vals[i] }))
      .filter((p): p is { time: string; level: number } => typeof p.level === 'number')
    if (!timeline.length) return null
    const extremes: TideExtreme[] = []
    for (let i = 1; i < timeline.length - 1; i++) {
      const prev = timeline[i - 1].level
      const cur = timeline[i].level
      const next = timeline[i + 1].level
      if (cur > prev && cur >= next) extremes.push({ time: timeline[i].time, level: cur, type: 'high' })
      if (cur < prev && cur <= next) extremes.push({ time: timeline[i].time, level: cur, type: 'low' })
    }
    return {
      source: 'open-meteo-marine',
      stationName: 'Open-Meteo Marine (Modell)',
      distanceKm: null,
      datum: 'MSL',
      extremes,
      timeline,
    }
  } catch {
    return null
  }
}

export interface RadarFrame {
  time: number
  path: string
  isNowcast: boolean
}

export async function fetchRainViewerFrames(): Promise<{ host: string; frames: RadarFrame[] }> {
  const res = await fetch('https://api.rainviewer.com/public/weather-maps.json')
  if (!res.ok) throw new Error(`RainViewer ${res.status}`)
  const d = await res.json()
  const host: string = d.host || 'https://tilecache.rainviewer.com'
  const past: RadarFrame[] = (d.radar?.past ?? []).map((f: { time: number; path: string }) => ({
    time: f.time,
    path: f.path,
    isNowcast: false,
  }))
  const nowcast: RadarFrame[] = (d.radar?.nowcast ?? []).map((f: { time: number; path: string }) => ({
    time: f.time,
    path: f.path,
    isNowcast: true,
  }))
  return { host, frames: [...past, ...nowcast] }
}

export interface RouteWindPoint {
  name: string
  eta: Date
  windKn: number
  gustKn: number
  windDir: number
  courseDeg: number
}

export async function fetchRouteWeather(
  points: { name: string; lat: number; lon: number; courseDeg: number; eta: Date }[],
  model: SeaWeatherModel = 'best_match'
): Promise<RouteWindPoint[]> {
  if (!points.length) return []
  const lat = points.map((p) => p.lat.toFixed(3)).join(',')
  const lon = points.map((p) => p.lon.toFixed(3)).join(',')
  const modelParam = model === 'best_match' ? '' : `&models=${model}`
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&forecast_days=3&wind_speed_unit=kn&timezone=GMT${modelParam}`
  const res = await openMeteoFetch(url)
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const raw = await res.json()
  const arr = Array.isArray(raw) ? raw : [raw]

  return points.map((pt, idx) => {
    const item = arr[idx] ?? arr[0]
    const times: string[] = item?.hourly?.time ?? []
    let bestIdx = 0
    let bestDiff = Infinity
    const targetMs = pt.eta.getTime()
    for (let i = 0; i < times.length; i++) {
      const diff = Math.abs(new Date(times[i] + 'Z').getTime() - targetMs)
      if (diff < bestDiff) {
        bestDiff = diff
        bestIdx = i
      }
    }
    return {
      name: pt.name,
      eta: pt.eta,
      courseDeg: pt.courseDeg,
      windKn: Math.round(item?.hourly?.wind_speed_10m?.[bestIdx] ?? 0),
      gustKn: Math.round(item?.hourly?.wind_gusts_10m?.[bestIdx] ?? 0),
      windDir: Math.round(item?.hourly?.wind_direction_10m?.[bestIdx] ?? 0),
    }
  })
}

export interface GeocodeResult {
  name: string
  lat: number
  lon: number
}

export async function geocodeSearch(query: string): Promise<GeocodeResult[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`
  const res = await openMeteoFetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`Nominatim ${res.status}`)
  const d = (await res.json()) as { display_name: string; lat: string; lon: string }[]
  return d.map((r) => ({
    name: r.display_name,
    lat: Number(r.lat),
    lon: Number(r.lon),
  }))
}

export function weatherEmoji(code: number): string {
  if (code === 0) return '☀️'
  if (code <= 2) return '🌤️'
  if (code === 3) return '☁️'
  if (code === 45 || code === 48) return '🌫️'
  if (code >= 51 && code <= 57) return '🌦️'
  if (code >= 61 && code <= 67) return '🌧️'
  if (code >= 71 && code <= 77) return '❄️'
  if (code >= 80 && code <= 82) return '🌦️'
  if (code >= 85 && code <= 86) return '🌨️'
  if (code >= 95) return '⛈️'
  return '🌥️'
}
