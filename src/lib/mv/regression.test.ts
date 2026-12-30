import { it, expect, describe, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { Encoder, Decoder, Profile, Stream } from '@garmin/fitsdk'
import { parseGarminFitFile } from './fitParser'
import { canPlanScubaDive, validateSitesPayload, loadMvPilotBundle, getSiteGap, formatPosition } from './catalog'
import { resetOpenMeteoBudgetForTests, toKnotsByUnit, fetchMvConditions, getOpenMeteoBudgetUsage } from './conditions'
import { getCachedGlobalDiveSites, searchDiveSites } from '../diveSites'
import { evaluateSpeciesForSite } from './species'
import { clearMemoryStoresForTests, migrateLegacyFavorites, loadMvFavorites, saveLocalDive, exportPrivateMvData } from './diveLogDb'
const file = (name: string) => readFileSync('public/data/mv/' + name, 'utf8')
const db = JSON.parse(file('sites.v2.json')),
  legacy = JSON.parse(file('legacy-map.json')),
  fauna = JSON.parse(file('species-summary.json'))
const site = (name: string) => db.sites.find((s) => s.name === name)
const bay = site('Hanifaru Bay')
function storage() {
  const m = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  })
  return m
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  resetOpenMeteoBudgetForTests()
})

describe('Access and integrity', () => {
  it.each([undefined, null, 'x', 'unknown', 'permit_required', 'scuba_allowed'])(
    'denies unverified access %s',
    (accessStatus) => {
      expect(canPlanScubaDive({ ...bay, accessStatus }).allowed).toBe(false)
    }
  )
  it('retains the last complete bundle after invalid, mismatched and interrupted updates', async () => {
    storage()
    let mutation = 'none'
    vi.stubGlobal('fetch', async (url: string) => {
      const name = url.split('/').pop()!
      const raw = file(name),
        data = JSON.parse(raw)
      if (mutation === 'partial' && name === 'species-summary.json') return new Response('', { status: 502 })
      if (name === 'sites.v2.json' && mutation !== 'none') {
        const row = data.sites.find((s) => s.siteId === bay.siteId)
        if (mutation === 'missing') delete row.accessStatus
        else row.name = 'Unverified'
        return Response.json(data)
      }
      return new Response(raw)
    })
    expect((await loadMvPilotBundle()).sites?.count).toBe(db.count)
    for (mutation of ['missing', 'checksum', 'partial']) {
      const bundle = await loadMvPilotBundle()
      // v48: «partial» ist HTTP 502 (Netzabruf gescheitert) -> Offline-Rückfall.
      // «missing»/«checksum»: Netzabruf erfolgreich, nur Prüfung gescheitert -> kein Offline-Banner.
      expect(bundle.offlineFallback).toBe(mutation === 'partial')
      expect(bundle.sites?.sites.find((s) => s.siteId === bay.siteId)).toEqual(bay)
    }
  })
  it('rejects partial records and duplicates', () => {
    for (const rows of [
      [bay, bay],
      [{ ...bay, accessStatus: undefined }],
      [{ ...bay, accessStatus: 'nope' }],
      [{ ...bay, positions: [{ lat: 100, lon: 0 }] }],
    ]) {
      expect(validateSitesPayload({ ...db, count: rows.length, sites: rows })).toBeNull()
    }
  })
  it('no default permissions, forced keeps or distance-only merges', () => {
    expect(db.sites.filter((s) => s.accessStatus === 'scuba_allowed' && !s.accessEvidence?.source)).toHaveLength(0)
    expect(legacy.entries.filter((e) => /Nähe < 600|Expliziter Kontroll/.test(e.reason))).toHaveLength(0)
    expect(legacy.entries.filter((e) => e.decision === 'hold').every((e) => e.reason.includes(e.legacyId))).toBe(true)
  })
  it('preserves provenance at Kudarah and Fish Head', () => {
    const k = site('Kudarah Thila')
    expect(k.positions[0]?.accuracyM ?? null).toBeNull()
    expect(canPlanScubaDive(k).allowed).toBe(false)
    const records = JSON.stringify(k.conflicts)
    for (const datum of ['3.5582', '72.9122', '3.558801', '72.923045']) expect(records).toContain(datum)
    const f = site('Fish Head')
    expect(f.depths.legacyUnverifiedRange).toContain('10–30')
    expect(f.depths.reefTopM.value).toContain('10–15')
  })
  it('global navigation hides v1 Maldives', () => {
    expect(searchDiveSites('Hanifaru')).toHaveLength(0)
    expect(getCachedGlobalDiveSites().some((s) => s.id.startsWith('mv-'))).toBe(false)
    expect(getCachedGlobalDiveSites().length).toBeGreaterThan(0)
  })
  it('retains unresolved favorites across restarts', () => {
    storage()
    migrateLegacyFavorites(['mv-sa-maaya-thila', 'mv-sa-fish-head', 'unmapped-v0'], legacy)
    migrateLegacyFavorites(['mv-sa-fish-head'], legacy)
    expect([...loadMvFavorites()]).toContain('mv-aa-fish-head')
    const raw = localStorage.getItem('marine-mv-unresolved-legacy-v2')
    expect(raw).toContain('mv-sa-maaya-thila')
    expect(raw).toContain('unmapped-v0')
  })
  it('distinguishes Haa Dhaalu from Haa Alifu', () =>
    expect(getSiteGap(db.coverageGaps, 'Haa Dhaalu')?.adminRegion).toContain('Dhaalu'))
  it('southern hemisphere', () => expect(formatPosition(-0.3095, 73.4355)).toBe('0.3095° S, 73.4355° E'))
})

