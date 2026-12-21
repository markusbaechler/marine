// Navigationsschenkel von der aktuellen Position zum naechsten Wegpunkt.

import { bearingDeg, distNm, type LatLon } from './geo'
import type { Waypoint } from './gpx'

export interface NavLeg {
  target: Waypoint
  /** Distanz in Seemeilen */
  distanceNm: number
  /** Rechtweisende Peilung in Grad (0-360) */
  bearingDeg: number
}

/** Distanz und Peilung von der Position zum Wegpunkt mit Index `index` (Standard: WP 1). */
export function legToWaypoint(from: LatLon | null, waypoints: Waypoint[], index = 0): NavLeg | null {
  const target = waypoints[index]
  if (!from || !target) return null
  return {
    target,
    distanceNm: distNm(from, { lat: target.lat, lon: target.lon }),
    bearingDeg: bearingDeg(from.lat, from.lon, target.lat, target.lon),
  }
}

/** Linie von der Position zum Wegpunkt (GeoJSON-Koordinaten [lon, lat]). */
export function approachLineCoords(from: LatLon | null, waypoints: Waypoint[], index = 0): [number, number][] | null {
  const target = waypoints[index]
  if (!from || !target) return null
  return [
    [from.lon, from.lat],
    [target.lon, target.lat],
  ]
}

export function formatLegDistance(nm: number, metric: boolean): string {
  if (metric) return `${(nm * 1.852).toFixed(nm * 1.852 < 10 ? 2 : 1)} km`
  if (nm < 10) return `${nm.toFixed(2)} nm`
  return `${nm.toFixed(1)} nm`
}

export function formatBearing(deg: number): string {
  return `${String(Math.round(((deg % 360) + 360) % 360) % 360).padStart(3, '0')}°`
}
