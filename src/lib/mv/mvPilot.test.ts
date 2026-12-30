import { describe, expect, it, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  accessStatusLabel,
  canPlanScubaDive,
  filterMvSites,
  formatMvDepthSummary,
  haversineKm,
  resolveLegacyId,
  validateSitesPayload,
} from './catalog'
import {
  computeStaleStatus,
  consumeOpenMeteoBudget,
  degToCompass,
  fetchMvConditions,
  formatCurrentDescription,
  formatMaldivesDateTime,
  kmhToKn,
  mergeOpenMeteoSeries,
  resetOpenMeteoBudgetForTests,
  safeNum,
} from './conditions'
import {
  deduplicateOccurrences,
  evaluateSpeciesForSite,
  isSeasonComparisonAllowed,
  isWithinLocalRadius,
} from './species'
import { parseGarminFitFile } from './fitParser'
import {
  clearMemoryStoresForTests,
  deleteLocalDive,
  exportPrivateMvData,
  listLocalDives,
  migrateLegacyFavorites,
  saveLocalDive,
} from './diveLogDb'
import type { MvLegacyMapPayload, MvSitesPayload, MvSpeciesPayload } from './types'

const sitesData = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public/data/mv/sites.v2.json'), 'utf8')
) as MvSitesPayload
const legacyMap = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public/data/mv/legacy-map.json'), 'utf8')
) as MvLegacyMapPayload
const speciesData = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public/data/mv/species-summary.json'), 'utf8')
) as MvSpeciesPayload

