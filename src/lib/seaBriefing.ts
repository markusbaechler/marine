// Skipper-Briefing: Segel-Ampel, Drucktendenz, bestes 72h-Wetterfenster und 6-Modelle-Vergleich
import type { SeaWeatherHour, SeaWeatherModel } from './liveData'

export type CompareModelId =
  | 'ecmwf_ifs025'
  | 'gfs_seamless'
  | 'icon_seamless'
  | 'meteofrance_seamless'
  | 'ukmo_seamless'
  | 'gem_seamless'

export interface CompareModelMeta {
  id: CompareModelId
  label: string
  short: string
  color: string
}

export const COMPARE_MODELS: CompareModelMeta[] = [
  { id: 'ecmwf_ifs025', label: 'ECMWF IFS', short: 'ECMWF', color: '#0ea5e9' },
  { id: 'gfs_seamless', label: 'NOAA GFS', short: 'GFS', color: '#f59e0b' },
  { id: 'icon_seamless', label: 'DWD ICON', short: 'ICON', color: '#10b981' },
  { id: 'meteofrance_seamless', label: 'Météo-France', short: 'Météo-Fr', color: '#a855f7' },
  { id: 'ukmo_seamless', label: 'UK Met Office', short: 'UKMO', color: '#f43f5e' },
  { id: 'gem_seamless', label: 'CMC GEM', short: 'GEM', color: '#14b8a6' },
]

export interface PressureTrend {
  currentHpa: number | null
  delta3h: number | null
  arrow: '↗' | '→' | '↘'
  fastDrop: boolean
}

export function computePressureTrend(
  currentHpa: number | null | undefined,
  hourly: SeaWeatherHour[]
): PressureTrend {
  const cur = currentHpa ?? hourly[0]?.pressureHpa ?? null
  if (cur == null) return { currentHpa: null, delta3h: null, arrow: '→', fastDrop: false }
  const h3 = hourly[3]?.pressureHpa ?? hourly[Math.min(2, hourly.length - 1)]?.pressureHpa ?? null
  if (h3 == null) return { currentHpa: cur, delta3h: null, arrow: '→', fastDrop: false }
  const delta3h = Math.round((h3 - cur) * 10) / 10
  const arrow: '↗' | '→' | '↘' = delta3h >= 0.8 ? '↗' : delta3h <= -0.8 ? '↘' : '→'
  return { currentHpa: cur, delta3h, arrow, fastDrop: delta3h <= -3 }
}

export type SailingLevel = 'good' | 'moderate' | 'caution'

export function evaluateSailingStatus(
  windKn: number | null,
  gustKn: number | null,
  waveM: number | null,
  fastPressureDrop = false
): SailingLevel {
  if (windKn == null) return 'good'
  const g = gustKn ?? windKn
  const w = waveM ?? 0
  if (windKn >= 22 || g >= 30 || w >= 2.0) return 'caution'
  if (windKn >= 15 || g >= 22 || w >= 1.2 || fastPressureDrop) return 'moderate'
  return 'good'
}

export interface WeatherWindow {
  startIdx: number
  endIdx: number
  startTime: string
  endTime: string
  windMinKn: number
  windMaxKn: number
  gustMaxKn: number
  waveMaxM: number | null
  precipTotalMm: number
}

export interface SquallPeak {
  idx: number
  time: string
  windKn: number
  gustKn: number
  windDir: number
  waveM: number | null
  isAlert: boolean
}

export interface DaySummary {
  dateKey: string // YYYY-MM-DD
  dayIndex: number // 0 = Heute, 1 = Morgen, 2 = Uebermorgen
  startIdx: number
  endIdx: number
  windMinKn: number
  windMaxKn: number
  gustMaxKn: number
  waveMaxM: number | null
  precipTotalMm: number
  dominantCode: number
}

export interface BriefingAnalysis {
  bestWindow: WeatherWindow | null
  peakSquall: SquallPeak | null
  days: DaySummary[]
}

