// v59 · Kurztexte der vier Grafikkacheln. «→ X» bedeutet überall: bewegt sich nach X.
import type { MvHourlyPoint } from './conditions'
import { compassShort, legendChipText } from './currentFlow'
import { tideEvents, type TideEvent } from './siteCurrent'

type L = 'de' | 'en'

export function finite(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Meteorologische Herkunftsrichtung (Wind, Wellen) in die Richtung, in die es geht. */
export function towardsFromOrigin(fromDeg: number | null | undefined): number | null {
  if (!finite(fromDeg)) return null
  return (((fromDeg + 180) % 360) + 360) % 360
}

export function towardsLabel(toDeg: number | null | undefined, lang: L): string | null {
  const c = compassShort(finite(toDeg) ? toDeg : null, lang)
  return c ? '→ ' + c : null
}

export function windGraphic(p: Pick<MvHourlyPoint, 'windEcmwfKn' | 'windDirEcmwfDeg' | 'windGfsKn' | 'windDirGfsDeg'> | null, lang: L) {
  const ecmwf = finite(p?.windEcmwfKn)
  const raw = ecmwf ? p!.windEcmwfKn : p?.windGfsKn
  const kn = finite(raw) ? raw : null
  const from = ecmwf ? p!.windDirEcmwfDeg : p?.windDirGfsDeg
  const toDeg = kn !== null && kn > 0 ? towardsFromOrigin(from) : null
  return {
    kn,
    toDeg,
    speed: kn === null ? '–' : kn.toFixed(0) + ' kn',
    direction: kn === 0 ? (lang === 'de' ? 'windstill' : 'calm') : towardsLabel(toDeg, lang),
  }
}

export function waveGraphic(p: Pick<MvHourlyPoint, 'waveHeightM' | 'wavePeriodS' | 'waveDirDeg'> | null, lang: L) {
  const height = finite(p?.waveHeightM) ? p!.waveHeightM : null
  const period = height !== null && finite(p?.wavePeriodS) && p!.wavePeriodS! > 0 ? p!.wavePeriodS! : null
  const toDeg = height !== null && height > 0 ? towardsFromOrigin(p?.waveDirDeg) : null
  return {
    height,
    period,
    toDeg,
    text: height === null ? '–' : height.toFixed(1) + ' m' + (period !== null ? ' · ' + Math.max(1, Math.round(period)) + ' s' : ''),
    direction: towardsLabel(toDeg, lang),
  }
}

export function currentGraphic(p: Pick<MvHourlyPoint, 'currentKn' | 'currentDirToDeg'> | null, lang: L) {
  const kn = finite(p?.currentKn) ? p!.currentKn : null
  const dir = finite(p?.currentDirToDeg) ? p!.currentDirToDeg : null
  const toDeg = kn !== null && kn > 0 && dir !== null ? ((dir % 360) + 360) % 360 : null
  return {
    kn,
    toDeg,
    speed: kn === null ? '–' : kn.toFixed(1) + ' kn',
    direction: kn === 0 ? (lang === 'de' ? 'kein Zug' : 'no set') : towardsLabel(toDeg, lang),
    full: legendChipText(kn, dir, lang),
  }
}

/** Uhrzeit Malediven (UTC+5), kompakt wie im Gezeitenbeispiel «22:40». */
export function tileTime(utcMs: number): string {
  const d = new Date(utcMs + 5 * 3600_000)
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0')
}

export function tideGraphic(points: MvHourlyPoint[], utcMs: number | null, lang: L): {
  trend: 'rising' | 'falling' | 'slack' | null
  trendLabel: string
  next: TideEvent | null
  nextLabel: string | null
} {
  const de = lang === 'de'
  const i = utcMs === null ? -1 : points.findIndex((p) => p.utcMs === utcMs)
  const cur = i >= 0 ? points[i].seaLevelMslM : null
  if (i < 0 || !finite(cur)) return { trend: null, trendLabel: '–', next: null, nextLabel: null }
  const next = tideEvents(points).find((e) => e.utcMs > points[i].utcMs) ?? null
  let trend: 'rising' | 'falling' | 'slack' = 'slack'
  if (next) {
    if (next.heightM > cur + 0.005) trend = 'rising'
    else if (next.heightM < cur - 0.005) trend = 'falling'
  }
  if (trend === 'slack') {
    const after = points[i + 1]?.seaLevelMslM
    const before = points[i - 1]?.seaLevelMslM
    if (finite(after) && Math.abs(after - cur) > 0.005) trend = after > cur ? 'rising' : 'falling'
    else if (!finite(after) && finite(before) && Math.abs(cur - before) > 0.005) trend = cur > before ? 'rising' : 'falling'
  }
  const trendLabel =
    trend === 'rising' ? (de ? 'steigend' : 'rising') : trend === 'falling' ? (de ? 'fallend' : 'falling') : de ? 'gleich' : 'steady'
  const nextLabel = next ? (next.kind === 'high' ? (de ? 'HW' : 'HW') : de ? 'NW' : 'LW') + ' ' + tileTime(next.utcMs) : null
  return { trend, trendLabel, next, nextLabel }
}