function encoded(settings = false, sport = 'diving', gps = false) {
  const n = Profile.MesgNum,
    enc = new Encoder()
  const start = new Date('2026-12-28T08:30:00Z'),
    end = new Date(+start + 2400000)
  enc.onMesg(n.FILE_ID, { manufacturer: 'development', product: 1, timeCreated: start, type: 'activity' })
  if (settings) enc.onMesg(n.DIVE_SETTINGS, { gfLow: 35, gfHigh: 80 })
  for (const [sec, depth, temperature] of [
    [0, 0, 29],
    [1200, 17.5, 27],
    [2400, 0, 29],
  ]) {
    enc.onMesg(n.RECORD, { timestamp: new Date(+start + sec * 1000), depth, temperature })
  }
  enc.onMesg(n.SESSION, {
    sport,
    startTime: start,
    timestamp: end,
    totalTimerTime: 2400,
    totalElapsedTime: 2400,
    avgDepth: 14.3,
    maxDepth: 28.6,
    minTemperature: 24,
    avgTemperature: 28,
    minHeartRate: 51,
    ...(gps ? { startPositionLat: 10000000, startPositionLong: 20000000 } : {}),
  })
  enc.onMesg(n.DIVE_SUMMARY, { avgDepth: 14.3, maxDepth: 28.6, bottomTime: 2280, timestamp: end })
  const bytes = enc.close()
  expect(new Decoder(Stream.fromByteArray(bytes)).checkIntegrity()).toBe(true)
  return Uint8Array.from(bytes).buffer
}
describe('Garmin independent encoder', () => {
  it.each([true, false])('ignores settings and trusts summary (settings: %s)', async (settings) => {
    const r = await parseGarminFitFile(encoded(settings, 'diving', settings))
    expect([r.maxDepthM, r.avgDepthM, r.minTempC, r.durationSec, r.messagesDecoded.diveSummary]).toEqual([
      28.6, 14.3, 24, 2400, 1,
    ])
    expect(r.profileSamples.map((s) => s.tSec)).toEqual([0, 1200, 2400])
    expect(r.startLat !== null).toBe(settings)
  })
  it.each(['short', 'badCRC', 'sport'])('blocks %s', async (what) => {
    const buf = encoded(true, what === 'sport' ? 'running' : 'diving')
    if (what === 'badCRC') new Uint8Array(buf)[buf.byteLength - 1] ^= 1
    await expect(parseGarminFitFile(what === 'short' ? buf.slice(0, -14) : buf)).rejects.toThrow()
  })
})

