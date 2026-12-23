// Verlaufsdaten Lago Maggiore: Seepegel (BAFU Station 2022 via existenz.ch Langzeitarchiv)
// und Wassertemperatur (Eawag Alplakes, Simstrat 1D, 1 m Tiefe). Nur echte Mess-/Modelldaten.

export interface SeriesPoint {
  /** Zeitpunkt in ms seit Epoch */
  t: number
  v: number
}

export type PegelRange = 30 | 90 | 360

// ---------------------------------------------------------------------------
// Seepegel: existenz.ch Langzeitarchiv (InfluxDB, oeffentlicher Read-only-Zugang,
// dokumentiert auf https://api.existenz.ch – die daterange-API reicht nur 32 Tage zurueck)
// ---------------------------------------------------------------------------

export const INFLUX_URL = 'https://influx.konzept.space/api/v2/query?org=api.existenz.ch'
export const INFLUX_READONLY_TOKEN =
  'Token 0yLbh-D7RMe1sX1iIudFel8CcqCI8sVfuRTaliUp56MgE6kub8-nSd05_EJ4zTTKt0lUzw8zcO73zL9QhC3jtA=='
export const LAGO_LEVEL_STATION = '2022'

export function levelFluxQuery(days: PegelRange, station = LAGO_LEVEL_STATION): string {
  // 30 Tage: Stundenmittel, 90/360 Tage: Tagesmittel (Europe/Zurich)
  const every = days <= 30 ? '1h' : '1d'
  return [
    'import "timezone"',
    'option location = timezone.location(name: "Europe/Zurich")',
    'from(bucket: "existenzApi")',
    `  |> range(start: -${days}d)`,
    '  |> filter(fn: (r) => r["_measurement"] == "hydro")',
    `  |> filter(fn: (r) => r["loc"] == "${station}")`,
    '  |> filter(fn: (r) => r["_field"] == "height")',
    `  |> aggregateWindow(every: ${every}, fn: mean, createEmpty: false, timeSrc: "_start")`,
    '  |> keep(columns: ["_time", "_value"])',
  ].join('\n')
}

/** InfluxDB annotated CSV parsen (Spalten _time, _value) */
export function parseInfluxCsv(csv: string): SeriesPoint[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim() !== '')
  if (!lines.length) return []
  let tIdx = -1
  let vIdx = -1
  const out: SeriesPoint[] = []
  for (const line of lines) {
    if (line.startsWith('#')) continue
    const cols = line.split(',')
    if (cols.includes('_time') && cols.includes('_value')) {
      tIdx = cols.indexOf('_time')
      vIdx = cols.indexOf('_value')
      continue
    }
    if (tIdx < 0 || cols.length <= Math.max(tIdx, vIdx)) continue
    const t = Date.parse(cols[tIdx])
    const v = Number(cols[vIdx])
    if (!Number.isFinite(t) || cols[vIdx].trim() === '' || !Number.isFinite(v)) continue
    out.push({ t, v })
  }
  out.sort((a, b) => a.t - b.t)
  return out
}

export async function fetchLevelHistory(days: PegelRange, signal?: AbortSignal): Promise<SeriesPoint[]> {
  const res = await fetch(INFLUX_URL, {
    method: 'POST',
    headers: {
      Authorization: INFLUX_READONLY_TOKEN,
      Accept: 'application/csv',
      'Content-Type': 'application/vnd.flux',
    },
    body: levelFluxQuery(days),
    signal,
  })
  if (!res.ok) throw new Error(`Archiv ${res.status}`)
  const pts = parseInfluxCsv(await res.text())
  if (!pts.length) throw new Error('Keine Daten')
  return pts
}

export interface SeriesStats {
  current: SeriesPoint
  first: SeriesPoint
  min: SeriesPoint
  max: SeriesPoint
  /** Aenderung seit Beginn des Zeitraums */
  delta: number
}

export function seriesStats(pts: SeriesPoint[]): SeriesStats | null {
  if (!pts.length) return null
  let min = pts[0]
  let max = pts[0]
  for (const p of pts) {
    if (p.v < min.v) min = p
    if (p.v > max.v) max = p
  }
  const first = pts[0]
  const current = pts[pts.length - 1]
  return { current, first, min, max, delta: current.v - first.v }
}

