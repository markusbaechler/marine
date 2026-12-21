// Reine Hilfsfunktionen fuer das Live-Bearbeiten einer Route auf der Karte.
import { bearingDeg, distNm } from './geo'
import type { Waypoint } from './gpx'

let seq = 0
export function newWaypointId(): string {
  seq += 1
  return `wp-${Date.now()}-${seq}-${Math.floor(Math.random() * 1e6)}`
}

function renumberDefaultNames(list: Waypoint[]): Waypoint[] {
  // Standardnamen «WP n» an die neue Reihenfolge anpassen, eigene Namen behalten
  return list.map((w, i) => (/^WP \d+$/.test(w.name) ? { ...w, name: `WP ${i + 1}` } : w))
}

/** Wegpunkt am Ende anhaengen. */
export function appendWaypoint(wps: Waypoint[], lat: number, lon: number, name?: string): Waypoint[] {
  return [...wps, { id: newWaypointId(), name: name ?? `WP ${wps.length + 1}`, lat, lon }]
}

/** Wegpunkt an Position `index` einfuegen (0 = vor WP 1, length = ans Ende). */
export function insertWaypointAt(wps: Waypoint[], index: number, lat: number, lon: number, name?: string): Waypoint[] {
  const i = Math.max(0, Math.min(wps.length, index))
  const next = [...wps.slice(0, i), { id: newWaypointId(), name: name ?? `WP ${i + 1}`, lat, lon }, ...wps.slice(i)]
  return renumberDefaultNames(next)
}

/** Wegpunkt mit `id` verschieben. */
export function moveWaypoint(wps: Waypoint[], id: string, lat: number, lon: number): Waypoint[] {
  return wps.map((w) => (w.id === id ? { ...w, lat, lon } : w))
}

/** Wegpunkt an Position `index` entfernen. */
export function removeWaypoint(wps: Waypoint[], index: number): Waypoint[] {
  if (index < 0 || index >= wps.length) return wps
  return renumberDefaultNames([...wps.slice(0, index), ...wps.slice(index + 1)])
}

export function renameWaypoint(wps: Waypoint[], index: number, name: string): Waypoint[] {
  const clean = name.trim()
  if (!clean || index < 0 || index >= wps.length) return wps
  return wps.map((w, i) => (i === index ? { ...w, name: clean } : w))
}

export function reverseWaypoints(wps: Waypoint[]): Waypoint[] {
  return renumberDefaultNames([...wps].reverse())
}

/** Aktiver Ziel-Index nach dem Einfuegen an `index` (vor dem bisherigen Ziel eingefuegt -> Ziel rueckt nach). */
export function activeIndexAfterInsert(active: number, index: number): number {
  return index <= active ? active + 1 : active
}

/** Aktiver Ziel-Index nach dem Loeschen an `index`, begrenzt auf die neue Laenge. */
export function activeIndexAfterRemove(active: number, index: number, newLength: number): number {
  let a = active
  if (index < active) a = active - 1
  return Math.max(0, Math.min(a, newLength - 1))
}

export function activeIndexAfterReverse(active: number, length: number): number {
  if (length === 0) return 0
  return Math.max(0, Math.min(length - 1, length - 1 - active))
}

/** Gesamtdistanz der Route in Seemeilen. */
export function routeDistanceNm(wps: { lat: number; lon: number }[]): number {
  let d = 0
  for (let i = 1; i < wps.length; i++) d += distNm(wps[i - 1], wps[i])
  return d
}

/** Mittelpunkt eines Schenkels (fuer «+»-Einfuegegriffe und Schenkel-Beschriftung). */
export function legMidpoint(a: { lat: number; lon: number }, b: { lat: number; lon: number }): { lat: number; lon: number } {
  // lineare Mittelung reicht fuer kurze Schenkel; Laengengrad ueber Datumsgrenze beruecksichtigen
  let dLon = b.lon - a.lon
  if (dLon > 180) dLon -= 360
  if (dLon < -180) dLon += 360
  let lon = a.lon + dLon / 2
  if (lon > 180) lon -= 360
  if (lon < -180) lon += 360
  return { lat: (a.lat + b.lat) / 2, lon }
}

export function legInfo(a: { lat: number; lon: number }, b: { lat: number; lon: number }): { distanceNm: number; bearingDeg: number } {
  return { distanceNm: distNm(a, b), bearingDeg: bearingDeg(a.lat, a.lon, b.lat, b.lon) }
}
