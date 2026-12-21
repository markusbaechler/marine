// GPS-Bewegung: SOG/COG aus Gerätewerten oder – falls das Handy speed/heading
// als null liefert – geglättet aus aufeinanderfolgenden GPS-Fixes (Haversine / Δt).

import { MS_TO_KMH, MS_TO_KN, bearingDeg, haversineM } from './geo'

export interface MotionSample {
  lat: number
  lon: number
  /** epoch ms */
  ts: number
  /** Genauigkeit in m */
  accuracy: number
  /** Gerätegeschwindigkeit in m/s (null = unbekannt) */
  speedMs: number | null
  /** Gerätekurs in Grad (null = unbekannt) */
  heading: number | null
}

export interface MotionState {
  /** Referenzpunkt für die Distanz-/Zeitmessung */
  anchor: { lat: number; lon: number; ts: number } | null
  speedKn: number | null
  speedKmh: number | null
  cog: number | null
  /** true, sobald mindestens ein brauchbarer Geschwindigkeitswert vorliegt */
  hasSpeed: boolean
}

export const INITIAL_MOTION: MotionState = {
  anchor: null,
  speedKn: null,
  speedKmh: null,
  cog: null,
  hasSpeed: false,
}

/** Unterhalb dieser Geschwindigkeit gilt das Boot als «steht» (Kurs wird eingefroren). */
export const STATIONARY_KN = 0.4
/** Minimale Distanz, die als echte Bewegung zählt (GPS-Jitter). */
export const MIN_MOVE_M = 3
/** Nach so vielen Sekunden ohne nennenswerte Bewegung → Stillstand. */
const STATIONARY_AFTER_S = 8
const MAX_GAP_S = 60
const SPEED_ALPHA = 0.5
const COG_ALPHA = 0.5

export function isValidSpeed(speed: number | null | undefined): speed is number {
  return speed != null && Number.isFinite(speed) && speed >= 0
}

export function isValidHeading(heading: number | null | undefined): heading is number {
  return heading != null && Number.isFinite(heading) && heading >= 0 && heading <= 360
}

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/** Kreisförmige Glättung zweier Kurse. */
export function blendHeading(prev: number | null, next: number, alpha = COG_ALPHA): number {
  if (prev == null) return norm360(next)
  const a = (prev * Math.PI) / 180
  const b = (next * Math.PI) / 180
  const x = (1 - alpha) * Math.cos(a) + alpha * Math.cos(b)
  const y = (1 - alpha) * Math.sin(a) + alpha * Math.sin(b)
  return norm360((Math.atan2(y, x) * 180) / Math.PI)
}

function withSpeed(state: MotionState, kn: number): MotionState {
  return { ...state, speedKn: kn, speedKmh: (kn / MS_TO_KN) * MS_TO_KMH, hasSpeed: true }
}

/**
 * Neuen GPS-Fix einarbeiten.
 * - Geräte-Speed/Heading haben Vorrang, wenn gültig.
 * - Sonst: Distanz zum Ankerpunkt / Zeitdifferenz, geglättet.
 * - Kleine Sprünge (< 3 m, bei schlechter Genauigkeit auch < ~halbe Genauigkeit)
 *   gelten als Jitter und verschieben den Anker nicht.
 */
export function updateMotion(prev: MotionState, s: MotionSample): MotionState {
  const deviceKn = isValidSpeed(s.speedMs) ? s.speedMs * MS_TO_KN : null
  const deviceCog = isValidHeading(s.heading) ? norm360(s.heading) : null

  if (!prev.anchor) {
    let next: MotionState = { ...prev, anchor: { lat: s.lat, lon: s.lon, ts: s.ts } }
    if (deviceKn != null) next = withSpeed(next, deviceKn < STATIONARY_KN ? 0 : deviceKn)
    if (deviceCog != null && (deviceKn == null || deviceKn >= STATIONARY_KN)) next = { ...next, cog: deviceCog }
    return next
  }

  const dt = (s.ts - prev.anchor.ts) / 1000
  if (dt <= 0) return prev
  if (dt > MAX_GAP_S) {
    // Lange Pause (z. B. App im Hintergrund): neu ankern, Werte behalten
    return { ...prev, anchor: { lat: s.lat, lon: s.lon, ts: s.ts } }
  }

  const dist = haversineM(prev.anchor.lat, prev.anchor.lon, s.lat, s.lon)
  const poorAccuracy = s.accuracy > 15
  const jitterLimit = poorAccuracy ? Math.max(MIN_MOVE_M, s.accuracy * 0.5) : MIN_MOVE_M
  const moved = dist >= jitterLimit

  let next: MotionState = { ...prev }

  if (deviceKn != null) {
    const kn = deviceKn < STATIONARY_KN ? 0 : deviceKn
    const smoothed = prev.hasSpeed && prev.speedKn != null ? prev.speedKn * (1 - SPEED_ALPHA) + kn * SPEED_ALPHA : kn
    next = withSpeed(next, smoothed < STATIONARY_KN && kn === 0 ? 0 : smoothed)
    if (moved) next.anchor = { lat: s.lat, lon: s.lon, ts: s.ts }
    else if (dt >= STATIONARY_AFTER_S) next.anchor = { lat: s.lat, lon: s.lon, ts: s.ts }
  } else if (moved) {
    const kn = (dist / dt) * MS_TO_KN
    if (kn < STATIONARY_KN && poorAccuracy) {
      next = withSpeed(next, 0)
    } else {
      const smoothed = prev.hasSpeed && prev.speedKn != null ? prev.speedKn * (1 - SPEED_ALPHA) + kn * SPEED_ALPHA : kn
      next = withSpeed(next, smoothed)
    }
    // Kurs aus Bewegung, falls Gerät keinen Kurs liefert
    if (deviceCog == null && kn >= STATIONARY_KN) {
      const brg = bearingDeg(prev.anchor.lat, prev.anchor.lon, s.lat, s.lon)
      next.cog = blendHeading(prev.cog, brg)
    }
    next.anchor = { lat: s.lat, lon: s.lon, ts: s.ts }
  } else if (dt >= STATIONARY_AFTER_S) {
    // Lange keine nennenswerte Bewegung → Stillstand
    next = withSpeed(next, 0)
    next.anchor = { lat: s.lat, lon: s.lon, ts: s.ts }
  }

  const moving = (next.speedKn ?? 0) >= STATIONARY_KN
  if (deviceCog != null && (moving || next.cog == null)) {
    next.cog = moved || prev.cog == null ? blendHeading(prev.cog, deviceCog) : deviceCog
  }

  return next
}
