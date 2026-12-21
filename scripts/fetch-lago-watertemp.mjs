// Erzeugt public/data/lago-watertemp.json aus den echten Alplakes-Daten (Eawag).
// Grund: alplakes-api.eawag.ch erlaubt Browser-Zugriffe nur vom eigenen Ursprung (CORS),
// deshalb wird der Verlauf beim Build/Deploy aus derselben Quelle erzeugt.
// Es werden keine Werte erfunden: schlaegt der Abruf fehl, bleibt die bestehende Datei erhalten.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = resolve(here, '../public/data/lago-watertemp.json')

function dailyMeansByYear(times, values) {
  const acc = new Map()
  const n = Math.min(times.length, values.length)
  for (let i = 0; i < n; i++) {
    const v = values[i]
    if (v == null || !Number.isFinite(v)) continue
    const dt = new Date(times[i])
    if (Number.isNaN(dt.getTime())) continue
    const y = dt.getUTCFullYear()
    const m = dt.getUTCMonth() + 1
    const d = dt.getUTCDate()
    const key = y + '-' + m + '-' + d
    const a = acc.get(key)
    if (a) {
      a.sum += v
      a.n += 1
    } else acc.set(key, { sum: v, n: 1, y, m, d })
  }
  const res = {}
  const days = [...acc.values()].sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d)
  for (const a of days) {
    const yk = String(a.y)
    ;(res[yk] ??= []).push({ m: a.m, d: a.d, v: Math.round((a.sum / a.n) * 100) / 100 })
  }
  return res
}

async function main() {
  const now = new Date()
  const prevYear = now.getUTCFullYear() - 1
  const end = new Date(now.getTime() + 5 * 86400000)
  const fmt = (dt) =>
    String(dt.getUTCFullYear()) +
    String(dt.getUTCMonth() + 1).padStart(2, '0') +
    String(dt.getUTCDate()).padStart(2, '0') +
    '0000'
  const url = 'https://alplakes-api.eawag.ch/simulations/1d/point/simstrat/maggiore/' + prevYear + '01010000/' + fmt(end) + '/1'
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'marine-mb73/1.0 (https://marine.mb73.ch)' },
      signal: AbortSignal.timeout(90000),
    })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const j = await res.json()
    const times = j.time ?? []
    const vals = j.variables?.T?.data ?? []
    const years = dailyMeansByYear(times, vals)
    if (!Object.keys(years).length) throw new Error('keine Daten')
    const data = {
      generatedAt: now.toISOString(),
      source: 'Eawag Alplakes (Simstrat 1D, 1 m)',
      sourceUrl: url,
      depthM: 1,
      unit: 'degC',
      latest: times.length ? times[times.length - 1] : null,
      years,
    }
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, JSON.stringify(data))
    console.log('lago-watertemp.json:', Object.entries(years).map(([y, d]) => y + '=' + d.length + ' Tage').join(', '), 'latest', data.latest)
  } catch (e) {
    console.warn('Alplakes-Abruf fehlgeschlagen:', e?.message ?? e)
    try {
      await readFile(out)
      console.warn('Bestehende Datei bleibt erhalten.')
    } catch {
      console.warn('Keine bestehende Datei – Verlauf zeigt dann einen Hinweis.')
    }
  }
}

main()
