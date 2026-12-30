// v50 · Strömungsanimation auf der Satelliten-Nahaufnahme (Tauchplatz-Detail)
// Quelle: Open-Meteo Marine (Météo-France SMOC, Raster ~8 km = 1/12°). Ein Abruf mit 9 Punkten (±0.1°)
// liefert die umliegenden Modellzellen; deren echte Zellmitten kommen aus der Antwort.
// Zwischen den Zellmitten wird bilinear in u/v interpoliert – das zeigt nur den grossräumigen Modellgradienten,
// keine lokalen Wirbel an Riff oder Kanal. Nullwerte bleiben null. Strömungsrichtung = Richtung, in die es setzt.

import {
  openMeteoFetch,
  safeNum,
  toKnotsByUnit,
  type MvConditionsBundle,
  type MvHourlyPoint,
} from './conditions'
import { currentHourIndex, forecastWindow } from './siteCurrent'

export interface FlowVector {
  /** Ostkomponente in kn */
  u: number
  /** Nordkomponente in kn */
  v: number
}

export interface FlowGridCell {
  lat: number
  lon: number
  kn: (number | null)[]
  dirToDeg: (number | null)[]
}

export interface FlowGrid {
  siteId: string
  lat: number
  lon: number
  fetchedAtUtcMs: number
  /** Stunden als UTC ms, gleiche Achse für alle Zellen */
  times: number[]
  cells: FlowGridCell[]
  fromCache: boolean
}

export const FLOW_GRID_OFFSET_DEG = 0.1
const GRID_CACHE_PREFIX = 'marine-mv-flowgrid-v1-'
const GRID_TTL_MS = 60 * 60 * 1000
const HOUR = 3600_000

/** Vektor aus Geschwindigkeit (kn) und Richtung, in die es setzt (0° = Norden, im Uhrzeigersinn). */
export function vectorFromSpeedDir(kn: number | null, dirToDeg: number | null): FlowVector | null {
  if (kn === null || !Number.isFinite(kn)) return null
  if (kn === 0) return { u: 0, v: 0 }
  if (dirToDeg === null || !Number.isFinite(dirToDeg)) return null
  const r = (dirToDeg * Math.PI) / 180
  return { u: kn * Math.sin(r), v: kn * Math.cos(r) }
}

export function speedOf(vec: FlowVector): number {
  return Math.hypot(vec.u, vec.v)
}

/** Richtung, in die es setzt, 0..360°. Bei Stillstand null. */
export function dirToOf(vec: FlowVector): number | null {
  if (speedOf(vec) < 1e-9) return null
  const d = (Math.atan2(vec.u, vec.v) * 180) / Math.PI
  return ((d % 360) + 360) % 360
}

const SHORT_DE = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW']
const SHORT_EN = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

export function compassShort(deg: number | null, lang: 'de' | 'en'): string | null {
  if (deg === null || !Number.isFinite(deg)) return null
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8
  return (lang === 'de' ? SHORT_DE : SHORT_EN)[idx]
}

/** Legende, z. B. «0.6 kn → W». */
export function legendChipText(kn: number | null, dirToDeg: number | null, lang: 'de' | 'en'): string | null {
  if (kn === null) return null
  const c = kn > 0 ? compassShort(dirToDeg, lang) : null
  const speed = `${kn.toFixed(1)} kn`
  if (!c) return kn > 0 ? speed : lang === 'de' ? `${speed} · kein Zug` : `${speed} · no set`
  return `${speed} → ${c}`
}

/**
 * Bildschirmgeschwindigkeit der Partikel in px/s bei 1 kn.
 * Sichtbares Minimum bei Stillwasser, danach linear mit kn, gedeckelt.
 */
export const PARTICLE_MIN_PX_S = 7
export const PARTICLE_PX_S_PER_KN = 22
export const PARTICLE_MAX_PX_S = 70

export function particleSpeedPxPerSec(kn: number): number {
  const k = Number.isFinite(kn) ? Math.max(0, kn) : 0
  return Math.min(PARTICLE_MAX_PX_S, PARTICLE_MIN_PX_S + PARTICLE_PX_S_PER_KN * k)
}

/**
 * Verschiebung eines Partikels auf dem Bildschirm (x nach rechts, y nach unten) in dt Sekunden.
 * Bei Stillwasser (0 kn) mit bekannter Richtung gilt das sichtbare Minimum in dieser Richtung;
 * ohne Richtung keine Bewegung (keine erfundene Richtung).
 */
