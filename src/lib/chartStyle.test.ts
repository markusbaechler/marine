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
    // v48: Standard ist der Satelliten-Layer in allen Revieren (vorher Meer: ocean, Lago: vector)
    expect(normalizeChartStyle(null, 'sea')).toBe('satellite')
    expect(normalizeChartStyle(null, 'lago')).toBe('satellite')
    expect(normalizeChartStyle(null, 'dive')).toBe('satellite')
    expect(normalizeChartStyle('quatsch', 'sea')).toBe('satellite')
  })

  it('Seezeichen-Overlay gilt fuer alle Raster-Basiskarten inkl. Landkarte', () => {
    expect(usesRasterSeamarks('land')).toBe(true)
    expect(usesRasterSeamarks('satellite')).toBe(true)
    expect(usesRasterSeamarks('vector')).toBe(false)
  })
})
