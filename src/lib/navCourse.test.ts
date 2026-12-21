import { describe, expect, it } from 'vitest'
import { bearingDeg, distNm } from './geo'
import { cogVectorLengthNm, courseDeviationDeg, destinationPoint, steeringSide } from './navCourse'

describe('courseDeviationDeg', () => {
  it('wraps across 0/360', () => {
    expect(courseDeviationDeg(355, 10)).toBeCloseTo(15, 6)
    expect(courseDeviationDeg(5, 350)).toBeCloseTo(-15, 6)
  })
  it('stays within -180..180', () => {
    expect(courseDeviationDeg(0, 180)).toBe(180)
    expect(courseDeviationDeg(10, 200)).toBeCloseTo(-170, 6)
    expect(courseDeviationDeg(90, 90)).toBe(0)
  })
  it('classifies steering side', () => {
    expect(steeringSide(2)).toBe('on')
    expect(steeringSide(-3)).toBe('on')
    expect(steeringSide(12)).toBe('stb')
    expect(steeringSide(-12)).toBe('bb')
  })
})

describe('destinationPoint', () => {
  it('projects forward consistently with bearing and distance', () => {
    const p = destinationPoint(43.17, 16.44, 260, 1)
    expect(distNm({ lat: 43.17, lon: 16.44 }, p)).toBeCloseTo(1, 3)
    expect(bearingDeg(43.17, 16.44, p.lat, p.lon)).toBeCloseTo(260, 2)
  })
  it('goes north', () => {
    const p = destinationPoint(4.1755, 73.5093, 0, 0.5)
    expect(p.lat).toBeGreaterThan(4.1755)
    expect(p.lon).toBeCloseTo(73.5093, 6)
  })
  it('bounds vector length', () => {
    expect(cogVectorLengthNm(null)).toBe(0.5)
    expect(cogVectorLengthNm(6)).toBeCloseTo(0.6, 6)
    expect(cogVectorLengthNm(30)).toBe(1.5)
  })
})