describe('Malediven-Pilot · Abnahmekriterien 1–10', () => {
  beforeEach(() => {
    clearMemoryStoresForTests()
    resetOpenMeteoBudgetForTests()
  })

  it('Kriterium 1: Alle 246 Alt-IDs und alle OSM-Zusatzobjekte entschieden (0 pending)', () => {
    expect(legacyMap.totalLegacyIds).toBe(246)
    expect(legacyMap.entries).toHaveLength(246)
    const allowed = new Set(['keep', 'merge', 'hold', 'exclude'])
    for (const e of legacyMap.entries) {
      expect(allowed.has(e.decision)).toBe(true)
      expect(e.reason.length).toBeGreaterThan(5)
      expect(e.reviewDate).toBe('2026-12-30')
    }
    const osmCsv = fs.readFileSync(path.resolve(process.cwd(), 'docs/maldives/osm-abgleich-mv.csv'), 'utf8')
    expect(osmCsv).not.toContain(',"pending",')
    expect(osmCsv.trim().split('\n').length).toBeGreaterThanOrEqual(189)
  })

  it('Kriterium 2: Fish Head, Maaya/Mayaa Thila, Kudarah, beide Manta Points & Nord-Lücke', () => {
    const fishHead = sitesData.sites.find((s) => s.siteId === 'mv-aa-fish-head')!
    expect(fishHead).toBeDefined()
    expect(fishHead.atoll).toBe('North Ari Atoll')
    expect(fishHead.adminRegion).toContain('Alifu Alifu')

    const mayaaHits = filterMvSites(sitesData.sites, { query: 'Mayaa' })
    expect(mayaaHits.some((s) => s.siteId === 'mv-aa-maaya-thila')).toBe(true)

    const kudarah = sitesData.sites.find((s) => s.siteId === 'mv-ad-kudarah-thila')!
    expect(kudarah.adminRegion).toContain('Alifu Dhaalu')

    const mantaPoints = filterMvSites(sitesData.sites, { query: 'Manta Point' })
    expect(mantaPoints.length).toBeGreaterThanOrEqual(2)
    expect(mantaPoints.some((s) => s.siteId === 'mv-sa-rangali-madivaru')).toBe(true)
    expect(mantaPoints.some((s) => s.siteId === 'mv-nm-lankan-manta')).toBe(true)
    expect(new Set(mantaPoints.map((s) => s.atoll)).size).toBeGreaterThanOrEqual(2)
    expect(mantaPoints.every((s) => !canPlanScubaDive(s).allowed)).toBe(true)
    expect(new Set(mantaPoints.map((s) => s.identitySource)).size).toBe(mantaPoints.length)
    // Wiederhergestellt: Die beiden ursprünglichen Manta Points bleiben getrennt und ohne bestätigte Position.
    const rangaliManta = sitesData.sites.find((s) => s.siteId === 'mv-sa-rangali-madivaru')!
    const lankanManta = sitesData.sites.find((s) => s.siteId === 'mv-nm-lankan-manta')!
    expect(rangaliManta.atoll).not.toBe(lankanManta.atoll)
    expect(rangaliManta.identitySource).not.toBe(lankanManta.identitySource)
    expect(rangaliManta.legacyIds.some((id) => lankanManta.legacyIds.includes(id))).toBe(false)
    expect(lankanManta.positions).toHaveLength(0)
    expect(rangaliManta.positions.every((p) => p.type !== 'reef' && p.type !== 'entry')).toBe(true)
    expect([rangaliManta, lankanManta].every((s) => !canPlanScubaDive(s).allowed)).toBe(true)

    // Fuvahmulah, Addu & amtlich belegte Nord-MPAs auffindbar; Huvadhu-Lücke offen ausgewiesen
    expect(filterMvSites(sitesData.sites, { query: 'Fuvahmulah' }).length).toBeGreaterThanOrEqual(2)
    expect(filterMvSites(sitesData.sites, { query: 'Addu' }).length).toBeGreaterThanOrEqual(2)
    expect(filterMvSites(sitesData.sites, { query: 'Haa Alifu' }).some((s) => s.siteId === 'mv-ha-bilehdhoo-thila')).toBe(true)
    expect(filterMvSites(sitesData.sites, { query: 'Haa Dhaalu' }).some((s) => s.siteId === 'mv-hdh-finey-thila')).toBe(true)
    expect(filterMvSites(sitesData.sites, { query: 'Huvadhu' })).toHaveLength(0)
    expect(sitesData.coverageGaps.some((g) => g.adminRegion.includes('Haa Alifu'))).toBe(true)
    expect(sitesData.coverageGaps.some((g) => g.atoll.includes('Huvadhu'))).toBe(true)
  })

  it('Kriterium 3: Belegbare Tiefen, keine pauschalen 6–25 m, Widerspruch bei Kudarah erhalten', () => {
    const maaya = sitesData.sites.find((s) => s.siteId === 'mv-aa-maaya-thila')!
    expect(formatMvDepthSummary(maaya, 'de')).toContain('7–12')

    const kudarah = sitesData.sites.find((s) => s.siteId === 'mv-ad-kudarah-thila')!
    expect(formatMvDepthSummary(kudarah, 'de')).toBe('Keine Daten')
    expect(kudarah.positions).toHaveLength(0)
    expect(kudarah.conflicts.some((c) => c.field === 'depth')).toBe(true)

    const withSingle = structuredClone(maaya)
    withSingle.depths.observedMaxDepthM = { ...maaya.depths.reefTopM!, source: 'Synthetic test', value: 22 }
    expect(formatMvDepthSummary(withSingle, 'de')).toContain('Einzelwert max. 22 m')
  })

  it('Kriterium 4: Hanifaru Bay ist snorkel_only (Planung gesperrt); MPA mit Tauchzugang getrennt darstellbar', () => {
    const hanifaru = sitesData.sites.find((s) => s.siteId === 'mv-b-hanifaru-bay')!
    expect(hanifaru.accessStatus).toBe('snorkel_only')
    expect(accessStatusLabel(hanifaru.accessStatus, 'de')).toBe('Nur Schnorcheln')
    expect(canPlanScubaDive(hanifaru).allowed).toBe(false)

    const fishHead = sitesData.sites.find((s) => s.siteId === 'mv-aa-fish-head')!
    expect(fishHead.protectedStatus.isProtected).toBe(true)
    expect(fishHead.accessStatus).toBe('unknown')
    expect(canPlanScubaDive(fishHead).allowed).toBe(false)
    // Positive and negative controls are synthetic and never included in the catalogue.
    const allowed = structuredClone(fishHead)
    allowed.accessStatus = 'scuba_allowed'
    allowed.accessEvidence = {
      source: 'https://example.invalid/permit',
      checkedAt: '2025-01-01',
      validFrom: '2025-01-01',
      validUntil: '2099-12-31',
      conditionsMet: true,
    }
    allowed.positions[0].type = 'reef'
    allowed.positions[0].evidence.verificationStatus = 'confirmed'
    expect(canPlanScubaDive(allowed).allowed).toBe(true)
    allowed.accessEvidence.conditionsMet = false
    expect(canPlanScubaDive(allowed).allowed).toBe(false)
    allowed.accessEvidence.conditionsMet = true
    allowed.accessEvidence.validUntil = '2025-12-31'
    expect(canPlanScubaDive(allowed).allowed).toBe(false)
  })

  it('Kriterium 5: Umrechnung, Strömungsrichtung, Zeitzone, Null-Schutz, Modellvergleich, HTTP 429 & Abort', async () => {
    expect(kmhToKn(1.852)).toBeCloseTo(1, 6)
    expect(kmhToKn(null)).toBeNull()
    expect(kmhToKn(0)).toBe(0)
    expect(safeNum(null)).toBeNull()

    expect(degToCompass(90, 'de')).toBe('Osten')
    expect(formatCurrentDescription(1.2, 90, '14.00 Uhr', 'de')).toContain('nach Osten')
    expect(formatCurrentDescription(0, 90, '14.00 Uhr', 'de')).toContain('0 kn')
    expect(formatCurrentDescription(null, null, '14.00 Uhr', 'de')).toBe(
      'Keine Strömungsdaten für 14.00 Uhr. Bedingungen vor Ort mit der Tauchbasis klären.'
    )

    // 19:00 UTC -> 00:00 Folgetag in Indian/Maldives (UTC+5)
    const fmt = formatMaldivesDateTime(Date.UTC(2026, 11, 29, 19, 0, 0), 'de')
    expect(fmt.dateLabel).toBe('30.12.2026')
    expect(fmt.timeLabel).toBe('00.00 Uhr')

    // Datenalter-Schwellen: 1h stale, 6h historical
    const now = Date.UTC(2026, 11, 29, 12, 0, 0)
    expect(computeStaleStatus(now - 30 * 60_000, now)).toBe('fresh')
    expect(computeStaleStatus(now - 90 * 60_000, now)).toBe('stale')
    expect(computeStaleStatus(now - 7 * 3600_000, now)).toBe('historical')

    // Modellvergleich GFS vs ECMWF & null bleibt null
    const merged = mergeOpenMeteoSeries(
      'mv-aa-fish-head',
      3.9378,
      72.9152,
      {
        hourly_units: { wind_speed_10m_gfs_seamless: 'kn', wind_speed_10m_ecmwf_ifs025: 'kn' },
        hourly: {
          time: [1767000000],
          wind_speed_10m_gfs_seamless: [12],
          wind_gusts_10m_gfs_seamless: [16],
          wind_direction_10m_gfs_seamless: [270],
          precipitation_gfs_seamless: [0],
          wind_speed_10m_ecmwf_ifs025: [8],
          wind_gusts_10m_ecmwf_ifs025: [11],
          wind_direction_10m_ecmwf_ifs025: [260],
          precipitation_ecmwf_ifs025: [0.2],
        },
      },
      {
        hourly_units: { ocean_current_velocity: 'km/h' },
        hourly: {
          time: [1767000000],
          ocean_current_velocity: [null],
          ocean_current_direction: [null],
          sea_level_height_msl: [0.25],
          sea_surface_temperature: [28.4],
          wave_height: [0.8],
          wave_period: [6],
          wave_direction: [250],
          swell_wave_height: [0.6],
          swell_wave_direction: [210],
          swell_wave_period: [11],
        },
      },
      now
    )
    expect(merged.weatherModelsAvailable).toEqual(['NOAA GFS', 'ECMWF IFS'])
    expect(merged.points[0].windGfsKn).toBe(12)
    expect(merged.points[0].windEcmwfKn).toBe(8)
    expect(merged.points[0].currentKn).toBeNull()

    // HTTP 429 mit Retry-After testen
    const mock429 = (async () =>
      new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '120' } })) as unknown as typeof fetch
    const res429 = await fetchMvConditions('test-429', 3.55, 72.9, { fetchImpl: mock429, forceRefresh: true })
    expect(res429.retryAfterSec).toBe(120)
    expect(res429.errorNote).toContain('429')

    // AbortController bei schnellem Platzwechsel
    const ac = new AbortController()
    ac.abort()
    await expect(
      fetchMvConditions('test-abort', 3.55, 72.9, { signal: ac.signal, fetchImpl: mock429, forceRefresh: true })
    ).rejects.toThrow()
  })

  it('Kriterium 6: Tierwelt-Deduplizierung, Radius inkl. Unsicherheit, 9-Tage-Grenze & Schutz sensibler Arten', () => {
    const dedup = deduplicateOccurrences([
      { occurrenceID: 'https://inat.org/obs/1', key: 1 },
      { occurrenceID: 'https://inat.org/obs/1', key: 2 },
      { occurrenceID: 'https://inat.org/obs/2', key: 3 },
    ])
    expect(dedup).toHaveLength(2)

    expect(isWithinLocalRadius(4.9, 200, 5)).toBe(false)
    expect(isWithinLocalRadius(4.8, 200, 5)).toBe(true)
    expect(isWithinLocalRadius(1.0, null, 5)).toBe(false)

    expect(isSeasonComparisonAllowed(9, 5)).toBe(false)
    expect(isSeasonComparisonAllowed(10, 1)).toBe(false)
    expect(isSeasonComparisonAllowed(10, 2)).toBe(true)

    // Sensible Arten haben 0 Rohkoordinaten
    for (const sp of speciesData.species) {
      if (sp.sensitive) expect(sp.localPoints).toHaveLength(0)
    }
    const fishHead = sitesData.sites.find((s) => s.siteId === 'mv-aa-fish-head')!
    const evalSp = evaluateSpeciesForSite(fishHead, speciesData, 5)
    expect(evalSp.length).toBeGreaterThan(0)
    // Grauer Riffhai (9 Beobachtungstage in MV) darf keinen Saisonvergleich haben
    const greyReef = speciesData.species.find((s) => s.scientificName === 'Carcharhinus amblyrhynchos')
    if (greyReef && greyReef.observationDays < 10) {
      expect(greyReef.seasonEligible).toBe(false)
      expect(greyReef.monthlyObservationDays).toBeNull()
    }
  })

  it('Kriterium 8: Beschädigte Datenversion abgelehnt; SW enthält kein tile.openstreetmap.org', () => {
    expect(validateSitesPayload(null)).toBeNull()
    expect(validateSitesPayload({ v: 1, sites: [] })).toBeNull()
    expect(validateSitesPayload({ v: 2, region: 'MV', sites: [] })).toBeNull()
    expect(validateSitesPayload(sitesData)).not.toBeNull()

    const swSrc = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
    expect(swSrc).toContain('marine-shell-v48-')
    expect(swSrc).not.toContain("'tile.openstreetmap.org'")
  })

  it('Kriterium 9: Synthetisches FIT mit & ohne GPS, Dublette, beschädigte Datei, Export, Löschen & Legacy-Migration', async () => {
    const fitWithGps = buildSyntheticFitDive({
      maxDepthM: 26.4,
      avgDepthM: 15.1,
      durationSec: 2880,
      minTempC: 28,
      lat: 3.9379,
      lon: 72.9153,
    })
    const parsed1 = await parseGarminFitFile(fitWithGps)
    expect(parsed1.maxDepthM).toBe(26.4)
    expect(parsed1.durationSec).toBe(2880)
    expect(parsed1.minTempC).toBe(28)
    expect(parsed1.startLat).toBeCloseTo(3.9379, 3)
    expect(parsed1.profileSamples.length).toBeGreaterThanOrEqual(5)

    const fitNoGps = buildSyntheticFitDive({ maxDepthM: 18.2, lat: null, lon: null })
    const parsed2 = await parseGarminFitFile(fitNoGps)
    expect(parsed2.startLat).toBeNull()
    expect(parsed2.startLon).toBeNull()

    // Beschädigte Datei abweisen
    const corrupt = new TextEncoder().encode('NOT_A_FIT_FILE_1234567890').buffer
    await expect(parseGarminFitFile(corrupt)).rejects.toThrow()

    // Speichern, Dublette abweisen, Export, Löschen
    const save1 = await saveLocalDive({
      id: 'd1',
      checksum: parsed1.checksum,
      source: 'fit',
      siteId: 'mv-aa-fish-head',
      siteConfirmed: true,
      startedAtUtc: parsed1.startedAtUtc,
      durationSec: parsed1.durationSec,
      maxDepthM: parsed1.maxDepthM,
      avgDepthM: parsed1.avgDepthM,
      minTempC: parsed1.minTempC,
      startLat: parsed1.startLat,
      startLon: parsed1.startLon,
      profileSamples: parsed1.profileSamples,
      visibilityM: 20,
      currentNote: 'mittel',
      speciesSeen: [],
      notes: 'Synthetischer Test',
      createdAtUtc: new Date().toISOString(),
    })
    expect(save1.saved).toBe(true)
    const saveDup = await saveLocalDive({
      id: 'd2',
      checksum: parsed1.checksum,
      source: 'fit',
      siteId: 'mv-aa-fish-head',
      siteConfirmed: true,
      startedAtUtc: parsed1.startedAtUtc,
      durationSec: parsed1.durationSec,
      maxDepthM: parsed1.maxDepthM,
      avgDepthM: parsed1.avgDepthM,
      minTempC: parsed1.minTempC,
      startLat: parsed1.startLat,
      startLon: parsed1.startLon,
      profileSamples: parsed1.profileSamples,
      visibilityM: null,
      currentNote: '',
      speciesSeen: [],
      notes: '',
      createdAtUtc: new Date().toISOString(),
    })
    expect(saveDup.duplicate).toBe(true)

    const exp = JSON.parse(await exportPrivateMvData())
    expect(exp.dives).toHaveLength(1)
    await deleteLocalDive('d1')
    expect(await listLocalDives()).toHaveLength(0)

    // Legacy-ID-Migration nach Merge & Hold
    expect(resolveLegacyId('mv-sa-fish-head', legacyMap).targetSiteId).toBe('mv-aa-fish-head')
    expect(resolveLegacyId('osm-8584458547', legacyMap).targetSiteId).toBe('mv-aa-fish-head')
    expect(resolveLegacyId('mv-sa-maaya-thila', legacyMap).status).toBe('needs_clarification')
    const mig = migrateLegacyFavorites(['mv-sa-fish-head', 'mv-sa-maaya-thila'], legacyMap)
    expect(mig.resolvedIds).toContain('mv-aa-fish-head')
    expect(mig.unresolvedIds.some((u) => u.legacyId === 'mv-sa-maaya-thila')).toBe(true)
  })

  it('Kriterium 10: Open-Meteo Budgetlimit & keine unzulässigen Zeichen/Klassen im Piloten', () => {
    for (let i = 0; i < 15; i++) {
      expect(consumeOpenMeteoBudget(2, 1_700_000_000_000).allowed).toBe(true)
    }
    expect(consumeOpenMeteoBudget(2, 1_700_000_000_000).allowed).toBe(false)

    // Keine dark:-Klassen und kein ß in neuen MV-Dateien
    const mvFiles = [
      'src/screens/MvDivePilotScreen.tsx',
      'src/components/mv/MvMap.tsx',
      'src/components/mv/MvSiteDetail.tsx',
      'src/lib/mv/catalog.ts',
      'src/lib/mv/conditions.ts',
      'src/lib/mv/species.ts',
    ]
    for (const rel of mvFiles) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')
      expect(src).not.toContain('ß')
      expect(src).not.toContain('dark:')
      expect(src.toLowerCase()).not.toContain('indive.io')
    }
  })
})

import { Encoder, Profile } from '@garmin/fitsdk'
function buildSyntheticFitDive({ maxDepthM, avgDepthM = 10, durationSec = 1200, minTempC = 24, lat, lon }) {
  const enc = new Encoder(),
    n = Profile.MesgNum
  const start = new Date('2026-12-28T08:30:00Z'),
    end = new Date(+start + 1000 * durationSec)
  enc.onMesg(n.FILE_ID, { type: 'activity', manufacturer: 'development', product: 1, timeCreated: start })
  for (const i of [0, 1, 2, 3, 4])
    enc.onMesg(n.RECORD, { timestamp: new Date(+start + durationSec * 250 * i), depth: [0, 10, maxDepthM, 10, 0][i] })
  enc.onMesg(n.SESSION, {
    sport: 'diving',
    startTime: start,
    timestamp: end,
    totalTimerTime: durationSec,
    maxDepth: maxDepthM,
    avgDepth: avgDepthM,
    minTemperature: minTempC,
    ...(lat == null
      ? {}
      : { startPositionLat: Math.round((lat * 2 ** 31) / 180), startPositionLong: Math.round((lon * 2 ** 31) / 180) }),
  })
  return Uint8Array.from(enc.close()).buffer
}
