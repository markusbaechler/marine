import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  bestMonthsForSite,
  CURATED_DIVE_SITES,
  filterDiveSites,
  findNearbyDiveSites,
  parseGlobalDiveDb,
  type GlobalDiveDbPayload,
} from './diveSites'
import { normalizeChartStyle } from './chartStyle'

describe('3-Modi Chart-Style & globale Tauchplatz-Datenbank (v44)', () => {
  it('waehlt den korrekten Standard-Kartenstil pro Revier (See / Meer / Tauchen)', () => {
    expect(normalizeChartStyle(null, 'lago')).toBe('satellite') // v48: Satellit als Standard
    expect(normalizeChartStyle(null, 'sea')).toBe('satellite') // v48: Satellit als Standard
    expect(normalizeChartStyle(null, 'dive')).toBe('satellite')
    expect(normalizeChartStyle('ocean', 'dive')).toBe('ocean')
  })

  it('laedt und parst die globale Open-Data-Tauchplatz-Datenbank (> 5000 Spots)', () => {
    const filePath = path.resolve(process.cwd(), 'public/data/dive-sites-global.json')
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as GlobalDiveDbPayload
    expect(raw.v).toBe(1)
    expect(raw.counts.total).toBeGreaterThan(5000)
    expect(raw.counts.maldives).toBeGreaterThan(200)
    expect(raw.counts.curated).toBe(CURATED_DIVE_SITES.length)

    const parsed = parseGlobalDiveDb(raw)
    expect(parsed.length).toBeGreaterThan(5000)
    const kudarah = parsed.find((s) => s.id === 'mv-sa-kudarah-thila')
    expect(kudarah?.name).toBe('Kudarah Thila')
    expect(kudarah?.country).toBe('Malediven')
  })

  it('filtert Tauchplaetze sauber nach Typ, Schwierigkeit und Suchbegriff', () => {
    const thilas = filterDiveSites(CURATED_DIVE_SITES, { type: 'thila' })
    expect(thilas.length).toBeGreaterThan(20)
    expect(thilas.every((s) => s.siteType === 'thila')).toBe(true)

    const advChannels = filterDiveSites(CURATED_DIVE_SITES, { type: 'channel', difficulty: 'advanced' })
    expect(advChannels.length).toBeGreaterThan(5)
    expect(advChannels.every((s) => s.siteType === 'channel' && s.difficulty === 'advanced')).toBe(true)

    const mantaSearch = filterDiveSites(CURATED_DIVE_SITES, { query: 'Manta' })
    expect(mantaSearch.length).toBeGreaterThan(8)
  })

  it('berechnet naechste Tauchplaetze nach Distanz ohne Selbsttreffer', () => {
    const dhangethi = CURATED_DIVE_SITES.find((s) => s.id === 'mv-sa-dhangethi-thila')!
    const nearby = findNearbyDiveSites(dhangethi, CURATED_DIVE_SITES, 4)
    expect(nearby).toHaveLength(4)
    expect(nearby.every((n) => n.site.id !== dhangethi.id)).toBe(true)
    expect(nearby[0].distKm).toBeLessThanOrEqual(nearby[1].distKm)
    expect(nearby[1].distKm).toBeLessThanOrEqual(nearby[2].distKm)
    expect(nearby[0].distNm).toBeLessThan(3)
  })

  it('liefert Saison-Monate fuer kuratierte Spots', () => {
    const hanifaru = CURATED_DIVE_SITES.find((s) => s.id === 'mv-baa-hanifaru')!
    expect(bestMonthsForSite(hanifaru)).toContain(8)
    expect(fs.readFileSync(path.resolve(process.cwd(),'src/components/DiveConditionsSheet.tsx'),'utf8')).not.toContain('indiveSearchUrl')
  })

  it('hat 0 kuratierte Tauchplaetze auf 50m-Festland-Polygonen', () => {
    const landPath = path.resolve(process.cwd(), 'public/data/world-land-50m.json')
    const land = JSON.parse(fs.readFileSync(landPath, 'utf8')) as { b: number[]; p: number[][] }[]

    function pip(lon: number, lat: number, ring: number[][]): boolean {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0]
        const yi = ring[i][1]
        const xj = ring[j][0]
        const yj = ring[j][1]
        const inter = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi
        if (inter) inside = !inside
      }
      return inside
    }

    const onLand = CURATED_DIVE_SITES.filter((s) =>
      land.some((item) => {
        const [minLon, minLat, maxLon, maxLat] = item.b
        if (s.lon < minLon || s.lon > maxLon || s.lat < minLat || s.lat > maxLat) return false
        return pip(s.lon, s.lat, item.p)
      })
    )
    expect(onLand.map((s) => s.id)).toEqual([])
  })
})
