/**
 * Gemessener Wind Lago Maggiore (Referenz): MeteoSchweiz SwissMetNet MAG (Magadino) & OTL (Locarno-Monti).
 * Basis: public/data/lago-wind-history.json (taeglich beim Build aus h_recent erzeugt, ~6 KB gzip),
 * Fallback: direkter Browser-Abruf von h_recent.csv (+ Vorjahr bei Jahreswechsel).
 * Live-Anschluss bis jetzt: h_now.csv (heutige Stundenwerte) + t_now.csv (10-Minuten-Werte).
 * Alle Zeitstempel sind UTC; Stundenstempel = Ende der Messstunde.
 */

export type WindStation = 'MAG' | 'OTL'
export type WindRange = '72h' | '7d' | '30d'

export interface WindObs {
  t: number // ms UTC
  mean: number | null // kn
  gust: number | null // kn
  dir: number | null // Grad
}

export interface StationSeries {
  hourly: WindObs[]
  /** juengste 10-Minuten-Messung */
  current: WindObs | null
}

const KMH_TO_KN = 1 / 1.852
const SMN = 'https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn'
const HOUR = 3600000

const kn = (v: number | null) => (v == null ? null : Math.round(v * KMH_TO_KN * 10) / 10)

export function parseSmnTime(s: string | undefined): number | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec((s ?? '').trim())
  if (!m) return null
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5])
}

