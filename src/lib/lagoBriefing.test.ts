import { describe, expect, it } from 'vitest'
import {
  currentHourIndex,
  dayLabel,
  isRainCode,
  isThunderCode,
  mergeDaily,
  summarizeRainToday,
  summarizeWindToday,
  todayHours,
  weatherLabel,
  type BriefingDay,
  type BriefingHour,
} from './lagoBriefing'

function hour(h: number, o: Partial<BriefingHour> = {}, day = '2026-12-24'): BriefingHour {
  return {
    time: `${day}T${String(h).padStart(2, '0')}:00`,
    tempC: 8,
    precipMm: 0,
    precipProb: 0,
    weatherCode: 1,
    windKn: 3,
    gustKn: 5,
    windDir: 300,
    cape: 0,
    ...o,
  }
}

const day = (date: string, o: Partial<BriefingDay> = {}): BriefingDay => ({
  date,
  weatherCode: 2,
  tMax: 12,
  tMin: 4,
  precipMm: 0,
  precipProb: 0,
  windMaxKn: 8,
  gustMaxKn: 14,
  thunder: false,
  source: 'icon-ch2',
  ...o,
})

describe('Lago-Briefing: Tagesstunden', () => {
  const hours = [...Array(24)].map((_, h) => hour(h)).concat([...Array(24)].map((_, h) => hour(h, {}, '2026-12-25')))
  it('filtert die Stunden des heutigen Tages', () => {
    expect(todayHours(hours, '2026-12-24T09:30')).toHaveLength(24)
  })
  it('findet die aktuelle Stunde', () => {
    expect(currentHourIndex(todayHours(hours, '2026-12-24T09:30'), '2026-12-24T09:30')).toBe(9)
  })
})

describe('Lago-Briefing: Windentwicklung heute', () => {
  it('meldet einen ruhigen Tag mit Maximum und Richtung', () => {
    const hours = [...Array(24)].map((_, h) => hour(h, h === 15 ? { windKn: 8, windDir: 180 } : {}))
    const s = summarizeWindToday(hours, '2026-12-24T06:00')
    expect(s.level).toBe('calm')
    expect(s.headline).toBe('Heute ruhig, Maximum 8 kn um 15:00 Uhr (S)')
  })
  it('erkennt auffrischenden Wind am Nachmittag', () => {
    const hours = [...Array(24)].map((_, h) => hour(h, h >= 14 ? { windKn: 19, gustKn: 27, windDir: 180 } : { windKn: 4 }))
    const s = summarizeWindToday(hours, '2026-12-24T08:00')
    expect(s.level).toBe('strong')
    expect(s.headline).toContain('Starkwind heute')
    expect(s.headline).toContain('19 kn')
    expect(s.headline).toContain('Böen 27 kn')
  })
  it('ignoriert bereits vergangene Spitzen', () => {
    const hours = [...Array(24)].map((_, h) => hour(h, h === 3 ? { windKn: 25, gustKn: 35 } : { windKn: 5, gustKn: 7 }))
    const s = summarizeWindToday(hours, '2026-12-24T10:00')
    expect(s.level).toBe('calm')
    expect(s.peakWindKn).toBe(5)
  })
  it('warnt bei Starkwind', () => {
    const hours = [...Array(24)].map((_, h) => hour(h, h === 16 ? { windKn: 18, gustKn: 28 } : {}))
    expect(summarizeWindToday(hours, '2026-12-24T07:00').level).toBe('strong')
  })
  it('warnt bei Sturm ab Boeen 33 kn', () => {
    const hours = [...Array(24)].map((_, h) => hour(h, h === 16 ? { windKn: 24, gustKn: 40 } : {}))
    const s = summarizeWindToday(hours, '2026-12-24T07:00')
    expect(s.level).toBe('storm')
    expect(s.headline).toContain('Sturm heute')
  })
})

describe('Lago-Briefing: Niederschlag & Gewitter', () => {
  it('meldet trocken ohne Gewitterrisiko', () => {
    const hours = [...Array(24)].map((_, h) => hour(h))
    const s = summarizeRainToday(hours, '2026-12-24T07:00')
    expect(s.level).toBe('dry')
    expect(s.verdict).toBe('Heute trocken · kein Gewitterrisiko')
  })
  it('nennt Regenbeginn mit Wahrscheinlichkeit und Menge', () => {
    const hours = [...Array(24)].map((_, h) =>
      hour(h, h >= 15 && h <= 18 ? { precipMm: 0.8, precipProb: 65, weatherCode: 63 } : {}),
    )
    const s = summarizeRainToday(hours, '2026-12-24T07:00')
    expect(s.level).toBe('rain')
    expect(s.firstRainTime).toBe('15:00')
    expect(s.verdict).toContain('Regen ab 15:00 Uhr (65 %, 3,2 mm)')
  })
  it('erkennt Gewitterstunden (WMO 95-99)', () => {
    const hours = [...Array(24)].map((_, h) =>
      hour(h, h >= 16 && h <= 18 ? { precipMm: 2, precipProb: 70, weatherCode: 95 } : {}),
    )
    const s = summarizeRainToday(hours, '2026-12-24T07:00')
    expect(s.level).toBe('thunder')
    expect(s.thunderWindow).toBe('16:00–19:00')
    expect(s.hours.filter((h) => h.thunder)).toHaveLength(3)
  })
  it('stuft hohe CAPE-Werte bei Regen als erhoehtes Gewitterrisiko ein', () => {
    const hours = [...Array(24)].map((_, h) => hour(h, h === 17 ? { precipMm: 1, precipProb: 60, weatherCode: 80, cape: 1400 } : {}))
    expect(summarizeRainToday(hours, '2026-12-24T07:00').verdict).toContain('Gewitterrisiko erhöht')
  })
  it('kennt Regen- und Gewittercodes', () => {
    expect(isThunderCode(96)).toBe(true)
    expect(isThunderCode(80)).toBe(false)
    expect(isRainCode(61)).toBe(true)
    expect(isRainCode(3)).toBe(false)
  })
})

describe('Lago-Briefing: Prognose naechste Tage', () => {
  it('fuellt fehlende ICON-CH2-Tage mit Best Match', () => {
    const primary = [day('2026-12-24'), day('2026-12-29', { weatherCode: null, tMax: null, tMin: null })]
    const fallback = [day('2026-12-24', { tMax: 99 }), day('2026-12-29', { weatherCode: 61, tMax: 8 })]
    const merged = mergeDaily(primary, fallback, [])
    expect(merged).toHaveLength(2)
    expect(merged[0].tMax).toBe(12)
    expect(merged[1].source).toBe('best-match')
    expect(merged[1].weatherCode).toBe(61)
  })
  it('markiert Gewittertage aus den Stundenwerten', () => {
    const merged = mergeDaily([day('2026-12-24')], [], [hour(17, { weatherCode: 95 })])
    expect(merged[0].thunder).toBe(true)
  })
  it('beschriftet Tage mit Heute, Morgen und Wochentag', () => {
    expect(dayLabel('2026-12-24', '2026-12-24')).toBe('Heute')
    expect(dayLabel('2026-12-25', '2026-12-24')).toBe('Morgen')
    expect(dayLabel('2026-12-26', '2026-12-24')).toBe('Sa')
  })
  it('uebersetzt WMO-Codes', () => {
    expect(weatherLabel(2)).toBe('Leicht bewölkt')
    expect(weatherLabel(95)).toBe('Gewitter')
    expect(weatherLabel(null)).toBe('–')
  })
})
