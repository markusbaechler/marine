// Screen Wake Lock (Display-Wachhalter) Hilfsfunktionen

export const WAKE_LOCK_PREF_KEY = 'marine:keep-awake'

export function isWakeLockSupported(nav: Partial<Navigator> | undefined = typeof navigator !== 'undefined' ? navigator : undefined): boolean {
  return Boolean(nav && 'wakeLock' in nav && nav.wakeLock && typeof nav.wakeLock.request === 'function')
}

export function readKeepAwakePref(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(WAKE_LOCK_PREF_KEY) === '1'
  } catch {
    return false
  }
}

export function saveKeepAwakePref(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WAKE_LOCK_PREF_KEY, on ? '1' : '0')
    }
  } catch {
    // ignore storage errors
  }
}

export function shouldKeepScreenAwake(opts: {
  userPref: boolean
  anchorWatching: boolean
  tripRecording: boolean
}): boolean {
  return Boolean(opts.userPref || opts.anchorWatching || opts.tripRecording)
}

/** Ereignis, damit Karte und Tools-Tab dieselben Navigations-/Display-Einstellungen teilen */
export const NAV_PREFS_EVENT = 'marine:nav-prefs'

export function notifyNavPrefs(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(NAV_PREFS_EVENT))
  } catch {
    // ignore
  }
}
