import { describe, expect, it } from 'vitest'
import {
  aggregateTenMinToHourly,
  computeRefStats,
  expandHistoryJson,
  mergeObs,
  parseSmnHourlyCsv,
  parseSmnTenMinCsv,
  parseSmnTime,
  sliceWindow,
  type WindObs,
} from './windHistory'

const H = 3600000

const hourlyCsv = `station_abbr;reference_timestamp;fu3010h0;fu3010h1;dkl010h0
MAG;23.12.2026 21:00;4;7.2;101
MAG;23.12.2026 22:00;2.9;10.8;59
MAG;23.12.2026 23:00;;9.7;45
MAG;kaputt;1;2;3
`

const tenMinCsv = `station_abbr;reference_timestamp;dkl010z0;fu3010z0;fu3010z1
MAG;24.12.2026 00:10;66;3.2;5.4
MAG;24.12.2026 00:20;70;2.2;5.4
MAG;24.12.2026 01:00;80;3.2;6.8
MAG;24.12.2026 01:10;90;4.0;7.6
MAG;24.12.2026 01:20;95;5.0;8.0
`

describe('MeteoSwiss SMN Parser', () => {
  it('liest Zeitstempel als UTC', () => {
    expect(parseSmnTime('23.12.2026 23:00')).toBe(Date.UTC(2026, 11, 23, 23, 0))
    expect(parseSmnTime('x')).toBeNull()
  })

  it('wandelt Stundenwerte von km/h in kn um', () => {
    const obs = parseSmnHourlyCsv(hourlyCsv)
    expect(obs).toHaveLength(3)
    expect(obs[0]).toEqual({ t: Date.UTC(2026, 11, 23, 21), mean: 2.2, gust: 3.9, dir: 101 })
    expect(obs[2].mean).toBeNull()
    expect(obs[2].gust).toBe(5.2)
  })

  it('liest 10-Minuten-Werte', () => {
    const obs = parseSmnTenMinCsv(tenMinCsv)
    expect(obs).toHaveLength(5)
    expect(obs[4].gust).toBe(4.3)
  })

  it('fasst 10-Minuten-Werte zu Stunden zusammen (Stempel = Stundenende)', () => {
    const hourly = aggregateTenMinToHourly(parseSmnTenMinCsv(tenMinCsv))
    expect(hourly.map((o) => o.t)).toEqual([Date.UTC(2026, 11, 24, 1), Date.UTC(2026, 11, 24, 1, 20)])
    // 00:10, 00:20, 01:00 -> Mittel (3.2+2.2+3.2)/3 = 2.87 km/h
    expect(hourly[0].mean).toBe(1.5)
    expect(hourly[0].gust).toBe(3.7)
    // angebrochene Stunde bis 01:20
    expect(hourly[1].gust).toBe(4.3)
  })

  it('fuehrt Serien zusammen, ohne vorhandene Werte mit Luecken zu ueberschreiben', () => {
    const a: WindObs[] = [{ t: 1, mean: 3, gust: 5, dir: 0 }]
    const b: WindObs[] = [{ t: 1, mean: null, gust: null, dir: null }, { t: 2, mean: 4, gust: 6, dir: 10 }]
    expect(mergeObs(a, b)).toEqual([{ t: 1, mean: 3, gust: 5, dir: 0 }, { t: 2, mean: 4, gust: 6, dir: 10 }])
  })

  it('entpackt die kompakte JSON-Historie', () => {
    const t0 = Date.UTC(2026, 11, 1)
    const obs = expandHistoryJson(
      { generatedAt: '', stations: { MAG: { t0: new Date(t0).toISOString(), mean: [1, 2], gust: [3, null], dir: [10, 20] } } },
      'MAG',
    )
    expect(obs).toEqual([
      { t: t0, mean: 1, gust: 3, dir: 10 },
      { t: t0 + H, mean: 2, gust: null, dir: 20 },
    ])
    expect(expandHistoryJson({ generatedAt: '', stations: {} }, 'OTL')).toEqual([])
  })
})

describe('Zeitfenster und Referenzwerte', () => {
  const now = Date.UTC(2026, 11, 24, 12)
  const obs: WindObs[] = []
  for (let i = 40 * 24; i >= 0; i--) {
    const t = now - i * H
    obs.push({ t, mean: i === 5 ? 20 : i === 100 ? 12 : 4, gust: i === 10 ? 34 : i === 200 ? 25 : 7, dir: 180 })
  }

  it('schneidet 72 h, 7 T und 30 T', () => {
    expect(sliceWindow(obs, '72h', now)).toHaveLength(73)
    expect(sliceWindow(obs, '7d', now)).toHaveLength(7 * 24 + 1)
    expect(sliceWindow(obs, '30d', now)).toHaveLength(30 * 24 + 1)
  })

  it('findet Max Boeen, Max Mittelwind mit Zeitpunkt und Schnitt', () => {
    const s72 = computeRefStats(sliceWindow(obs, '72h', now))
    expect(s72.maxGust).toBe(34)
    expect(s72.maxGustAt).toBe(now - 10 * H)
    expect(s72.maxMean).toBe(20)
    expect(s72.maxMeanAt).toBe(now - 5 * H)
    const s7 = computeRefStats(sliceWindow(obs, '7d', now))
    expect(s7.maxMean).toBe(20)
    const s30 = computeRefStats(sliceWindow(obs, '30d', now))
    expect(s30.maxGust).toBe(34)
    expect(s30.avgMean).toBeGreaterThanOrEqual(4)
    expect(s30.avgMean).toBeLessThan(4.2)
  })

  it('liefert leere Kennzahlen ohne Daten', () => {
    expect(computeRefStats([])).toMatchObject({ count: 0, maxGust: null, maxMean: null, avgMean: null })
  })
})
