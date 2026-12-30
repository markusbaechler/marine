import { describe, expect, it } from 'vitest'
import { clearPlaceholderPixels, isEsriPlaceholderPixel } from './esriClearProtocol'

// v51: schwarze Esri-Platzhalter werden durchsichtig, echtes dunkles Wasser bleibt.
describe('Esri-Platzhalter (v51)', () => {
  it('erkennt die Platzhalterfarbe, aber kein dunkles Wasser', () => {
    expect(isEsriPlaceholderPixel(1, 6, 9)).toBe(true)
    expect(isEsriPlaceholderPixel(2, 7, 11)).toBe(true)
    expect(isEsriPlaceholderPixel(9, 42, 59)).toBe(false)
    expect(isEsriPlaceholderPixel(9, 25, 38)).toBe(false)
    expect(isEsriPlaceholderPixel(16, 28, 42)).toBe(false)
  })
  it('setzt nur Platzhalter-Pixel auf alpha 0', () => {
    const data = new Uint8ClampedArray([1, 6, 9, 255, 9, 42, 59, 255, 120, 130, 125, 255])
    expect(clearPlaceholderPixels(data)).toBe(1)
    expect(Array.from(data)).toEqual([1, 6, 9, 0, 9, 42, 59, 255, 120, 130, 125, 255])
  })
})
