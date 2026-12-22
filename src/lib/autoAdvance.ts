// Auto-Weiter zum naechsten Wegpunkt bei Ankunft (Standardradius 100 m)
import { distNm, type LatLon } from './geo'
import type { Waypoint } from './gpx'

export const ARRIVAL_RADIUS_M = 100
export const AUTO_ADVANCE_PREF_KEY = 'marine:auto-advance-v1'

export function readAutoAdvancePref(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true
    const v = localStorage.getItem(AUTO_ADVANCE_PREF_KEY)
    return v == null ? true : v === '1'
  } catch {
    return true
  }
}

export function saveAutoAdvancePref(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUTO_ADVANCE_PREF_KEY, on ? '1' : '0')
    }
  } catch {
    // ignore storage errors
  }
}

export type AutoAdvanceDecision =
  | { action: 'none' }
  | { action: 'advance'; nextIndex: number; reachedWp: Waypoint; nextWp: Waypoint; distM: number }
  | { action: 'arrived'; reachedWp: Waypoint; distM: number }

export function evaluateAutoAdvance(input: {
  pos: LatLon | null
  waypoints: Waypoint[]
  activeIndex: number
  enabled: boolean
  radiusM?: number
  lastArrivedId?: string | null
}): AutoAdvanceDecision {
  const { pos, waypoints, activeIndex, enabled, radiusM = ARRIVAL_RADIUS_M, lastArrivedId = null } = input
  if (!enabled || !pos || !waypoints.length) return { action: 'none' }
  const idx = Math.max(0, Math.min(activeIndex, waypoints.length - 1))
  const wp = waypoints[idx]
  if (!wp) return { action: 'none' }
  if (lastArrivedId && lastArrivedId === wp.id) return { action: 'none' }

  const distM = distNm(pos, wp) * 1852
  if (distM > radiusM) return { action: 'none' }

  if (idx + 1 < waypoints.length) {
    return {
      action: 'advance',
      nextIndex: idx + 1,
      reachedWp: wp,
      nextWp: waypoints[idx + 1],
      distM,
    }
  }
  return {
    action: 'arrived',
    reachedWp: wp,
    distM,
  }
}
