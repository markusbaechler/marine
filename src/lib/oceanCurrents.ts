// Unterwasserströmungen & Gezeiten über Open-Meteo Marine API (Meteo-France SMOC / MFWAM, kostenlos, kein API-Key)
import type { Lang } from './i18n'

export type CurrentStrength = 'weak' | 'moderate' | 'strong' | 'very_strong'
export type TideState = 'rising' | 'falling' | 'slack'
export type FlowTrend = 'holds' | 'increasing' | 'decreasing'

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
  reportedAt: number
}

const CACHE_TTL_MS = 30 * 60 * 1000
const SITE_CACHE_PREFIX = 'marine:current-site-v1:'
const GRID_CACHE_PREFIX = 'marine:current-grid-v1:'
const REPORTS_KEY = 'marine:dive-current-reports-v1'

const memSiteCache = new Map<string, SiteCurrentForecast>()
const memGridCache = new Map<string, ViewportCurrentGrid>()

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

/** Knoten -> m/s */
export function knToMs(kn: number): number {
  if (!Number.isFinite(kn) || kn < 0) return 0
  return (kn * 1.852) / 3.6
}

/**
 * Realistische Tauchströmungs-Klassen (in Knoten):
 * - Schwach: < 0.3 kn (< 0.15 m/s)
 * - Mässig: 0.3 bis < 0.8 kn (0.15–0.41 m/s)
 * - Stark: 0.8 bis < 1.5 kn (0.41–0.77 m/s)
 * - Sehr stark: >= 1.5 kn (>= 0.77 m/s)
 */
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

/**
 * Konvertiert ozeanographische Strömungsrichtung (fliesst IN Richtung directionDeg)
 * in (u = Ost-Komponente, v = Nord-Komponente) in Knoten.
 */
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

/** Erkennt Hoch- und Niedrigwasser (H / L) aus stündlicher sea_level_height_msl */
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

/** Ermittelt den Trend der Strömungsstärke in den nächsten Stunden */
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

function readLocalCache<T extends { fetchedAt: number }>(key: string, allowStale = false): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as T
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null
    if (!allowStale && Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null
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
    const disk = readLocalCache<SiteCurrentForecast>(key, false)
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
    const stale = memSiteCache.get(key) ?? readLocalCache<SiteCurrentForecast>(key, true)
    if (stale) return stale
    throw err
  }
}

export async function fetchViewportCurrentGrid(bounds: {
  south: number
  west: number
  north: number
  east: number
}): Promise<ViewportCurrentGrid> {
  const cols = 3
  const rows = 3
  const dLat = Math.max(0.06, bounds.north - bounds.south)
  const dLon = Math.max(0.06, bounds.east - bounds.west)
  const south = bounds.south
  const west = bounds.west
  const north = south + dLat
  const east = west + dLon

  const cacheKey =
    GRID_CACHE_PREFIX +
    [roundGridCoord(south), roundGridCoord(west), roundGridCoord(north), roundGridCoord(east)].join(',')

  const mem = memGridCache.get(cacheKey)
  if (mem && Date.now() - mem.fetchedAt <= CACHE_TTL_MS) return mem
  const disk = readLocalCache<ViewportCurrentGrid>(cacheKey, false)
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

    const validCells = rawCells.filter((c) => c.valid)
    const cells = rawCells.map((c) => {
      if (c.valid || validCells.length === 0) return c
      let sumU = 0
      let sumV = 0
      let sumW = 0
      for (const vc of validCells) {
        const dist2 = Math.pow(vc.lat - c.lat, 2) + Math.pow(vc.lon - c.lon, 2) + 1e-6
        const w = 1 / dist2
        const { u, v } = oceanDirToUV(vc.velocityKn, vc.directionDeg)
        sumU += u * w
        sumV += v * w
        sumW += w
      }
      const u = sumU / sumW
      const v = sumV / sumW
      return {
        lat: c.lat,
        lon: c.lon,
        velocityKn: Math.hypot(u, v),
        directionDeg: uvToDirDeg(u, v),
        valid: false,
      }
    })

    const speeds = (validCells.length ? validCells : cells).map((c) => c.velocityKn).sort((a, b) => a - b)
    const maxKn = speeds.length ? speeds[speeds.length - 1] : 0
    const medianKn = speeds.length ? speeds[Math.floor(speeds.length / 2)] : 0

    const grid: ViewportCurrentGrid = {
      cols,
      rows,
      south,
      west,
      north,
      east,
      cells,
      fetchedAt: Date.now(),
      maxKn,
      medianKn,
    }

    memGridCache.set(cacheKey, grid)
    writeLocalCache(cacheKey, grid)
    return grid
  } catch (err) {
    const stale = memGridCache.get(cacheKey) ?? readLocalCache<ViewportCurrentGrid>(cacheKey, true)
    if (stale) return stale
    throw err
  }
}

