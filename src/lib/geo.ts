// Geodätische & nautische Berechnungen für Meer und Lago Maggiore

export const MS_TO_KMH = 3.6
export const MS_TO_KN = 1.94384
export const KM_TO_NM = 0.539957
export const M_PER_NM = 1852
const R_EARTH_M = 6371000
const toRad = (deg: number) => (deg * Math.PI) / 180
const toDeg = (rad: number) => (rad * 180) / Math.PI

export interface LatLon {
  lat: number
  lon: number
}

export type Revier = 'sea' | 'lago' | 'dive'
export type CoordFmt = 'dm' | 'dd'

/** Lago Maggiore Bounding Box für automatische Revier-Erkennung */
export const LAGO_BOUNDS = {
  south: 45.70,
  north: 46.22,
  west: 8.45,
  east: 8.95,
} as const

export function isInLagoMaggiore(lat: number, lon: number): boolean {
  return (
    lat >= LAGO_BOUNDS.south &&
    lat <= LAGO_BOUNDS.north &&
    lon >= LAGO_BOUNDS.west &&
    lon <= LAGO_BOUNDS.east
  )
}

/** Distanz in Metern (Haversine) */
export function haversineM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = toRad(bLat - aLat)
  const dLon = toRad(bLon - aLon)
  const s1 = Math.sin(dLat / 2)
  const s2 = Math.sin(dLon / 2)
  const h = s1 * s1 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * s2 * s2
  return 2 * R_EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Distanz in Seemeilen */
export function distNm(a: LatLon, b: LatLon): number {
  return haversineM(a.lat, a.lon, b.lat, b.lon) / M_PER_NM
}

/** Rechtweisender Kurs (0–360°) von A nach B */
export function bearingDeg(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const f1 = toRad(aLat)
  const f2 = toRad(bLat)
  const dl = toRad(bLon - aLon)
  const y = Math.sin(dl) * Math.cos(f2)
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

/** Gegenkurs (0–360°) */
export function reciprocalDeg(deg: number): number {
  return (deg + 180) % 360
}

const CARDINALS_8 = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'] as const
export const cardinal8 = (deg: number) => CARDINALS_8[Math.round(((deg % 360) + 360) % 360 / 45) % 8]

const CARDINALS_16_DE = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
const CARDINALS_16_EN = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
export function cardinal16(deg: number, lang: 'de' | 'en' = 'de'): string {
  const list = lang === 'de' ? CARDINALS_16_DE : CARDINALS_16_EN
  return list[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16] ?? 'N'
}

/**
 * Cross-Track Error (XTE) in Seemeilen relativ zum Leg start -> end.
 * Positiv = rechts (Steuerbord) von der Kurslinie → nach Backbord steuern.
 * Negativ = links (Backbord) von der Kurslinie → nach Steuerbord steuern.
 */
export function crossTrackErrorNm(pos: LatLon, legStart: LatLon, legEnd: LatLon): number {
  const d13 = haversineM(legStart.lat, legStart.lon, pos.lat, pos.lon) / R_EARTH_M
  const t13 = toRad(bearingDeg(legStart.lat, legStart.lon, pos.lat, pos.lon))
  const t12 = toRad(bearingDeg(legStart.lat, legStart.lon, legEnd.lat, legEnd.lon))
  const xteRad = Math.asin(Math.max(-1, Math.min(1, Math.sin(d13) * Math.sin(t13 - t12))))
  return (xteRad * R_EARTH_M) / M_PER_NM
}

/** Koordinaten formatieren (Grad Minuten oder Dezimalgrad) */
export function formatLatLon(lat: number, lon: number, fmt: CoordFmt = 'dm'): string {
  const f = (v: number, pos: string, neg: string) => {
    const hem = v >= 0 ? pos : neg
    const abs = Math.abs(v)
    if (fmt === 'dd') return `${abs.toFixed(5)}° ${hem}`
    const deg = Math.floor(abs)
    const min = ((abs - deg) * 60).toFixed(2).padStart(5, '0')
    return `${deg}°${min}′ ${hem}`
  }
  return `${f(lat, 'N', 'S')}  ${f(lon, 'E', 'W')}`
}

/** Koordinaten-String parsen (z.B. "46.152, 8.768" oder "54°22.1' N 10°09.0' E") */
export function parseCoords(input: string): LatLon | null {
  const clean = input.trim().toUpperCase().replace(/[′’]/g, "'").replace(/[″“”]/g, '"')
  const dec = clean.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/)
  if (dec) { const lat = Number(dec[1]); const lon = Number(dec[2]); if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) return { lat, lon } }
  const dms = clean.match(/(\d{1,2})\s*[°\s]\s*(\d{1,2}(?:\.\d+)?)\s*'?\s*([NS])\s*[,;\s]*(\d{1,3})\s*[°\s]\s*(\d{1,2}(?:\.\d+)?)\s*'?\s*([EW])/)
  if (dms) { const lat = (Number(dms[1]) + Number(dms[2]) / 60) * (dms[3] === 'S' ? -1 : 1); const lon = (Number(dms[4]) + Number(dms[5]) / 60) * (dms[6] === 'W' ? -1 : 1); if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) return { lat, lon } }
  return null
}

