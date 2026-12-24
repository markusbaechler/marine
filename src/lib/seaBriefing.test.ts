import { describe, expect, it } from 'vitest'
import type { SeaWeatherHour } from './liveData'
import {
  computeModelComparison,
  computePressureTrend,
  evaluateSailingStatus,
  findBestWeatherWindow,
  parseMultiModelResponse,
} from './seaBriefing'

function mkHour(idx: number, overrides: Partial<SeaWeatherHour> = {}): SeaWeatherHour {
  const day = 22 + Math.floor(idx / 24)
  const hr = idx % 24
  return {
    time: `2026-12-${String(day).padStart(2, '0')}T${String(hr).padStart(2, '0')}:00`,
    tempC: 27,
    windKn: 10,
    gustKn: 14,
    windDir: 315,
    precipMm: 0,
    cloudCover: 20,
    weatherCode: 1,
    pressureHpa: 1012,
    waveHeightM: 0.6,
    wavePeriodS: 5.5,
    waveDir: 300,
    ...overrides,
  }
}

describe('computePressureTrend & evaluateSailingStatus', () => {
  it('erkennt schnellen Druckfall ueber 3 h', () => {
    const hrs = [mkHour(0, { pressureHpa: 1015 }), mkHour(1), mkHour(2), mkHour(3, { pressureHpa: 1011.5 })]
    const t = computePressureTrend(1015, hrs)
    expect(t.delta3h).toBe(-3.5)
    expect(t.arrow).toBe('↘')
    expect(t.fastDrop).toBe(true)
    expect(evaluateSailingStatus(10, 14, 0.5, t.fastDrop)).toBe('moderate')
  })

  it('stuft Starkwind und hohe Welle als Vorsicht ein', () => {
    expect(evaluateSailingStatus(24, 32, 1.0, false)).toBe('caution')
    expect(evaluateSailingStatus(12, 16, 2.2, false)).toBe('caution')
    expect(evaluateSailingStatus(10, 15, 0.7, false)).toBe('good')
  })
})

describe('findBestWeatherWindow', () => {
  it('findet ruhiges Tagesfenster und erkennt Boeenspitze', () => {
    const hourly: SeaWeatherHour[] = Array.from({ length: 72 }, (_, i) => {
      if (i >= 8 && i <= 15) return mkHour(i, { windKn: 9, gustKn: 12, waveHeightM: 0.5, precipMm: 0 })
      if (i === 40) return mkHour(i, { windKn: 23, gustKn: 31, waveHeightM: 1.9, precipMm: 2.4 })
      return mkHour(i, { windKn: 17, gustKn: 23, waveHeightM: 1.3 })
    })
    const res = findBestWeatherWindow(hourly)
    expect(res.bestWindow).not.toBeNull()
    expect(res.bestWindow!.startIdx).toBeGreaterThanOrEqual(8)
    expect(res.bestWindow!.endIdx).toBeLessThanOrEqual(15)
    expect(res.bestWindow!.windMaxKn).toBe(9)
    expect(res.peakSquall?.idx).toBe(40)
    expect(res.peakSquall?.isAlert).toBe(true)
    expect(res.days).toHaveLength(3)
    expect(res.days[1].gustMaxKn).toBe(31)
  })

  it('liefert null wenn alle Stunden unsicher sind', () => {
    const hourly = Array.from({ length: 24 }, (_, i) => mkHour(i, { windKn: 28, gustKn: 36, waveHeightM: 2.4 }))
    const res = findBestWeatherWindow(hourly)
    expect(res.bestWindow).toBeNull()
    expect(res.peakSquall?.isAlert).toBe(true)
  })
})

