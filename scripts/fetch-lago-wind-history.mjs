// Erzeugt public/data/lago-wind-history.json: gemessener Wind der letzten ~35 Tage
// der MeteoSchweiz-Stationen Magadino (MAG) und Locarno-Monti (OTL), Stundenwerte.
// Quellen (MeteoSwiss SwissMetNet OGD, frei): ogd-smn_<st>_h_recent.csv (laufendes Jahr)
// und – beim Jahreswechsel, wenn das laufende Jahr weniger als 35 Tage hat –
// ogd-smn_<st>_h_historical_<dekade>.csv des Vorjahres.
// Spalten: fu3010h0 = Stundenmittel km/h, fu3010h1 = Boeenspitze km/h, dkl010h0 = Richtung.
// Es werden keine Werte erfunden: schlaegt der Abruf fehl, bleibt die bestehende Datei erhalten.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = resolve(here, '../public/data/lago-wind-history.json')
const BASE = 'https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn'
const STATIONS = ['mag', 'otl']
const DAYS = 35
const KMH_TO_KN = 1 / 1.852

async function getText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'marine-mb73/1.0 (https://marine.mb73.ch)' },
    signal: AbortSignal.timeout(120000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url)
  return res.text()
}

export function parseSmnTime(s) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec((s ?? '').trim())
  if (!m) return null
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5])
}

export function parseHourlyCsv(csv) {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) return []
  const h = lines[0].split(';').map((x) => x.trim())
  const iT = h.indexOf('reference_timestamp')
  const iW = h.indexOf('fu3010h0')
  const iG = h.indexOf('fu3010h1')
  const iD = h.indexOf('dkl010h0')
  if (iT < 0 || iW < 0) return []
  const num = (v) => {
    if (v == null || v.trim() === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  const out = []
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(';')
    const t = parseSmnTime(c[iT])
    if (t == null) continue
    const w = num(c[iW])
    const g = iG >= 0 ? num(c[iG]) : null
    const d = iD >= 0 ? num(c[iD]) : null
    out.push({
      t,
      mean: w == null ? null : Math.round(w * KMH_TO_KN * 10) / 10,
      gust: g == null ? null : Math.round(g * KMH_TO_KN * 10) / 10,
      dir: d == null ? null : Math.round(d),
    })
  }
  return out
}

async function stationSeries(st, since) {
  const map = new Map()
  const recent = parseHourlyCsv(await getText(`${BASE}/${st}/ogd-smn_${st}_h_recent.csv`))
  for (const r of recent) map.set(r.t, r)
  const first = recent.length ? Math.min(...recent.map((r) => r.t)) : Infinity
  if (first > since) {
    const y = new Date(since).getUTCFullYear()
    const dec = Math.floor(y / 10) * 10
    try {
      const hist = parseHourlyCsv(await getText(`${BASE}/${st}/ogd-smn_${st}_h_historical_${dec}-${dec + 9}.csv`))
      for (const r of hist) if (r.t >= since && !map.has(r.t)) map.set(r.t, r)
    } catch (e) {
      console.warn(`${st}: Vorjahresdaten nicht verfuegbar:`, e?.message ?? e)
    }
  }
  return [...map.values()].filter((r) => r.t >= since).sort((a, b) => a.t - b.t)
}

async function main() {
  try {
    const since = Date.now() - DAYS * 86400000
    const stations = {}
    for (const st of STATIONS) {
      const rows = await stationSeries(st, since)
      if (rows.length < 24 * 7) throw new Error(`${st}: zu wenige Stundenwerte (${rows.length})`)
      const t0 = rows[0].t
      const n = Math.round((rows[rows.length - 1].t - t0) / 3600000) + 1
      const mean = Array(n).fill(null)
      const gust = Array(n).fill(null)
      const dir = Array(n).fill(null)
      for (const r of rows) {
        const i = Math.round((r.t - t0) / 3600000)
        mean[i] = r.mean
        gust[i] = r.gust
        dir[i] = r.dir
      }
      stations[st.toUpperCase()] = { t0: new Date(t0).toISOString(), mean, gust, dir }
    }
    const data = {
      generatedAt: new Date().toISOString(),
      source: 'MeteoSwiss SwissMetNet (OGD), Stundenwerte MAG & OTL',
      unit: 'kn',
      note: 'Zeitstempel = Ende der Messstunde (UTC)',
      stations,
    }
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, JSON.stringify(data))
    console.log(
      'lago-wind-history.json:',
      Object.entries(stations)
        .map(([k, v]) => `${k}=${v.mean.filter((x) => x != null).length} h ab ${v.t0}`)
        .join(', '),
    )
  } catch (e) {
    console.warn('MeteoSwiss-Windverlauf fehlgeschlagen:', e?.message ?? e)
    try {
      await readFile(out)
      console.warn('Bestehende Datei bleibt erhalten.')
    } catch {
      console.warn('Keine bestehende Datei – App laedt dann direkt h_recent.csv.')
    }
  }
}

main()
