import { openMeteoFetch } from './mv/conditions'
// Zeitgenaues Wetter entlang der geplanten Route (ETA je Wegpunkt + Open-Meteo Batch-Abruf)
import { bearingDeg, distNm } from './geo'
import type { Waypoint } from './gpx'
import type { SeaWeatherModel } from './liveData'
import type { SailingLevel } from './seaBriefing'

export interface WaypointEta {
  index: number
  id: string
  name: string
  lat: number
  lon: number
  legNm: number
  cumNm: number
  courseDeg: number
  etaMs: number
  eta: Date
}

export interface PassageWeatherPoint extends WaypointEta {
  beyond72h: boolean
  windKn: number | null
  gustKn: number | null
  windDir: number | null
  waveHeightM: number | null
  wavePeriodS: number | null
  precipMm: number | null
  tempC: number | null
  flagged: boolean
}

export interface PassageWeatherSummary {
  totalNm: number
  durationHours: number
  maxWindKn: number | null
  maxGustKn: number | null
  maxWaveM: number | null
  totalPrecipMm: number
  hasBeyond72h: boolean
  verdict: SailingLevel
}

/** Berechnet kumulierte Distanz, Etappenkurs und genaue Ankunftszeit (ETA) pro Wegpunkt */
export function computeWaypointEtas(
  waypoints: Waypoint[],
  departureMs: number,
  speedKn: number
): WaypointEta[] {
  if (!waypoints.length) return []
  const spd = Math.max(0.5, Number.isFinite(speedKn) ? speedKn : 6)
  let cumNm = 0
  return waypoints.map((w, i) => {
    const legNm = i > 0 ? distNm(waypoints[i - 1], w) : 0
    cumNm += legNm
    const courseDeg =
      i > 0
        ? bearingDeg(waypoints[i - 1].lat, waypoints[i - 1].lon, w.lat, w.lon)
        : waypoints.length > 1
          ? bearingDeg(w.lat, w.lon, waypoints[1].lat, waypoints[1].lon)
          : 0
    const etaMs = Math.round(departureMs + (cumNm / spd) * 3600 * 1000)
    return {
      index: i,
      id: w.id,
      name: w.name,
      lat: w.lat,
      lon: w.lon,
      legNm,
      cumNm,
      courseDeg,
      etaMs,
      eta: new Date(etaMs),
    }
  })
}

/** Findet die naechstgelegene Prognose-Stunde (ISO-Strings) fuer eine ETA */
export function matchForecastHourIndex(times: string[], etaMs: number): { idx: number; beyond72h: boolean } {
  if (!times.length) return { idx: -1, beyond72h: true }
  const parsed = times.map((t) => Date.parse(t))
  const lastMs = parsed[parsed.length - 1]
  if (Number.isFinite(lastMs) && etaMs > lastMs + 3600 * 1000) {
    return { idx: -1, beyond72h: true }
  }
  let best = 0
  let bestDiff = Infinity
  for (let i = 0; i < parsed.length; i++) {
    const d = Math.abs(parsed[i] - etaMs)
    if (d < bestDiff) {
      bestDiff = d
      best = i
    }
  }
  return { idx: best, beyond72h: false }
}

/** Gesamturteil und Kennwerte fuer den Toern */
export function summarizePassageWeather(
  points: PassageWeatherPoint[],
  speedKn: number
): PassageWeatherSummary {
  const totalNm = points.length ? points[points.length - 1].cumNm : 0
  const durationHours = speedKn > 0 ? totalNm / speedKn : 0
  const winds = points.map((p) => p.windKn).filter((v): v is number => v != null)
  const gusts = points.map((p) => p.gustKn).filter((v): v is number => v != null)
  const waves = points.map((p) => p.waveHeightM).filter((v): v is number => v != null)
  const precips = points.map((p) => p.precipMm).filter((v): v is number => v != null)

  const maxWindKn = winds.length ? Math.max(...winds) : null
  const maxGustKn = gusts.length ? Math.max(...gusts) : null
  const maxWaveM = waves.length ? Math.round(Math.max(...waves) * 10) / 10 : null
  const totalPrecipMm = Math.round(precips.reduce((a, b) => a + b, 0) * 10) / 10
  const hasBeyond72h = points.some((p) => p.beyond72h)

  let verdict: SailingLevel = 'good'
  if ((maxWindKn ?? 0) >= 22 || (maxGustKn ?? 0) >= 30 || (maxWaveM ?? 0) >= 2.0) {
    verdict = 'caution'
  } else if ((maxWindKn ?? 0) >= 15 || (maxGustKn ?? 0) >= 20 || (maxWaveM ?? 0) >= 1.5) {
    verdict = 'moderate'
  }

  return {
    totalNm,
    durationHours,
    maxWindKn,
    maxGustKn,
    maxWaveM,
    totalPrecipMm,
    hasBeyond72h,
    verdict,
  }
}

