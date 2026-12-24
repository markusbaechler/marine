import { describe, expect, it } from 'vitest'
import { CHART_STYLES, normalizeChartStyle, usesRasterSeamarks } from './chartStyle'

describe('Basiskarten', () => {
  it('bietet Seekarte, Vektor, Satellitenbild und Landkarte', () => {
    expect([...CHART_STYLES].sort()).toEqual(['land', 'ocean', 'satellite', 'vector'])
  })

  it('liest alte gespeicherte Werte unveraendert (abwaertskompatibel)', () => {
    expect(normalizeChartStyle('ocean', 'sea')).toBe('ocean')
    expect(normalizeChartStyle('satellite', 'lago')).toBe('satellite')
    expect(normalizeChartStyle('vector', 'lago')).toBe('vector')
    expect(normalizeChartStyle('land', 'sea')).toBe('land')
  })

  it('faellt bei fehlendem oder unbekanntem Wert auf den Revier-Standard zurueck', () => {
    expect(normalizeChartStyle(null, 'sea')).toBe('ocean')
    expect(normalizeChartStyle(null, 'lago')).toBe('vector')
    expect(normalizeChartStyle('quatsch', 'sea')).toBe('ocean')
  })

  it('Seezeichen-Overlay gilt fuer alle Raster-Basiskarten inkl. Landkarte', () => {
    expect(usesRasterSeamarks('land')).toBe(true)
    expect(usesRasterSeamarks('satellite')).toBe(true)
    expect(usesRasterSeamarks('vector')).toBe(false)
  })
})
