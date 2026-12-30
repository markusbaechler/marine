import { describe, expect, it, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { isPreservedUserKey, resetAppData } from './appReset'
import { shouldReloadOnControllerChange, SW_RELOAD_COOLDOWN_MS, SW_RELOAD_GUARD_KEY } from './swUpdate'

describe('v52 Ausfallsicherheit (App-Reset, SW-Update, Schutz gegen Reload-Schleifen)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('schützt Nutzerdaten (Favoriten, Logbuch, Wartung, Routen, Berichte) beim Zurücksetzen', () => {
    expect(isPreservedUserKey('marine-mv-favorites')).toBe(true)
    expect(isPreservedUserKey('marine-mv-unresolved-legacy-v2')).toBe(true)
    expect(isPreservedUserKey('marine:maintenance')).toBe(true)
    expect(isPreservedUserKey('marine:savedRoutes')).toBe(true)
    expect(isPreservedUserKey('marine:dive-reports-v1')).toBe(true)
    expect(isPreservedUserKey('marine:runtime')).toBe(true)

    expect(isPreservedUserKey('marine-mv-snapshot-v2')).toBe(false)
    expect(isPreservedUserKey('marine:baseStyle:sea')).toBe(false)
    expect(isPreservedUserKey('marine:mode')).toBe(false)
    expect(isPreservedUserKey('marine-mv-om-budget')).toBe(false)
  })

  it('resetAppData löscht Caches und temporäre Keys, behält aber Favoriten & Wartung', async () => {
    const store = new Map<string, string>([
      ['marine-mv-favorites', '["mv-1"]'],
      ['marine:maintenance', '{"oil":"2026-05-01"}'],
      ['marine-mv-snapshot-v2', '{"v":2}'],
      ['marine:baseStyle:sea', 'satellite'],
    ])
    vi.stubGlobal('localStorage', {
      get length() { return store.size },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
    })
    const deleted: string[] = []
    vi.stubGlobal('caches', {
      keys: async () => ['marine-shell-v48-abc', 'marine-tiles-v2'],
      delete: async (name: string) => { deleted.push(name); return true },
    })

    const res = await resetAppData({ reload: false })
    expect(res.preservedKeys.sort()).toEqual(['marine-mv-favorites', 'marine:maintenance'])
    expect(res.removedKeys.sort()).toEqual(['marine-mv-snapshot-v2', 'marine:baseStyle:sea'])
    expect(res.deletedCaches).toEqual(['marine-shell-v48-abc', 'marine-tiles-v2'])
    expect(deleted).toEqual(['marine-shell-v48-abc', 'marine-tiles-v2'])
    expect(store.has('marine-mv-favorites')).toBe(true)
    expect(store.has('marine-mv-snapshot-v2')).toBe(false)
  })

  it('shouldReloadOnControllerChange lädt genau einmal neu und blockiert Reload-Schleifen', () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => { map.set(k, v) },
    }
    // Erstbesuch ohne aktiven Controller -> kein Reload
    expect(shouldReloadOnControllerChange(false, false, storage, 100_000)).toBe(false)
    // Bereits im Reload -> kein zweiter Reload
    expect(shouldReloadOnControllerChange(true, true, storage, 100_000)).toBe(false)
    // Echter Wechsel mit vorherigem Controller -> genau 1x Reload
    expect(shouldReloadOnControllerChange(true, false, storage, 100_000)).toBe(true)
    expect(map.get(SW_RELOAD_GUARD_KEY)).toBe('100000')
    // Sofortiger erneuter controllerchange innerhalb Cooldown -> blockiert
    expect(shouldReloadOnControllerChange(true, false, storage, 100_000 + 5_000)).toBe(false)
    // Nach Cooldown wieder erlaubt
    expect(shouldReloadOnControllerChange(true, false, storage, 100_000 + SW_RELOAD_COOLDOWN_MS + 1)).toBe(true)
  })

  it('public/sw.js aktiviert neue Versionen sofort (skipWaiting + clients.claim) und behält Shell-Präfix', () => {
    const sw = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
    expect(sw).toContain('marine-shell-v48-')
    expect(sw).toContain('self.skipWaiting()')
    expect(sw).toContain('self.clients.claim()')
    expect(sw).toContain('SKIP_WAITING')
  })
})
