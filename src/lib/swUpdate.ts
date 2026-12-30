// v52 · Automatische Service-Worker-Aktualisierung mit Schutz vor Reload-Schleifen.

export const SW_RELOAD_GUARD_KEY = 'marine:sw-reloaded-at'
export const SW_RELOAD_COOLDOWN_MS = 30_000

/**
 * Prüft, ob ein automatischer Reload nach controllerchange erlaubt ist.
 * Verhindert Endlosschleifen, falls ein Browser wiederholt controllerchange auslöst.
 */
export function shouldReloadOnControllerChange(
  hadController: boolean,
  alreadyReloading: boolean,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!hadController || alreadyReloading) return false
  try {
    if (storage) {
      const last = Number(storage.getItem(SW_RELOAD_GUARD_KEY) || 0)
      if (Number.isFinite(last) && last > 0 && nowMs - last < SW_RELOAD_COOLDOWN_MS) {
        return false
      }
      storage.setItem(SW_RELOAD_GUARD_KEY, String(nowMs))
    }
  } catch {}
  return true
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return

  const hadController = Boolean(navigator.serviceWorker.controller)
  let reloading = false

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null
    if (!shouldReloadOnControllerChange(hadController, reloading, storage)) return
    reloading = true
    window.location.reload()
  })

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        }
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing
          if (!worker) return
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller && reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' })
            }
          })
        })
        // Bei Rückkehr in die PWA nach Updates suchen
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => undefined)
          }
        })
      })
      .catch(() => undefined)
  })
}
