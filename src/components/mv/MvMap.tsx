// Arbeitspaket B + Quellen 09 & 10 · Lazy MapLibre-Karte für den Malediven-Piloten
// Standard: OpenFreeMap Liberty (HTTPS). Zuschaltbar: EOxCloudless Mosaik 2024 (CC BY-NC-SA 4.0).
// Kein Esri, kein Google Places, kein tile.openstreetmap.org, kein InDive.
// Bei fehlendem WebGL sauberer Fallback ohne leeren Bildschirm.
import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { primaryPosition } from '../../lib/mv/catalog'
import type { MvSite } from '../../lib/mv/types'
import type { Lang } from '../../lib/i18n'

interface MvMapProps {
  sites: MvSite[]
  selectedSiteId: string | null
  onSelectSite: (site: MvSite) => void
  onFallbackToList: () => void
  /** Aktuelle GPS-Position; null, wenn kein Fix oder keine Freigabe vorliegt. */
  userPos?: { lat: number; lon: number } | null
  /** v51: Katalog wird noch geladen – dann keinen Hinweis «keine Kartenposition» zeigen. */
  loading?: boolean
  /** v49: Karte auf diesen Platz zentrieren (aus der Nahaufnahme im Detail). Hat Vorrang vor der GPS-Zentrierung. */
  focusSiteId?: string | null
  lang: Lang
}

const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const EOX_TILES =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg'

function isWebGlSupported(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')))
  } catch {
    return false
  }
}

