// Arbeitspaket B + Quellen 09 & 10 · Lazy MapLibre-Karte für den Malediven-Piloten
// Standard: OpenFreeMap Liberty (HTTPS). Zuschaltbar: EOxCloudless Mosaik 2024 (CC BY-NC-SA 4.0).
// Kein Esri, kein Google Places, kein tile.openstreetmap.org, kein InDive.
// Bei fehlendem WebGL sauberer Fallback ohne leeren Bildschirm.
import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { accessStatusLabel, primaryPosition } from '../../lib/mv/catalog'
import type { MvSite } from '../../lib/mv/types'
import type { Lang } from '../../lib/i18n'

interface MvMapProps {
  sites: MvSite[]
  selectedSiteId: string | null
  onSelectSite: (site: MvSite) => void
  onFallbackToList: () => void
  lang: Lang
}

const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const EOX_TILES = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg'

function isWebGlSupported(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')))
  } catch {
    return false
  }
}

export function MvMap({ sites, selectedSiteId, onSelectSite, onFallbackToList, lang }: MvMapProps) {
  const de = lang === 'de'
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])
  const [satelliteOn, setSatelliteOn] = useState(false)
  const [mapError, setMapError] = useState<string | null>(() =>
    isWebGlSupported() ? null : de ? 'WebGL ist in diesem Browser nicht verfügbar.' : 'WebGL is unavailable in this browser.'
  )

  useEffect(() => {
    if (mapError || !containerRef.current) return
    let map: maplibregl.Map | null = null
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: OPENFREEMAP_STYLE,
        center: [72.92, 3.85],
        zoom: 7.4,
        attributionControl: false,
      })
      map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right')
      map.on('error', () => {
        // Karte bleibt fehlertolerant; bei komplettem Stil-Ausfall Hinweis anzeigen
      })
      mapRef.current = map
    } catch (err) {
      setMapError(err instanceof Error ? err.message : 'Karteninitialisierung fehlgeschlagen')
    }

    return () => {
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      map?.remove()
      mapRef.current = null
    }
  }, [mapError])

  // Zuschaltbare EOxCloudless-Ebene (Mosaik 2024, 256px, nur sichtbare Kacheln)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const applyLayer = () => {
      try {
        if (satelliteOn) {
          if (!map.getSource('eox-2024')) {
            map.addSource('eox-2024', {
              type: 'raster',
              tiles: [EOX_TILES],
              tileSize: 256,
              maxzoom: 14,
            })
          }
          if (!map.getLayer('eox-2024-layer')) {
            map.addLayer({ id: 'eox-2024-layer', type: 'raster', source: 'eox-2024', paint: { 'raster-opacity': 0.92 } })
          } else {
            map.setLayoutProperty('eox-2024-layer', 'visibility', 'visible')
          }
        } else if (map.getLayer('eox-2024-layer')) {
          map.setLayoutProperty('eox-2024-layer', 'visibility', 'none')
        }
      } catch {}
    }
    if (map.isStyleLoaded()) applyLayer()
    else map.once('load', applyLayer)
  }, [satelliteOn])

  // Marker synchron zur gefilterten Liste
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    for (const site of sites) {
      const pos = primaryPosition(site)
      if (!pos) continue
      const el = document.createElement('button')
      el.type = 'button'
      el.setAttribute('aria-label', `${site.name} (${accessStatusLabel(site.accessStatus, lang)})`)
      const isSnorkel = site.accessStatus === 'snorkel_only'
      const isSelected = site.siteId === selectedSiteId
      el.className = [
        'flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shadow-md transition-transform',
        isSnorkel
          ? 'border-amber-700 bg-amber-100 text-amber-950'
          : isSelected
            ? 'border-ink bg-accent text-white scale-110'
            : 'border-white/90 bg-slate-900/90 text-white',
      ].join(' ')
      el.textContent = isSnorkel ? `🤿 ${site.name} (Nur Schnorcheln)` : site.name
      el.addEventListener('click', () => onSelectSite(site))
      const marker = new maplibregl.Marker({ element: el }).setLngLat([pos.lon, pos.lat]).addTo(map)
      markersRef.current.push(marker)
    }
  }, [sites, selectedSiteId, onSelectSite, lang])

  if (mapError) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 text-sm text-ink">
        <p className="font-semibold">{de ? 'Karte nicht verfügbar (Fallback aktiv)' : 'Map unavailable (fallback active)'}</p>
        <p className="mt-1 text-xs text-muted">{mapError}</p>
        <p className="mt-2 text-xs text-muted">
          {de
            ? 'Liste, Details, Bedingungen, Tierwelt und Quellen bleiben vollständig nutzbar.'
            : 'List, details, conditions, wildlife and sources remain fully functional.'}
        </p>
        <button
          type="button"
          onClick={onFallbackToList}
          className="mt-3 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white"
        >
          {de ? 'Zur Tauchplatz-Liste' : 'Open dive site list'}
        </button>
      </div>
    )
  }

  return (
    <div className="relative flex h-[58vh] min-h-[340px] w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div ref={containerRef} className="h-full w-full" />

      {/* Ebenen-Umschalter oben links */}
      <div className="absolute left-2.5 top-2.5 z-10 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSatelliteOn((v) => !v)}
          className="rounded-xl border border-line bg-surface/95 px-2.5 py-1.5 text-xs font-semibold text-ink shadow-sm backdrop-blur"
        >
          {satelliteOn
            ? de
              ? 'Satellit: EOxCloudless (Mosaik 2024)'
              : 'Satellite: EOxCloudless (Mosaic 2024)'
            : de
              ? 'Karte: OpenFreeMap · Satellit zuschalten'
              : 'Map: OpenFreeMap · Enable satellite'}
        </button>
      </div>

      {/* Vorgeschriebene sichtbare Kartenattribution (Quellen 09 & 10) */}
      <div className="absolute bottom-0 left-0 right-0 z-10 bg-surface/92 px-2.5 py-1.5 text-[10px] leading-snug text-muted backdrop-blur">
        {satelliteOn ? (
          <div>
            <span>
              <strong className="text-ink">Mosaik 2024:</strong> EOxCloudless{' '}
              <a href="https://cloudless.eox.at" target="_blank" rel="noreferrer" className="underline">
                https://cloudless.eox.at
              </a>{' '}
              by{' '}
              <a href="https://eox.at" target="_blank" rel="noreferrer" className="underline">
                EOX IT Services GmbH
              </a>{' '}
              (Contains modified Copernicus Sentinel data 2024 ·{' '}
              <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer" className="underline">
                CC BY-NC-SA 4.0
              </a>
              ). {de ? 'Keine Aussage über heutige Sichtweite, Wassertiefe oder Befahrbarkeit.' : 'No indication of current visibility, depth or navigability.'}
            </span>
          </div>
        ) : (
          <div>
            <a href="https://openfreemap.org/" target="_blank" rel="noreferrer" className="underline">
              OpenFreeMap
            </a>{' '}
            ·{' '}
            <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer" className="underline">
              © OpenMapTiles
            </a>{' '}
            ·{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">
              © OpenStreetMap contributors
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
