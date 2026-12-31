// v51 · Esri World Imagery liefert in den Malediven auf mittleren Zoomstufen schwarze Platzhalter.
// v55 · Esri mischt dort ausserdem graue, wolkige Kacheln einer anderen Bildquelle mit harten Nähten
// zum dunklen Bild. Manche Kacheln sind nur an einem Rand grau, andere tragen helle Wolken.
// Graue, wolkige und Platzhalter-Pixel werden durch den hochskalierten Ausschnitt der nächsten
// Esri-Vorfahrenkachel ersetzt, die an dieser Stelle dunkles, wolkenfreies Bild hat.
// EOxCloudless bleibt nur letzter Untergrund und wird abgedunkelt, falls doch etwas durchscheint.
import maplibregl from 'maplibre-gl'

export const ESRI_DETAIL_SCHEME = 'esridetail'
export const ESRI_DETAIL_TILES =
  'esridetail://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

export function isEsriPlaceholderPixel(r: number, g: number, b: number): boolean {
  return r <= 4 && g <= 9 && b <= 13 && b >= g && g >= r
}

/** Graue, wolkige Bildquelle: entsättigt, mittelhell, nicht grünlich wie heller Sand. */
export function isEsriGreyPixel(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max < 60) return false
  const sat = (max - min) / max
  return sat < 0.34 && b >= g - 10 && max <= 220
}

/** Helle, flächige Blauquelle: deutlich heller als das dunkle Esri-Wasser, blau statt grün wie Riff. */
export function isEsriBluePixel(r: number, g: number, b: number): boolean {
  return r < 85 && g >= 70 && b >= 80 && g > r + 22 && b > r + 28 && b >= g && Math.abs(b - g) < 32 && b < 165 && g < 150
}

/** Helle Wolken: fast weiss und kaum gesättigt. */
export function isEsriCloudPixel(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max <= 220) return false
  return (max - min) / max < 0.22
}

export function isEsriBadPixel(r: number, g: number, b: number): boolean {
  return (
    isEsriPlaceholderPixel(r, g, b) ||
    isEsriGreyPixel(r, g, b) ||
    isEsriCloudPixel(r, g, b) ||
    isEsriBluePixel(r, g, b)
  )
}

export function clearPlaceholderPixels(data: Uint8ClampedArray): number {
  let changed = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 0 && isEsriPlaceholderPixel(data[i], data[i + 1], data[i + 2])) {
      data[i + 3] = 0
      changed++
    }
  }
  return changed
}

export function tileQuality(data: Uint8ClampedArray): { placeholder: number; grey: number; cloud: number; blue: number } {
  let placeholder = 0
  let grey = 0
  let cloud = 0
  let blue = 0
  const n = data.length / 4
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    if (isEsriPlaceholderPixel(r, g, b)) placeholder++
    else if (isEsriGreyPixel(r, g, b)) grey++
    else if (isEsriCloudPixel(r, g, b)) cloud++
    else if (isEsriBluePixel(r, g, b)) blue++
  }
  return { placeholder: placeholder / n, grey: grey / n, cloud: cloud / n, blue: blue / n }
}

export interface TileCoord {
  z: number
  y: number
  x: number
}

export function parseEsriTileUrl(url: string): TileCoord | null {
  const m = /\/tile\/(\d+)\/(\d+)\/(\d+)/.exec(url)
  if (!m) return null
  return { z: Number(m[1]), y: Number(m[2]), x: Number(m[3]) }
}

export function ancestorWindow(child: TileCoord, ancestorZ: number, size: number): { sx: number; sy: number; sw: number } {
  const scale = 2 ** (child.z - ancestorZ)
  const sw = size / scale
  return { sx: (child.x % scale) * sw, sy: (child.y % scale) * sw, sw }
}


function lumOf(r: number, g: number, b: number): number {
  return 0.3 * r + 0.5 * g + 0.2 * b
}

/** Bläuliches oder neutrales Wasser, nicht grünliches Riff. */
function isBluishWater(g: number, b: number): boolean {
  return b >= g - 8
}

const MAX_UP = 5
const MIN_ANCESTOR_Z = 8