export function MvMap({ sites, selectedSiteId, onSelectSite, onFallbackToList, userPos = null, focusSiteId = null, lang, loading = false }: MvMapProps) {
  const de = lang === 'de'
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const previousBounds = useRef('')
  // GPS-Zentrierung: einmal pro Öffnen der Karte, sobald ein Fix vorliegt. Danach darf der Nutzer frei verschieben.
  const gpsCenteredRef = useRef(false)
  const userMovedRef = useRef(false)
  const userPosRef = useRef(userPos)
  userPosRef.current = userPos
  const markersRef = useRef<maplibregl.Marker[]>([])
  // v48: Satelliten-Layer ist Standard; die Karte bleibt zuschaltbar.
  const [satelliteOn, setSatelliteOn] = useState(true)
  const [retryKey, setRetryKey] = useState(0)
  const [mapError, setMapError] = useState<string | null>(() =>
    isWebGlSupported()
      ? null
      : de
        ? 'WebGL ist in diesem Browser nicht verfügbar.'
        : 'WebGL is unavailable in this browser.'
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
      map.on('dragstart', () => {
        userMovedRef.current = true
      })
      map.on('zoomstart', (e) => {
        if ((e as { originalEvent?: unknown }).originalEvent) userMovedRef.current = true
      })
      map.on('error', () => {
        // Karte bleibt fehlertolerant; bei komplettem Stil-Ausfall Hinweis anzeigen
      })
      const canvas = map.getCanvas()
      const onContextLost = (e: Event) => {
        e.preventDefault()
        setMapError(
          de
            ? 'Karten-Grafik unterbrochen (WebGL-Kontext verloren).'
            : 'Map graphics interrupted (WebGL context lost).',
        )
      }
      const onContextRestored = () => {
        setMapError(null)
      }
      canvas.addEventListener('webglcontextlost', onContextLost, false)
      canvas.addEventListener('webglcontextrestored', onContextRestored, false)
      mapRef.current = map
      return () => {
        canvas.removeEventListener('webglcontextlost', onContextLost, false)
        canvas.removeEventListener('webglcontextrestored', onContextRestored, false)
        markersRef.current.forEach((m) => m.remove())
        markersRef.current = []
        map?.remove()
        mapRef.current = null
      }
    } catch (err) {
      setMapError(err instanceof Error ? err.message : 'Karteninitialisierung fehlgeschlagen')
    }

    return () => {
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      map?.remove()
      mapRef.current = null
    }
  }, [mapError, retryKey, de])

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
            map.addLayer({
              id: 'eox-2024-layer',
              type: 'raster',
              source: 'eox-2024',
              paint: { 'raster-opacity': 0.92 },
            })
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

  // Alle Tauchplätze als Punkte; bei kleiner Zoomstufe gebündelt (Cluster), ab Zoom 11 mit Namen.
  const sitesRef = useRef(sites)
  sitesRef.current = sites
  const onSelectRef = useRef(onSelectSite)
  onSelectRef.current = onSelectSite
  const [styleReady, setStyleReady] = useState(false)

  useEffect(() => {
    const map = mapRef.current
    if (!map || mapError) return
    const setup = () => {
      try {
        if (map.getSource('mv-sites')) {
          setStyleReady(true)
          return
        }
        map.addSource('mv-sites', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
          cluster: true,
          clusterRadius: 44,
          clusterMaxZoom: 10,
        })
        map.addLayer({
          id: 'mv-clusters',
          type: 'circle',
          source: 'mv-sites',
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#0f172a',
            'circle-opacity': 0.88,
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.5,
            'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 30, 22, 80, 27],
          },
        })
        map.addLayer({
          id: 'mv-cluster-count',
          type: 'symbol',
          source: 'mv-sites',
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-size': 12,
            'text-font': ['Noto Sans Bold'],
            'text-allow-overlap': true,
          },
          paint: { 'text-color': '#ffffff' },
        })
        map.addLayer({
          id: 'mv-points',
          type: 'circle',
          source: 'mv-sites',
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-color': ['case', ['==', ['get', 'siteId'], selectedSiteId ?? ''], '#f59e0b', '#0f172a'],
            'circle-radius': 6,
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.5,
          },
        })
        map.addLayer({
          id: 'mv-point-labels',
          type: 'symbol',
          source: 'mv-sites',
          filter: ['!', ['has', 'point_count']],
          minzoom: 10.5,
          layout: {
            'text-field': ['get', 'name'],
            'text-size': 11,
            'text-font': ['Noto Sans Regular'],
            'text-offset': [0, 0.9],
            'text-anchor': 'top',
            'text-optional': true,
          },
          paint: { 'text-color': '#0f172a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 },
        })
        map.on('click', 'mv-clusters', (e) => {
          const f = e.features?.[0]
          const clusterId = f?.properties?.cluster_id
          const src = map.getSource('mv-sites') as maplibregl.GeoJSONSource | undefined
          if (!f || clusterId === undefined || !src) return
          src
            .getClusterExpansionZoom(clusterId)
            .then((zoom) => {
              map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.5 })
            })
            .catch(() => {})
        })
        map.on('click', 'mv-points', (e) => {
          const id = e.features?.[0]?.properties?.siteId
          const site = sitesRef.current.find((x) => x.siteId === id)
          if (site) onSelectRef.current(site)
        })
        for (const layer of ['mv-clusters', 'mv-points']) {
          map.on('mouseenter', layer, () => {
            map.getCanvas().style.cursor = 'pointer'
          })
          map.on('mouseleave', layer, () => {
            map.getCanvas().style.cursor = ''
          })
        }
        setStyleReady(true)
      } catch {
        /* Karte bleibt fehlertolerant */
      }
    }
    if (map.isStyleLoaded()) setup()
    else map.once('load', setup)
  }, [mapError])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady) return
    const src = map.getSource('mv-sites') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    const bounds = new maplibregl.LngLatBounds()
    const features: GeoJSON.Feature[] = []
    for (const site of sites) {
      const pos = primaryPosition(site)
      if (!pos) continue
      bounds.extend([pos.lon, pos.lat])
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [pos.lon, pos.lat] },
        properties: { siteId: site.siteId, name: site.name },
      })
    }
    src.setData({ type: 'FeatureCollection', features })
    // v51: Ein leerer LngLatBounds (Katalog noch nicht geladen oder Filter ohne Treffer) wirft bei toString().
    // Traf ein GPS-Fix vor dem Katalog ein, stürzte die Karte dadurch ab und die App blieb leer.
    const boundsKey = bounds.isEmpty() ? '' : bounds.toString()
    const gps = userPosRef.current
    const focusSite = focusSiteId ? sites.find((x) => x.siteId === focusSiteId) : undefined
    const focusPos = focusSite ? primaryPosition(focusSite) : null
    if (focusPos) {
      gpsCenteredRef.current = true
      previousBounds.current = boundsKey
      map.jumpTo({ center: [focusPos.lon, focusPos.lat], zoom: 13 })
    } else if (gps && !gpsCenteredRef.current) {
      // Auf die GPS-Position ausgerichtet; der bisherige Gesamtausschnitt entfällt dann.
      gpsCenteredRef.current = true
      previousBounds.current = boundsKey
      map.jumpTo({ center: [gps.lon, gps.lat], zoom: Math.max(map.getZoom(), 10.5) })
    } else if (!gpsCenteredRef.current && !bounds.isEmpty() && previousBounds.current !== bounds.toString()) {
      previousBounds.current = boundsKey
      map.fitBounds(bounds, { duration: 0, maxZoom: 10, padding: { left: 40, right: 40, top: 70, bottom: 50 } })
    }
  }, [sites, styleReady, focusSiteId])

  // GPS-Fix trifft erst nach dem Laden ein: dann einmalig auf die Position zentrieren,
  // ausser der Nutzer hat die Karte bereits selbst verschoben. Ohne Fix bleibt der bisherige Ausschnitt, ohne Fehlermeldung.
  const gpsLat = userPos?.lat ?? null
  const gpsLon = userPos?.lon ?? null
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady || gpsLat === null || gpsLon === null || gpsCenteredRef.current || focusSiteId) return
    gpsCenteredRef.current = true
    if (userMovedRef.current) return
    map.jumpTo({ center: [gpsLon, gpsLat], zoom: Math.max(map.getZoom(), 10.5) })
  }, [gpsLat, gpsLon, styleReady, focusSiteId])

  // Eigene Position als Punkt anzeigen, sobald ein Fix vorliegt.
  const gpsMarkerRef = useRef<maplibregl.Marker | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!map || mapError) return
    if (gpsLat === null || gpsLon === null) {
      gpsMarkerRef.current?.remove()
      gpsMarkerRef.current = null
      return
    }
    if (!gpsMarkerRef.current) {
      const el = document.createElement('div')
      el.setAttribute('data-testid', 'mv-map-gps')
      el.style.cssText =
        'width:14px;height:14px;border-radius:9999px;background:#2563eb;border:2.5px solid #fff;box-shadow:0 0 0 2px rgba(37,99,235,.35)'
      gpsMarkerRef.current = new maplibregl.Marker({ element: el })
    }
    gpsMarkerRef.current.setLngLat([gpsLon, gpsLat]).addTo(map)
  }, [gpsLat, gpsLon, styleReady, mapError])
  useEffect(
    () => () => {
      gpsMarkerRef.current?.remove()
      gpsMarkerRef.current = null
    },
    []
  )

  // Barrierefreie, unsichtbare Schaltflächen je Platz (Tastatur, Screenreader, Tests)
  const located = sites.filter((s) => primaryPosition(s))

  if (mapError) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 text-sm text-ink">
        <p className="font-semibold">
          {de ? 'Karte nicht verfügbar (Fallback aktiv)' : 'Map unavailable (fallback active)'}
        </p>
        <p className="mt-1 text-xs text-muted">{mapError}</p>
        <p className="mt-2 text-xs text-muted">
          {de
            ? 'Liste, Details, Bedingungen und Quellen bleiben vollständig nutzbar.'
            : 'List, details, conditions and sources remain fully functional.'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onFallbackToList}
            className="rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white"
          >
            {de ? 'Zur Tauchplatz-Liste' : 'Open dive site list'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMapError(isWebGlSupported() ? null : de ? 'WebGL ist in diesem Browser nicht verfügbar.' : 'WebGL is unavailable in this browser.')
              setRetryKey((k) => k + 1)
            }}
            className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-ink"
          >
            {de ? 'Karte neu laden' : 'Reload map'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mv-overview-map relative flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div ref={containerRef} className="mv-overview-map-canvas w-full" />

      {/* Ebenen-Umschalter oben links */}
      <div className="absolute left-2.5 right-12 top-2.5 z-10 flex flex-wrap items-center gap-1.5">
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

      {!loading && !sites.some((s) => primaryPosition(s)) && (
        <div className="absolute inset-x-3 top-24 z-10 rounded-xl bg-surface p-3 text-sm">
          <p>{de ? 'Für diese Auswahl ist keine Kartenposition verfügbar.' : 'No map position for this selection.'}</p>
          <button type="button" onClick={onFallbackToList} className="mt-2 underline">
            {de ? 'Zur Tauchplatz-Liste' : 'Open dive site list'}
          </button>
        </div>
      )}
      <div className="sr-only" data-testid="mv-map-sites">
        {located.map((site) => (
          <button
            key={site.siteId}
            type="button"
            aria-label={site.name}
            onClick={() => onSelectSite(site)}
          >
            {site.name}
          </button>
        ))}
      </div>
      <div className="relative z-10 w-full shrink-0">
        <div className="mv-overview-map-count pointer-events-none absolute left-2.5 z-10 rounded-lg bg-surface/90 px-2 py-0.5 text-[10px] font-semibold text-ink" data-testid="mv-map-count">
          {located.length} {de ? 'Tauchplätze' : 'dive sites'}
        </div>

        {/* Vorgeschriebene sichtbare Kartenattribution (Quellen 09 & 10) */}
        <div className="mv-overview-map-attribution relative z-10 shrink-0 bg-surface/92 px-2 py-1 text-[9px] leading-[1.2] text-muted">
          {satelliteOn ? (
            <div>
              <span>
                <strong className="text-ink">{de ? 'Mosaik' : 'Mosaic'} 2024</strong>{' '}
                <a href="https://cloudless.eox.at" target="_blank" rel="noreferrer" className="underline">
                  EOxCloudless
                </a>{' '}
                by{' '}
                <a href="https://eox.at" target="_blank" rel="noreferrer" className="underline">
                  EOX IT Services GmbH
                </a>{' '}
                (Contains modified Copernicus Sentinel data 2024 ·{' '}
                <a
                  href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  CC&nbsp;BY-NC-SA&nbsp;4.0
                </a>
                ).{' '}
                {de
                  ? 'Keine Aussage über heutige Sichtweite, Wassertiefe oder Befahrbarkeit.'
                  : 'No indication of current visibility, depth or navigability.'}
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
    </div>
  )
}