it('counts distinct days in scope and gates monthly comparisons', () => {
  const s = site('Fish Head'),
    p = s.positions[0]
  const entry = {
    ...fauna.species[0],
    sensitive: false,
    observationDays: 100,
    yearsObserved: 4,
    localPoints: ['2025-01-11', '2025-01-11', '2025-01-21'].map((d) => [p.lat, p.lon, 2, d]),
  }
  const evalLocal = () => evaluateSpeciesForSite(s, { ...fauna, species: [entry] }, 5)[0]
  expect(evalLocal().matchedDays).toBe(2)
  expect(evalLocal().seasonAllowed).toBe(false)
  entry.localPoints.push(...Array.from({ length: 8 }, (_, i) => [p.lat, p.lon, 2, '2026-01-0' + (i + 1)]))
  expect(evalLocal().seasonAllowed).toBe(true)
  expect(evalLocal().monthlyObservationDays?.[0]).toBe(10)
  entry.localPoints = [[p.lat, p.lon, 2, '2025-01']]
  expect(evalLocal()?.scope).not.toBe('local')
})
it('rejects unrecognised wind/current units', () => {
  expect(toKnotsByUnit(7, 'furlong')).toBeNull()
  expect(toKnotsByUnit(7, undefined)).toBeNull()
})
it('enforces Retry-After per upstream, across sites and manual refresh', async () => {
  storage()
  vi.useFakeTimers()
  const calls: string[] = []
  const fetchImpl = async (url: string) => {
    const host = new URL(url).host
    calls.push(host)
    return new Response('', { status: 429, headers: { 'Retry-After': host.startsWith('marine') ? '60' : '120' } })
  }
  const load = (id: string) => fetchMvConditions(id, 3, 72, { fetchImpl, forceRefresh: true })
  await load('a')
  await load('b')
  expect(calls).toHaveLength(2)
  vi.advanceTimersByTime(61000)
  await load('c')
  expect(calls).toHaveLength(3)
  expect(calls[2]).toMatch(/^marine/)
  vi.advanceTimersByTime(59000)
  await load('d')
  expect(calls).toHaveLength(4)
  expect(calls[3]).toBe('api.open-meteo.com')
  expect(getOpenMeteoBudgetUsage().minute).toBeGreaterThan(0)
})

import { startFavoriteMigration } from './diveLogDb'
import { fetchWind } from '../liveData'
import { openMeteoFetch } from './conditions'
import { createHash } from 'node:crypto'

