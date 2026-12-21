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
