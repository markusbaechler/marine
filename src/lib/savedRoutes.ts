// Routen-Bibliothek: mehrere gespeicherte Toerns in localStorage
import { distNm } from './geo'
import type { Waypoint } from './gpx'

export const SAVED_ROUTES_KEY = 'marine_saved_routes_v1'

export interface SavedRoute {
  id: string
  name: string
  updatedAt: number
  waypoints: Waypoint[]
}

export function routeTotalNm(waypoints: Waypoint[]): number {
  let sum = 0
  for (let i = 1; i < waypoints.length; i++) {
    sum += distNm(waypoints[i - 1], waypoints[i])
  }
  return Math.round(sum * 100) / 100
}

export function defaultRouteName(waypoints: Waypoint[]): string {
  if (!waypoints.length) return 'Törn'
  if (waypoints.length === 1) return waypoints[0].name || 'Törn'
  const first = waypoints[0].name || 'WP 1'
  const last = waypoints[waypoints.length - 1].name || ('WP ' + waypoints.length)
  return first + ' → ' + last
}

export function loadSavedRoutes(): SavedRoute[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(SAVED_ROUTES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (r): r is SavedRoute =>
        Boolean(r && typeof r === 'object' && typeof (r as SavedRoute).id === 'string' && Array.isArray((r as SavedRoute).waypoints)),
    )
  } catch {
    return []
  }
}

export function saveSavedRoutes(routes: SavedRoute[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SAVED_ROUTES_KEY, JSON.stringify(routes))
    }
  } catch {
    // ignore storage errors
  }
}

export function upsertSavedRoute(
  routes: SavedRoute[],
  input: { id?: string | null; name?: string; waypoints: Waypoint[]; now?: number },
): { routes: SavedRoute[]; saved: SavedRoute } {
  const cleanName = (input.name ?? '').trim() || defaultRouteName(input.waypoints)
  const now = input.now ?? Date.now()
  const clonedWps = input.waypoints.map((w) => ({ ...w }))
  const existing = input.id ? routes.find((r) => r.id === input.id) : undefined
  if (existing) {
    const saved: SavedRoute = { ...existing, name: cleanName, updatedAt: now, waypoints: clonedWps }
    const next = [saved, ...routes.filter((r) => r.id !== existing.id)]
    return { routes: next, saved }
  }
  const saved: SavedRoute = {
    id: 'rt-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    name: cleanName,
    updatedAt: now,
    waypoints: clonedWps,
  }
  return { routes: [saved, ...routes], saved }
}

export function deleteSavedRoute(routes: SavedRoute[], id: string): SavedRoute[] {
  return routes.filter((r) => r.id !== id)
}
