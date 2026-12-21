import { describe, expect, it } from 'vitest'
import { INITIAL_MOTION, blendHeading, updateMotion, type MotionState } from './gpsMotion'

const KN_TO_MS = 1 / 1.94384

/** Punkt, der von (lat, lon) um distM in Richtung bearing verschoben ist. */
function move(lat: number, lon: number, distM: number, bearing: number) {
  const r = (bearing * Math.PI) / 180
  const dLat = (distM * Math.cos(r)) / 111320
  const dLon = (distM * Math.sin(r)) / (111320 * Math.cos((lat * Math.PI) / 180))
  return { lat: lat + dLat, lon: lon + dLon }
}

describe('gpsMotion', () => {
  it('nutzt Geräte-Speed und Heading, wenn gültig', () => {
    const s = updateMotion(INITIAL_MOTION, {
      lat: 4.1755,
      lon: 73.5093,
      ts: 1000,
      accuracy: 6,
      speedMs: 6.5 * KN_TO_MS,
      heading: 245,
    })
    expect(s.speedKn).toBeCloseTo(6.5, 1)
    expect(s.cog).toBeCloseTo(245, 0)
  })

  it('berechnet SOG/COG aus aufeinanderfolgenden Fixes, wenn das Handy null liefert (Malé ~6.5 kn, 245°)', () => {
    let st: MotionState = INITIAL_MOTION
    let pos = { lat: 4.1755, lon: 73.5093 }
    const stepM = 6.5 * KN_TO_MS * 1 // 1 s Intervall
    st = updateMotion(st, { ...pos, ts: 0, accuracy: 5, speedMs: null, heading: null })
    for (let i = 1; i <= 12; i++) {
      pos = move(pos.lat, pos.lon, stepM, 245)
      st = updateMotion(st, { ...pos, ts: i * 1000, accuracy: 5, speedMs: null, heading: null })
    }
    expect(st.speedKn).not.toBeNull()
    expect(st.speedKn!).toBeGreaterThan(6.0)
    expect(st.speedKn!).toBeLessThan(7.0)
    expect(st.speedKmh!).toBeGreaterThan(11)
    expect(st.cog!).toBeGreaterThan(240)
    expect(st.cog!).toBeLessThan(250)
  })

  it('ignoriert kleinen GPS-Jitter im Stillstand', () => {
    let st: MotionState = INITIAL_MOTION
    st = updateMotion(st, { lat: 46.08, lon: 8.71, ts: 0, accuracy: 25, speedMs: null, heading: null })
    for (let i = 1; i <= 10; i++) {
      const p = move(46.08, 8.71, 1.5, (i * 97) % 360)
      st = updateMotion(st, { ...p, ts: i * 1000, accuracy: 25, speedMs: null, heading: null })
    }
    expect(st.speedKn ?? 0).toBeLessThan(0.4)
  })

  it('verwirft ungültige Gerätewerte (NaN, -1)', () => {
    let st = updateMotion(INITIAL_MOTION, {
      lat: 4.17,
      lon: 73.5,
      ts: 0,
      accuracy: 5,
      speedMs: Number.NaN,
      heading: -1,
    })
    expect(st.speedKn).toBeNull()
    expect(st.cog).toBeNull()
    const p = move(4.17, 73.5, 10, 90)
    st = updateMotion(st, { ...p, ts: 2000, accuracy: 5, speedMs: -1, heading: -1 })
    expect(st.speedKn!).toBeGreaterThan(8)
    expect(st.cog!).toBeGreaterThan(85)
    expect(st.cog!).toBeLessThan(95)
  })

  it('glättet Kurse über den Nord-Übergang kreisförmig', () => {
    const h = blendHeading(350, 10, 0.5)
    expect(h < 1 || h > 359).toBe(true)
  })
})
