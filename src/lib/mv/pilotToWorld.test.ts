import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mvSiteToDiveSite } from './pilotToWorld'
import type { MvSitesPayload } from './types'

describe('pilotToWorld', () => {
  const raw = JSON.parse(
    readFileSync(resolve(process.cwd(), 'public/data/mv/sites.v2.json'), 'utf8'),
  ) as MvSitesPayload

  it('konvertiert alle 826 Malediven-Pilot-Tauchplaetze mit gueltigen Koordinaten und mvPilotId', () => {
    const converted = raw.sites.map(mvSiteToDiveSite).filter((s) => s !== null)
    expect(converted.length).toBe(raw.sites.length)
    expect(converted.length).toBe(826)
    const ids = new Set(converted.map((s) => s.id))
    expect(ids.size).toBe(826)
    for (const s of converted) {
      expect(s.mvPilotId).toBeTruthy()
      expect(s.country).toBe('Malediven')
      expect(s.lat).toBeGreaterThan(-2)
      expect(s.lat).toBeLessThan(8)
      expect(s.lon).toBeGreaterThan(71)
      expect(s.lon).toBeLessThan(75)
    }
  })

  it('behaelt Fish Head mit Pilot-ID und Atoll', () => {
    const fh = raw.sites.find((s) => s.siteId === 'mv-aa-fish-head')!
    const ds = mvSiteToDiveSite(fh)!
    expect(ds.mvPilotId).toBe('mv-aa-fish-head')
    expect(ds.name).toBe('Fish Head')
    expect(ds.region).toBe('North Ari Atoll')
  })
})
