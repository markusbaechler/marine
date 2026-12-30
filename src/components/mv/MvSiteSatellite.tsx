// v49 · Satelliten-Nahaufnahme des Riffs im Tauchplatz-Detail
// Esri World Imagery (hochaufgelöst, bis Zoom 17 in den Malediven) über EOxCloudless 2024 (lückenloser Untergrund).
// Beide ohne API-Key, mit sichtbarer Attribution. Tippen öffnet die grosse Karte.
import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Lang } from '../../lib/i18n'

const EOX_TILES =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg'
const ESRI_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

export const SITE_CLOSEUP_ZOOM = 15.5

interface Props {
  lat: number
  lon: number
  name: string
  positionText: string
  precisionNote: string | null
  onOpenMap?: () => void
  lang: Lang
}

function webGlOk(): boolean {
  try {
    const c = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch {
    return false
  }
}

export function MvSiteSatellite({ lat, lon, name, positionText, precisionNote, onOpenMap, lang }: Props) {
  const de = lang === 'de'
  const ref = useRef<HTMLDivElement | null>(null)
  const [failed, setFailed] = useState(() => !webGlOk())
  const [tileIssue, setTileIssue] = useState(false)
  const openRef = useRef(onOpenMap)
  openRef.current = onOpenMap

  useEffect(() => {
    if (failed || !ref.current) return
    let map: maplibregl.Map | null = null
    let marker: maplibregl.Marker | null = null
    try {
      map = new maplibregl.Map({
        container: ref.current,
        style: {
          version: 8,
          sources: {
            eox: { type: 'raster', tiles: [EOX_TILES], tileSize: 256, maxzoom: 14 },
            // Esri liefert ab Zoom 18 in den Malediven nur Platzhalter; darüber wird Zoom 17 hochskaliert.
            esri: { type: 'raster', tiles: [ESRI_TILES], tileSize: 256, maxzoom: 17 },
          },
          layers: [
            { id: 'bg', type: 'background', paint: { 'background-color': '#0b3a4a' } },
            { id: 'eox', type: 'raster', source: 'eox' },
            { id: 'esri', type: 'raster', source: 'esri' },
          ],
        },
        center: [lon, lat],
        zoom: SITE_CLOSEUP_ZOOM,
        minZoom: 11,
        maxZoom: 18.5,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      })
      map.touchZoomRotate.disableRotation()
      const el = document.createElement('div')
      el.setAttribute('data-testid', 'mv-site-pin')
      el.style.cssText =
        'width:18px;height:18px;border-radius:9999px;background:#f59e0b;border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.45)'
      marker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map)
      map.on('click', () => openRef.current?.())
      map.on('error', (e) => {
        const src = (e as unknown as { sourceId?: string }).sourceId
        if (src === 'esri' || src === 'eox') setTileIssue(true)
      })
    } catch {
      setFailed(true)
    }
    return () => {
      marker?.remove()
      map?.remove()
    }
  }, [lat, lon, failed])

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="mv-site-satellite">
      <div className="relative h-[230px] w-full bg-[#0b3a4a]">
        {failed ? (
          <div className="grid h-full place-items-center px-4 text-center text-xs text-white/90">
            {de ? 'Satellitenbild nicht verfügbar (WebGL fehlt).' : 'Satellite image unavailable (no WebGL).'}
          </div>
        ) : (
          <div
            ref={ref}
            className="h-full w-full"
            role="img"
            aria-label={de ? `Satelliten-Nahaufnahme ${name}` : `Satellite close-up ${name}`}
          />
        )}
        {onOpenMap && !failed && (
          <button
            type="button"
            onClick={onOpenMap}
            className="absolute right-2 top-2 z-10 rounded-lg border border-white/40 bg-black/55 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur"
            data-testid="mv-site-open-map"
          >
            {de ? 'Grosse Karte öffnen' : 'Open full map'}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-0.5 px-3 py-2 text-[11px] text-muted">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="font-semibold text-ink" data-testid="mv-site-satellite-position">
            {positionText}
          </span>
          {precisionNote && (
            <span data-testid="mv-site-precision">{precisionNote}</span>
          )}
        </div>
        <div className="text-[10px] leading-snug">
          {de ? 'Satellit: ' : 'Satellite: '}Esri, Vantor, Earthstar Geographics · EOxCloudless (Sentinel-2, CC BY-NC-SA 4.0)
          {tileIssue && !failed ? (de ? ' · Bildkacheln derzeit nicht geladen (offline?)' : ' · Image tiles not loaded (offline?)') : ''}
        </div>
      </div>
    </section>
  )
}
