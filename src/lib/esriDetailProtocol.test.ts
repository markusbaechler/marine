import { describe, expect, it } from 'vitest'
import {
  ancestorWindow,
  badPixelMask,
  clearPlaceholderPixels,
  isEsriBadPixel,
  isEsriBluePixel,
  isEsriCloudPixel,
  isEsriGreyPixel,
  isEsriPlaceholderPixel,
  parseEsriTileUrl,
  tileQuality,
} from './esriDetailProtocol'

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

function pixels(w: number, h: number, fill: [number, number, number] = [8, 30, 43]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set([...fill, 255], i * 4)
  return data
}

// v55: gemischte Esri-Bildquellen, Wolken und Auswahl der Vorfahrenkachel.
describe('Esri-Bildquellen (v55)', () => {
  it('erkennt graue Bildquellen und helle Wolken', () => {
    expect(isEsriGreyPixel(92, 100, 110)).toBe(true)
    expect(isEsriCloudPixel(240, 242, 241)).toBe(true)
    expect(isEsriGreyPixel(240, 242, 241)).toBe(false)
    expect(isEsriCloudPixel(240, 190, 140)).toBe(false)
  })

  it('erkennt helles blaues Wasser einer anderen Bildquelle', () => {
    expect(isEsriBluePixel(53, 92, 111)).toBe(true)
    expect(isEsriBadPixel(53, 92, 111)).toBe(true)
    expect(isEsriBluePixel(8, 30, 43)).toBe(false)
  })

  it('behält dunkles Wasser, türkises Riff und grünlichen Sand', () => {
    expect(isEsriBadPixel(9, 42, 59)).toBe(false)
    expect(isEsriBadPixel(36, 105, 92)).toBe(false)
    expect(isEsriBadPixel(65, 158, 140)).toBe(false)
    expect(isEsriBadPixel(105, 136, 125)).toBe(false)
  })

  it('berechnet die Anteile jeder Bildart in einer Kachel', () => {
    const data = new Uint8ClampedArray([
      1, 6, 9, 255,
      92, 100, 110, 255,
      240, 242, 241, 255,
      53, 92, 111, 255,
      8, 30, 43, 255,
      8, 30, 43, 255,
      8, 30, 43, 255,
      8, 30, 43, 255,
    ])
    expect(tileQuality(data)).toEqual({ placeholder: 0.125, grey: 0.125, cloud: 0.125, blue: 0.125 })
  })

  it('markiert auch schmale graue Randstreifen und erweitert die Maske um zwei Pixel', () => {
    const w = 10
    const h = 10
    const data = pixels(w, h)
    data.set([92, 100, 110, 255], 0)
    const original = data.slice()
    const mask = badPixelMask(data, w, h)
    expect(mask.reduce((a, b) => a + b, 0)).toBe(9)
    expect(mask[0]).toBe(1)
    expect(mask[2 * w + 2]).toBe(1)
    expect(mask[3]).toBe(0)
    expect(mask[3 * w]).toBe(0)
    expect(data).toEqual(original)
    expect(Array.from(badPixelMask(pixels(w, h), w, h)).every((v) => v === 0)).toBe(true)
  })

  it('liest Kachelkoordinaten und bestimmt den passenden Ausschnitt der Vorfahrenkachel', () => {
    const base = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/'
    const c = parseEsriTileUrl(base + '15/16025/23022')
    expect(c).toEqual({ z: 15, y: 16025, x: 23022 })
    expect(parseEsriTileUrl('https://example.org/bild')).toBeNull()
    expect(ancestorWindow(c!, 14, 256)).toEqual({ sx: 0, sy: 128, sw: 128 })
    expect(ancestorWindow({ z: 15, y: 7, x: 6 }, 13, 256)).toEqual({ sx: 128, sy: 192, sw: 64 })
  })
})