describe('Multi-Model Parsing & Konsens', () => {
  it('parst 6 Modelle inkl. fehlender Abdeckung (nulls) sauber', () => {
    const times = Array.from({ length: 48 }, (_, i) => `2026-12-22T${String(i % 24).padStart(2, '0')}:00`)
    const json = {
      hourly: {
        time: times,
        wind_speed_10m_ecmwf_ifs025: times.map(() => 10),
        wind_gusts_10m_ecmwf_ifs025: times.map(() => 14),
        precipitation_ecmwf_ifs025: times.map(() => 0),
        wind_speed_10m_gfs_seamless: times.map(() => 18),
        wind_gusts_10m_gfs_seamless: times.map(() => 24),
        precipitation_gfs_seamless: times.map(() => 0.5),
        wind_speed_10m_icon_seamless: times.map(() => 11),
        wind_gusts_10m_icon_seamless: times.map(() => 15),
        precipitation_icon_seamless: times.map(() => 0.1),
        // meteofrance absichtlich nur nulls (regionale Luecke)
        wind_speed_10m_meteofrance_seamless: times.map(() => null),
        wind_gusts_10m_meteofrance_seamless: times.map(() => null),
        precipitation_meteofrance_seamless: times.map(() => null),
        wind_speed_10m_ukmo_seamless: times.map(() => 12),
        wind_gusts_10m_ukmo_seamless: times.map(() => 16),
        precipitation_ukmo_seamless: times.map(() => 0),
        wind_speed_10m_gem_seamless: times.map(() => 11),
        wind_gusts_10m_gem_seamless: times.map(() => 15),
        precipitation_gem_seamless: times.map(() => 0),
      },
    }
    const parsed = parseMultiModelResponse(json)
    expect(parsed.models).toHaveLength(6)
    expect(parsed.models.find((m) => m.id === 'meteofrance_seamless')?.available).toBe(false)

    const cmp = computeModelComparison(parsed, 'wind')
    expect(cmp.availableCount).toBe(5)
    expect(cmp.avgSpread48Kn).toBe(8)
    expect(cmp.consensus).toBe('medium') // halfSpread = 4 kn
    const gfs = cmp.rows.find((r) => r.id === 'gfs_seamless')!
    expect(gfs.deviationKn).toBeGreaterThan(4)
    expect(gfs.isOutlier).toBe(true)
    const mf = cmp.rows.find((r) => r.id === 'meteofrance_seamless')!
    expect(mf.available).toBe(false)
    expect(mf.nowWindKn).toBeNull()
  })

  it('meldet hohe Einigkeit bei geringer Streuung', () => {
    const times = ['2026-12-22T00:00', '2026-12-22T01:00']
    const parsed = parseMultiModelResponse({
      hourly: {
        time: times,
        wind_speed_10m_ecmwf_ifs025: [10, 11],
        wind_gusts_10m_ecmwf_ifs025: [14, 15],
        precipitation_ecmwf_ifs025: [0, 0],
        wind_speed_10m_gfs_seamless: [11, 12],
        wind_gusts_10m_gfs_seamless: [15, 16],
        precipitation_gfs_seamless: [0, 0],
      },
    })
    const cmp = computeModelComparison(parsed, 'wind')
    expect(cmp.avgSpread48Kn).toBe(1)
    expect(cmp.consensus).toBe('high')
  })
})

import {
  buildSeaHeroVerdict,
  formatModelBenchmark,
  seaHourWindowBand,
  seaPressureBadge,
  summarizeSeaRain,
} from './seaBriefing'
import type { SeaWeatherHour } from './liveData'

function makeSeaHour(hourOffset: number, overrides: Partial<SeaWeatherHour> = {}): SeaWeatherHour {
  const h = (12 + hourOffset) % 24
  const day = 24 + Math.floor((12 + hourOffset) / 24)
  return {
    time: `2026-12-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`,
    tempC: 10,
    windKn: 8,
    gustKn: 11,
    windDir: 270,
    precipMm: 0,
    precipProb: 0,
    cloudCover: 20,
    weatherCode: 1,
    pressureHpa: 1018,
    waveHeightM: 0.4,
    wavePeriodS: 4.0,
    waveDir: 270,
    ...overrides,
  }
}