/** Zeitreihen mit Luecken in Segmente teilen (Linie nicht ueber Datenluecken ziehen) */
export function splitGaps(pts: SeriesPoint[], maxGapMs: number): SeriesPoint[][] {
  const segs: SeriesPoint[][] = []
  let cur: SeriesPoint[] = []
  for (const p of pts) {
    if (cur.length && p.t - cur[cur.length - 1].t > maxGapMs) {
      segs.push(cur)
      cur = []
    }
    cur.push(p)
  }
  if (cur.length) segs.push(cur)
  return segs
}

// ---------------------------------------------------------------------------
// Wassertemperatur: Alplakes 1D-Zeitreihe -> Tagesmittel je Kalenderjahr
// ---------------------------------------------------------------------------

export const ALPLAKES_1D_POINT = 'https://alplakes-api.eawag.ch/simulations/1d/point/simstrat/maggiore'

export interface TempDay {
  /** Monat 1-12 */
  m: number
  /** Tag 1-31 */
  d: number
  v: number
}

export interface WaterTempHistory {
  generatedAt: string
  source: string
  depthM: number
  unit: string
  /** juengster Zeitpunkt der Rohdaten (ISO) */
  latest: string | null
  years: Record<string, TempDay[]>
}

/** Tagesmittel aus Alplakes-Zeitreihe (UTC-Tage), gruppiert nach Jahr */
export function dailyMeansByYear(times: string[], values: (number | null)[]): Record<string, TempDay[]> {
  const acc = new Map<string, { sum: number; n: number; y: number; m: number; d: number }>()
  const n = Math.min(times.length, values.length)
  for (let i = 0; i < n; i++) {
    const v = values[i]
    if (v == null || !Number.isFinite(v)) continue
    const dt = new Date(times[i])
    if (Number.isNaN(dt.getTime())) continue
    const y = dt.getUTCFullYear()
    const m = dt.getUTCMonth() + 1
    const d = dt.getUTCDate()
    const key = `${y}-${m}-${d}`
    const a = acc.get(key)
    if (a) {
      a.sum += v
      a.n += 1
    } else acc.set(key, { sum: v, n: 1, y, m, d })
  }
  const out: Record<string, TempDay[]> = {}
  const days = [...acc.values()].sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d)
  for (const a of days) {
    const yk = String(a.y)
    ;(out[yk] ??= []).push({ m: a.m, d: a.d, v: Math.round((a.sum / a.n) * 100) / 100 })
  }
  return out
}

const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** Position im Jahr 1..366 auf gemeinsamer Schaltjahr-Achse (Tage nach 28. Feb in Nicht-Schaltjahren +1) */
export function alignedDayOfYear(_year: number, m: number, d: number): number {
  let doy = d
  for (let i = 0; i < m - 1; i++) doy += DIM[i]
  if (m > 2) doy += 1
  return doy
}

export interface YoyPoint {
  x: number
  m: number
  d: number
  v: number
}

export function toYoySeries(year: number, days: TempDay[] | undefined): YoyPoint[] {
  if (!days) return []
  return days
    .map((p) => ({ x: alignedDayOfYear(year, p.m, p.d), m: p.m, d: p.d, v: p.v }))
    .sort((a, b) => a.x - b.x)
}

/** Aktuelles und vergangenes Jahr anhand des juengsten Jahres mit Daten bestimmen */
export function pickComparisonYears(years: Record<string, TempDay[]>): { current: number; previous: number } | null {
  const ys = Object.keys(years)
    .map(Number)
    .filter((y) => Number.isFinite(y) && (years[String(y)]?.length ?? 0) > 0)
    .sort((a, b) => a - b)
  if (!ys.length) return null
  const current = ys[ys.length - 1]
  return { current, previous: current - 1 }
}