export function particleStep(vec: FlowVector, dtSec: number, slackDirToDeg: number | null = null): { dx: number; dy: number } {
  const kn = speedOf(vec)
  const px = particleSpeedPxPerSec(kn) * dtSec
  if (kn < 1e-9) {
    if (slackDirToDeg === null || !Number.isFinite(slackDirToDeg)) return { dx: 0, dy: 0 }
    const r = (slackDirToDeg * Math.PI) / 180
    return { dx: Math.sin(r) * px, dy: -Math.cos(r) * px }
  }
  return { dx: (vec.u / kn) * px, dy: -(vec.v / kn) * px }
}

/** Stunden des Reglers: aktuelle Stunde bis +24 h (vorhandene Stundenwerte). */
export function sliderHours(points: MvHourlyPoint[], nowMs = Date.now()): MvHourlyPoint[] {
  return forecastWindow(points, nowMs, 24)
}

export function clampSliderIndex(idx: number, len: number): number {
  if (len <= 0) return 0
  if (!Number.isFinite(idx)) return 0
  return Math.max(0, Math.min(len - 1, Math.round(idx)))
}

/** Nächster Wiedergabeschritt; am Ende zurück auf «jetzt» und stoppen. */
export function nextPlaybackIndex(idx: number, len: number): { index: number; stop: boolean } {
  if (len <= 1) return { index: 0, stop: true }
  if (idx >= len - 1) return { index: 0, stop: true }
  return { index: idx + 1, stop: false }
}

/** Index in einer Stundenachse für einen Zeitpunkt (Stunde, die den Zeitpunkt abdeckt). */
export function hourIndexFor(times: number[], utcMs: number): number {
  if (!times.length) return -1
  let idx = -1
  for (let i = 0; i < times.length; i++) {
    if (times[i] <= utcMs) idx = i
    else break
  }
  if (idx < 0) return times[0] - utcMs <= HOUR ? 0 : -1
  return idx
}

export function gridRequests(lat: number, lon: number, offset = FLOW_GRID_OFFSET_DEG): { lat: number; lon: number }[] {
  const out: { lat: number; lon: number }[] = []
  for (const dy of [offset, 0, -offset]) for (const dx of [-offset, 0, offset]) out.push({ lat: lat + dy, lon: lon + dx })
  return out
}

export function flowGridUrl(lat: number, lon: number): string {
  const pts = gridRequests(lat, lon)
  const lats = pts.map((p) => p.lat.toFixed(4)).join(',')
  const lons = pts.map((p) => p.lon.toFixed(4)).join(',')
  return `https://marine-api.open-meteo.com/v1/marine?latitude=${lats}&longitude=${lons}&timezone=GMT&timeformat=unixtime&forecast_hours=48&hourly=ocean_current_velocity,ocean_current_direction`
}

/** Antwort (Array bei mehreren Orten) in Zellen umwandeln; doppelte Modellzellen werden zusammengefasst. */
export function parseFlowGridResponse(
  json: unknown,
  siteId: string,
  lat: number,
  lon: number,
  fetchedAtUtcMs: number
): FlowGrid | null {
  const list = Array.isArray(json) ? json : json && typeof json === 'object' ? [json] : []
  let times: number[] | null = null
  const cells: FlowGridCell[] = []
  const seen = new Set<string>()
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const loc = raw as Record<string, unknown>
    const clat = safeNum(loc.latitude)
    const clon = safeNum(loc.longitude)
    const h = loc.hourly as Record<string, unknown> | undefined
    const units = (loc.hourly_units || {}) as Record<string, string>
    if (clat === null || clon === null || !h || !Array.isArray(h.time)) continue
    const t = (h.time as unknown[]).map((x) => {
      const s = safeNum(x)
      return s === null ? NaN : s * 1000
    })
    if (t.some((x) => !Number.isFinite(x))) continue
    if (!times) times = t
    if (t.length !== times.length || t.some((x, i) => x !== times![i])) continue
    const key = `${clat.toFixed(4)},${clon.toFixed(4)}`
    if (seen.has(key)) continue
    seen.add(key)
    const vel = Array.isArray(h.ocean_current_velocity) ? (h.ocean_current_velocity as unknown[]) : []
    const dir = Array.isArray(h.ocean_current_direction) ? (h.ocean_current_direction as unknown[]) : []
    cells.push({
      lat: clat,
      lon: clon,
      kn: times.map((_, i) => toKnotsByUnit(vel[i], units.ocean_current_velocity)),
      dirToDeg: times.map((_, i) => (units.ocean_current_direction === '°' ? safeNum(dir[i]) : null)),
    })
  }
  if (!times || !cells.length) return null
  return { siteId, lat, lon, fetchedAtUtcMs, times, cells, fromCache: false }
}