it('keeps damaged, unrecognised and already migrated personal data intact', () => {
  const m = storage()
  m.set('marine-mv-favorites-v1', '["mv-sa-fish-head","mv-sa-maaya-thila"]')
  m.set('marine-mv-favorites-v2', '{unreadable')
  startFavoriteMigration(legacy)
  expect(m.get('marine-mv-favorites-v2')).toBe('{unreadable')
  m.set('marine-mv-favorites-v2', '["mv-b-hanifaru-bay"]')
  startFavoriteMigration(legacy)
  expect(loadMvFavorites()).toEqual(new Set(['mv-b-hanifaru-bay', 'mv-aa-fish-head']))
  m.set('marine-mv-favorites-v2', '["mv-b-hanifaru-bay"]')
  startFavoriteMigration(legacy)
  expect(loadMvFavorites().has('mv-aa-fish-head')).toBe(false)
  expect(m.get('marine-mv-unresolved-legacy-v2')).toContain('mv-sa-maaya-thila')
})
it('counts the lake client and weighted batches and obeys dated Retry-After', async () => {
  storage()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-29T02:00:00Z'))
  const mock = vi.fn(
    async () => new Response('', { status: 429, headers: { 'Retry-After': 'Tue, 29 Dec 2026 02:02:00 GMT' } })
  )
  vi.stubGlobal('fetch', mock)
  await expect(fetchWind()).rejects.toThrow(/429/)
  const first = getOpenMeteoBudgetUsage().minute
  expect(first).toBeGreaterThan(0)
  await openMeteoFetch('https://api.open-meteo.com/v1/forecast?latitude=1,2&models=a,b&forecast_days=14')
  expect(mock).toHaveBeenCalledTimes(1)
  await openMeteoFetch('https://marine-api.open-meteo.com/v1/marine?latitude=1,2&models=a,b&forecast_days=14')
  expect(mock).toHaveBeenCalledTimes(2)
  expect(getOpenMeteoBudgetUsage().minute).toEqual(first + 8)
})
it('rejects schema or link errors even with recomputed valid checksums', async () => {
  storage()
  const files = ['sites.v2.json', 'legacy-map.json', 'open-cases.v2.json', 'species-summary.json']
  const raw = Object.fromEntries([...files, 'manifest.json'].map((f) => [f, file(f)]))
  vi.stubGlobal('fetch', async (path: string) => new Response(raw[path.split('/').pop()!]))
  const first = await loadMvPilotBundle()
  expect(first.offlineFallback).toBe(false)
  const mutate = [
    (d) => delete d.sites.find((s) => s.siteId === bay.siteId).accessStatus,
    (d) => (d.entries.find((e) => e.decision === 'keep').targetSiteId = 'not-a-site'),
    (d) => (d.cases[0].relatedSiteId = 'bad-link'),
    (d) => (d.species.find((e) => e.sensitive).localPoints = [[3, 73, 12, '2025-02-02']]),
  ]
  for (const [i, fileName] of files.entries()) {
    const m = JSON.parse(file('manifest.json'))
    const payload = JSON.parse(file(fileName))
    mutate[i](payload)
    raw[fileName] = JSON.stringify(payload)
    m.files[fileName] = {
      sha256: createHash('sha256').update(raw[fileName]).digest('hex'),
      bytes: Buffer.byteLength(raw[fileName]),
    }
    raw['manifest.json'] = JSON.stringify(m)
    const next = await loadMvPilotBundle()
    // v48: Netzabruf war erfolgreich, nur die Prüfung scheiterte -> kein Offline-Banner
    expect(next.offlineFallback).toBe(false)
    expect(next.manifest).toEqual(first.manifest)
    expect(next.sites).toEqual(first.sites)
    raw[fileName] = file(fileName)
  }
})
it('has one decision per original ID, requires official evidence for promotions and keeps bad merges separated', () => {
  const review = JSON.parse(readFileSync('scripts/maldives/review-input.json', 'utf8'))
  const oldHolds = Object.entries(review.history)
    .filter(([, v]) => (v as string[])[0] === 'hold')
    .map(([id]) => id)
  expect(oldHolds).toHaveLength(197)
  // Wiederhergestellt: Jede der 197 ursprünglichen Rückstellungen ist weiterhin vorhanden.
  const presentIds = new Set(legacy.entries.map((e) => e.legacyId))
  for (const id of oldHolds) expect(presentIds.has(id)).toBe(true)
  // Unabhängige Einzelprüfung je ID statt Mindestzahl:
  const expectedPromoted: Record<string, { decision: 'keep' | 'merge'; targetSiteId: string }> = {
    'mv-sa-maamigili-beyru': { decision: 'keep', targetSiteId: 'mv-ad-maamigili-beyru' },
    'mv-nm-banana-reef': { decision: 'keep', targetSiteId: 'mv-k-banana-reef' },
    'mv-ra-madivaru': { decision: 'keep', targetSiteId: 'mv-aa-rasdhoo-madivaru' },
    'mv-na-orimas-thila': { decision: 'keep', targetSiteId: 'mv-aa-orimas-thila' },
    'mv-nm-okobe-thila': { decision: 'keep', targetSiteId: 'mv-k-okobe-thila' },
    'mv-nm-victory-wreck': { decision: 'keep', targetSiteId: 'mv-k-victory-wreck' },
    'mv-nm-bodu-hithi-thila': { decision: 'keep', targetSiteId: 'mv-k-bodu-hithi-thila' },
    'mv-ba-dhigali-haa': { decision: 'keep', targetSiteId: 'mv-b-dhigali-haa' },
    'mv-lh-kuredu-express': { decision: 'keep', targetSiteId: 'mv-lh-kuredu-express' },
    'mv-lh-fushivaru-thila': { decision: 'keep', targetSiteId: 'mv-lh-fushifaru-thila' },
    'mv-fu-farikede': { decision: 'keep', targetSiteId: 'mv-gn-farikede' },
    'mv-fa-filitheyo-out': { decision: 'keep', targetSiteId: 'mv-f-filitheyo-kandu' },
    'mv-ad-maa-kandu': { decision: 'keep', targetSiteId: 'mv-s-maa-kandu' },
    'osm-14345794224': { decision: 'keep', targetSiteId: 'mv-k-guraidhoo-kandu' },
    'osm-11300291678': { decision: 'merge', targetSiteId: 'mv-k-victory-wreck' },
  }
  const promoted = legacy.entries.filter((e) => oldHolds.includes(e.legacyId) && e.decision !== 'hold')
  expect(promoted.map((e) => e.legacyId).sort()).toEqual(Object.keys(expectedPromoted).sort())
  for (const e of promoted) {
    expect(e.decision).toBe(expectedPromoted[e.legacyId].decision)
    expect(e.targetSiteId).toBe(expectedPromoted[e.legacyId].targetSiteId)
    expect(e.evidenceUrl).toMatch(/^https:\/\//)
  }
  // Die 6 zurückgestellten Zusammenführungen bleiben getrennt auf hold:
  for (const revertedId of [
    'osm-7151743385',
    'osm-7156015285',
    'osm-7156015485',
    'osm-8584302415',
    'osm-9516447813',
    'osm-9526089945',
  ]) {
    const e = legacy.entries.find((x) => x.legacyId === revertedId)!
    expect(e.decision).toBe('hold')
    expect(e.targetSiteId).toBe('')
  }
  expect(new Set(legacy.entries.map((e) => e.legacyId)).size).toBe(246)
  // None of the 8 previously rejected bad merges may be merged into their rejected target
  const rejectedIds = new Set([
    'osm-9555754853',
    'osm-8584458552',
    'osm-14345794223',
    'osm-663869951',
    'osm-7158528485',
    'osm-8584208531',
    'osm-663869948',
    'osm-663869910',
  ])
  const rejectedPrev = legacy.entries.filter((e) => rejectedIds.has(e.legacyId))
  // Wiederhergestellt: genau die 8 früher aufgelösten Fehlverknüpfungen, keine davon fehlt.
  expect(rejectedPrev).toHaveLength(8)
  expect(new Set(rejectedPrev.map((e) => e.legacyId))).toEqual(rejectedIds)
  for (const e of rejectedPrev) {
    expect(e.decision).not.toBe('merge')
    expect(e.targetSiteId).not.toBe(e.previousTargetSiteId)
  }
  expect(site('Hudhu Thila').positions[0].evidence.sourceIdOrUrl).toMatch(/9572676008$/)
  expect(site('Kudarah Thila').conflicts[0].summaryEn).toMatch(/1.21 km.*1.00 km.*2.14 km/)
})

describe('Official ERA MPA positive proofs, permits & Swiss spelling', () => {
  it('keeps the official area directives of Victory & Rasdhoo (2 sites), blocks Farikede (permit_required), and blocks planning for all 31 sites', () => {
    const cleared = db.sites.filter((s) => s.accessStatus === 'scuba_allowed')
    expect(cleared.map((s) => s.siteId).sort()).toEqual([
      'mv-aa-rasdhoo-madivaru',
      'mv-k-victory-wreck',
    ])
    for (const s of cleared) {
      expect(s.accessEvidence.source).toMatch(/^https:\/\/protectedareas\.environment\.gov\.mv\//)
      // Der angezeigte Punkt ist der amtliche Schutzgebiets-Referenzpunkt, keine bestätigte Riffposition.
      expect(s.positions[0].type).toBe('mpa_reference')
      expect(s.positions[0].evidence.verificationStatus).not.toBe('confirmed')
      expect(canPlanScubaDive(s).allowed).toBe(false)
    }
    expect(db.sites.filter((s) => canPlanScubaDive(s).allowed)).toHaveLength(0)
  })
  it('blocks scuba planning for permit_required sites and Hanifaru Bay', () => {
    for (const id of ['mv-ad-maamigili-beyru', 'mv-b-dharavandhoo-thila', 'mv-gn-farikede', 'mv-k-bodu-hithi-thila']) {
      const s = db.sites.find((x) => x.siteId === id)
      expect(s?.accessStatus).toBe('permit_required')
      expect(canPlanScubaDive(s).allowed).toBe(false)
    }
    expect(bay.accessStatus).toBe('snorkel_only')
    expect(canPlanScubaDive(bay).allowed).toBe(false)
  })
  it('removes cryptic bb6b7aa hash from Kudarah conflict and uses Swiss German without eszett', () => {
    const rawSites = file('sites.v2.json')
    expect(rawSites).not.toContain('bb6b7aa')
    expect(rawSites).not.toContain('ß')
    expect(JSON.stringify(site('Kudarah Thila').conflicts)).toContain('3.561571')
  })
})
it('never labels regional data with national counts', () => {
  const entry = {
    ...fauna.species[0],
    sensitive: true,
    localPoints: [],
    observationDays: 40,
    yearsObserved: 3,
    regionalByAtoll: {
      'North Ari Atoll': {
        count: 20,
        observationDays: 9,
        yearsObserved: 2,
        monthlyObservationDays: null,
        lastMonth: null,
      },
    },
  }
  const r = evaluateSpeciesForSite(site('Fish Head'), { ...fauna, species: [entry] }, 5)[0]
  expect([r.scope, r.seasonAllowed, r.matchedDays, r.monthlyObservationDays]).toEqual(['regional', false, 9, null])
})
it('requires a real session start and rejects structurally incomplete content with a good CRC', async () => {
  const n = Profile.MesgNum,
    enc = new Encoder()
  enc.onMesg(n.FILE_ID, { type: 'activity', manufacturer: 'development', product: 1 })
  enc.onMesg(n.SESSION, { sport: 'diving', maxDepth: 20 })
  const bytes = enc.close()
  expect(new Decoder(Stream.fromByteArray(bytes)).checkIntegrity()).toBe(true)
  await expect(parseGarminFitFile(Uint8Array.from(bytes).buffer)).rejects.toThrow(/Startzeit/)
})

it('preserves synthetic favourites and logbook entries across merge correction, restart and export without deletion, duplication or silent reassignment', async () => {
  clearMemoryStoresForTests()
  storage()
  // Synthetische Favoriten: 2 zurückgestellte Alt-IDs (Miyaru OSM, Rangali OSM), 1 beibehaltener Merge (Victory OSM), 1 direkte Site-ID
  const initialFavs = ['osm-7151743385', 'osm-7156015485', 'osm-11300291678', 'mv-vv-miyaru-kandu']
  const run1 = migrateLegacyFavorites(initialFavs, legacy)
  expect(run1.resolvedIds).toContain('mv-k-victory-wreck')
  expect(run1.resolvedIds).toContain('mv-v-miyaru-kandu')
  expect(run1.unresolvedIds.map((p) => p.legacyId).sort()).toEqual(['osm-7151743385', 'osm-7156015485'])
  // Keine stille Umleitung von osm-7151743385 auf mv-v-miyaru-kandu oder osm-7156015485 auf mv-sa-rangali-madivaru:
  expect(run1.resolvedIds).not.toContain('mv-sa-rangali-madivaru')

  // Synthetischer Neustart (erneute Migration auf vorhandenem Speicher -> keine Duplikate, keine Verluste)
  const run2 = migrateLegacyFavorites([], legacy)
  expect(run2.unresolvedIds.map((p) => p.legacyId).sort()).toEqual(['osm-7151743385', 'osm-7156015485'])
  const favsAfterRestart = loadMvFavorites()
  expect([...favsAfterRestart].sort()).toEqual(['mv-k-victory-wreck', 'mv-v-miyaru-kandu'])

  // Synthetische Logbucheinträge für eine aufgetrennte Alt-ID und einen bestehenden Ort:
  await saveLocalDive({
    id: 'synth-dive-miyaru-osm',
    checksum: 'synth-chk-1',
    source: 'manual',
    siteId: 'osm-7151743385',
    siteConfirmed: false,
    startedAtUtc: '2026-12-29T08:00:00Z',
    durationSec: 2400,
    maxDepthM: 18,
    avgDepthM: 12,
    minTempC: 28,
    startLat: null,
    startLon: null,
    profileSamples: [],
    visibilityM: 20,
    currentNote: 'Synthetischer Test',
    speciesSeen: [],
    notes: 'Darf bei Korrektur der Zusammenführung weder gelöscht noch still umgeleitet werden.',
    createdAtUtc: '2026-12-29T09:00:00Z',
  })
  await saveLocalDive({
    id: 'synth-dive-victory',
    checksum: 'synth-chk-2',
    source: 'manual',
    siteId: 'mv-k-victory-wreck',
    siteConfirmed: true,
    startedAtUtc: '2026-12-29T11:00:00Z',
    durationSec: 2100,
    maxDepthM: 24,
    avgDepthM: 16,
    minTempC: 28,
    startLat: null,
    startLon: null,
    profileSamples: [],
    visibilityM: 18,
    currentNote: 'Synthetischer Test 2',
    speciesSeen: [],
    notes: 'Bleibt unverändert.',
    createdAtUtc: '2026-12-29T12:00:00Z',
  })

  const exported = JSON.parse(await exportPrivateMvData())
  expect(exported.dives).toHaveLength(2)
  expect(exported.dives.find((d: { id: string }) => d.id === 'synth-dive-miyaru-osm')?.siteId).toBe('osm-7151743385')
  expect(exported.dives.find((d: { id: string }) => d.id === 'synth-dive-victory')?.siteId).toBe('mv-k-victory-wreck')
  expect(exported.unresolvedFavorites.map((u: { legacyId: string }) => u.legacyId).sort()).toEqual([
    'osm-7151743385',
    'osm-7156015485',
  ])
  expect(exported.favorites.sort()).toEqual(['mv-k-victory-wreck', 'mv-v-miyaru-kandu'])
})


describe('v48 Offline-Banner nur bei echtem Netzfehler', () => {
  const names = ['manifest.json', 'sites.v2.json', 'legacy-map.json', 'open-cases.v2.json', 'species-summary.json']
  const okFetch = async (path: string) => new Response(file(path.split('/').pop()!))

  it('zeigt trotz vollem localStorage (QuotaExceededError) den frischen Netzstand ohne Offline-Banner', async () => {
    const m = storage()
    let quotaHits = 0
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: () => {
        quotaHits++
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      },
      removeItem: (k: string) => m.delete(k),
    })
    vi.stubGlobal('fetch', okFetch)
    const bundle = await loadMvPilotBundle()
    expect(quotaHits).toBeGreaterThan(0)
    expect(bundle.error).toBeNull()
    expect(bundle.sites?.count).toBe(db.count)
    expect(bundle.offlineFallback).toBe(false)
    expect(names.length).toBe(5)
  })

  it('meldet offline den gespeicherten Stand als Offline-Rückfall (Service-Worker-/Speicherpfad)', async () => {
    storage()
    vi.stubGlobal('fetch', okFetch)
    expect((await loadMvPilotBundle()).offlineFallback).toBe(false)
    vi.stubGlobal('navigator', { onLine: false })
    const off = await loadMvPilotBundle()
    expect(off.offlineFallback).toBe(true)
    expect(off.sites?.count).toBe(db.count)
  })

  it('meldet offline ohne localStorage den Stand aus dem Cache (force-cache) als Offline-Rückfall', async () => {
    storage()
    const caches: string[] = []
    vi.stubGlobal('navigator', { onLine: false })
    vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
      caches.push(String(init?.cache))
      return new Response(file(path.split('/').pop()!))
    })
    const off = await loadMvPilotBundle()
    expect(off.offlineFallback).toBe(true)
    expect(off.sites?.count).toBe(db.count)
    expect(caches.every((c) => c === 'force-cache')).toBe(true)
  })

  it('meldet einen gescheiterten Netzabruf mit gespeichertem Stand als Offline-Rückfall', async () => {
    storage()
    vi.stubGlobal('fetch', okFetch)
    await loadMvPilotBundle()
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch')
    })
    const next = await loadMvPilotBundle()
    expect(next.offlineFallback).toBe(true)
    expect(next.sites?.count).toBe(db.count)
  })

  it('zeigt keinen Offline-Hinweis, wenn der gespeicherte Stand neuer ist als der Netzstand', async () => {
    const m = storage()
    vi.stubGlobal('fetch', okFetch)
    await loadMvPilotBundle()
    const k = [...m.keys()][0] as string
    const stored = JSON.parse(m.get(k) as string)
    // Nur das Datum im gespeicherten Manifest anheben ist ohne Neuberechnung der Prüfsumme ungültig;
    // deshalb wird der Netzstand als älter simuliert, indem der gespeicherte Stand unverändert bleibt
    // und die Netzantwort ein früheres generatedAt trägt.
    void stored
    const older = Object.fromEntries(names.map((n) => [n, file(n)]))
    const man = JSON.parse(older['manifest.json'])
    man.generatedAt = '2000-01-01T00:00:00Z'
    older['manifest.json'] = JSON.stringify(man)
    vi.stubGlobal('fetch', async (path: string) => new Response(older[path.split('/').pop()!]))
    const next = await loadMvPilotBundle()
    expect(next.sites?.count).toBe(db.count)
    expect(next.offlineFallback).toBe(false)
  })
})
