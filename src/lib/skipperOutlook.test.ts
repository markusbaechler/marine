import { describe, expect, it } from 'vitest'
import { computeSkipperOutlook, summarizeWindToday, type BriefingHour } from './lagoBriefing'

function day(profile: Record<number, [number, number, number?]>, next: Record<number, [number, number, number?]> = {}): BriefingHour[] {
  const mk = (d: string, h: number, [w, g, dir]: [number, number, number?]): BriefingHour => ({
    time: d + 'T' + String(h).padStart(2, '0') + ':00',
    tempC: 6,
    precipMm: 0,
    precipProb: 0,
    weatherCode: 1,
    windKn: w,
    gustKn: g,
    windDir: dir ?? 315,
    cape: 0,
  })
  const out: BriefingHour[] = []
  for (let h = 0; h < 24; h++) out.push(mk('2026-12-24', h, profile[h] ?? [3, 5]))
  for (let h = 0; h < 24; h++) out.push(mk('2026-12-25', h, next[h] ?? [3, 5]))
  return out
}

describe('computeSkipperOutlook – Hero, Skipper-Fenster und MeteoSwiss-Streifen sind widerspruchsfrei', () => {
  it('Fall 1: ganzer Tag ruhig -> gruen, Gute Bedingungen, Keine Sturm-Anzeichen', () => {
    const o = computeSkipperOutlook({ hourly: day({}), nowLocal: '2026-12-24T10:30', nowWindKn: 2, nowGustKn: 3, stationGustKn: 3, stationLabel: 'Magadino' })
    expect(o.tone).toBe('good')
    expect(o.pill).toBe('Gute Bedingungen')
    expect(o.windowLine).toContain('Ganzer Tag ruhig')
    expect(o.stormLevel).toBe('calm')
    expect(o.stormTitle).toBe('Keine Sturm-Anzeichen')
    expect(summarizeWindToday(day({}).slice(0, 24), '2026-12-24T10:30', true).level).toBe('calm')
  })

  it('Fall 2: jetzt ruhig, abends Sturm (24 kn / Boeen 45 kn um 23:00) -> amber, nie Gute Bedingungen', () => {
    const hourly = day({ 21: [12, 20], 22: [18, 34, 45], 23: [24, 45, 45] })
    const o = computeSkipperOutlook({ hourly, nowLocal: '2026-12-24T10:30', nowWindKn: 2, nowGustKn: 3, stationGustKn: 3, stationLabel: 'Magadino' })
    expect(o.tone).toBe('warn')
    expect(o.pill).toBe('Jetzt ruhig · Später Sturm')
    expect(o.pill).not.toBe('Gute Bedingungen')
    expect(o.windowLine).toBe('Ruhig bis 22:00 Uhr · Abends Böen bis 45 kn (NO)')
    expect(o.stormTitle).toBe('Sturm-Anzeichen abends')
    expect(o.stormDetail).toBe('Magadino aktuell Böen 3 kn · ICON-CH2 bis 45 kn (23:00)')
    expect(o.peakGustKn).toBe(45)
    const wind = summarizeWindToday(hourly.slice(0, 24), '2026-12-24T10:30', true)
    expect(wind.level).toBe('storm')
  })

  it('Fall 2b: jetzt ruhig, spaeter Starkwind ohne Sturm -> Jetzt ruhig · Später Starkwind', () => {
    const hourly = day({ 15: [14, 22], 16: [17, 28, 180] })
    const o = computeSkipperOutlook({ hourly, nowLocal: '2026-12-24T09:10', nowWindKn: 4, nowGustKn: 6 })
    expect(o.tone).toBe('warn')
    expect(o.pill).toBe('Jetzt ruhig · Später Starkwind')
    expect(o.firstStrongTime).toBe('16:00')
    expect(o.stormTitle).toBe('Starkwind-Anzeichen am Nachmittag')
  })

  it('Fall 3: jetzt schon windig -> Hero und Streifen warnen sofort', () => {
    const o = computeSkipperOutlook({ hourly: day({ 10: [18, 27] }), nowLocal: '2026-12-24T10:30', nowWindKn: 18, nowGustKn: 27 })
    expect(o.tone).toBe('warn')
    expect(o.pill).toBe('Starkwind jetzt')
    expect(o.nowLevel).toBe('strong')
    expect(o.stormTitle).toBe('Starkwind-Anzeichen aktuell')
  })

  it('Fall 3b: Sturm jetzt (Boeen 36 kn) -> beide rot', () => {
    const o = computeSkipperOutlook({ hourly: day({}), nowLocal: '2026-12-24T10:30', nowWindKn: 25, nowGustKn: 36 })
    expect(o.tone).toBe('bad')
    expect(o.pill).toBe('Sturm jetzt')
    expect(o.stormTitle).toBe('Sturm-Anzeichen aktuell')
  })

  it('beruecksichtigt die naechsten 24 h ueber Mitternacht und gemessene Stationsboeen', () => {
    const hourly = day({}, { 3: [20, 36, 0] })
    const o = computeSkipperOutlook({ hourly, nowLocal: '2026-12-24T20:00', nowWindKn: 3, nowGustKn: 4 })
    expect(o.pill).toBe('Jetzt ruhig · Später Sturm')
    expect(o.stormTitle).toBe('Sturm-Anzeichen nachts')
    const st = computeSkipperOutlook({ hourly: day({}), nowLocal: '2026-12-24T10:00', nowWindKn: 5, nowGustKn: 8, stationGustKn: 27 })
    expect(st.nowLevel).toBe('strong')
    expect(st.tone).toBe('warn')
  })

  it('englische Texte', () => {
    const hourly = day({ 23: [24, 45, 45] })
    const o = computeSkipperOutlook({ hourly, nowLocal: '2026-12-24T10:30', nowWindKn: 2, nowGustKn: 3, de: false })
    expect(o.pill).toBe('Calm now · storm later')
  })
})

