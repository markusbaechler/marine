// v49 · Strömung am Tauchplatz: aktuelle Stunde, 24-h-Fenster, Gezeiten aus dem Modell-Meeresspiegel.
import { describe, expect, it } from 'vitest'
import type { MvConditionsBundle, MvHourlyPoint } from './conditions'
import {
  channelRuleOfThumb,
  currentHourIndex,
  forecastWindow,
  setsTowardLabel,
  summarizeSiteCurrent,
  tideEvents,
  tidePhaseAt,
} from './siteCurrent'

const T0 = Date.UTC(2026, 11, 30, 0, 0) // 05.00 Uhr MVT

function pt(i: number, kn: number | null, dir: number | null, msl: number | null): MvHourlyPoint {
  return {
    utcMs: T0 + i * 3600_000,
    windGfsKn: null, gustGfsKn: null, windDirGfsDeg: null, precipGfsMm: null,
    windEcmwfKn: null, gustEcmwfKn: null, windDirEcmwfDeg: null, precipEcmwfMm: null,
    currentKn: kn, currentDirToDeg: dir, seaLevelMslM: msl, sstC: null,
    waveHeightM: null, wavePeriodS: null, waveDirDeg: null,
    swellHeightM: null, swellPeriodS: null, swellDirDeg: null,
  }
}

// Halbtägige Gezeit, Periode 12 h, Hochwasser bei Stunde 3 und 15, Niedrigwasser bei 9 und 21.
const points = Array.from({ length: 48 }, (_, i) =>
  pt(i, i === 7 ? null : 0.4 + (i % 5) * 0.1, 45, Math.round(Math.cos(((i - 3) / 12) * 2 * Math.PI) * 400) / 1000)
)

const bundle: MvConditionsBundle = {
  siteId: 'test', lat: 4, lon: 72.8, fetchedAtUtcMs: T0 + 5 * 3600_000,
  weatherModelsAvailable: [], marineAvailable: true, points,
  staleStatus: 'fresh', errorNote: null, retryAfterSec: null, fromCache: false, attributions: [],
}

describe('siteCurrent v49', () => {
  it('findet die aktuelle Stunde statt des Serienbeginns', () => {
    expect(currentHourIndex(points, T0 + 5 * 3600_000 + 20 * 60_000)).toBe(5)
    expect(currentHourIndex(points, T0 - 3600_000)).toBe(0)
    expect(currentHourIndex([], T0)).toBe(-1)
  })

  it('liefert ein 24-h-Fenster ab jetzt', () => {
    const w = forecastWindow(points, T0 + 5 * 3600_000, 24)
    expect(w).toHaveLength(25)
    expect(w[0].utcMs).toBe(T0 + 5 * 3600_000)
  })

  it('erkennt Hoch- und Niedrigwasser', () => {
    const t = tideEvents(points)
    expect(t.slice(0, 4).map((e) => [e.kind, (e.utcMs - T0) / 3600_000])).toEqual([
      ['high', 3], ['low', 9], ['high', 15], ['low', 21],
    ])
  })

  it('ignoriert fehlende Meeresspiegelwerte statt sie als 0 zu lesen', () => {
    const gap = points.map((p, i) => (i === 9 ? { ...p, seaLevelMslM: null } : p))
    expect(tideEvents(gap).some((e) => e.kind === 'low' && e.utcMs === T0 + 9 * 3600_000)).toBe(false)
    expect(tidePhaseAt(gap, 9)).toBeNull()
  })

  it('bestimmt die Gezeitenphase', () => {
    expect(tidePhaseAt(points, 5)).toBe('falling')
    expect(tidePhaseAt(points, 11)).toBe('rising')
  })

  it('fasst den Platz zusammen: nächstes Hoch-/Niedrigwasser ab jetzt', () => {
    const s = summarizeSiteCurrent(bundle, T0 + 5 * 3600_000)!
    expect(s.now?.utcMs).toBe(T0 + 5 * 3600_000)
    expect((s.nextLow!.utcMs - T0) / 3600_000).toBe(9)
    expect((s.nextHigh!.utcMs - T0) / 3600_000).toBe(15)
    expect(s.phase).toBe('falling')
    expect(s.maxKn).toBeGreaterThan(0)
    expect(summarizeSiteCurrent(null)).toBeNull()
    expect(summarizeSiteCurrent({ ...bundle, points: [] })).toBeNull()
  })

  it('beschriftet Richtung und Faustregel ehrlich', () => {
    expect(setsTowardLabel(45, 'de')).toBe('setzt nach Nordosten (45°)')
    expect(setsTowardLabel(null, 'de')).toBeNull()
    expect(channelRuleOfThumb('rising', 'de')).toContain('Faustregel')
    expect(channelRuleOfThumb('slack', 'de')).toBeNull()
  })
})