describe('Meer Briefing Redesign helpers', () => {
  it('classifies seaHourWindowBand across wind, gust and wave thresholds', () => {
    expect(seaHourWindowBand(10, 14, 0.6)).toBe('calm')
    expect(seaHourWindowBand(16, 20, 0.8)).toBe('fresh')
    expect(seaHourWindowBand(10, 14, 1.4)).toBe('fresh')
    expect(seaHourWindowBand(23, 28, 1.0)).toBe('strong')
    expect(seaHourWindowBand(12, 31, 0.9)).toBe('strong')
    expect(seaHourWindowBand(12, 16, 2.2)).toBe('strong')
  })

  it('builds calm sea hero verdict with unified peak gust and wave', () => {
    const hours = Array.from({ length: 24 }, (_, i) => makeSeaHour(i, { windKn: 9, gustKn: 12, waveHeightM: 0.7 }))
    const v = buildSeaHeroVerdict({ currentWindKn: 8, currentGustKn: 11, currentWaveM: 0.6, hours24: hours, de: true })
    expect(v.severity).toBe('calm')
    expect(v.peakGustKn).toBe(12)
    expect(v.text).toContain('Ruhige See')
    expect(v.text).toContain('12 kn')
    expect(v.text).toContain('0,7 m')
  })

  it('builds calm-now storm-later verdict with unified peak gust', () => {
    const hours = Array.from({ length: 24 }, (_, i) =>
      makeSeaHour(i, i >= 8 ? { windKn: 29, gustKn: 38, waveHeightM: 2.3 } : { windKn: 8, gustKn: 11, waveHeightM: 0.5 })
    )
    const v = buildSeaHeroVerdict({ currentWindKn: 8, currentGustKn: 11, currentWaveM: 0.5, hours24: hours, de: true })
    expect(v.severity).toBe('storm')
    expect(v.peakGustKn).toBe(38)
    expect(v.text).toContain('Gut fahrbar bis 19:00')
    expect(v.text).toContain('Ab 20:00 Sturm bis 38 kn')
  })

  it('builds fast-pressure-drop verdict when wind is still calm', () => {
    const hours = Array.from({ length: 24 }, (_, i) => makeSeaHour(i, { windKn: 8, gustKn: 12 }))
    const v = buildSeaHeroVerdict({
      currentWindKn: 8,
      currentGustKn: 11,
      currentWaveM: 0.4,
      fastPressureDrop: true,
      hours24: hours,
      de: true,
    })
    expect(v.severity).toBe('fresh')
    expect(v.text).toContain('Luftdruck fällt rasch')
  })

  it('formats 6-model benchmark cleanly for high vs low consensus', () => {
    const high = formatModelBenchmark(
      {
        bands: [],
        rows: [
          { id: 'ecmwf_ifs025', label: 'ECMWF', short: 'ECMWF', color: '#000', available: true, nowWindKn: 10, max24WindKn: 12, max72WindKn: 14, max24GustKn: 16, max72GustKn: 18, precip72Mm: 0, deviationKn: 0, isOutlier: false },
          { id: 'gfs_seamless', label: 'GFS', short: 'GFS', color: '#000', available: true, nowWindKn: 10, max24WindKn: 13, max72WindKn: 15, max24GustKn: 17, max72GustKn: 19, precip72Mm: 0, deviationKn: 0.5, isOutlier: false },
        ],
        availableCount: 6,
        avgSpread48Kn: 2.0,
        maxSpread48Kn: 4.0,
        consensus: 'high',
      },
      true
    )
    expect(high).toBe('6 Modelle einig')

    const low = formatModelBenchmark(
      {
        bands: [],
        rows: [
          { id: 'ecmwf_ifs025', label: 'ECMWF', short: 'ECMWF', color: '#000', available: true, nowWindKn: 10, max24WindKn: 11, max72WindKn: 14, max24GustKn: 16, max72GustKn: 18, precip72Mm: 0, deviationKn: -3, isOutlier: true },
          { id: 'gfs_seamless', label: 'GFS', short: 'GFS', color: '#000', available: true, nowWindKn: 15, max24WindKn: 18, max72WindKn: 22, max24GustKn: 25, max72GustKn: 29, precip72Mm: 2, deviationKn: 3, isOutlier: true },
        ],
        availableCount: 6,
        avgSpread48Kn: 12,
        maxSpread48Kn: 15,
        consensus: 'low',
      },
      true
    )
    expect(low).toBe('Modelle: 11–18 kn (24 h)')
  })

  it('summarizes dry, rain and thunderstorm windows and pressure badge', () => {
    const dry = summarizeSeaRain([makeSeaHour(0), makeSeaHour(1)], true)
    expect(dry.title).toBe('Trocken')

    const rain = summarizeSeaRain([makeSeaHour(0), makeSeaHour(3, { precipMm: 1.4 })], true)
    expect(rain.title).toBe('Ab 15:00')

    const storm = summarizeSeaRain([makeSeaHour(0), makeSeaHour(2, { weatherCode: 95, precipMm: 3.2 })], true)
    expect(storm.title).toBe('Gewitter 14:00')

    expect(seaPressureBadge({ currentHpa: 1005, delta3h: -3.5, arrow: '↘', fastDrop: true }, true)).toEqual({
      label: 'Rascher Abfall',
      tone: 'bad',
    })
    expect(seaPressureBadge({ currentHpa: 1020, delta3h: 0.2, arrow: '→', fastDrop: false }, true)).toEqual({
      label: 'Stabil',
      tone: 'good',
    })
  })
})
