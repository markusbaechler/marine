// Distanzmessung auf der Karte (See-Karte Lago Maggiore und Meer-Karte): reine Rechenfunktionen
import { bearingDeg, haversineM } from './geo'

export interface MeasurePoint {
  lat: number
  lon: number
}

export interface MeasureLeg {
  from: number
  to: number
  distanceM: number
  bearingDeg: number
  mid: MeasurePoint
}

export interface MeasureResult {
  legs: MeasureLeg[]
  totalM: number
  totalKm: number
  totalNm: number
  /** Peilung der letzten Teilstrecke (rechtweisend) */
  lastBearingDeg: number | null
}

export const M_PER_NM = 1852

/** Mittelpunkt einer Teilstrecke (arithmetisch, fuer kurze Distanzen ausreichend) */
export function legMidpoint(a: MeasurePoint, b: MeasurePoint): MeasurePoint {
  let dLon = b.lon - a.lon
  if (dLon > 180) dLon -= 360
  if (dLon < -180) dLon += 360
  let lon = a.lon + dLon / 2
  if (lon > 180) lon -= 360
  if (lon < -180) lon += 360
  return { lat: (a.lat + b.lat) / 2, lon }
}

export function measurePath(pts: MeasurePoint[]): MeasureResult {
  const legs: MeasureLeg[] = []
  let totalM = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const distanceM = haversineM(a.lat, a.lon, b.lat, b.lon)
    totalM += distanceM
    legs.push({ from: i - 1, to: i, distanceM, bearingDeg: bearingDeg(a.lat, a.lon, b.lat, b.lon), mid: legMidpoint(a, b) })
  }
  return {
    legs,
    totalM,
    totalKm: totalM / 1000,
    totalNm: totalM / M_PER_NM,
    lastBearingDeg: legs.length ? legs[legs.length - 1].bearingDeg : null,
  }
}

/** Messpunkt verschieben (Index) */
export function moveMeasurePoint(pts: MeasurePoint[], index: number, lat: number, lon: number): MeasurePoint[] {
  if (index < 0 || index >= pts.length) return pts
  return pts.map((p, i) => (i === index ? { lat, lon } : p))
}

/** Letzten Messpunkt entfernen */
export function undoMeasurePoint(pts: MeasurePoint[]): MeasurePoint[] {
  return pts.slice(0, -1)
}

function deNum(v: number, digits: number, lang: 'de' | 'en'): string {
  const s = v.toFixed(digits)
  return lang === 'de' ? s.replace('.', ',') : s
}

/** Teilstrecken-Beschriftung, z. B. "1,24 km" (See) oder "0.67 nm" (Meer) */
export function formatLegLabel(distanceM: number, metric: boolean, lang: 'de' | 'en' = 'de'): string {
  if (metric) {
    if (distanceM < 1000) return `${Math.round(distanceM)} m`
    return `${deNum(distanceM / 1000, 2, lang)} km`
  }
  const nm = distanceM / M_PER_NM
  if (nm < 0.1) return `${Math.round(distanceM)} m`
  return `${deNum(nm, 2, lang)} nm`
}

/** Gesamt: "1,24 km · 0,67 nm" */
export function formatMeasureTotal(totalM: number, lang: 'de' | 'en' = 'de'): string {
  return `${deNum(totalM / 1000, 2, lang)} km · ${deNum(totalM / M_PER_NM, 2, lang)} nm`
}

export function formatBearingLabel(deg: number | null): string {
  if (deg == null || !Number.isFinite(deg)) return '---°'
  return `${String(Math.round(deg) % 360).padStart(3, '0')}°`
}