function num(v: string | undefined): number | null {
  if (v == null || v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function table(csv: string) {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim())
  const header = (lines[0] ?? '').split(';').map((x) => x.trim())
  return { header, rows: lines.slice(1).map((l) => l.split(';')) }
}

/** Stundenwerte h_recent / h_now / h_historical */
export function parseSmnHourlyCsv(csv: string): WindObs[] {
  const { header, rows } = table(csv)
  const iT = header.indexOf('reference_timestamp')
  const iW = header.indexOf('fu3010h0')
  const iG = header.indexOf('fu3010h1')
  const iD = header.indexOf('dkl010h0')
  if (iT < 0 || iW < 0) return []
  const out: WindObs[] = []
  for (const c of rows) {
    const t = parseSmnTime(c[iT])
    if (t == null) continue
    out.push({ t, mean: kn(num(c[iW])), gust: kn(num(c[iG])), dir: num(c[iD]) })
  }
  return out.sort((a, b) => a.t - b.t)
}

/** 10-Minuten-Werte t_now */
export function parseSmnTenMinCsv(csv: string): WindObs[] {
  const { header, rows } = table(csv)
  const iT = header.indexOf('reference_timestamp')
  const iW = header.indexOf('fu3010z0')
  const iG = header.indexOf('fu3010z1')
  const iD = header.indexOf('dkl010z0')
  if (iT < 0 || iW < 0) return []
  const out: WindObs[] = []
  for (const c of rows) {
    const t = parseSmnTime(c[iT])
    if (t == null) continue
    out.push({ t, mean: kn(num(c[iW])), gust: kn(num(c[iG])), dir: num(c[iD]) })
  }
  return out.sort((a, b) => a.t - b.t)
}

/**
 * Fasst 10-Minuten-Werte zu Stundenwerten zusammen. Der Stundenstempel ist das Ende der Stunde:
 * Stunde H umfasst die Werte von (H-1):10 bis H:00. Die angebrochene aktuelle Stunde wird
 * mit Stempel der letzten Messung angehaengt.
 */
export function aggregateTenMinToHourly(obs: WindObs[]): WindObs[] {
  if (!obs.length) return []
  const buckets = new Map<number, WindObs[]>()
  for (const o of obs) {
    const end = Math.ceil(o.t / HOUR) * HOUR
    const arr = buckets.get(end) ?? []
    arr.push(o)
    buckets.set(end, arr)
  }
  const last = obs[obs.length - 1].t
  const out: WindObs[] = []
  for (const [end, arr] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    const means = arr.map((o) => o.mean).filter((v): v is number => v != null)
    const gusts = arr.map((o) => o.gust).filter((v): v is number => v != null)
    const dirs = arr.map((o) => o.dir).filter((v): v is number => v != null)
    const complete = end <= last
    out.push({
      t: complete ? end : last,
      mean: means.length ? Math.round((means.reduce((s, v) => s + v, 0) / means.length) * 10) / 10 : null,
      gust: gusts.length ? Math.max(...gusts) : null,
      dir: dirs.length ? dirs[dirs.length - 1] : null,
    })
  }
  return out
}

/** Fuehrt Serien zusammen; spaetere Serien ueberschreiben gleiche Zeitstempel nur, wenn sie Werte haben */
export function mergeObs(...series: WindObs[][]): WindObs[] {
  const map = new Map<number, WindObs>()
  for (const s of series) {
    for (const o of s) {
      const prev = map.get(o.t)
      if (!prev || o.mean != null || o.gust != null) map.set(o.t, o)
    }
  }
  return [...map.values()].sort((a, b) => a.t - b.t)
}

interface HistoryJsonStation {
  t0: string
  mean: (number | null)[]
  gust: (number | null)[]
  dir: (number | null)[]
}
export interface WindHistoryJson {
  generatedAt: string
  stations: Partial<Record<WindStation, HistoryJsonStation>>
}

export function expandHistoryJson(j: WindHistoryJson, station: WindStation): WindObs[] {
  const s = j.stations?.[station]
  if (!s || !Array.isArray(s.mean)) return []
  const t0 = Date.parse(s.t0)
  if (!Number.isFinite(t0)) return []
  return s.mean.map((m, i) => ({ t: t0 + i * HOUR, mean: m ?? null, gust: s.gust?.[i] ?? null, dir: s.dir?.[i] ?? null }))
}

export const RANGE_HOURS: Record<WindRange, number> = { '72h': 72, '7d': 7 * 24, '30d': 30 * 24 }

/** Werte im Zeitfenster [now - range, now] */
export function sliceWindow(obs: WindObs[], range: WindRange, now: number = Date.now()): WindObs[] {
  const from = now - RANGE_HOURS[range] * HOUR
  return obs.filter((o) => o.t >= from && o.t <= now + 10 * 60000)
}

export interface WindRefStats {
  count: number
  maxGust: number | null
  maxGustAt: number | null
  maxMean: number | null
  maxMeanAt: number | null
  avgMean: number | null
  from: number | null
  to: number | null
}

export function computeRefStats(obs: WindObs[]): WindRefStats {
  let maxGust: number | null = null
  let maxGustAt: number | null = null
  let maxMean: number | null = null
  let maxMeanAt: number | null = null
  let sum = 0
  let n = 0
  for (const o of obs) {
    if (o.gust != null && (maxGust == null || o.gust > maxGust)) {
      maxGust = o.gust
      maxGustAt = o.t
    }
    if (o.mean != null) {
      if (maxMean == null || o.mean > maxMean) {
        maxMean = o.mean
        maxMeanAt = o.t
      }
      sum += o.mean
      n++
    }
  }
  return {
    count: obs.length,
    maxGust,
    maxGustAt,
    maxMean,
    maxMeanAt,
    avgMean: n ? Math.round((sum / n) * 10) / 10 : null,
    from: obs.length ? obs[0].t : null,
    to: obs.length ? obs[obs.length - 1].t : null,
  }
}

async function getText(url: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

async function baseHistory(signal?: AbortSignal): Promise<{ MAG: WindObs[]; OTL: WindObs[]; source: 'json' | 'csv' }> {
  const base = import.meta.env.BASE_URL || '/'
  try {
    const res = await fetch(`${base}data/lago-wind-history.json`, { signal, cache: 'no-cache' })
    if (res.ok) {
      const j = (await res.json()) as WindHistoryJson
      const mag = expandHistoryJson(j, 'MAG')
      const otl = expandHistoryJson(j, 'OTL')
      const lastMag = mag.length ? mag[mag.length - 1].t : 0
      // JSON gilt als brauchbar, wenn es mindestens 30 Tage abdeckt und hoechstens 4 Tage alt ist
      if (mag.length >= 24 * 30 && otl.length >= 24 * 30 && Date.now() - lastMag < 4 * 86400000) {
        return { MAG: mag, OTL: otl, source: 'json' }
      }
    }
  } catch {
    /* Fallback unten */
  }
  const since = Date.now() - 35 * 86400000
  const load = async (st: string) => {
    const recent = parseSmnHourlyCsv(await getText(`${SMN}/${st}/ogd-smn_${st}_h_recent.csv`, signal))
    let all = recent
    if (!recent.length || recent[0].t > since + 86400000) {
      const y = new Date(since).getUTCFullYear()
      const dec = Math.floor(y / 10) * 10
      try {
        const hist = parseSmnHourlyCsv(await getText(`${SMN}/${st}/ogd-smn_${st}_h_historical_${dec}-${dec + 9}.csv`, signal))
        all = mergeObs(hist, recent)
      } catch {
        /* nur laufendes Jahr */
      }
    }
    return all.filter((o) => o.t >= since)
  }
  const [mag, otl] = await Promise.all([load('mag'), load('otl')])
  return { MAG: mag, OTL: otl, source: 'csv' }
}

export interface WindHistoryResult {
  stations: Record<WindStation, StationSeries>
  source: 'json' | 'csv'
}

export async function fetchLagoWindHistory(signal?: AbortSignal): Promise<WindHistoryResult> {
  const base = await baseHistory(signal)
  const stations = {} as Record<WindStation, StationSeries>
  await Promise.all(
    (['MAG', 'OTL'] as WindStation[]).map(async (st) => {
      const s = st.toLowerCase()
      const [hNow, tNow] = await Promise.allSettled([
        getText(`${SMN}/${s}/ogd-smn_${s}_h_now.csv`, signal).then(parseSmnHourlyCsv),
        getText(`${SMN}/${s}/ogd-smn_${s}_t_now.csv`, signal).then(parseSmnTenMinCsv),
      ])
      const today = hNow.status === 'fulfilled' ? hNow.value : []
      const ten = tNow.status === 'fulfilled' ? tNow.value : []
      const lastHourly = mergeObs(base[st], today)
      const lastT = lastHourly.length ? lastHourly[lastHourly.length - 1].t : 0
      // nur 10-Minuten-Werte nach dem letzten Stundenwert zu Stunden zusammenfassen
      const tail = aggregateTenMinToHourly(ten.filter((o) => o.t > lastT))
      const current = [...ten].reverse().find((o) => o.mean != null || o.gust != null) ?? null
      stations[st] = { hourly: mergeObs(lastHourly, tail), current }
    }),
  )
  return { stations, source: base.source }
}

/** Lokale Zeit (Europe/Zurich) fuer Achsen und Kennzahlen */
export function formatLocal(t: number, opts: { date?: boolean; time?: boolean } = { date: true, time: true }): string {
  const parts = new Intl.DateTimeFormat('de-CH', {
    timeZone: 'Europe/Zurich',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(t))
  const g = (k: string) => parts.find((p) => p.type === k)?.value ?? ''
  const d = `${g('day')}.${g('month')}.`
  const hm = `${g('hour')}:${g('minute')}`
  if (opts.date === false) return hm
  if (opts.time === false) return d
  return `${d} ${hm}`
}
