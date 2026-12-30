// v49 · Strömung am Tauchplatz (Detailansicht, Tab «Tauchplatz»)
// Quelle: Open-Meteo Marine (Météo-France SMOC, ~8 km Raster), über fetchMvConditions (gleicher Cache wie «Bedingungen»).
// Gezeiten aus dem modellierten Meeresspiegel (sea_level_height_msl). Nullwerte bleiben null.

import { degToCompass, formatMaldivesDateTime, type MvConditionsBundle, type MvHourlyPoint } from './conditions'

export interface TideEvent {
  kind: 'high' | 'low'
  utcMs: number
  heightM: number
}

export type TidePhase = 'rising' | 'falling' | 'slack'

const HOUR = 3600_000

/** Index des Punktes, der die aktuelle Stunde abdeckt (letzter Punkt <= jetzt); sonst der nächstgelegene. */
export function currentHourIndex(points: MvHourlyPoint[], nowMs = Date.now()): number {
  if (!points.length) return -1
  let idx = -1
  for (let i = 0; i < points.length; i++) {
    if (points[i].utcMs <= nowMs) idx = i
    else break
  }
  if (idx >= 0 && nowMs - points[idx].utcMs < HOUR) return idx
  if (idx < 0) return 0
  return idx
}

/** Punkte ab der aktuellen Stunde für die nächsten `hours` Stunden. */
export function forecastWindow(points: MvHourlyPoint[], nowMs = Date.now(), hours = 24): MvHourlyPoint[] {
  const start = currentHourIndex(points, nowMs)
  if (start < 0) return []
  return points.slice(start, start + hours + 1)
}

/** Hoch- und Niedrigwasser aus lokalen Extremwerten des modellierten Meeresspiegels (stündlich, daher ±1 h). */
export function tideEvents(points: MvHourlyPoint[]): TideEvent[] {
  const out: TideEvent[] = []
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1].seaLevelMslM
    const cur = points[i].seaLevelMslM
    const next = points[i + 1].seaLevelMslM
    if (prev === null || cur === null || next === null) continue
    const isHigh = cur >= prev && cur > next
    const isLow = cur <= prev && cur < next
    if (!isHigh && !isLow) continue
    const kind: TideEvent['kind'] = isHigh ? 'high' : 'low'
    const last = out[out.length - 1]
    if (last && last.kind === kind && points[i].utcMs - last.utcMs < 4 * HOUR) {
      if ((isHigh && cur > last.heightM) || (!isHigh && cur < last.heightM)) {
        out[out.length - 1] = { kind, utcMs: points[i].utcMs, heightM: cur }
      }
      continue
    }
    out.push({ kind, utcMs: points[i].utcMs, heightM: cur })
  }
  return out
}

export function tidePhaseAt(points: MvHourlyPoint[], idx: number): TidePhase | null {
  if (idx < 0 || idx >= points.length) return null
  const cur = points[idx].seaLevelMslM
  if (cur === null) return null
  const next = points[idx + 1]?.seaLevelMslM ?? null
  const prev = points[idx - 1]?.seaLevelMslM ?? null
  if (next !== null && Math.abs(next - cur) >= 0.015) return next > cur ? 'rising' : 'falling'
  if (next === null && prev !== null && Math.abs(cur - prev) >= 0.015) return cur > prev ? 'rising' : 'falling'
  if (next === null && prev === null) return null
  return 'slack'
}

export interface SiteCurrentSummary {
  nowIndex: number
  now: MvHourlyPoint | null
  window: MvHourlyPoint[]
  maxKn: number | null
  tides: TideEvent[]
  nextHigh: TideEvent | null
  nextLow: TideEvent | null
  phase: TidePhase | null
  hasCurrent: boolean
  hasSeaLevel: boolean
}

export function summarizeSiteCurrent(bundle: MvConditionsBundle | null, nowMs = Date.now()): SiteCurrentSummary | null {
  if (!bundle || !bundle.points.length) return null
  const points = bundle.points
  const nowIndex = currentHourIndex(points, nowMs)
  const now = nowIndex >= 0 ? points[nowIndex] : null
  const window = forecastWindow(points, nowMs, 24)
  const speeds = window.map((p) => p.currentKn).filter((v): v is number => v !== null)
  const tides = tideEvents(points)
  const refMs = now?.utcMs ?? nowMs
  return {
    nowIndex,
    now,
    window,
    maxKn: speeds.length ? Math.max(...speeds) : null,
    tides,
    nextHigh: tides.find((t) => t.kind === 'high' && t.utcMs >= refMs) ?? null,
    nextLow: tides.find((t) => t.kind === 'low' && t.utcMs >= refMs) ?? null,
    phase: tidePhaseAt(points, nowIndex),
    hasCurrent: points.some((p) => p.currentKn !== null),
    hasSeaLevel: points.some((p) => p.seaLevelMslM !== null),
  }
}

/** «setzt nach Nordosten» / «sets toward Northeast» */
export function setsTowardLabel(dirToDeg: number | null, lang: 'de' | 'en'): string | null {
  const c = degToCompass(dirToDeg, lang)
  if (!c || dirToDeg === null) return null
  return lang === 'de' ? `setzt nach ${c} (${Math.round(dirToDeg)}°)` : `sets toward ${c} (${Math.round(dirToDeg)}°)`
}

export function tidePhaseLabel(phase: TidePhase | null, lang: 'de' | 'en'): string | null {
  if (!phase) return null
  const de = lang === 'de'
  if (phase === 'rising') return de ? 'Wasser steigt (auflaufend)' : 'Water rising (flood)'
  if (phase === 'falling') return de ? 'Wasser fällt (ablaufend)' : 'Water falling (ebb)'
  return de ? 'Wasserstand nahe Stillstand' : 'Water level near stand'
}

/** Faustregel für Kanäle (Kandu): auflaufendes Wasser = meist einlaufende Strömung. Nur aus der Gezeitenphase abgeleitet. */
export function channelRuleOfThumb(phase: TidePhase | null, lang: 'de' | 'en'): string | null {
  if (!phase || phase === 'slack') return null
  const de = lang === 'de'
  if (phase === 'rising')
    return de
      ? 'Faustregel Kanal: Bei steigendem Wasser läuft die Strömung meist ins Atoll ein (einlaufend).'
      : 'Channel rule of thumb: with rising water the current usually flows into the atoll (incoming).'
  return de
    ? 'Faustregel Kanal: Bei fallendem Wasser läuft die Strömung meist aus dem Atoll aus (auslaufend).'
    : 'Channel rule of thumb: with falling water the current usually flows out of the atoll (outgoing).'
}

export function shortTime(utcMs: number, lang: 'de' | 'en'): string {
  return formatMaldivesDateTime(utcMs, lang).timeLabel
}

export function dayPrefix(utcMs: number, refMs: number, lang: 'de' | 'en'): string {
  const a = formatMaldivesDateTime(utcMs, lang).dateLabel
  const b = formatMaldivesDateTime(refMs, lang).dateLabel
  if (a === b) return ''
  return lang === 'de' ? 'morgen ' : 'tomorrow '
}