import {
  buildHeroVerdict,
  formatWindBenchmark,
  hourWindowBand,
  next24Hours,
  pegelStatusBadge,
  pickHeroSky,
} from './lagoBriefing'

describe('Lago Briefing v26 – 24h Fahrfenster, Klartext-Fazit und Einordnungen', () => {
  it('next24Hours liefert 24 Stunden ab aktueller Ortsstunde', () => {
    const h = day({})
    const slice = next24Hours(h, '2026-12-24T10:30')
    expect(slice).toHaveLength(24)
    expect(slice[0].time).toBe('2026-12-24T10:00')
    expect(slice[23].time).toBe('2026-12-25T09:00')
  })

  it('hourWindowBand unterscheidet ruhig (<12), auffrischend (12-19) und stark/Sturm (>=20 / Boeen >=25)', () => {
    expect(hourWindowBand(5, 8)).toBe('calm')
    expect(hourWindowBand(14, 18)).toBe('fresh')
    expect(hourWindowBand(10, 21)).toBe('fresh')
    expect(hourWindowBand(20, 24)).toBe('strong')
    expect(hourWindowBand(12, 26)).toBe('strong')
  })

  it('buildHeroVerdict liefert 1 Klartext-Satz ohne Modell-Jargon und eine einheitliche Spitzenboee', () => {
    const h = next24Hours(day({ 21: [12, 20], 22: [18, 28], 23: [24, 45] }, { 0: [24, 47] }), '2026-12-24T10:30')
    const v = buildHeroVerdict({ hours24: h, nowWindKn: 2, nowGustKn: 4, de: true })
    expect(v.verdict).toBe('Gut fahrbar bis 21:00 · Ab 23:00 Sturm bis 47 kn')
    expect(v.verdict).not.toContain('ICON-CH2')
    expect(v.verdict).not.toContain('Magadino')
    expect(v.hasStormSignal).toBe(true)
    expect(v.peakGustKn).toBe(47)
    expect(v.severity).toBe('storm')
  })

  it('buildHeroVerdict zeigt bei ruhigem Tag kein Sturmsignal', () => {
    const h = next24Hours(day({}), '2026-12-24T10:30')
    const v = buildHeroVerdict({ hours24: h, nowWindKn: 3, nowGustKn: 5, de: true })
    expect(v.verdict).toBe('Ganzer Tag ruhig · Gut fahrbar')
    expect(v.hasStormSignal).toBe(false)
    expect(v.severity).toBe('calm')
  })

  it('pickHeroSky waehlt den passenden Himmels-Farbton fuer Tageszeit und Wetter', () => {
    expect(pickHeroSky(0, '2026-12-24T12:00')).toBe('clear')
    expect(pickHeroSky(2, '2026-12-24T12:00')).toBe('partly')
    expect(pickHeroSky(61, '2026-12-24T12:00')).toBe('overcast')
    expect(pickHeroSky(0, '2026-12-24T22:00')).toBe('night')
  })

  it('pegelStatusBadge und formatWindBenchmark liefern knappe Einordnungen', () => {
    expect(pegelStatusBadge(193.2)?.label).toBe('Normal')
    expect(pegelStatusBadge(194.6)?.label).toBe('Hoch')
    expect(pegelStatusBadge(191.9)?.label).toBe('Niedrig')
    expect(formatWindBenchmark(2, 5.2, 14, true)).toBe('Ruhiger als Ø 7 T (5 kn)')
    expect(formatWindBenchmark(9, 4.8, 14, true)).toBe('Stärker als Ø 7 T (5 kn)')
    expect(formatWindBenchmark(4, 4.2, 14, true)).toBe('Etwa wie Ø 7 T (4 kn)')
    expect(formatWindBenchmark(null, null, 14, true)).toBe('72 h Max: 14 kn')
  })
})
