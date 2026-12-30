import { describe, expect, it, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  dedupeDiveSites,
  filterDiveSites,
  isWorldwideDiveSite,
  parseGlobalDiveDb,
  sourceLabel,
  type GlobalDiveDbPayload,
} from './diveSites'
import {
  WORLD_DIVES_CACHE,
  WORLD_DIVES_MANIFEST,
  combineWorldDives,
  decodeWorldRegion,
  readWorldRegion,
  regionsInBounds,
  type WorldRegionPayload,
} from './worldDives'

const root = process.cwd()
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'))
const base = readJson('public/data/dive-sites-global.json') as GlobalDiveDbPayload
const regions = WORLD_DIVES_MANIFEST.regions.map((r) => readJson('public/data/world-dives/' + r.file) as WorldRegionPayload)
const decoded = regions.map((p) => ({ sites: decodeWorldRegion(p), updates: p.updates }))
const baseSites = parseGlobalDiveDb(base).filter(isWorldwideDiveSite)
const all = combineWorldDives(baseSites, decoded)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('InDive weltweit (einmaliger Import)', () => {
  it('behaelt alle bisherigen weltweiten Plaetze mit unveraenderter ID und Position', () => {
    expect(base.sites.length).toBe(5361)
    const byId = new Map(all.map((s) => [s.id, s]))
    for (const b of baseSites) {
      const s = byId.get(b.id)
      expect(s, b.id).toBeDefined()
      expect([s!.name, s!.lat, s!.lon]).toEqual([b.name, b.lat, b.lon])
    }
    expect(all.length).toBe(WORLD_DIVES_MANIFEST.counts.worldwideTotal)
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length)
  })

  it('fuegt nur gueltige InDive-Plaetze ausserhalb der Malediven hinzu', () => {
    const added = decoded.flatMap((d) => d.sites)
    expect(added.length).toBeGreaterThan(0)
    expect(added.length).toBe(WORLD_DIVES_MANIFEST.counts.new)
    for (const s of added) {
      expect(s.source).toBe('indive')
      expect(s.id.startsWith('indive-')).toBe(true)
      expect(Math.abs(s.lat)).toBeLessThanOrEqual(90)
      expect(Math.abs(s.lon)).toBeLessThanOrEqual(180)
      expect(s.indiveUrl).toMatch(/^https:\/\/indive\.io\//)
      expect(isWorldwideDiveSite(s)).toBe(true)
    }
    expect(sourceLabel('indive', 'de')).toBe('InDive, CC BY-NC-SA')
    expect(decoded.flatMap((d) => d.updates).some(([id]) => id.startsWith('mv-'))).toBe(false)
  })

  it('veraendert bei bestehenden kuratierten Plaetzen keine bisherigen Werte', () => {
    const byId = new Map(all.map((s) => [s.id, s]))
    for (const b of baseSites.filter((s) => s.source === 'curated')) {
      const s = byId.get(b.id)!
      for (const k of ['depthRange', 'difficulty', 'currentExposure', 'siteType', 'maxDepthM', 'topDepthM'] as const) {
        expect(s[k], b.id + ' ' + k).toEqual(b[k])
      }
    }
  })

  it('speichert keine Beschreibungstexte und dokumentiert die Lizenz', () => {
    const indive = readJson('data/indive-world/sites.json') as { license: string; sites: Record<string, unknown>[] }
    expect(indive.license).toBe('CC BY-NC-SA 4.0')
    for (const s of indive.sites) {
      expect(s.description).toBeUndefined()
      expect(s.about).toBeUndefined()
      expect(s.photos).toBeUndefined()
    }
    expect(fs.readFileSync(path.join(root, 'data/indive-world/LICENSE.md'), 'utf8')).toContain('CC BY-NC-SA')
    const report = readJson('data/indive-world/merge-report.json') as { stats: Record<string, number> }
    const st = report.stats
    expect(st.noCoord + st.maldivesExcluded + st.matched + st.new + st.dupWithinIndive).toBe(indive.sites.length)
  })

  it('laedt weltweit nur passende Regionen und beachtet die Datumsgrenze', () => {
    const raja = regionsInBounds({ south: -1.5, north: 0.5, west: 129.5, east: 131.5 })
    expect(raja.length).toBeGreaterThan(0)
    expect(raja.length).toBeLessThan(WORLD_DIVES_MANIFEST.regions.length)
    const test = [{ id: 'x', file: 'x', count: 0, updates: 0, bytes: 0, bounds: [-179, -20, -178, -19] }]
    expect(regionsInBounds({ south: -21, north: -18, west: 179, east: 183 }, test)).toHaveLength(1)
    expect(regionsInBounds({ south: -21, north: -18, west: 100, east: 110 }, test)).toHaveLength(0)
    expect(regionsInBounds({ south: -90, north: 90, west: -180, east: 180 })).toHaveLength(WORLD_DIVES_MANIFEST.regions.length)
    for (let i = 0; i < regions.length; i++) {
      const [w, s, e, n] = WORLD_DIVES_MANIFEST.regions[i].bounds
      expect(regions[i].sites.length).toBe(WORLD_DIVES_MANIFEST.regions[i].count)
      for (const site of decoded[i].sites) {
        expect(site.lon >= w && site.lon <= e && site.lat >= s && site.lat <= n).toBe(true)
      }
    }
  })

  it('nimmt die Weltdaten nicht in den Precache auf', () => {
    const shell = fs.readFileSync(path.join(root, 'scripts/prepare-shell.mjs'), 'utf8')
    expect(shell).not.toContain('world-dives')
    const loader = fs.readFileSync(path.join(root, 'src/lib/worldDives.ts'), 'utf8')
    expect(loader).not.toMatch(/localStorage\.(setItem|getItem)/)
  })

  it('zeigt gleichnamige InDive-Plaetze an verschiedenen Orten auf der Karte', () => {
    const a = decoded.flatMap((d) => d.sites)[0]
    const b = { ...a, id: 'indive-test-second', lat: a.lat + 1 }
    const c = { ...baseSites[0], id: 'test-osm', name: a.name, source: 'osm' as const, lat: a.lat + 3 }
    const d = { ...c, id: 'test-existing', lat: a.lat + 4 }
    const out = dedupeDiveSites([a, b, c, d], [])
    expect(out.map((s) => s.id)).toEqual([a.id, b.id, c.id])
    const overpass = { ...c, id: 'overpass', name: 'Anderer OSM-Punkt', lat: a.lat, lon: a.lon }
    expect(dedupeDiveSites([a, b], [overpass]).map((s) => s.id)).toEqual([a.id, b.id])
  })

  it('findet Plaetze auch ueber alternative Namen und filtert unbekannte Angaben korrekt', () => {
    const withAlias = all.find((s) => s.aliases && s.aliases.length > 0)
    expect(withAlias).toBeDefined()
    const hits = filterDiveSites(all, { query: withAlias!.aliases![0] })
    expect(hits.some((s) => s.id === withAlias!.id)).toBe(true)
    const unknown = all.find((s) => s.depthKnown === false)
    expect(unknown?.depthRange).toBe('–')
    expect(filterDiveSites(all, { difficulty: 'intermediate' }).some((s) => s.difficultyKnown === false)).toBe(false)
  })

  it('speichert geladene Regionen fuer offline und meldet fehlende Regionen ohne Absturz', async () => {
    const region = WORLD_DIVES_MANIFEST.regions[0]
    const store = new Map<string, Response>()
    const cache = {
      match: async (u: string) => store.get(u)?.clone(),
      put: async (u: string, r: Response) => { store.set(u, r.clone()) },
      keys: async () => [],
      delete: async (u: string) => store.delete(u),
    }
    const open = vi.fn(async (name: string) => {
      expect(name).toBe(WORLD_DIVES_CACHE)
      return cache
    })
    vi.stubGlobal('caches', { open })
    vi.stubGlobal('navigator', { onLine: false })
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(regions[0]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect((await readWorldRegion(region)).id).toBe(region.id)
    fetchMock.mockImplementation(async () => { throw new Error('offline') })
    expect((await readWorldRegion(region)).id).toBe(region.id)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await expect(readWorldRegion(WORLD_DIVES_MANIFEST.regions[1])).rejects.toThrow('offline')
  })
})