export function valueAtX(series: YoyPoint[], x: number): YoyPoint | null {
  let best: YoyPoint | null = null
  for (const p of series) {
    if (p.x === x) return p
    if (p.x < x && (!best || p.x > best.x)) best = p
  }
  // nur bis zu 3 Tage zurueck interpolieren/fortschreiben
  return best && x - best.x <= 3 ? best : null
}

export interface YoyComparison {
  current: YoyPoint
  previous: YoyPoint | null
  delta: number | null
  curMin: YoyPoint
  curMax: YoyPoint
}

export function compareYoy(cur: YoyPoint[], prev: YoyPoint[]): YoyComparison | null {
  if (!cur.length) return null
  const current = cur[cur.length - 1]
  const previous = valueAtX(prev, current.x)
  let curMin = cur[0]
  let curMax = cur[0]
  for (const p of cur) {
    if (p.v < curMin.v) curMin = p
    if (p.v > curMax.v) curMax = p
  }
  return { current, previous, delta: previous ? current.v - previous.v : null, curMin, curMax }
}

export function isWaterTempHistory(d: unknown): d is WaterTempHistory {
  if (!d || typeof d !== 'object') return false
  const o = d as WaterTempHistory
  return typeof o.years === 'object' && o.years !== null
}

/**
 * Wassertemperatur-Verlauf laden: zuerst direkt von Alplakes (falls CORS es erlaubt),
 * sonst die beim Deploy aus denselben Alplakes-Daten erzeugte Datei (taeglich aktualisiert).
 */
/**
 * Wassertemperatur-Verlauf laden.
 * alplakes-api.eawag.ch sendet keinen Access-Control-Allow-Origin-Header fuer fremde Urspruenge
 * (Browser blockiert den direkten Abruf). Deshalb wird die beim Build/Deploy aus denselben
 * Alplakes-Daten erzeugte Datei vom eigenen Ursprung geladen (taeglich per Deploy aktualisiert).
 */
export async function loadWaterTempHistory(): Promise<{ data: WaterTempHistory; via: 'snapshot' }> {
  const base = import.meta.env.BASE_URL || '/'
  const res = await fetch(`${base}data/lago-watertemp.json`, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`Snapshot ${res.status}`)
  const d = (await res.json()) as unknown
  if (!isWaterTempHistory(d)) throw new Error('Snapshot ungueltig')
  return { data: d, via: 'snapshot' }
}

// ---------------------------------------------------------------------------
// Seepegel-Referenzkurven: Vorjahr + historische Hoechst-/Tiefstkurve je Kalendertag
// Quelle: BAFU Datenplattform, Station 2022 Locarno, Tagesmittel (public/data/lago-pegel-history.json,
// beim Build/Deploy per scripts/fetch-lago-pegel-history.mjs aus echten BAFU-Daten erzeugt)
// ---------------------------------------------------------------------------

export interface PegelHistoryFile {
  generatedAt: string
  source: string
  station: string
  histFrom: number
  histTo: number
  firstDay?: string
  latestDay?: string
  /** 'MM-DD' -> [max, Jahr des Maximums, min, Jahr des Minimums] */
  envelope: Record<string, [number, number, number, number]>
  /** Jahr -> Liste [ 'MM-DD', Tagesmittel ] */
  years: Record<string, [string, number][]>
}

export interface EnvelopeValue {
  max: number
  maxYear: number
  min: number
  minYear: number
}

export interface PrevYearValue {
  v: number
  year: number
  m: number
  d: number
}

export function isPegelHistoryFile(d: unknown): d is PegelHistoryFile {
  if (!d || typeof d !== 'object') return false
  const o = d as PegelHistoryFile
  return typeof o.envelope === 'object' && o.envelope !== null && typeof o.years === 'object' && o.years !== null
}

export async function loadPegelHistory(): Promise<PegelHistoryFile> {
  const base = import.meta.env.BASE_URL || '/'
  const res = await fetch(base + 'data/lago-pegel-history.json', { cache: 'no-cache' })
  if (!res.ok) throw new Error('Pegelhistorie ' + res.status)
  const d = (await res.json()) as unknown
  if (!isPegelHistoryFile(d)) throw new Error('Pegelhistorie ungueltig')
  return d
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
}

