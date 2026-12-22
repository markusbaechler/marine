import { describe, expect, it } from 'vitest'
import { evaluateAutoAdvance } from './autoAdvance'
import { defaultRouteName, deleteSavedRoute, routeTotalNm, upsertSavedRoute } from './savedRoutes'
import { evaluateLagoStormStatus, parseSmnLatestRow } from './lagoWarning'

const wps = [
  { id: 'wp1', name: 'Ascona', lat: 46.154, lon: 8.773 },
  { id: 'wp2', name: 'Brissago', lat: 46.119, lon: 8.712 },
  { id: 'wp3', name: 'Cannobio', lat: 46.063, lon: 8.698 },
]

describe('Auto-Advance bei Wegpunkt-Ankunft', () => {
  it('schaltet bei <= 100 m automatisch zum naechsten Wegpunkt weiter', () => {
    const res = evaluateAutoAdvance({
      pos: { lat: 46.1544, lon: 8.773 }, // ~44 m noerdlich von WP 1
      waypoints: wps,
      activeIndex: 0,
      enabled: true,
    })
    expect(res.action).toBe('advance')
    if (res.action === 'advance') {
      expect(res.nextIndex).toBe(1)
      expect(res.reachedWp.id).toBe('wp1')
      expect(res.nextWp.id).toBe('wp2')
    }
  })

  it('bleibt ruhig ausserhalb des 100-m-Radius oder wenn deaktiviert', () => {
    expect(
      evaluateAutoAdvance({ pos: { lat: 46.156, lon: 8.773 }, waypoints: wps, activeIndex: 0, enabled: true }).action,
    ).toBe('none')
    expect(
      evaluateAutoAdvance({ pos: { lat: 46.154, lon: 8.773 }, waypoints: wps, activeIndex: 0, enabled: false }).action,
    ).toBe('none')
  })

  it('meldet Ziel erreicht beim letzten Wegpunkt nur einmal (Cooldown via lastArrivedId)', () => {
    const first = evaluateAutoAdvance({
      pos: { lat: 46.0631, lon: 8.698 },
      waypoints: wps,
      activeIndex: 2,
      enabled: true,
      lastArrivedId: null,
    })
    expect(first.action).toBe('arrived')
    const second = evaluateAutoAdvance({
      pos: { lat: 46.0631, lon: 8.698 },
      waypoints: wps,
      activeIndex: 2,
      enabled: true,
      lastArrivedId: 'wp3',
    })
    expect(second.action).toBe('none')
  })
})

describe('Gespeicherte Toerns (Routen-Bibliothek)', () => {
  it('erzeugt Standardnamen, speichert, aktualisiert und loescht sauber', () => {
    expect(defaultRouteName(wps)).toBe('Ascona → Cannobio')
    expect(routeTotalNm(wps)).toBeGreaterThan(5)

    const { routes: r1, saved: s1 } = upsertSavedRoute([], { name: '', waypoints: wps, now: 1000 })
    expect(r1).toHaveLength(1)
    expect(s1.name).toBe('Ascona → Cannobio')

    const { routes: r2 } = upsertSavedRoute(r1, { id: s1.id, name: 'Sonntagsrunde', waypoints: wps.slice(0, 2), now: 2000 })
    expect(r2).toHaveLength(1)
    expect(r2[0].name).toBe('Sonntagsrunde')
    expect(r2[0].waypoints).toHaveLength(2)

    const r3 = deleteSavedRoute(r2, s1.id)
    expect(r3).toHaveLength(0)
  })
})

describe('Lago Maggiore Sturmwarnungs-Indikator (MeteoSwiss SMN + ICON-CH2)', () => {
  const sampleCsv = [
    'station_abbr;reference_timestamp;fu3010z0;fu3010z1',
    'OTL;22.12.2026 17:10;12.0;24.1',
    'OTL;22.12.2026 17:20;18.5;50.0',
  ].join('\n')

  it('parst die juengste SMN-Messzeile und rechnet km/h in kn um', () => {
    const row = parseSmnLatestRow(sampleCsv, 'Locarno-Monti')
    expect(row).not.toBeNull()
    expect(row!.station).toBe('OTL')
    expect(row!.windKn).toBeCloseTo(10.0, 1)
    expect(row!.gustKn).toBeCloseTo(27.0, 1)
  })

  it('klassifiziert Keine Warnung / Starkwind (>=25 kn) / Sturm (>=33 kn)', () => {
    const calm = evaluateLagoStormStatus({ smnStations: [], forecastGustKn: 14 })
    expect(calm.level).toBe('none')

    const strong = evaluateLagoStormStatus({
      smnStations: [parseSmnLatestRow(sampleCsv, 'Locarno-Monti')!],
      forecastGustKn: 18,
    })
    expect(strong.level).toBe('strong_wind')
    expect(strong.peakGustKn).toBe(27)
    expect(strong.peakStation).toBe('Locarno-Monti')

    const storm = evaluateLagoStormStatus({ smnStations: [], forecastGustKn: 36 })
    expect(storm.level).toBe('storm')
  })
})
