import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import maplibregl from 'maplibre-gl'

// v51: Die Malediven-Karte darf bei leerem Ausschnitt (Katalog lädt noch, GPS schon da) nicht abstürzen.
describe('MvMap bounds guard (v51)', () => {
  it('maplibre wirft bei toString() auf einem leeren LngLatBounds', () => {
    const b = new maplibregl.LngLatBounds()
    expect(b.isEmpty()).toBe(true)
    expect(() => b.toString()).toThrow()
  })
  it('MvMap ruft bounds.toString() nur über den Leer-Schutz auf', () => {
    const src = readFileSync(new URL('../../components/mv/MvMap.tsx', import.meta.url), 'utf8')
    expect(src).toContain("const boundsKey = bounds.isEmpty() ? '' : bounds.toString()")
    expect(src).not.toMatch(/previousBounds\.current = bounds\.toString\(\)/)
  })
})