interface RawHourly {
  time?: string[]
  wind_speed_10m?: (number | null)[]
  wind_gusts_10m?: (number | null)[]
  wind_direction_10m?: (number | null)[]
  precipitation?: (number | null)[]
  temperature_2m?: (number | null)[]
  wave_height?: (number | null)[]
  wave_period?: (number | null)[]
}

/** Holt Wetter- und Wellendaten fuer alle Wegpunkte in nur 2 parallelen Open-Meteo Batch-Abrufen */
export async function fetchPassageWeather(
  waypoints: Waypoint[],
  departureMs: number,
  speedKn: number,
  model: SeaWeatherModel = 'best_match',
  signal?: AbortSignal
): Promise<{ points: PassageWeatherPoint[]; summary: PassageWeatherSummary }> {
  const etas = computeWaypointEtas(waypoints, departureMs, speedKn)
  if (!etas.length) {
    return { points: [], summary: summarizePassageWeather([], speedKn) }
  }

  // Nahe Wegpunkte (< 0.5 nm) auf dieselbe Abfrage-Koordinate abbilden
  const queryCoords: { lat: number; lon: number }[] = []
  const wpToQuery: number[] = etas.map((wp) => {
    const existing = queryCoords.findIndex((c) => distNm(c, wp) < 0.5)
    if (existing >= 0) return existing
    queryCoords.push({ lat: wp.lat, lon: wp.lon })
    return queryCoords.length - 1
  })

  const lats = queryCoords.map((c) => c.lat.toFixed(4)).join(',')
  const lons = queryCoords.map((c) => c.lon.toFixed(4)).join(',')
  const modelParam = model === 'best_match' ? '' : `&models=${model}`

  const wxUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
    `&hourly=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m` +
    `&forecast_hours=72&wind_speed_unit=kn&timezone=auto${modelParam}`
  const marUrl =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${lats}&longitude=${lons}` +
    `&hourly=wave_height,wave_period&forecast_hours=72&timezone=auto`

  const [wxRes, marRes] = await Promise.allSettled([openMeteoFetch(wxUrl, { signal }), openMeteoFetch(marUrl, { signal })])
  if (wxRes.status !== 'fulfilled' || !wxRes.value.ok) {
    throw new Error('Routenwetter konnte nicht geladen werden.')
  }
  const wxRaw = await wxRes.value.json()
  const wxList: { hourly?: RawHourly }[] = Array.isArray(wxRaw) ? wxRaw : [wxRaw]

  let marList: { hourly?: RawHourly }[] = []
  if (marRes.status === 'fulfilled' && marRes.value.ok) {
    try {
      const mRaw = await marRes.value.json()
      marList = Array.isArray(mRaw) ? mRaw : [mRaw]
    } catch {
      marList = []
    }
  }

  const points: PassageWeatherPoint[] = etas.map((wp, i) => {
    const qIdx = wpToQuery[i]
    const h = wxList[qIdx]?.hourly
    const mh = marList[qIdx]?.hourly
    const match = matchForecastHourIndex(h?.time ?? [], wp.etaMs)
    if (match.beyond72h || match.idx < 0 || !h) {
      return {
        ...wp,
        beyond72h: true,
        windKn: null,
        gustKn: null,
        windDir: null,
        waveHeightM: null,
        wavePeriodS: null,
        precipMm: null,
        tempC: null,
        flagged: false,
      }
    }
    const idx = match.idx
    const windKn = typeof h.wind_speed_10m?.[idx] === 'number' ? Math.round(h.wind_speed_10m[idx]!) : null
    const gustKn = typeof h.wind_gusts_10m?.[idx] === 'number' ? Math.round(h.wind_gusts_10m[idx]!) : null
    const windDir = typeof h.wind_direction_10m?.[idx] === 'number' ? Math.round(h.wind_direction_10m[idx]!) : null
    const precipMm = typeof h.precipitation?.[idx] === 'number' ? Math.round(h.precipitation[idx]! * 10) / 10 : null
    const tempC = typeof h.temperature_2m?.[idx] === 'number' ? Math.round(h.temperature_2m[idx]!) : null
    const waveHeightM =
      typeof mh?.wave_height?.[idx] === 'number' ? Math.round(mh.wave_height[idx]! * 10) / 10 : null
    const wavePeriodS =
      typeof mh?.wave_period?.[idx] === 'number' ? Math.round(mh.wave_period[idx]! * 10) / 10 : null
    const flagged = (gustKn ?? 0) >= 20 || (waveHeightM ?? 0) >= 1.5
    return {
      ...wp,
      beyond72h: false,
      windKn,
      gustKn,
      windDir,
      waveHeightM,
      wavePeriodS,
      precipMm,
      tempC,
      flagged,
    }
  })

  return { points, summary: summarizePassageWeather(points, speedKn) }
}