function pixelsOf(src: CanvasImageSource, w: number, h: number): ImageData | null {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(src, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

const ancestorCache = new Map<string, Promise<ImageBitmap | null>>()

function loadBitmap(url: string): Promise<ImageBitmap | null> {
  let p = ancestorCache.get(url)
  if (!p) {
    // Eigenes Laden ohne Abbruchsignal der Kindkachel: ein abgebrochener Abruf
    // darf den Vorfahren nicht dauerhaft als fehlend im Cache hinterlassen.
    p = fetch(url)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => (blob ? createImageBitmap(blob) : null))
      .catch(() => null)
      .then((bm) => {
        if (!bm) ancestorCache.delete(url)
        return bm
      })
    ancestorCache.set(url, p)
    if (ancestorCache.size > 80) {
      const first = ancestorCache.keys().next().value
      if (first) ancestorCache.delete(first)
    }
  }
  return p
}

function windowQuality(bm: ImageBitmap, child: TileCoord, az: number): { placeholder: number; grey: number; cloud: number; blue: number } | null {
  const win = ancestorWindow(child, az, bm.width)
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(bm, win.sx, win.sy, win.sw, win.sw, 0, 0, 64, 64)
  return tileQuality(ctx.getImageData(0, 0, 64, 64).data)
}

function ancestorPixels(bm: ImageBitmap, child: TileCoord, az: number, w: number, h: number): ImageData | null {
  const win = ancestorWindow(child, az, bm.width)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bm, win.sx, win.sy, win.sw, win.sw, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

/** Maske der schlechten Pixel, um 2 Pixel erweitert, damit Wolkenränder mitgehen. */
export function badPixelMask(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h)
  let count = 0
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    if (isEsriBadPixel(data[i], data[i + 1], data[i + 2])) {
      mask[p] = 1
      count++
    }
  }
  if (count === 0) return mask
  const out = new Uint8Array(mask)
  const rad = 2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue
      for (let dy = -rad; dy <= rad; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= h) continue
        for (let dx = -rad; dx <= rad; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= w) continue
          out[yy * w + xx] = 1
        }
      }
    }
  }
  return out
}

function maskCount(mask: Uint8Array): number {
  let n = 0
  for (let i = 0; i < mask.length; i++) n += mask[i]
  return n
}

let registered = false