function hourPenalty(h: SeaWeatherHour): number {
  const hr = Number(h.time.slice(11, 13))
  const nightPenalty = hr >= 6 && hr <= 20 ? 0 : 4
  const windPen = h.windKn > 16 ? (h.windKn - 16) * 3 : Math.abs(h.windKn - 10) * 0.35
  const gustPen = h.gustKn > 22 ? (h.gustKn - 22) * 3.5 : 0
  const wavePen = h.waveHeightM != null && h.waveHeightM > 1.2 ? (h.waveHeightM - 1.2) * 20 : (h.waveHeightM ?? 0) * 2
  const rainPen = h.precipMm > 0.2 ? h.precipMm * 12 : 0
  return nightPenalty + windPen + gustPen + wavePen + rainPen
}

function isSailableHour(h: SeaWeatherHour): boolean {
  return h.windKn <= 18 && h.gustKn <= 25 && (h.waveHeightM == null || h.waveHeightM <= 1.5) && h.precipMm < 1.5
}

/** Findet das beste zusammenhaengende Wetterfenster (3–9 h), die staerkste Boeenspitze und 3-Tages-Zusammenfassung */
export function findBestWeatherWindow(hourly: SeaWeatherHour[]): BriefingAnalysis {
  if (!hourly.length) return { bestWindow: null, peakSquall: null, days: [] }

  // 1. Staerkste Boeenspitze in 72h
  let peakIdx = 0
  for (let i = 1; i < hourly.length; i++) {
    const a = hourly[i]
    const b = hourly[peakIdx]
    if (a.gustKn > b.gustKn || (a.gustKn === b.gustKn && a.windKn > b.windKn)) peakIdx = i
  }
  const ph = hourly[peakIdx]
  const peakSquall: SquallPeak = {
    idx: peakIdx,
    time: ph.time,
    windKn: ph.windKn,
    gustKn: ph.gustKn,
    windDir: ph.windDir,
    waveM: ph.waveHeightM,
    isAlert: ph.gustKn >= 22 || ph.windKn >= 18 || (ph.waveHeightM != null && ph.waveHeightM >= 1.8),
  }

  // 2. Bestes 3–9h Wetterfenster
  let bestWindow: WeatherWindow | null = null
  let bestScore = Infinity
  const minLen = Math.min(3, hourly.length)
  const maxLen = Math.min(9, hourly.length)

  for (let start = 0; start <= hourly.length - minLen; start++) {
    for (let len = minLen; len <= maxLen && start + len <= hourly.length; len++) {
      const slice = hourly.slice(start, start + len)
      if (!slice.every(isSailableHour)) continue
      const avgPen = slice.reduce((acc, h) => acc + hourPenalty(h), 0) / len
      // Laengere gute Fenster leicht bevorzugen (bis 6h)
      const lenBonus = Math.min(len, 6) * 0.45
      const score = avgPen - lenBonus
      if (score < bestScore) {
        bestScore = score
        const waves = slice.map((h) => h.waveHeightM).filter((v): v is number => v != null)
        bestWindow = {
          startIdx: start,
          endIdx: start + len - 1,
          startTime: slice[0].time,
          endTime: slice[slice.length - 1].time,
          windMinKn: Math.min(...slice.map((h) => h.windKn)),
          windMaxKn: Math.max(...slice.map((h) => h.windKn)),
          gustMaxKn: Math.max(...slice.map((h) => h.gustKn)),
          waveMaxM: waves.length ? Math.round(Math.max(...waves) * 10) / 10 : null,
          precipTotalMm: Math.round(slice.reduce((a, h) => a + h.precipMm, 0) * 10) / 10,
        }
      }
    }
  }

  // 3. 3-Tages-Zusammenfassung nach Kalendertag (YYYY-MM-DD)
  const groups = new Map<string, { idxs: number[]; hrs: SeaWeatherHour[] }>()
  hourly.forEach((h, i) => {
    const key = h.time.slice(0, 10)
    const g = groups.get(key)
    if (g) {
      g.idxs.push(i)
      g.hrs.push(h)
    } else {
      groups.set(key, { idxs: [i], hrs: [h] })
    }
  })

  const days: DaySummary[] = [...groups.entries()].slice(0, 3).map(([dateKey, g], dayIndex) => {
    const waves = g.hrs.map((h) => h.waveHeightM).filter((v): v is number => v != null)
    const midday = g.hrs.find((h) => h.time.slice(11, 13) === '12') ?? g.hrs[Math.floor(g.hrs.length / 2)]
    return {
      dateKey,
      dayIndex,
      startIdx: g.idxs[0],
      endIdx: g.idxs[g.idxs.length - 1],
      windMinKn: Math.min(...g.hrs.map((h) => h.windKn)),
      windMaxKn: Math.max(...g.hrs.map((h) => h.windKn)),
      gustMaxKn: Math.max(...g.hrs.map((h) => h.gustKn)),
      waveMaxM: waves.length ? Math.round(Math.max(...waves) * 10) / 10 : null,
      precipTotalMm: Math.round(g.hrs.reduce((a, h) => a + h.precipMm, 0) * 10) / 10,
      dominantCode: midday.weatherCode,
    }
  })

  return { bestWindow, peakSquall, days }
}

