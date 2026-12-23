// Wassertemperatur Lago Maggiore – EINE gemeinsame Quelle fuer Start-Screen, Abfahrt-KPI und Verlauf.
// 1) Optionaler Live-Wert ueber VITE_WATERTEMP_URL (Apps-Script-Proxy zu Alplakes), falls konfiguriert und gueltig.
// 2) Sonst immer der juengste echte Eawag-Alplakes-Tageswert (Simstrat 1D, 1 m) aus /data/lago-watertemp.json
//    (beim Build/Deploy taeglich aktualisiert) – dieselbe Datei, die LakeHistoryCard fuer den Verlauf nutzt.
// Es wird keine Saisonschaetzung mehr angezeigt.
import { getEnv } from './env'
import { loadWaterTempHistory, pickComparisonYears, type WaterTempHistory } from './lakeHistory'

export type WaterTempSource = 'alplakes-live' | 'alplakes'

export interface WaterTempReading {
  value: number
  source: WaterTempSource
  /** Datum des Tageswerts (YYYY-MM-DD), falls aus dem Alplakes-Snapshot */
  date?: string
}

export async function fetchWaterTempViaProxy(): Promise<number | null> {
  const url = getEnv().waterTempUrl
  if (!url) return null
  try {
    const res = await fetch(url + '?type=watertemp')
    if (!res.ok) return null
    const d = (await res.json()) as { ok?: boolean; value?: number }
    return d.ok && typeof d.value === 'number' && Number.isFinite(d.value) ? d.value : null
  } catch {
    return null
  }
}

function zurichToday(): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { y: get('year'), m: get('month'), d: get('day') }
}

/**
 * Juengster echter Alplakes-Tageswert bis heute (das Modell liefert einige Tage Vorhersage,
 * die nicht als aktueller Wert gelten). Gleiche Auswahl wie der Wassertemperatur-Verlauf.
 */
export function latestAlplakesDaily(
  hist: WaterTempHistory,
  today: { y: number; m: number; d: number } = zurichToday(),
): { value: number; date: string } | null {
  const years = pickComparisonYears(hist.years)
  if (!years) return null
  const candidates: { y: number; m: number; d: number; v: number }[] = []
  for (const y of [years.previous, years.current]) {
    for (const p of hist.years[String(y)] ?? []) {
      if (!Number.isFinite(p.v)) continue
      if (y > today.y || (y === today.y && (p.m > today.m || (p.m === today.m && p.d > today.d)))) continue
      candidates.push({ y, m: p.m, d: p.d, v: p.v })
    }
  }
  if (!candidates.length) return null
  candidates.sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d)
  const last = candidates[candidates.length - 1]
  const pad = (n: number) => String(n).padStart(2, '0')
  return { value: last.v, date: last.y + '-' + pad(last.m) + '-' + pad(last.d) }
}

let snapshotPromise: Promise<WaterTempHistory | null> | null = null

async function loadSnapshot(): Promise<WaterTempHistory | null> {
  if (!snapshotPromise) {
    snapshotPromise = loadWaterTempHistory()
      .then((r) => r.data)
      .catch(() => {
        snapshotPromise = null
        return null
      })
  }
  return snapshotPromise
}

/** Gemeinsame Wassertemperatur: Live-Proxy (falls gueltig), sonst juengster Alplakes-Tageswert, sonst null. */
export async function getWaterTemp(): Promise<WaterTempReading | null> {
  const [live, snap] = await Promise.all([fetchWaterTempViaProxy(), loadSnapshot()])
  if (live != null) return { value: live, source: 'alplakes-live' }
  const latest = snap ? latestAlplakesDaily(snap) : null
  return latest ? { value: latest.value, source: 'alplakes', date: latest.date } : null
}