export function registerEsriDetailProtocol(): void {
  if (registered || typeof window === 'undefined') return
  registered = true
  maplibregl.addProtocol(ESRI_DETAIL_SCHEME, async (params, abortController) => {
    const url = 'https://' + params.url.slice((ESRI_DETAIL_SCHEME + '://').length)
    const res = await fetch(url, { signal: abortController.signal })
    if (!res.ok) {
      if (res.status === 404) return { data: new ArrayBuffer(0) }
      throw new Error('Esri-Kachel ' + res.status)
    }
    const blob = await res.blob()
    try {
      const bitmap = await createImageBitmap(blob)
      const img = pixelsOf(bitmap, bitmap.width, bitmap.height)
      if (!img) {
        bitmap.close()
        return { data: await blob.arrayBuffer() }
      }
      const w = bitmap.width
      const h = bitmap.height
      const mask = badPixelMask(img.data, w, h)
      const badN = maskCount(mask)
      const coord = parseEsriTileUrl(url)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx || !coord) {
        bitmap.close()
        return { data: await blob.arrayBuffer() }
      }

      // v57: mittlere Zoomstufen, Kachel 12 bis 14, nutzen fuer die ganze Kachel
      // dieselbe tiefere Esri-Stufe. Sonst entstehen dunkle, hochskalierte Quadrate
      // neben schaerferen Kacheln. Die Nahaufnahme mit Kachel 15 bleibt unveraendert.
      if (coord.z >= 12 && coord.z <= 14) {
        const targetZ = 11
        const scale = 2 ** (coord.z - targetZ)
        const ax = Math.floor(coord.x / scale)
        const ay = Math.floor(coord.y / scale)
        const aUrl = url.replace(/\/tile\/\d+\/\d+\/\d+/, '/tile/' + targetZ + '/' + ay + '/' + ax)
        const anc = await loadBitmap(aUrl)
        const aq = anc ? windowQuality(anc, coord, targetZ) : null
        const ancestorOk = !!aq && aq.grey + aq.cloud + aq.blue <= 0.14 && aq.placeholder <= 0.02
        // v58: nur eine brauchbare Vorfahrenstufe fuer die ganze Kachel verwenden.
        // Ist Stufe 11 selbst grau, wolkig oder ein Platzhalter, bleibt die bisherige Pixelkorrektur.
        const ap = anc && ancestorOk ? ancestorPixels(anc, coord, targetZ, w, h) : null
        if (ap) {
          ctx.putImageData(ap, 0, 0)
          bitmap.close()
          const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
          if (png) return { data: await png.arrayBuffer() }
        }
      }

      type Anc = { az: number; pixels: ImageData; qualityOk: boolean; darkShare: number }
      const ancestors: Anc[] = []
      // Auch hellere, flächige Wasserquellen werden mit den Vorfahrenkacheln verglichen.
      if (coord.z > MIN_ANCESTOR_Z) {
        for (let up = 1; up <= MAX_UP; up++) {
          const az = coord.z - up
          if (az < MIN_ANCESTOR_Z) break
          const scale = 2 ** up
          const ax = Math.floor(coord.x / scale)
          const ay = Math.floor(coord.y / scale)
          const aUrl = url.replace(/\/tile\/\d+\/\d+\/\d+/, '/tile/' + az + '/' + ay + '/' + ax)
          const anc = await loadBitmap(aUrl)
          if (!anc) continue
          const aq = windowQuality(anc, coord, az)
          const ap = ancestorPixels(anc, coord, az, w, h)
          if (!aq || !ap) continue
          let dark = 0
          const n = w * h
          for (let p = 0, i = 0; p < n; p++, i += 4) {
            if (lumOf(ap.data[i], ap.data[i + 1], ap.data[i + 2]) < 40) dark++
          }
          ancestors.push({
            az,
            pixels: ap,
            qualityOk: aq.grey + aq.cloud + aq.blue <= 0.14 && aq.placeholder <= 0.02,
            darkShare: dark / n,
          })
        }
      }

      // Referenz ist der dunkelste brauchbare Vorfahr, bevorzugt tiefere Zoomstufen mit dunklem Wasser.
      let reference: Anc | null = null
      for (const a of ancestors) {
        if (!a.qualityOk || a.darkShare < 0.35) continue
        if (!reference || a.darkShare > reference.darkShare + 0.04 || (Math.abs(a.darkShare - reference.darkShare) <= 0.04 && a.az < reference.az)) {
          reference = a
        }
      }

      if (reference) {
        let brighter = 0
        let blueish = 0
        const n = w * h
        const brightMask = new Uint8Array(n)
        for (let p = 0, i = 0; p < n; p++, i += 4) {
          const r = img.data[i]
          const g = img.data[i + 1]
          const b = img.data[i + 2]
          if (isEsriBluePixel(r, g, b)) blueish++
          const ref = reference.pixels.data
          if (isBluishWater(g, b) && lumOf(r, g, b) > lumOf(ref[i], ref[i + 1], ref[i + 2]) + 16) {
            brightMask[p] = 1
            brighter++
          }
        }
        const applyBright = badN >= n * 0.004 || brighter / n >= 0.45 || (blueish / n >= 0.08 && brighter / n >= 0.22)
        if (applyBright) {
          for (let p = 0; p < n; p++) if (brightMask[p]) mask[p] = 1
        }
      }

      const finalBad = maskCount(mask)
      if (finalBad < w * h * 0.004) {
        bitmap.close()
        return { data: await blob.arrayBuffer() }
      }

      let replacedAny = false
      const out = img
      for (let p = 0, i = 0; p < w * h; p++, i += 4) {
        if (!mask[p]) continue
        let chosen: ImageData | null = null
        for (const a of ancestors) {
          const ar = a.pixels.data[i]
          const ag = a.pixels.data[i + 1]
          const ab = a.pixels.data[i + 2]
          if (isEsriBadPixel(ar, ag, ab)) continue
          if (reference && isBluishWater(ag, ab)) {
            const ref = reference.pixels.data
            if (lumOf(ar, ag, ab) > lumOf(ref[i], ref[i + 1], ref[i + 2]) + 16) continue
          }
          chosen = a.pixels
          break
        }
        if (!chosen) continue
        out.data[i] = chosen.data[i]
        out.data[i + 1] = chosen.data[i + 1]
        out.data[i + 2] = chosen.data[i + 2]
        out.data[i + 3] = 255
        replacedAny = true
        mask[p] = 2
      }
      ctx.putImageData(out, 0, 0)
      if (!replacedAny || mask.some((v) => v === 1)) {
        const painted = ctx.getImageData(0, 0, w, h)
        for (let p = 0, i = 0; p < w * h; p++, i += 4) {
          if (mask[p] !== 1) continue
          if (isEsriPlaceholderPixel(painted.data[i], painted.data[i + 1], painted.data[i + 2])) {
            painted.data[i + 3] = 0
          } else {
            painted.data[i] = Math.round(painted.data[i] * 0.35)
            painted.data[i + 1] = Math.round(painted.data[i + 1] * 0.38)
            painted.data[i + 2] = Math.round(painted.data[i + 2] * 0.42)
          }
        }
        ctx.putImageData(painted, 0, 0)
      }
      bitmap.close()
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!png) return { data: await blob.arrayBuffer() }
      return { data: await png.arrayBuffer() }
    } catch {
      return { data: await blob.arrayBuffer() }
    }
  })
}