/** Bilineare Interpolation des Strömungsvektors an (lat, lon) */
export function sampleCurrentGridAt(
  grid: ViewportCurrentGrid,
  lat: number,
  lon: number
): { u: number; v: number; speedKn: number; directionDeg: number } {
  const fx = Math.max(0, Math.min(1, (lon - grid.west) / Math.max(1e-6, grid.east - grid.west))) * (grid.cols - 1)
  const fy = Math.max(0, Math.min(1, (lat - grid.south) / Math.max(1e-6, grid.north - grid.south))) * (grid.rows - 1)

  const c0 = Math.floor(fx)
  const r0 = Math.floor(fy)
  const c1 = Math.min(grid.cols - 1, c0 + 1)
  const r1 = Math.min(grid.rows - 1, r0 + 1)
  const tx = fx - c0
  const ty = fy - r0

  const cell = (r: number, c: number) => grid.cells[r * grid.cols + c]
  const uv00 = oceanDirToUV(cell(r0, c0).velocityKn, cell(r0, c0).directionDeg)
  const uv10 = oceanDirToUV(cell(r0, c1).velocityKn, cell(r0, c1).directionDeg)
  const uv01 = oceanDirToUV(cell(r1, c0).velocityKn, cell(r1, c0).directionDeg)
  const uv11 = oceanDirToUV(cell(r1, c1).velocityKn, cell(r1, c1).directionDeg)

  const bilerp = (a00: number, a10: number, a01: number, a11: number) =>
    (a00 * (1 - tx) + a10 * tx) * (1 - ty) + (a01 * (1 - tx) + a11 * tx) * ty

  const u = bilerp(uv00.u, uv10.u, uv01.u, uv11.u)
  const v = bilerp(uv00.v, uv10.v, uv01.v, uv11.v)
  const speedKn = Math.hypot(u, v)
  const directionDeg = speedKn > 0.001 ? uvToDirDeg(u, v) : cell(r0, c0).directionDeg

  return { u, v, speedKn, directionDeg }
}

/** Farbe der Strömungs-Partikelspur passend zur Stärke & zum Anzeigemodus */
export function currentStreamColor(speedKn: number, nightMode = false): string {
  if (nightMode) {
    if (speedKn >= 1.5) return 'rgba(255, 75, 75, 0.92)'
    if (speedKn >= 0.8) return 'rgba(229, 57, 53, 0.82)'
    return 'rgba(198, 40, 40, 0.65)'
  }
  if (speedKn >= 1.5) return 'rgba(251, 113, 133, 0.92)'
  if (speedKn >= 0.8) return 'rgba(103, 232, 249, 0.92)'
  if (speedKn >= 0.3) return 'rgba(186, 230, 253, 0.85)'
  return 'rgba(224, 242, 254, 0.68)'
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
  directionDeg: number
): SkipperCurrentReport {
  const report: SkipperCurrentReport = {
    siteId,
    strength,
    directionDeg: ((directionDeg % 360) + 360) % 360,
    reportedAt: Date.now(),
  }
  const all = readAllCurrentReports()
  all[siteId] = report
  try {
    localStorage.setItem(REPORTS_KEY, JSON.stringify(all))
  } catch {}
  return report
}
