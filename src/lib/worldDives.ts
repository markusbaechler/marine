// Nachladbare regionale InDive-Daten. Nur Cache Storage, kein localStorage und kein Precache.
import manifestJson from './worldDivesManifest.json'
import {
  decodeMonthsMask, diveSiteTypeLabel, isWorldwideDiveSite,
  type DiveDifficulty, type CurrentExposure, type DiveEntry, type DiveSite, type DiveSiteType,
} from './diveSites'

export const WORLD_DIVES_CACHE = 'marine-world-dives-v1'

export interface WorldRegion {
  id: string
  file: string
  count: number
  updates: number
  bounds: number[]
  bytes: number
}

export interface WorldPatch {
  min?: number
  max?: number
  level?: number
  current?: number
  months?: number
  highlights?: string[]
  type?: number
  country?: string
  aliases?: string[]
  entry?: DiveEntry
  path: string
}

type Extra = { m?: number; h?: string[]; a?: string[]; e?: DiveEntry; t?: string[] }
export type WorldRow = [string, string, number, number, number, number, number, number | null, number | null, number, string, Extra?]

export interface WorldRegionPayload {
  v: number
  id: string
  places: string[]
  sites: WorldRow[]
  updates: [string, WorldPatch][]
}

interface Manifest {
  v: number
  counts: { base: number; worldwideBefore: number; new: number; worldwideTotal: number; enriched: number; regions: number; bytes: number }
  regions: WorldRegion[]
}
export const WORLD_DIVES_MANIFEST = manifestJson as unknown as Manifest

const TYPES: DiveSiteType[] = ['reef', 'thila', 'channel', 'wall', 'wreck', 'cave', 'manta', 'muck']
const DIFFS: DiveDifficulty[] = ['beginner', 'intermediate', 'advanced']
const CURRENTS: CurrentExposure[] = ['low', 'medium', 'high']

export function depthText(min: number | null, max: number | null): string {
  if (max == null || !(max > 0)) return min != null && min > 0 ? min + ' m' : '–'
  if (min == null) return max + ' m'
  return min + '–' + max + ' m'
}

export function decodeWorldRegion(payload: WorldRegionPayload): DiveSite[] {
  if (!payload || payload.v !== 1 || !Array.isArray(payload.sites) || !Array.isArray(payload.updates) || !Array.isArray(payload.places)) {
    throw new Error('Ungültige regionale Tauchplatzdaten')
  }
  const out: DiveSite[] = []
  for (const row of payload.sites) {
    if (!Array.isArray(row)) throw new Error('Ungültiger Tauchplatz')
    const [id, name, ri, ci, lat, lon, t, min, max, flags, path, extra] = row
    if (typeof id !== 'string' || typeof name !== 'string' || !Number.isFinite(lat) || !Number.isFinite(lon) ||
        Math.abs(lat) > 90 || Math.abs(lon) > 180 || typeof path !== 'string') {
      throw new Error('Ungültiger Tauchplatz')
    }
    const country = payload.places[ci] ?? ''
    const type = TYPES[t] ?? 'reef'
    const hl = extra?.h ?? []
    const months = decodeMonthsMask(extra?.m ?? 0)
    const site: DiveSite = {
      id: 'indive-' + id,
      name,
      region: payload.places[ri] || country,
      country: country || undefined,
      lat,
      lon,
      siteType: type,
      depthRange: depthText(min, max),
      // Numerische Werte dienen internen Berechnungen; die Anzeige verwendet depthKnown.
      topDepthM: min ?? 0,
      maxDepthM: max ?? min ?? 0,
      depthKnown: (max != null && max > 0) || (min != null && min > 0),
      difficulty: flags & 2 ? DIFFS[(flags >> 4) & 3] ?? 'intermediate' : 'intermediate',
      difficultyKnown: Boolean(flags & 2),
      currentExposure: flags & 4 ? CURRENTS[(flags >> 6) & 3] ?? 'medium' : 'medium',
      currentKnown: Boolean(flags & 4),
      siteTypeKnown: Boolean(flags & 1),
      atollSide: 'open',
      highlightsDe: hl.length ? hl : [flags & 1 ? diveSiteTypeLabel(type, 'de') : 'Tauchplatz'],
      highlightsEn: hl.length ? hl : [flags & 1 ? diveSiteTypeLabel(type, 'en') : 'Dive site'],
      noteDe: 'Tauchplatz aus InDive (CC BY-NC-SA 4.0).',
      noteEn: 'Dive site from InDive (CC BY-NC-SA 4.0).',
      source: 'indive',
      indiveData: true,
      indiveUrl: 'https://indive.io/' + path,
    }
    if (months.length) site.bestMonths = months
    if (extra?.a?.length) site.aliases = extra.a
    if (extra?.e) site.entry = extra.e
    if (extra?.t?.length) site.diveTypes = extra.t
    if (isWorldwideDiveSite(site)) out.push(site)
  }
  return out
}

