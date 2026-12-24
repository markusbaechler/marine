import { describe, expect, it } from 'vitest'
import { distanceToLagoKm, isNearLagoMaggiore } from './geo'

describe('Lago-Naehe fuer Karten-Zentrierung', () => {
  it('Positionen auf dem Lago Maggiore gelten als nah', () => {
    expect(isNearLagoMaggiore(46.08, 8.71)).toBe(true) // LAGO_START
    expect(isNearLagoMaggiore(45.737, 8.742)).toBe(true) // Arona
    expect(distanceToLagoKm(46.0, 8.7)).toBe(0)
  })

  it('Orte knapp ausserhalb (< 30 km) gelten noch als nah', () => {
    expect(isNearLagoMaggiore(45.82, 8.83)).toBe(true) // Varese
    expect(isNearLagoMaggiore(46.0, 8.95)).toBe(true) // Lugano
  })

  it('weit entfernte GPS-Fixes gelten nicht als nah', () => {
    expect(isNearLagoMaggiore(4.1755, 73.5093)).toBe(false) // Malediven
    expect(isNearLagoMaggiore(54.3667, 10.15)).toBe(false) // Kiel
    expect(isNearLagoMaggiore(47.3769, 8.5417)).toBe(false) // Zuerich (~130 km)
    expect(distanceToLagoKm(4.1755, 73.5093)).toBeGreaterThan(5000)
  })
})