/** Relative Windanströmung (Kurs zum Wind + Seite) */
export function relativeWind(courseDeg: number, windFromDeg: number): {
  angleDeg: number
  side: 'port' | 'stbd' | 'head' | 'stern'
  pointKey: 'rel0' | 'rel1' | 'rel2' | 'rel3' | 'rel4'
} {
  const diff = ((windFromDeg - courseDeg + 540) % 360) - 180 // -180..+180 (+ = Steuerbord)
  const abs = Math.abs(diff)
  const side = abs < 15 ? 'head' : abs > 165 ? 'stern' : diff > 0 ? 'stbd' : 'port'
  let pointKey: 'rel0' | 'rel1' | 'rel2' | 'rel3' | 'rel4' = 'rel2'
  if (abs < 35) pointKey = 'rel0'
  else if (abs < 70) pointKey = 'rel1'
  else if (abs < 115) pointKey = 'rel2'
  else if (abs < 155) pointKey = 'rel3'
  else pointKey = 'rel4'
  return { angleDeg: Math.round(abs), side, pointKey }
}

/** Distanz je nach Revier formatieren */
export function formatDistance(meters: number, revier: Revier): string {
  if (revier === 'lago') {
    const km = meters / 1000
    return km < 1 ? `${Math.round(meters)} m` : `${km.toFixed(2)} km (${(km * KM_TO_NM).toFixed(2)} sm)`
  }
  const nm = meters / M_PER_NM
  return nm < 0.2 ? `${Math.round(meters)} m` : `${nm.toFixed(2)} sm`
}

/** Geschwindigkeit je nach Revier formatieren */
export function formatSpeed(kn: number, revier: Revier): string {
  if (revier === 'lago') {
    return `${(kn * 1.852).toFixed(1)} km/h (${kn.toFixed(1)} kn)`
  }
  return `${kn.toFixed(1)} kn`
}

/**
 * Abstand (km) eines Punkts zur Lago-Maggiore-Bounding-Box (0 = innerhalb).
 * Verhindert, dass ein weit entfernter GPS-Fix die Lago-Karte «entführt».
 */
export function distanceToLagoKm(lat: number, lon: number): number {
  const cLat = Math.min(Math.max(lat, LAGO_BOUNDS.south), LAGO_BOUNDS.north)
  const cLon = Math.min(Math.max(lon, LAGO_BOUNDS.west), LAGO_BOUNDS.east)
  return haversineM(lat, lon, cLat, cLon) / 1000
}

export const LAGO_NEAR_KM = 30

/** true, wenn die Position auf oder nahe (< 30 km) dem Lago Maggiore liegt */
export function isNearLagoMaggiore(lat: number, lon: number, maxKm = LAGO_NEAR_KM): boolean {
  return distanceToLagoKm(lat, lon) <= maxKm
}