export function applyWorldPatch(site: DiveSite, p: WorldPatch): DiveSite {
  const next: DiveSite = { ...site, indiveData: true, indiveUrl: 'https://indive.io/' + p.path }
  if (p.max != null && p.min != null) {
    next.topDepthM = p.min > 0 ? p.min : 5
    next.maxDepthM = p.max
    next.depthRange = p.min + '–' + p.max + ' m'
    if (p.min > 0 && p.max < p.min) next.topDepthM = p.max
  }
  if (p.level != null && DIFFS[p.level]) next.difficulty = DIFFS[p.level]
  if (p.current != null && CURRENTS[p.current]) next.currentExposure = CURRENTS[p.current]
  if (p.months) next.bestMonths = decodeMonthsMask(p.months)
  if (p.highlights?.length) {
    next.highlightsDe = p.highlights
    next.highlightsEn = p.highlights
  }
  if (p.type != null && TYPES[p.type]) next.siteType = TYPES[p.type]
  if (p.country && !site.country) next.country = p.country
  if (p.aliases?.length) next.aliases = p.aliases
  if (p.entry) next.entry = p.entry
  return next
}

export interface WorldBounds {
  south: number
  west: number
  north: number
  east: number
}

export function regionsInBounds(b: WorldBounds, regions: WorldRegion[] = WORLD_DIVES_MANIFEST.regions): WorldRegion[] {
  const dLat = (b.north - b.south) * 0.1
  const dLon = (b.east - b.west) * 0.1
  const south = b.south - dLat, north = b.north + dLat
  const west = b.west - dLon, east = b.east + dLon
  return regions.filter((r) => {
    const [w, s, e, n] = r.bounds
    if (n < south || s > north) return false
    if (east - west >= 360) return true
    for (const shift of [-360, 0, 360]) {
      if (e + shift >= west && w + shift <= east) return true
    }
    return false
  })
}

function baseUrl(): string {
  const base = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/'
  return base + 'data/world-dives/'
}

let cleaned = false
async function cleanOldRegions(cache: Cache): Promise<void> {
  if (cleaned) return
  cleaned = true
  try {
    const current = new Set(WORLD_DIVES_MANIFEST.regions.map((r) => r.file))
    for (const req of await cache.keys()) {
      const file = new URL(req.url).pathname.split('/').pop() ?? ''
      if (!current.has(file)) await cache.delete(req)
    }
  } catch { /* Cache ist optional */ }
}

function validate(payload: WorldRegionPayload, region: WorldRegion): DiveSite[] {
  const sites = decodeWorldRegion(payload)
  if (payload.id !== region.id || payload.sites.length !== region.count || payload.updates.length !== region.updates) {
    throw new Error('Unvollständige regionale Tauchplatzdaten')
  }
  return sites
}

async function fetchRegion(region: WorldRegion): Promise<WorldRegionPayload> {
  let last: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 30000)
    try {
      const res = await fetch(baseUrl() + region.file, { signal: ctrl.signal })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const payload = (await res.json()) as WorldRegionPayload
      validate(payload, region)
      return payload
    } catch (e) {
      last = e
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break
      if (attempt === 0) await new Promise((r) => setTimeout(r, 800))
    } finally {
      clearTimeout(timer)
    }
  }
  throw last
}

