import { describe, expect, it } from 'vitest'
import type { MvHourlyPoint } from './conditions'
import { legendChipText } from './currentFlow'
import { currentGraphic, tideGraphic, tileTime, towardsFromOrigin, waveGraphic, windGraphic } from './siteGraphics'

function point(i: number, over: Partial<MvHourlyPoint> = {}): MvHourlyPoint {
  return {
    utcMs: Date.UTC(2026, 11, 30, 15) + i * 3600_000,
    windGfsKn: null, gustGfsKn: null, windDirGfsDeg: null, precipGfsMm: null,
    windEcmwfKn: null, gustEcmwfKn: null, windDirEcmwfDeg: null, precipEcmwfMm: null,
    currentKn: null, currentDirToDeg: null, seaLevelMslM: null, sstC: null,
    waveHeightM: null, wavePeriodS: null, waveDirDeg: null,
    swellHeightM: null, swellPeriodS: null, swellDirDeg: null,
    ...over,
  }
}

describe('v59 Grafikkacheln der Tauchplatz-Details', () => {
  it('zeigt Wind und Wellen in die Richtung, in die sie sich bewegen', () => {
    const p = point(0, { windEcmwfKn: 11, windDirEcmwfDeg: 45, waveHeightM: 0.9, wavePeriodS: 7.2, waveDirDeg: 90 })
    expect(windGraphic(p, 'de')).toMatchObject({ toDeg: 225, speed: '11 kn', direction: '→ SW' })
    expect(waveGraphic(p, 'de')).toMatchObject({ toDeg: 270, text: '0.9 m · 7 s', direction: '→ W' })
    expect(waveGraphic(point(0, { waveHeightM: 1, waveDirDeg: 270 }), 'de').direction).toBe('→ O')
    expect(waveGraphic(point(0, { waveHeightM: 1, waveDirDeg: 270 }), 'en').direction).toBe('→ E')
    expect(towardsFromOrigin(180)).toBe(0)
    expect(towardsFromOrigin(-90)).toBe(90)
    expect(towardsFromOrigin(null)).toBeNull()
  })

  it('verwendet bei fehlendem ECMWF-Wind den GFS-Wind und dessen Richtung', () => {
    const p = point(0, { windDirEcmwfDeg: 10, windGfsKn: 8, windDirGfsDeg: 315 })
    expect(windGraphic(p, 'de')).toMatchObject({ speed: '8 kn', direction: '→ SO' })
    expect(windGraphic(p, 'en').direction).toBe('→ SE')
    expect(windGraphic(point(0, { windEcmwfKn: 0, windDirEcmwfDeg: 90 }), 'de')).toMatchObject({ toDeg: null, direction: 'windstill' })
  })

  it('lässt fehlende Werte weg und erfindet keine Richtungen', () => {
    expect(waveGraphic(point(0, { waveHeightM: 0.9 }), 'de')).toMatchObject({ text: '0.9 m', direction: null, toDeg: null })
    expect(waveGraphic(point(0, { wavePeriodS: 7, waveDirDeg: 90 }), 'de')).toMatchObject({ text: '–', direction: null })
    expect(windGraphic(null, 'de')).toMatchObject({ speed: '–', direction: null })
    expect(currentGraphic(null, 'en')).toMatchObject({ speed: '–', direction: null, full: null })
  })

  it('zeigt dieselbe Strömung wie die Kartenbeschriftung', () => {
    const c = currentGraphic(point(0, { currentKn: 0.8, currentDirToDeg: 270 }), 'de')
    expect(c.speed + ' ' + c.direction).toBe('0.8 kn → W')
    expect(c.full).toBe(legendChipText(0.8, 270, 'de'))
    expect(currentGraphic(point(0, { currentKn: 0.5, currentDirToDeg: 90 }), 'en').direction).toBe('→ E')
    expect(currentGraphic(point(0, { currentKn: 0, currentDirToDeg: 90 }), 'de')).toMatchObject({ toDeg: null, direction: 'kein Zug' })
  })

  it('folgt der gewählten Stunde bei Gezeitentrend und nächstem Hoch- oder Niedrigwasser', () => {
    const levels = [0.4, 0.2, 0, 0.2, 0.5, 0.3, 0.1, 0.3]
    const pts = levels.map((v, i) => point(i, { seaLevelMslM: v }))
    expect(tideGraphic(pts, pts[0].utcMs, 'de')).toMatchObject({ trendLabel: 'fallend', nextLabel: 'NW 22:00' })
    expect(tideGraphic(pts, pts[2].utcMs, 'de')).toMatchObject({ trendLabel: 'steigend', nextLabel: 'HW 00:00' })
    expect(tideGraphic(pts, pts[2].utcMs, 'en')).toMatchObject({ trendLabel: 'rising', nextLabel: 'HW 00:00' })
    expect(tideGraphic(pts, pts[4].utcMs, 'en')).toMatchObject({ trendLabel: 'falling', nextLabel: 'LW 02:00' })
    expect(tideGraphic(pts, pts[7].utcMs, 'de').nextLabel).toBeNull()
    expect(tideGraphic([point(0)], pts[0].utcMs, 'de')).toMatchObject({ trend: null, nextLabel: null })
    expect(tileTime(pts[0].utcMs)).toBe('20:00')
  })
});
