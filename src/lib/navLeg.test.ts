import { describe, expect, it } from 'vitest'
import { approachLineCoords, formatBearing, formatLegDistance, legToWaypoint } from './navLeg'

const wps = [
  { id: 'a', name: 'WP 1', lat: 4.1955, lon: 73.5093 },
  { id: 'b', name: 'WP 2', lat: 4.21, lon: 73.52 },
]

describe('navLeg', () => {
  it('berechnet Distanz und Peilung von GPS zu WP 1 (noerdlich, ~1.2 sm, 000°)', () => {
    const leg = legToWaypoint({ lat: 4.1755, lon: 73.5093 }, wps)
    expect(leg).not.toBeNull()
    expect(leg!.distanceNm).toBeGreaterThan(1.15)
    expect(leg!.distanceNm).toBeLessThan(1.25)
    expect(Math.round(leg!.bearingDeg) % 360).toBe(0)
  })

  it('liefert null ohne Position oder ohne Wegpunkt', () => {
    expect(legToWaypoint(null, wps)).toBeNull()
    expect(legToWaypoint({ lat: 4.17, lon: 73.5 }, [])).toBeNull()
  })

  it('zeichnet den Anfahrtsschenkel auch bei nur 1 Wegpunkt', () => {
    const coords = approachLineCoords({ lat: 4.1755, lon: 73.5093 }, [wps[0]])
    expect(coords).toEqual([
      [73.5093, 4.1755],
      [73.5093, 4.1955],
    ])
  })

  it('formatiert Distanz und Peilung', () => {
    expect(formatLegDistance(1.4, false)).toBe('1.40 nm')
    expect(formatLegDistance(1, true)).toBe('1.85 km')
    expect(formatBearing(42)).toBe('042°')
    expect(formatBearing(359.7)).toBe('000°')
  })
})
