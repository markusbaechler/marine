import { describe, expect, it } from 'vitest'
import {
  activeIndexAfterInsert,
  activeIndexAfterRemove,
  activeIndexAfterReverse,
  appendWaypoint,
  insertWaypointAt,
  legMidpoint,
  moveWaypoint,
  removeWaypoint,
  reverseWaypoints,
  routeDistanceNm,
} from './routeEdit'

const base = [
  { id: 'a', name: 'WP 1', lat: 43.17, lon: 16.44 },
  { id: 'b', name: 'Hafen', lat: 43.2, lon: 16.5 },
  { id: 'c', name: 'WP 3', lat: 43.25, lon: 16.6 },
]

describe('routeEdit', () => {
  it('appends and renumbers default names', () => {
    const r = appendWaypoint(base, 43.3, 16.7)
    expect(r).toHaveLength(4)
    expect(r[3].name).toBe('WP 4')
    expect(base).toHaveLength(3)
  })
  it('inserts between waypoints and renumbers default names only', () => {
    const r = insertWaypointAt(base, 1, 43.18, 16.47)
    expect(r.map((w) => w.name)).toEqual(['WP 1', 'WP 2', 'Hafen', 'WP 4'])
    expect(r[1].lat).toBe(43.18)
  })
  it('moves a waypoint by id', () => {
    const r = moveWaypoint(base, 'b', 1, 2)
    expect(r[1]).toMatchObject({ id: 'b', lat: 1, lon: 2 })
    expect(r[0]).toBe(base[0])
  })
  it('removes and renumbers', () => {
    const r = removeWaypoint(base, 0)
    expect(r.map((w) => w.name)).toEqual(['Hafen', 'WP 2'])
    expect(removeWaypoint(base, 9)).toBe(base)
  })
  it('reverses', () => {
    expect(reverseWaypoints(base).map((w) => w.id)).toEqual(['c', 'b', 'a'])
    expect(reverseWaypoints(base).map((w) => w.name)).toEqual(['WP 1', 'Hafen', 'WP 3'])
  })
  it('adjusts active index', () => {
    expect(activeIndexAfterInsert(1, 1)).toBe(2)
    expect(activeIndexAfterInsert(1, 2)).toBe(1)
    expect(activeIndexAfterRemove(2, 0, 2)).toBe(1)
    expect(activeIndexAfterRemove(2, 2, 2)).toBe(1)
    expect(activeIndexAfterRemove(0, 0, 0)).toBe(0)
    expect(activeIndexAfterReverse(0, 3)).toBe(2)
    expect(activeIndexAfterReverse(2, 3)).toBe(0)
  })
  it('computes distance and midpoint', () => {
    const d = routeDistanceNm(base)
    expect(d).toBeGreaterThan(5)
    const m = legMidpoint(base[0], base[1])
    expect(m.lat).toBeCloseTo(43.185, 6)
    expect(m.lon).toBeCloseTo(16.47, 6)
  })
})
