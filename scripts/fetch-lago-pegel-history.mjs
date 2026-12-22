// Erzeugt public/data/lago-pegel-history.json aus den echten BAFU-Tagesmitteln (Wasserstand)
// der Station 2022 Lago Maggiore - Locarno (BAFU Datenplattform, GraphQL https://data.bafu.admin.ch/api).
// Inhalt: historische Tageshoechst-/Tagestiefstwerte je Kalendertag (MM-DD) mit Jahr
// sowie die Tagesmittel der letzten Jahre fuer die Vorjahreskurve.
// Es werden keine Werte erfunden: schlaegt der Abruf fehl, bleibt die bestehende Datei erhalten.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = resolve(here, '../public/data/lago-pegel-history.json')
const API = 'https://data.bafu.admin.ch/api'
const STATION = '2022'
const FIRST_YEAR = 1970

async function gql(query) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'marine-mb73/1.0 (https://marine.mb73.ch)' },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(90000),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const j = await res.json()
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300))
  return j.data.water.observations.data_1day_mean
}

/** BAFU-Tagesstempel liegen auf 23:00 UTC (Tagesende in Winterzeit, UTC+1): Kalendertag = UTC-Datum + 1 h */
export function bafuDay(timestamp) {
  const dt = new Date(Date.parse(timestamp) + 3600000)
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }
}

const pad = (n) => String(n).padStart(2, '0')
const md = (m, d) => pad(m) + '-' + pad(d)

async function main() {
  const now = new Date()
  const currentYear = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric' }).format(now),
  )
  try {
    const byDay = new Map()
    for (let y0 = FIRST_YEAR; y0 <= currentYear; y0 += 10) {
      const y1 = Math.min(y0 + 10, currentYear + 1)
      const rows = await gql(
        '{ water { observations { data_1day_mean(where:{station:{no:{_eq:"' + STATION + '"}}, parameterName:{_eq:"W"}, timestamp:{_gte:"' +
          (y0 - 1) + '-12-31T00:00:00Z", _lt:"' + y1 + '-01-01T00:00:00Z"}}, limit: 10000) { timestamp value } } } }',
      )
      if (rows.length >= 10000) throw new Error('Zeilenlimit erreicht')
      for (const r of rows) {
        if (r.value == null || !Number.isFinite(r.value)) continue
        const { y, m, d } = bafuDay(r.timestamp)
        if (y < FIRST_YEAR) continue
        byDay.set(y + '-' + md(m, d), { y, m, d, v: r.value })
      }
    }
    const days = [...byDay.values()].sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d)
    if (days.length < 365 * 20) throw new Error('zu wenige Tageswerte: ' + days.length)

    // Historische Huellkurve: nur vollstaendige Jahre vor dem laufenden Jahr
    const histTo = currentYear - 1
    const env = {}
    for (const p of days) {
      if (p.y > histTo) continue
      const k = md(p.m, p.d)
      const e = (env[k] ??= { max: p.v, maxYear: p.y, min: p.v, minYear: p.y, n: 0 })
      e.n += 1
      if (p.v > e.max) {
        e.max = p.v
        e.maxYear = p.y
      }
      if (p.v < e.min) {
        e.min = p.v
        e.minYear = p.y
      }
    }
    const envelope = {}
    for (const k of Object.keys(env).sort()) {
      const e = env[k]
      envelope[k] = [Math.round(e.max * 1000) / 1000, e.maxYear, Math.round(e.min * 1000) / 1000, e.minYear]
    }

    // Tagesmittel der letzten Jahre (Vorjahreskurve; 3 Jahre decken auch 360 T ueber den Jahreswechsel ab)
    const years = {}
    for (const p of days) {
      if (p.y < currentYear - 3) continue
      ;(years[String(p.y)] ??= []).push([md(p.m, p.d), Math.round(p.v * 1000) / 1000])
    }

    const last = days[days.length - 1]
    const data = {
      generatedAt: now.toISOString(),
      source: 'BAFU Datenplattform, Station 2022 Lago Maggiore - Locarno, Tagesmittel Wasserstand',
      sourceUrl: 'https://data.bafu.admin.ch/api',
      station: STATION,
      unit: 'm ü. M.',
      histFrom: FIRST_YEAR,
      histTo,
      firstDay: days[0].y + '-' + md(days[0].m, days[0].d),
      latestDay: last.y + '-' + md(last.m, last.d),
      count: days.length,
      envelope,
      years,
    }
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, JSON.stringify(data))
    console.log(
      'lago-pegel-history.json:',
      days.length,
      'Tage',
      data.firstDay,
      '-',
      data.latestDay,
      '| Historie',
      FIRST_YEAR + '-' + histTo,
      '| Huellkurve',
      Object.keys(envelope).length,
      'Tage |',
      Object.entries(years).map(([y, a]) => y + '=' + a.length).join(', '),
    )
  } catch (e) {
    console.warn('BAFU-Pegelabruf fehlgeschlagen:', e?.message ?? e)
    try {
      await readFile(out)
      console.warn('Bestehende Datei bleibt erhalten.')
    } catch {
      console.warn('Keine bestehende Datei - Pegelverlauf zeigt dann nur den aktuellen Verlauf.')
    }
  }
}

main()
