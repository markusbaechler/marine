// Kurs-Hilfen fuer die Navigation: Steuerabweichung und Vorausprojektion.

const R_NM = 3440.065 // Erdradius in Seemeilen
const toRad = (d: number) => (d * Math.PI) / 180
const toDeg = (r: number) => (r * 180) / Math.PI

export function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/**
 * Kuerzeste vorzeichenbehaftete Abweichung vom aktuellen Kurs (COG) zum Zielkurs (BRG).
 * Ergebnis -180..+180: positiv = nach Steuerbord (rechts) drehen, negativ = nach Backbord (links).
 */
export function courseDeviationDeg(cog: number, brg: number): number {
  const d = ((brg - cog + 540) % 360) - 180
  // -180 und +180 gleich behandeln
  return d === -180 ? 180 : d
}

export type SteeringSide = 'on' | 'stb' | 'bb'

export function steeringSide(delta: number, toleranceDeg = 3): SteeringSide {
  if (Math.abs(delta) <= toleranceDeg) return 'on'
  return delta > 0 ? 'stb' : 'bb'
}

/** Zielpunkt ab (lat, lon) auf Kurs `bearingDeg` in Distanz `distanceNm` (Grosskreis). */
export function destinationPoint(lat: number, lon: number, bearingDeg: number, distanceNm: number): { lat: number; lon: number } {
  const d = distanceNm / R_NM
  const brg = toRad(bearingDeg)
  const p1 = toRad(lat)
  const l1 = toRad(lon)
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(brg))
  const l2 = l1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2))
  return { lat: toDeg(p2), lon: ((toDeg(l2) + 540) % 360) - 180 }
}

/** Laenge des COG-Vorausvektors in Seemeilen: ca. 6 Minuten Fahrt, begrenzt auf 0.3..1.5 nm. */
export function cogVectorLengthNm(speedKn: number | null | undefined): number {
  const s = speedKn != null && Number.isFinite(speedKn) ? speedKn : 0
  return Math.max(0.3, Math.min(1.5, s * 0.1 || 0.5))
}

/** Laenge des COG-Vorausvektors in nm so skaliert, dass er auf jeder Zoomstufe klar sichtbar (~85 px) ist */
export function cogVectorLengthForZoomNm(zoom: number, lat: number, speedKn?: number | null): number {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180))
  const mPerPx = (156543.03392 * cosLat) / Math.pow(2, Math.max(2, Math.min(20, zoom)))
  const targetPx = speedKn != null && Number.isFinite(speedKn) && speedKn > 10 ? 105 : 88
  const nm = (targetPx * mPerPx) / 1852
  return Math.max(0.12, Math.min(35, nm))
}
