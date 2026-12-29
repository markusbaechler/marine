// Arbeitspaket E + Quelle 12 · Lokale IndexedDB-Ablage für private Tauchgänge, Beobachtungen & Favoriten
// Alle Daten bleiben strikt lokal im Browser. Keine Übermittlung, keine Änderung am öffentlichen Katalog.
import { resolveLegacyId } from './catalog'
import type { MvLegacyMapPayload, MvLocalDive, MvLocalObservation } from './types'

const DB_NAME = 'marine-mv-private-v1'
const DB_VERSION = 1
const STORE_DIVES = 'dives'
const STORE_OBS = 'observations'
const FAV_KEY = 'marine-mv-favorites-v2'
const UNRESOLVED_FAV_KEY = 'marine-mv-unresolved-legacy-v2'

// In-Memory Fallback (z. B. für Vitest ohne IndexedDB oder private Browserfenster)
const memDives = new Map<string, MvLocalDive>()
const memObs = new Map<string, MvLocalObservation>()

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_DIVES)) db.createObjectStore(STORE_DIVES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(STORE_OBS)) db.createObjectStore(STORE_OBS, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function listLocalDives(): Promise<MvLocalDive[]> {
  if (!hasIndexedDb()) {
    return [...memDives.values()].sort((a, b) => b.startedAtUtc.localeCompare(a.startedAtUtc))
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_DIVES, 'readonly')
    const req = tx.objectStore(STORE_DIVES).getAll()
    req.onsuccess = () => resolve(((req.result || []) as MvLocalDive[]).sort((a, b) => b.startedAtUtc.localeCompare(a.startedAtUtc)))
    req.onerror = () => reject(req.error)
  })
}

export async function saveLocalDive(dive: MvLocalDive): Promise<{ saved: boolean; duplicate: boolean }> {
  const existing = await listLocalDives()
  if (dive.checksum && existing.some((d) => d.checksum === dive.checksum && d.id !== dive.id)) {
    return { saved: false, duplicate: true }
  }
  if (!hasIndexedDb()) {
    memDives.set(dive.id, dive)
    return { saved: true, duplicate: false }
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_DIVES, 'readwrite')
    tx.objectStore(STORE_DIVES).put(dive)
    tx.oncomplete = () => resolve({ saved: true, duplicate: false })
    tx.onerror = () => reject(tx.error)
  })
}

export async function deleteLocalDive(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memDives.delete(id)
    return
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_DIVES, 'readwrite')
    tx.objectStore(STORE_DIVES).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function listLocalObservations(siteId?: string): Promise<MvLocalObservation[]> {
  let all: MvLocalObservation[]
  if (!hasIndexedDb()) {
    all = [...memObs.values()]
  } else {
    const db = await openDb()
    all = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_OBS, 'readonly')
      const req = tx.objectStore(STORE_OBS).getAll()
      req.onsuccess = () => resolve((req.result || []) as MvLocalObservation[])
      req.onerror = () => reject(req.error)
    })
  }
  const filtered = siteId ? all.filter((o) => o.siteId === siteId) : all
  return filtered.sort((a, b) => b.observedAtUtc.localeCompare(a.observedAtUtc))
}

export async function saveLocalObservation(obs: MvLocalObservation): Promise<void> {
  if (!hasIndexedDb()) {
    memObs.set(obs.id, obs)
    return
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_OBS, 'readwrite')
    tx.objectStore(STORE_OBS).put(obs)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function deleteLocalObservation(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memObs.delete(id)
    return
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_OBS, 'readwrite')
    tx.objectStore(STORE_OBS).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function exportPrivateMvData(): Promise<string> {
  const [dives, observations] = await Promise.all([listLocalDives(), listLocalObservations()])
  return JSON.stringify(
    {
      exportedAtUtc: new Date().toISOString(),
      schema: 'marine-mv-private-export-v1',
      favorites: [...loadMvFavorites()],
      dives,
      observations,
    },
    null,
    2
  )
}

export function clearMemoryStoresForTests(): void {
  memDives.clear()
  memObs.clear()
}

export function loadMvFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAV_KEY)
    if (!raw) return new Set()
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set()
  } catch {
    return new Set()
  }
}

export function saveMvFavorites(favs: Set<string>): void {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...favs]))
  } catch {}
}

export function toggleMvFavorite(siteId: string): Set<string> {
  const favs = loadMvFavorites()
  if (favs.has(siteId)) favs.delete(siteId)
  else favs.add(siteId)
  saveMvFavorites(favs)
  return favs
}

/** Migriert alte Favoriten-IDs anhand von legacy-map.json ohne Datenverlust; offene IDs zur manuellen Klärung merken. */
export function migrateLegacyFavorites(
  legacyFavoriteIds: string[],
  legacyMap: MvLegacyMapPayload | null
): { resolvedIds: string[]; unresolvedIds: { legacyId: string; reason: string }[] } {
  const favs = loadMvFavorites()
  const resolvedIds: string[] = []
  const unresolvedIds: { legacyId: string; reason: string }[] = []

  for (const id of legacyFavoriteIds) {
    const res = resolveLegacyId(id, legacyMap)
    if (res.status === 'resolved' && res.targetSiteId) {
      favs.add(res.targetSiteId)
      resolvedIds.push(res.targetSiteId)
    } else if (res.status === 'needs_clarification') {
      unresolvedIds.push({ legacyId: id, reason: res.entry?.reason || 'Ungeklärte Verknüpfung' })
    }
  }
  saveMvFavorites(favs)
  try {
    localStorage.setItem(UNRESOLVED_FAV_KEY, JSON.stringify(unresolvedIds))
  } catch {}
  return { resolvedIds, unresolvedIds }
}