interface LoadedRegion {
  sites: DiveSite[]
  updates: [string, WorldPatch][]
}

const loaded = new Map<string, LoadedRegion>()
const failed = new Set<string>()
const pending = new Map<string, { promise: Promise<void>; resolve: () => void; region: WorldRegion }>()
const queue: string[] = []
let active = 0
let generation = 0
let combined: { base: DiveSite[]; generation: number; sites: DiveSite[] } | null = null
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null

function notify(immediate = false): void {
  const emit = () => {
    if (timer) clearTimeout(timer)
    timer = null
    for (const l of listeners) {
      try { l() } catch { /* eine Ansicht darf andere nicht blockieren */ }
    }
  }
  if (immediate) emit()
  else if (!timer) timer = setTimeout(emit, 500)
}

export function subscribeWorldDives(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export async function readWorldRegion(region: WorldRegion): Promise<WorldRegionPayload> {
  const url = baseUrl() + region.file
  let cache: Cache | null = null
  try {
    if (typeof caches !== 'undefined') {
      cache = await caches.open(WORLD_DIVES_CACHE)
      const hit = await cache.match(url)
      if (hit) {
        try {
          const cached = (await hit.json()) as WorldRegionPayload
          return validatePayload(cached, region)
        } catch {
          await cache.delete(url)
        }
      }
    }
  } catch { /* Cache nicht verfügbar: Netzwerk verwenden */ }
  const payload = await fetchRegion(region)
  if (cache) {
    try {
      await cache.put(url, new Response(JSON.stringify(payload), { headers: { 'Content-Type': 'application/json' } }))
      void cleanOldRegions(cache)
    } catch { /* Speicherkontingent erschöpft: Daten trotzdem anzeigen */ }
  }
  return payload
}

function validatePayload(payload: WorldRegionPayload, region: WorldRegion): WorldRegionPayload {
  if (!payload || payload.id !== region.id || !Array.isArray(payload.sites) || !Array.isArray(payload.updates) ||
      payload.sites.length !== region.count || payload.updates.length !== region.updates || payload.v !== 1) {
    throw new Error('Unvollständige regionale Tauchplatzdaten')
  }
  return payload
}

function pump(): void {
  while (active < 3 && queue.length) {
    const id = queue.shift()!
    const job = pending.get(id)
    if (!job) continue
    active++
    void (async () => {
      try {
        const payload = await readWorldRegion(job.region)
        loaded.set(id, { sites: validate(payload, job.region), updates: payload.updates })
        failed.delete(id)
        generation++
      } catch {
        failed.add(id)
      } finally {
        pending.delete(id)
        active--
        job.resolve()
        notify(active === 0 && queue.length === 0)
        pump()
      }
    })()
  }
}

/** Lädt die angegebenen Regionen; bereits geladene und laufende werden wiederverwendet. */
export function loadWorldRegions(regions: WorldRegion[], priority = false): Promise<void> {
  const promises: Promise<void>[] = []
  const fresh: string[] = []
  for (const region of regions) {
    requested.add(region.id)
    if (loaded.has(region.id)) continue
    let job = pending.get(region.id)
    if (!job) {
      let resolve!: () => void
      const promise = new Promise<void>((r) => { resolve = r })
      job = { promise, resolve, region }
      pending.set(region.id, job)
      fresh.push(region.id)
    } else if (priority) {
      const i = queue.indexOf(region.id)
      if (i >= 0) {
        queue.splice(i, 1)
        fresh.push(region.id)
      }
    }
    promises.push(job.promise)
  }
  if (priority) queue.unshift(...fresh)
  else queue.push(...fresh)
  pump()
  ensureOnlineRetry()
  return Promise.all(promises).then(() => undefined)
}

const requested = new Set<string>()
export function loadWorldView(bounds: WorldBounds): Promise<void> {
  return loadWorldRegions(regionsInBounds(bounds), true)
}

export function loadAllWorldDives(near?: { lat: number; lon: number }): Promise<void> {
  const regions = [...WORLD_DIVES_MANIFEST.regions]
  if (near) {
    const score = (r: WorldRegion) => {
      const [w, s, e, n] = r.bounds
      const dLat = Math.max(s - near.lat, 0, near.lat - n)
      const dLonRaw = Math.abs(((w + e) / 2) - near.lon) % 360
      const dLon = Math.min(dLonRaw, 360 - dLonRaw)
      return dLat * dLat + dLon * dLon
    }
    regions.sort((a, b) => score(a) - score(b))
  }
  return loadWorldRegions(regions)
}

/** Bereits gespeicherte Regionen ohne Netz wiederherstellen. */
let restored: Promise<void> | null = null
export function restoreCachedWorldDives(): Promise<void> {
  if (!restored) {
    restored = (async () => {
      try {
        if (typeof caches === 'undefined') return
        if (typeof caches.has === 'function' && !(await caches.has(WORLD_DIVES_CACHE))) return
        const cache = await caches.open(WORLD_DIVES_CACHE)
        const files = new Set((await cache.keys()).map((r) => new URL(r.url).pathname.split('/').pop()))
        const cached = WORLD_DIVES_MANIFEST.regions.filter((r) => files.has(r.file) && !loaded.has(r.id))
        // Nur lokal lesen; keine zusätzlichen Netzwerkanfragen auslösen.
        for (let i = 0; i < cached.length; i++) {
          const r = cached[i]
          if (loaded.has(r.id) || pending.has(r.id)) continue
          const hit = await cache.match(baseUrl() + r.file)
          if (!hit) continue
          try {
            const payload = (await hit.json()) as WorldRegionPayload
            const sites = validate(payload, r)
            if (!loaded.has(r.id)) {
              loaded.set(r.id, { sites, updates: payload.updates })
              failed.delete(r.id)
              generation++
            }
          } catch { /* defekter Cacheeintrag wird beim nächsten Laden ersetzt */ }
          if (i % 5 === 4) await new Promise((resolve) => setTimeout(resolve, 0))
        }
        if (cached.length) notify(true)
        void cleanOldRegions(cache)
      } catch { /* optional */ }
    })()
  }
  return restored
}

let onlineHandler = false
function ensureOnlineRetry(): void {
  if (onlineHandler || typeof window === 'undefined') return
  onlineHandler = true
  window.addEventListener('online', () => {
    void loadWorldRegions(WORLD_DIVES_MANIFEST.regions.filter((r) => failed.has(r.id) && requested.has(r.id)))
  })
}

export function retryFailedWorldDives(): Promise<void> {
  return loadWorldRegions(WORLD_DIVES_MANIFEST.regions.filter((r) => failed.has(r.id)))
}

export interface WorldDivesStatus {
  loadedRegions: number
  totalRegions: number
  pendingRegions: number
  failedRegions: number
}
export function getWorldDivesStatus(): WorldDivesStatus {
  return {
    loadedRegions: loaded.size,
    totalRegions: WORLD_DIVES_MANIFEST.regions.length,
    pendingRegions: pending.size,
    failedRegions: failed.size,
  }
}

export function combineWorldDives(base: DiveSite[], decoded: { sites: DiveSite[]; updates: [string, WorldPatch][] }[]): DiveSite[] {
  const patches = new Map<string, WorldPatch>()
  for (const d of decoded) for (const [id, p] of d.updates) patches.set(id, p)
  const out = base.map((s) => {
    const p = patches.get(s.id)
    return p ? applyWorldPatch(s, p) : s
  })
  const ids = new Set(out.map((s) => s.id))
  for (const d of decoded) {
    for (const s of d.sites) {
      if (!ids.has(s.id)) {
        ids.add(s.id)
        out.push(s)
      }
    }
  }
  return out
}

export function withLoadedWorldDives(base: DiveSite[]): DiveSite[] {
  if (!loaded.size) return base
  if (combined && combined.base === base && combined.generation === generation) return combined.sites
  const ordered = WORLD_DIVES_MANIFEST.regions.flatMap((r) => {
    const d = loaded.get(r.id)
    return d ? [d] : []
  })
  const sites = combineWorldDives(base, ordered)
  combined = { base, generation, sites }
  return sites
}