function axisIndex(axis: number[], x: number): { i: number; f: number } {
  if (axis.length === 1) return { i: 0, f: 0 }
  if (x <= axis[0]) return { i: 0, f: 0 }
  if (x >= axis[axis.length - 1]) return { i: axis.length - 2, f: 1 }
  for (let i = 0; i < axis.length - 1; i++) {
    if (x >= axis[i] && x <= axis[i + 1]) {
      const span = axis[i + 1] - axis[i]
      return { i, f: span > 0 ? (x - axis[i]) / span : 0 }
    }
  }
  return { i: 0, f: 0 }
}

function cellVector(grid: FlowGrid, lat: number, lon: number, hourIdx: number): FlowVector | null {
  const c = grid.cells.find((k) => Math.abs(k.lat - lat) < 1e-6 && Math.abs(k.lon - lon) < 1e-6)
  if (!c) return null
  return vectorFromSpeedDir(c.kn[hourIdx] ?? null, c.dirToDeg[hourIdx] ?? null)
}

/**
 * Bilinear interpolierter Modellvektor an einer Position für eine Stunde.
 * Fehlt eine Ecke, wird auf die vorhandenen Zellen gewichtet (invers zur Distanz) zurückgegriffen.
 * Ausserhalb des abgerufenen Bereichs wird auf den Rand begrenzt.
 */
export function sampleFlowGrid(grid: FlowGrid, lat: number, lon: number, utcMs: number): FlowVector | null {
  const hourIdx = hourIndexFor(grid.times, utcMs)
  if (hourIdx < 0) return null
  const lats = [...new Set(grid.cells.map((c) => c.lat))].sort((a, b) => a - b)
  const lons = [...new Set(grid.cells.map((c) => c.lon))].sort((a, b) => a - b)
  const ay = axisIndex(lats, lat)
  const ax = axisIndex(lons, lon)
  const y0 = lats[ay.i]
  const y1 = lats[Math.min(lats.length - 1, ay.i + 1)]
  const x0 = lons[ax.i]
  const x1 = lons[Math.min(lons.length - 1, ax.i + 1)]
  const corners: { v: FlowVector | null; w: number }[] = [
    { v: cellVector(grid, y0, x0, hourIdx), w: (1 - ax.f) * (1 - ay.f) },
    { v: cellVector(grid, y0, x1, hourIdx), w: ax.f * (1 - ay.f) },
    { v: cellVector(grid, y1, x0, hourIdx), w: (1 - ax.f) * ay.f },
    { v: cellVector(grid, y1, x1, hourIdx), w: ax.f * ay.f },
  ]
  const present = corners.filter((c) => c.v !== null)
  if (present.length === 4) {
    let u = 0
    let v = 0
    for (const c of corners) {
      u += c.v!.u * c.w
      v += c.v!.v * c.w
    }
    return { u, v }
  }
  if (!present.length) {
    // Nächste Zelle mit Wert
    let best: { d: number; v: FlowVector } | null = null
    for (const c of grid.cells) {
      const vec = vectorFromSpeedDir(c.kn[hourIdx] ?? null, c.dirToDeg[hourIdx] ?? null)
      if (!vec) continue
      const d = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2
      if (!best || d < best.d) best = { d, v: vec }
    }
    return best?.v ?? null
  }
  let wsum = 0
  let u = 0
  let v = 0
  for (const c of present) {
    const w = Math.max(c.w, 1e-6)
    wsum += w
    u += c.v!.u * w
    v += c.v!.v * w
  }
  return { u: u / wsum, v: v / wsum }
}

export interface SpatialVariation {
  cells: number
  maxSpeedDiffKn: number
  maxDirDiffDeg: number
  varies: boolean
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360) + 360) % 360
  return d > 180 ? 360 - d : d
}

