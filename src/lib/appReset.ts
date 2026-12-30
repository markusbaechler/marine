// v52 · Sicheres Zurücksetzen der App-Daten (Caches & temporäre Keys), ohne Nutzerdaten zu verlieren.

const PRESERVED_KEY_PATTERNS = [
  /fav/i,
  /unresolved-legacy/i,
  /maintenance/i,
  /logbook/i,
  /divelog/i,
  /savedRoutes/i,
  /dive-reports/i,
  /^marine:runtime$/,
]

/**
 * Nutzerdaten wie Favoriten, Logbuch-/Wartungsdaten, gespeicherte Routen und Tauchberichte
 * bleiben beim Zurücksetzen der App-Daten erhalten.
 */
export function isPreservedUserKey(key: string): boolean {
  return PRESERVED_KEY_PATTERNS.some((re) => re.test(key))
}

/**
 * Entfernt alle nicht geschützten localStorage-Einträge, leert sessionStorage,
 * löscht alle Cache-Storage-Einträge und meldet Service Worker ab, bevor neu geladen wird.
 * IndexedDB (lokales Tauchlogbuch) bleibt unangetastet.
 */
export async function resetAppData(options?: { reload?: boolean }): Promise<{
  removedKeys: string[]
  preservedKeys: string[]
  deletedCaches: string[]
}> {
  const removedKeys: string[] = []
  const preservedKeys: string[] = []
  const deletedCaches: string[] = []

  try {
    if (typeof localStorage !== 'undefined') {
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k !== null) keys.push(k)
      }
      for (const k of keys) {
        if (isPreservedUserKey(k)) {
          preservedKeys.push(k)
        } else {
          try {
            localStorage.removeItem(k)
            removedKeys.push(k)
          } catch {}
        }
      }
    }
  } catch {}

  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.clear()
  } catch {}

  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys()
      for (const name of names) {
        try {
          await caches.delete(name)
          deletedCaches.push(name)
        } catch {}
      }
    }
  } catch {}

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)))
    }
  } catch {}

  if (options?.reload !== false && typeof window !== 'undefined') {
    window.location.reload()
  }

  return { removedKeys, preservedKeys, deletedCaches }
}