// ---------------------------------------------------------------------------
// 6-Modelle-Direktvergleich (ein einziger Open-Meteo Multi-Model-Abruf)
// ---------------------------------------------------------------------------

export type CompareMetric = 'wind' | 'gusts' | 'precip'

export interface ModelSeries {
  id: CompareModelId
  label: string
  short: string
  color: string
  available: boolean
  windKn: (number | null)[]
  gustKn: (number | null)[]
  precipMm: (number | null)[]
}

export interface MultiModelData {
  times: string[]
  models: ModelSeries[]
  fetchedAt: number
}

export function parseMultiModelResponse(json: unknown): MultiModelData {
  const d = json as { hourly?: Record<string, unknown> } | null
  const hourly = d?.hourly ?? {}
  const times = Array.isArray(hourly.time) ? (hourly.time as string[]).slice(0, 72) : []
  const n = times.length

  const readArr = (key: string): (number | null)[] => {
    const raw = hourly[key]
    if (!Array.isArray(raw)) return Array(n).fill(null)
    return Array.from({ length: n }, (_, i) => {
      const v = raw[i]
      return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null
    })
  }

  const models: ModelSeries[] = COMPARE_MODELS.map((meta) => {
    const windKn = readArr(`wind_speed_10m_${meta.id}`)
    const gustKn = readArr(`wind_gusts_10m_${meta.id}`)
    const precipMm = readArr(`precipitation_${meta.id}`)
    const available = windKn.some((v) => v != null)
    return { ...meta, available, windKn, gustKn, precipMm }
  })

  return { times, models, fetchedAt: Date.now() }
}