/** Prüft, ob sich die Modellzellen im 24-h-Fenster wirklich unterscheiden. */
export function spatialVariation(grid: FlowGrid | null, windowTimes: number[]): SpatialVariation {
  if (!grid || grid.cells.length < 2) return { cells: grid?.cells.length ?? 0, maxSpeedDiffKn: 0, maxDirDiffDeg: 0, varies: false }
  let maxSpeed = 0
  let maxDir = 0
  for (const t of windowTimes) {
    const hi = hourIndexFor(grid.times, t)
    if (hi < 0) continue
    const vecs = grid.cells
      .map((c) => vectorFromSpeedDir(c.kn[hi] ?? null, c.dirToDeg[hi] ?? null))
      .filter((v): v is FlowVector => v !== null)
    for (let i = 0; i < vecs.length; i++) {
      for (let j = i + 1; j < vecs.length; j++) {
        maxSpeed = Math.max(maxSpeed, Math.abs(speedOf(vecs[i]) - speedOf(vecs[j])))
        const di = dirToOf(vecs[i])
        const dj = dirToOf(vecs[j])
        if (di !== null && dj !== null && speedOf(vecs[i]) >= 0.1 && speedOf(vecs[j]) >= 0.1) {
          maxDir = Math.max(maxDir, angleDiff(di, dj))
        }
      }
    }
  }
  return {
    cells: grid.cells.length,
    maxSpeedDiffKn: maxSpeed,
    maxDirDiffDeg: maxDir,
    varies: maxSpeed >= 0.1 || maxDir >= 10,
  }
}

export type FlowMode = 'interpolated' | 'uniform' | 'none'

export interface FlowField {
  mode: FlowMode
  /** Vektor am Tauchplatz (für Legende) */
  site: FlowVector | null
  sample: (lat: number, lon: number) => FlowVector | null
}

/**
 * Strömungsfeld für eine Stunde. Das Feld wird so verschoben, dass es am Tauchplatz genau dem Wert
 * aus «Strömung am Tauchplatz» entspricht (gleiche Quelle, gleiche Stunde).
 */
export function buildFlowField(
  cond: MvConditionsBundle | null,
  grid: FlowGrid | null,
  utcMs: number,
  siteLat: number,
  siteLon: number,
  useGrid: boolean
): FlowField {
  const pts = cond?.points ?? []
  const idx = currentHourIndex(pts, utcMs + 1000)
  const p = idx >= 0 ? pts[idx] : null
  const siteVec = p ? vectorFromSpeedDir(p.currentKn, p.currentDirToDeg) : null
  if (!siteVec) return { mode: 'none', site: null, sample: () => null }
  if (useGrid && grid) {
    const atSite = sampleFlowGrid(grid, siteLat, siteLon, utcMs)
    if (atSite) {
      const ou = siteVec.u - atSite.u
      const ov = siteVec.v - atSite.v
      return {
        mode: 'interpolated',
        site: siteVec,
        sample: (lat, lon) => {
          const s = sampleFlowGrid(grid, lat, lon, utcMs)
          if (!s) return siteVec
          return { u: s.u + ou, v: s.v + ov }
        },
      }
    }
  }
  return { mode: 'uniform', site: siteVec, sample: () => siteVec }
}

function gridCacheKey(siteId: string, lat: number, lon: number): string {
  return `${GRID_CACHE_PREFIX}${siteId}:${lat.toFixed(3)},${lon.toFixed(3)}`
}

export function readCachedFlowGrid(siteId: string, lat: number, lon: number): FlowGrid | null {
  try {
    const raw = localStorage.getItem(gridCacheKey(siteId, lat, lon))
    if (!raw) return null
    const g = JSON.parse(raw) as FlowGrid
    if (!g || !Array.isArray(g.cells) || !Array.isArray(g.times) || !Number.isFinite(g.fetchedAtUtcMs)) return null
    return { ...g, fromCache: true }
  } catch {
    return null
  }
}

function writeCachedFlowGrid(g: FlowGrid): void {
  try {
    localStorage.setItem(gridCacheKey(g.siteId, g.lat, g.lon), JSON.stringify({ ...g, fromCache: false }))
  } catch {}
}

/** Ein gebündelter Abruf (9 Orte) pro Platz und Stunde; offline aus dem Speicher. */
export async function fetchFlowGrid(
  siteId: string,
  lat: number,
  lon: number,
  options?: { signal?: AbortSignal; fetchImpl?: typeof fetch }
): Promise<FlowGrid | null> {
  const cached = readCachedFlowGrid(siteId, lat, lon)
  const now = Date.now()
  if (cached && now - cached.fetchedAtUtcMs < GRID_TTL_MS) return cached
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return cached
  try {
    const res = await openMeteoFetch(flowGridUrl(lat, lon), { signal: options?.signal }, options?.fetchImpl)
    if (!res.ok) return cached
    const json = (await res.json()) as unknown
    const g = parseFlowGridResponse(json, siteId, lat, lon, Date.now())
    if (!g) return cached
    writeCachedFlowGrid(g)
    return g
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') throw err
    return cached
  }
}