export function mdKey(m: number, d: number): string {
  return String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0')
}

/** Kalenderdatum (Europe/Zurich) eines Zeitpunkts */
export function zurichDateParts(t: number): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(t))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { y: get('year'), m: get('month'), d: get('day') }
}

/** Historisches Maximum/Minimum fuer den Kalendertag MM-DD (29. Feb nur aus Schaltjahren) */
export function envelopeForDate(hist: PegelHistoryFile, m: number, d: number): EnvelopeValue | null {
  const e = hist.envelope[mdKey(m, d)]
  if (!e) return null
  return { max: e[0], maxYear: e[1], min: e[2], minYear: e[3] }
}

function yearMap(hist: PegelHistoryFile, year: number): Map<string, number> | null {
  const arr = hist.years[String(year)]
  if (!arr || !arr.length) return null
  return new Map(arr)
}

/**
 * Vorjahreswert zum gleichen Kalendertag ein Jahr frueher.
 * 29. Feb in einem Nicht-Schaltjahr: Mittel aus 28. Feb und 1. Maerz des Vorjahres (falls vorhanden).
 */
export function previousYearValue(hist: PegelHistoryFile, y: number, m: number, d: number): PrevYearValue | null {
  const py = y - 1
  const map = yearMap(hist, py)
  if (!map) return null
  if (m === 2 && d === 29 && !isLeapYear(py)) {
    const a = map.get('02-28')
    const b = map.get('03-01')
    if (a != null && b != null) return { v: Math.round(((a + b) / 2) * 1000) / 1000, year: py, m: 2, d: 28 }
    if (a != null) return { v: a, year: py, m: 2, d: 28 }
    return null
  }
  const v = map.get(mdKey(m, d))
  return v == null ? null : { v, year: py, m, d }
}

/** Differenz aktuell minus Vorjahr in cm */
export function previousYearDeltaCm(current: number, previous: number): number {
  return Math.round((current - previous) * 100)
}

export interface PegelReferencePoint {
  t: number
  y: number
  m: number
  d: number
  prev: PrevYearValue | null
  env: EnvelopeValue | null
}

/** Referenzwerte fuer jeden Zeitpunkt der angezeigten aktuellen Kurve (gleicher Kalendertag) */
export function buildPegelReferences(pts: SeriesPoint[], hist: PegelHistoryFile | null): PegelReferencePoint[] {
  if (!hist) return []
  return pts.map((p) => {
    const { y, m, d } = zurichDateParts(p.t)
    return { t: p.t, y, m, d, prev: previousYearValue(hist, y, m, d), env: envelopeForDate(hist, m, d) }
  })
}

export interface PegelVisibility {
  prev: boolean
  max: boolean
  min: boolean
}

/** Y-Bereich aus aktueller Kurve plus allen eingeschalteten Referenzkurven */
export function pegelYDomain(current: number[], refs: PegelReferencePoint[], vis: PegelVisibility): { vmin: number; vmax: number } {
  const vals = [...current]
  for (const r of refs) {
    if (vis.prev && r.prev) vals.push(r.prev.v)
    if (vis.max && r.env) vals.push(r.env.max)
    if (vis.min && r.env) vals.push(r.env.min)
  }
  if (!vals.length) return { vmin: 0, vmax: 1 }
  let vmin = Math.min(...vals)
  let vmax = Math.max(...vals)
  const pad = Math.max(0.05, (vmax - vmin) * 0.1)
  vmin -= pad
  vmax += pad
  return { vmin, vmax }
}

/**
 * Maximale Luecke, ueber die die Pegelkurve noch verbunden wird.
 * 30 T (Stundenwerte): kurze Sensor-Ausfaelle bis 48 h werden ueberbrueckt, nur mehrtaegige Ausfaelle bleiben sichtbar getrennt.
 * 90/360 T (Tageswerte): wie bisher 3 Tage.
 */
export function pegelMaxGapMs(range: PegelRange): number {
  return range <= 30 ? 48 * 3600000 : 3 * 86400000
}