export async function fetchMultiModelForecast(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<MultiModelData> {
  const modelsParam = COMPARE_MODELS.map((m) => m.id).join(',')
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&hourly=wind_speed_10m,wind_gusts_10m,precipitation` +
    `&forecast_hours=72&wind_speed_unit=kn&timezone=auto&models=${modelsParam}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Open-Meteo Multi-Model ${res.status}`)
  return parseMultiModelResponse(await res.json())
}

export interface HourlyBand {
  min: number | null
  max: number | null
  mean: number | null
  spread: number | null
}

export interface ModelRowSummary {
  id: CompareModelId
  label: string
  short: string
  color: string
  available: boolean
  nowWindKn: number | null
  max24WindKn: number | null
  max72WindKn: number | null
  max24GustKn: number | null
  max72GustKn: number | null
  precip72Mm: number | null
  /** Mittlere Abweichung vom Ensemble-Mittel ueber die naechsten 48h (Wind in kn) */
  deviationKn: number | null
  isOutlier: boolean
}

export type ConsensusLevel = 'high' | 'medium' | 'low'

export interface ModelComparisonResult {
  bands: HourlyBand[]
  rows: ModelRowSummary[]
  availableCount: number
  /** Mittlere Streuung (max - min) beim Wind ueber die naechsten 48h */
  avgSpread48Kn: number
  maxSpread48Kn: number
  consensus: ConsensusLevel
}

export function metricValues(m: ModelSeries, metric: CompareMetric): (number | null)[] {
  return metric === 'wind' ? m.windKn : metric === 'gusts' ? m.gustKn : m.precipMm
}

export function computeModelComparison(data: MultiModelData, metric: CompareMetric): ModelComparisonResult {
  const n = data.times.length
  const avail = data.models.filter((m) => m.available)

  // Band fuer die gewaehlte Metrik
  const bands: HourlyBand[] = Array.from({ length: n }, (_, i) => {
    const vals = avail.map((m) => metricValues(m, metric)[i]).filter((v): v is number => v != null)
    if (!vals.length) return { min: null, max: null, mean: null, spread: null }
    const mn = Math.min(...vals)
    const mx = Math.max(...vals)
    const mean = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10
    return { min: mn, max: mx, mean, spread: Math.round((mx - mn) * 10) / 10 }
  })

  // Wind-Konsens ueber die naechsten 48h (immer auf Wind bezogen fuer klares Skipper-Urteil)
  const h48 = Math.min(48, n)
  const windSpreads: number[] = []
  const windMeans: (number | null)[] = []
  for (let i = 0; i < h48; i++) {
    const vals = avail.map((m) => m.windKn[i]).filter((v): v is number => v != null)
    if (vals.length >= 2) {
      windSpreads.push(Math.max(...vals) - Math.min(...vals))
      windMeans.push(vals.reduce((a, b) => a + b, 0) / vals.length)
    } else {
      windMeans.push(vals[0] ?? null)
    }
  }
  const avgSpread48Kn = windSpreads.length
    ? Math.round((windSpreads.reduce((a, b) => a + b, 0) / windSpreads.length) * 10) / 10
    : 0
  const maxSpread48Kn = windSpreads.length ? Math.round(Math.max(...windSpreads) * 10) / 10 : 0
  // Halbe Spannweite (~ +/- Abweichung vom Schnitt) fuer intuitive Skipper-Angabe
  const halfSpread = avgSpread48Kn / 2
  const consensus: ConsensusLevel = halfSpread <= 2.5 ? 'high' : halfSpread <= 5 ? 'medium' : 'low'

  const maxOf = (arr: (number | null)[], limit: number): number | null => {
    const vals = arr.slice(0, limit).filter((v): v is number => v != null)
    return vals.length ? Math.round(Math.max(...vals)) : null
  }
  const sumOf = (arr: (number | null)[], limit: number): number | null => {
    const vals = arr.slice(0, limit).filter((v): v is number => v != null)
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10 : null
  }

  const rows: ModelRowSummary[] = data.models.map((m) => {
    if (!m.available) {
      return {
        id: m.id,
        label: m.label,
        short: m.short,
        color: m.color,
        available: false,
        nowWindKn: null,
        max24WindKn: null,
        max72WindKn: null,
        max24GustKn: null,
        max72GustKn: null,
        precip72Mm: null,
        deviationKn: null,
        isOutlier: false,
      }
    }
    const diffs: number[] = []
    for (let i = 0; i < h48; i++) {
      const v = m.windKn[i]
      const mean = windMeans[i]
      if (v != null && mean != null) diffs.push(v - mean)
    }
    const deviationKn = diffs.length ? Math.round((diffs.reduce((a, b) => a + b, 0) / diffs.length) * 10) / 10 : null
    const nowRaw = m.windKn.find((v) => v != null) ?? null
    return {
      id: m.id,
      label: m.label,
      short: m.short,
      color: m.color,
      available: true,
      nowWindKn: nowRaw != null ? Math.round(nowRaw) : null,
      max24WindKn: maxOf(m.windKn, 24),
      max72WindKn: maxOf(m.windKn, 72),
      max24GustKn: maxOf(m.gustKn, 24),
      max72GustKn: maxOf(m.gustKn, 72),
      precip72Mm: sumOf(m.precipMm, 72),
      deviationKn,
      isOutlier: deviationKn != null && Math.abs(deviationKn) >= 2.5,
    }
  })

  return {
    bands,
    rows,
    availableCount: avail.length,
    avgSpread48Kn,
    maxSpread48Kn,
    consensus,
  }
}

export function isCompareModel(m: SeaWeatherModel): m is CompareModelId {
  return COMPARE_MODELS.some((c) => c.id === m)
}
