import { describe, expect, it } from 'vitest'
import { formatBearingLabel, formatLegLabel, formatMeasureTotal, measurePath, moveMeasurePoint, undoMeasurePoint } from './measure'

describe('measurePath', () => {
  it('liefert 0 ohne zwei Punkte', () => {
    expect(measurePath([]).totalM).toBe(0)
    const r = measurePath([{ lat: 46.1, lon: 8.8 }])
    expect(r.legs).toHaveLength(0)
    expect(r.lastBearingDeg).toBeNull()
  })

  it('misst eine Teilstrecke nach Sueden korrekt', () => {
    // 1 Bogenminute Breite ~ 1852 m
    const r = measurePath([
      { lat: 46.2, lon: 8.8 },
      { lat: 46.1, lon: 8.8 },
    ])
    expect(r.totalNm).toBeGreaterThan(5.95)
    expect(r.totalNm).toBeLessThan(6.05)
    expect(r.totalKm).toBeCloseTo(r.totalNm * 1.852, 6)
    expect(Math.round(r.lastBearingDeg!)).toBe(180)
    expect(r.legs[0].mid.lat).toBeCloseTo(46.15, 6)
  })

  it('summiert mehrere Teilstrecken und nimmt die Peilung der letzten', () => {
    const pts = [
      { lat: 46.1, lon: 8.7 },
      { lat: 46.1, lon: 8.8 },
      { lat: 46.0, lon: 8.8 },
    ]
    const r = measurePath(pts)
    expect(r.legs).toHaveLength(2)
    expect(r.totalM).toBeCloseTo(r.legs[0].distanceM + r.legs[1].distanceM, 6)
    expect(Math.round(r.legs[0].bearingDeg)).toBe(90)
    expect(Math.round(r.lastBearingDeg!)).toBe(180)
  })
})

describe('Messpunkte bearbeiten', () => {
  const pts = [
    { lat: 1, lon: 1 },
    { lat: 2, lon: 2 },
    { lat: 3, lon: 3 },
  ]
  it('verschiebt einen Punkt ohne die anderen zu aendern', () => {
    const m = moveMeasurePoint(pts, 1, 9, 9)
    expect(m[1]).toEqual({ lat: 9, lon: 9 })
    expect(m[0]).toEqual(pts[0])
    expect(pts[1]).toEqual({ lat: 2, lon: 2 })
    expect(moveMeasurePoint(pts, 7, 0, 0)).toBe(pts)
  })
  it('nimmt den letzten Punkt zurueck', () => {
    expect(undoMeasurePoint(pts)).toHaveLength(2)
    expect(undoMeasurePoint([])).toEqual([])
  })
})

describe('Formatierung', () => {
  it('formatiert Teilstrecken und Summen', () => {
    expect(formatLegLabel(450, true)).toBe('450 m')
    expect(formatLegLabel(1240, true)).toBe('1,24 km')
    expect(formatLegLabel(1240, true, 'en')).toBe('1.24 km')
    expect(formatLegLabel(1852, false, 'en')).toBe('1.00 nm')
    expect(formatMeasureTotal(1852)).toBe('1,85 km · 1,00 nm')
  })
  it('formatiert Peilungen ohne NaN', () => {
    expect(formatBearingLabel(7.4)).toBe('007°')
    expect(formatBearingLabel(359.7)).toBe('000°')
    expect(formatBearingLabel(null)).toBe('---°')
    expect(formatBearingLabel(NaN)).toBe('---°')
  })
})
