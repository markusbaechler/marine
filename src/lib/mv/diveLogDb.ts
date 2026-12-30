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
    req.onsuccess = () =>
      resolve(((req.result || []) as MvLocalDive[]).sort((a, b) => b.startedAtUtc.localeCompare(a.startedAtUtc)))
    req.onerror = () => reject(req.error)
  })
}

export async function saveLocalDive(dive: MvLocalDive): Promise<{ saved: boolean; duplicate: boolean }> {
  const duplicate = (rows: MvLocalDive[]) =>
    rows.some((d) => d.id === dive.id || (!!dive.checksum && d.checksum === dive.checksum))
  if (!hasIndexedDb()) {
    if (duplicate([...memDives.values()])) return { saved: false, duplicate: true }
    memDives.set(dive.id, dive)
    return { saved: true, duplicate: false }
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    // Check and insert inside the same transaction, including simultaneous attempts.
    const tx = db.transaction(STORE_DIVES, 'readwrite')
    const store = tx.objectStore(STORE_DIVES)
    const all = store.getAll()
    let exists = false
    all.onsuccess = () => {
      exists = duplicate(all.result)
      if (!exists) store.add(dive)
    }
    tx.oncomplete = () => resolve({ saved: !exists, duplicate: exists })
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
      unresolvedFavorites: typeof localStorage === 'undefined' ? [] : readPending(),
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

function readIds(key: string): string[] {
  const ids: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
  if (!Array.isArray(ids) || !ids.every((v) => typeof v === 'string' && !!v)) throw Error('Invalid favorites')
  return ids
}
function readPending(): { legacyId: string; reason: string }[] {
  const list = JSON.parse(localStorage.getItem(UNRESOLVED_FAV_KEY) ?? '[]')
  if (!Array.isArray(list) || !list.every((u) => typeof u?.legacyId === 'string' && typeof u.reason === 'string'))
    throw Error('Invalid pending favorites')
  return list
}
export function loadMvFavorites(): Set<string> {
  try {
    return new Set(readIds(FAV_KEY))
  } catch {
    return new Set()
  }
}
export function saveMvFavorites(favs: Set<string>): void {
  try {
    readIds(FAV_KEY)
    localStorage.setItem(FAV_KEY, JSON.stringify([...favs]))
  } catch {
    /* preserve unreadable records */
  }
}
/** Zurückgestellte Alt-Favoriten (nur lesen). Sie bleiben unverändert gespeichert und exportierbar. */
export function loadMvPendingFavoriteIds(): Set<string> {
  try {
    return new Set(readPending().map((u) => u.legacyId))
  } catch {
    return new Set()
  }
}
export function toggleMvFavorite(siteId: string): Set<string> {
  const favs = loadMvFavorites()
  if (favs.has(siteId)) favs.delete(siteId)
  else favs.add(siteId)
  saveMvFavorites(favs)
  return loadMvFavorites()
}

// Keep original IDs in their source stores. Unresolved links survive restarts and remain exportable.
export function migrateLegacyFavorites(legacyFavoriteIds: string[], legacyMap: MvLegacyMapPayload | null) {
  const resolvedIds: string[] = [],
    pending = new Map<string, { legacyId: string; reason: string }>()
  const favs = new Set<string>()
  let writable = false
  try {
    for (const id of readIds(FAV_KEY)) favs.add(id)
    for (const item of readPending()) pending.set(item.legacyId, item)
    writable = true
  } catch {
    /* Never overwrite an unreadable key. */
  }
  const targets = new Set(legacyMap?.entries.map((e) => e.targetSiteId).filter(Boolean))
  for (const id of new Set([...legacyFavoriteIds, ...pending.keys(), ...favs])) {
    if (targets.has(id)) {
      pending.delete(id)
      continue
    }
    const res = resolveLegacyId(id, legacyMap)
    if (res.status === 'resolved' && res.targetSiteId) {
      favs.add(res.targetSiteId)
      if (id !== res.targetSiteId) favs.delete(id)
      resolvedIds.push(res.targetSiteId)
      pending.delete(id)
    } else {
      pending.set(id, { legacyId: id, reason: res.entry?.reason || pending.get(id)?.reason || 'Unresolved ID' })
    }
  }
  const unresolvedIds = [...pending.values()]
  if (writable && legacyMap) {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify([...favs]))
      localStorage.setItem(UNRESOLVED_FAV_KEY, JSON.stringify(unresolvedIds))
    } catch {
      writable = false
    }
  }
  return { resolvedIds, unresolvedIds, writable }
}
export function startFavoriteMigration(map: MvLegacyMapPayload) {
  const marker = 'marine-mv-migrated-ids-v2'
  try {
    const seen = readIds(marker)
    const ids = readIds('marine-mv-favorites-v1')
    const known = new Set(map.entries.map((e) => e.legacyId))
    for (const id of readIds('marine:dive-favorites')) if (id.startsWith('mv-') || known.has(id)) ids.push(id)
    const migrated = migrateLegacyFavorites(
      ids.filter((id) => !seen.includes(id)),
      map
    )
    if (migrated.writable) localStorage.setItem(marker, JSON.stringify([...new Set([...seen, ...ids])]))
  } catch {
    /* Existing records must remain recoverable. */
  }
}
