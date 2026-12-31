// v51 · Esri World Imagery liefert in den Malediven auf mittleren Zoomstufen (ca. 12–14) Kacheln,
// die teilweise oder ganz aus schwarzen Platzhaltern (Farbe ca. 1/6/9) bestehen. Diese verdecken den
// lückenlosen EOxCloudless-Untergrund, sodass die Satellitenkarte schwarze Flächen zeigt.
// Das Protokoll «esriclear://» lädt die Esri-Kachel und macht nur diese Platzhalter-Pixel durchsichtig.
import maplibregl from 'maplibre-gl'

export const ESRI_CLEAR_SCHEME = 'esriclear'
export const ESRI_CLEAR_TILES =
  'esriclear://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

/** Platzhalterfarbe von Esri «Map data not yet available»: sehr dunkel, Blau nur wenig über Rot. */
export function isEsriPlaceholderPixel(r: number, g: number, b: number): boolean {
  return r <= 4 && g <= 9 && b <= 13 && b >= g && g >= r
}

/** Setzt Platzhalter-Pixel auf alpha 0. Gibt die Anzahl geänderter Pixel zurück. */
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

let registered = false

export function registerEsriClearProtocol(): void {
  if (registered || typeof window === 'undefined') return
  registered = true
  maplibregl.addProtocol(ESRI_CLEAR_SCHEME, async (params, abortController) => {
    const url = 'https://' + params.url.slice((ESRI_CLEAR_SCHEME + '://').length)
    const res = await fetch(url, { signal: abortController.signal })
    if (!res.ok) {
      if (res.status === 404) return { data: new ArrayBuffer(0) }
      throw new Error('Esri-Kachel ' + res.status)
    }
    const blob = await res.blob()
    try {
      const bitmap = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return { data: await blob.arrayBuffer() }
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const changed = clearPlaceholderPixels(img.data)
      if (changed === 0) return { data: await blob.arrayBuffer() }
      ctx.putImageData(img, 0, 0)
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!png) return { data: await blob.arrayBuffer() }
      return { data: await png.arrayBuffer() }
    } catch {
      // Kein Zugriff auf die Pixel (z. B. fehlendes CORS): Originalkachel unverändert zeigen.
      return { data: await blob.arrayBuffer() }
    }
  })
}
