import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import {
  Anchor,
  Crosshair,
  Download,
  Layers,
  MapPin,
  Navigation,
  Pause,
  Play,
  Radio,
  Route as RouteIcon,
  Ruler,
  Search,
  Ship,
  Upload,
  Wind,
  X,
} from 'lucide-react'
import { useAnchorWatch } from '../hooks/useAnchorWatch'
import type { GeoFix, GeoStatus } from '../hooks/useGeoPosition'
import { useTripRecorder } from '../hooks/useTripRecorder'
import { useWakeLock } from '../hooks/useWakeLock'
import {
  fetchAisSnapshot,
  isStaleVessel,
  parseAisRecord,
  pruneVessels,
  type AisStatus,
  type AisVessel,
} from '../lib/ais'
import { MAX_RADIUS_M, MIN_RADIUS_M } from '../lib/anchor'
import { getEnv } from '../lib/env'
import {
  bearingDeg,
  cardinal16,
  crossTrackErrorNm,
  distNm,
  formatDistance,
  formatLatLon,
  formatSpeed,
  haversineM,
  parseCoords,
  reciprocalDeg,
  relativeWind,
  type CoordFmt,
  type LatLon,
  type Revier,
} from '../lib/geo'
import {
  exportRouteGpx,
  exportRouteJson,
  exportTrackGpx,
  parseRouteImport,
  triggerDownload,
  type Waypoint,
} from '../lib/gpx'
import { I18N, type Lang } from '../lib/i18n'
import {
  fetchLakeConditions,
  fetchRainViewerFrames,
  fetchRouteWeather,
  geocodeSearch,
  type GeocodeResult,
  type RadarFrame,
  type RouteWindPoint,
  type SeaWeatherModel,
} from '../lib/liveData'
import { CATEGORIES, CURATED_POIS, type CategoryKey, type Poi } from '../lib/mapData'
import { routeOnWater, shoreZoneRing } from '../lib/route'
import { LAKE_RULES, ZONES } from '../lib/zones'
import type { LogbookPrefill } from './LogbuchScreen'

const SEAMAP_STYLE = 'https://tiles.openwaters.io/seamap/style.json'
const ROUTE_STORAGE_KEY = 'marine:route-v1'

type ToolPanel = null | 'layers' | 'nav' | 'measure' | 'route' | 'ais' | 'anchor' | 'search'

interface ChartScreenProps {
  revier: Revier
  lang: Lang
  coordFmt: CoordFmt
  seaModel: SeaWeatherModel
  gpsEnabled: boolean
  onToggleGps: () => void
  fix: GeoFix | null
  geoStatus: GeoStatus
  onKeepAliveChange: (keep: boolean) => void
  onChartCenterChange: (center: LatLon) => void
  onCopyToLogbook: (prefill: LogbookPrefill) => void
}

function circlePolygon(lat: number, lon: number, radiusM: number, steps = 48): [number, number][] {
  const coords: [number, number][] = []
  const dLat = radiusM / 111320
  const dLon = radiusM / (111320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    coords.push([lon + Math.cos(a) * dLon, lat + Math.sin(a) * dLat])
  }
  return coords
}

function loadSavedWaypoints(): Waypoint[] {
  try {
    const raw = localStorage.getItem(ROUTE_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Waypoint[]) : []
  } catch {
    return []
  }
}

export function ChartScreen({
  revier,
  lang,
  coordFmt,
  seaModel,
  gpsEnabled,
  onToggleGps,
  fix,
  geoStatus,
  onKeepAliveChange,
  onChartCenterChange,
  onCopyToLogbook,
}: ChartScreenProps) {
  const t = I18N[lang]
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [center, setCenter] = useState<LatLon>(
    revier === 'lago' ? { lat: 46.08, lon: 8.71 } : { lat: 43.3867, lon: 16.2083 }
  )
  const [follow, setFollow] = useState(false)
  const [manualFix, setManualFix] = useState<LatLon | null>(null)
  const [panel, setPanel] = useState<ToolPanel>(null)
  const [utcNow, setUtcNow] = useState(() => new Date())

  // Layers
  const [layers, setLayers] = useState({
    depths: true,
    seamarks: true,
    wind: false,
    radar: false,
    clouds: false,
    pois: true,
    zones: true,
  })
  const [poiFilter, setPoiFilter] = useState<CategoryKey | 'all'>('all')

  // Selection popups
  const [selectedPoi, setSelectedPoi] = useState<Poi | null>(null)
  const [selectedVessel, setSelectedVessel] = useState<AisVessel | null>(null)
  const [selectedSeamark, setSelectedSeamark] = useState<Record<string, string> | null>(null)

  // Measure tool
  const [measurePts, setMeasurePts] = useState<LatLon[]>([])
  const [useWaterRoute, setUseWaterRoute] = useState(true)

  // Route & Navigation
  const [waypoints, setWaypoints] = useState<Waypoint[]>(loadSavedWaypoints)
  const [plannedKn, setPlannedKn] = useState(12)
  const [navActive, setNavActive] = useState(false)
  const [navIndex, setNavIndex] = useState(0)
  const [routeWind, setRouteWind] = useState<RouteWindPoint[]>([])
  const [routeWindLoading, setRouteWindLoading] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // RainViewer Radar
  const [radarHost, setRadarHost] = useState('')
  const [radarFrames, setRadarFrames] = useState<RadarFrame[]>([])
  const [radarIdx, setRadarIdx] = useState(0)
  const [radarPlaying, setRadarPlaying] = useState(false)

  // Live-AIS
  const [aisOn, setAisOn] = useState(false)
  const [aisStatus, setAisStatus] = useState<AisStatus>('off')
  const [vessels, setVessels] = useState<AisVessel[]>([])
  const vesselsMapRef = useRef<Map<string, AisVessel>>(new Map())
  const wsRef = useRef<WebSocket | null>(null)

  // Place search
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([])
  const [searchErr, setSearchErr] = useState<string | null>(null)

  // Anchor watch & Trip recorder
  const anchor = useAnchorWatch(fix)
  const trip = useTripRecorder(fix)
  useWakeLock(anchor.watching || trip.recording)

  useEffect(() => {
    onKeepAliveChange(anchor.watching || trip.recording)
  }, [anchor.watching, trip.recording, onKeepAliveChange])

  useEffect(() => {
    const id = window.setInterval(() => setUtcNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(waypoints))
    } catch {}
  }, [waypoints])

  const ownPos: LatLon | null = fix ? { lat: fix.lat, lon: fix.lon } : manualFix

  // Fly to revier when switched
  const prevRevierRef = useRef<Revier>(revier)
  useEffect(() => {
    if (prevRevierRef.current === revier) return
    prevRevierRef.current = revier
    const map = mapRef.current
    if (!map) return
    if (revier === 'lago') {
      map.flyTo({ center: [8.71, 46.06], zoom: 10.6, duration: 900 })
    } else {
      map.flyTo({ center: [16.2083, 43.3867], zoom: 10.5, duration: 900 })
    }
  }, [revier])

  // Initialize MapLibre
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: SEAMAP_STYLE,
      center: revier === 'lago' ? [8.71, 46.06] : [16.2083, 43.3867],
      zoom: 10.8,
      attributionControl: false,
    })
    map.addControl(new maplibregl.ScaleControl({ unit: revier === 'lago' ? 'metric' : 'nautical' }), 'bottom-left')

    map.on('load', () => {
      const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
      for (const src of ['own', 'track', 'measure', 'route', 'anchor-ring', 'anchor-trail', 'pois', 'zones', 'ais', 'wind-vec']) {
        map.addSource(src, { type: 'geojson', data: emptyFc })
      }

      // Zones (Bolle di Magadino + 150m shore zone)
      map.addLayer({
        id: 'zones-fill',
        type: 'fill',
        source: 'zones',
        filter: ['==', ['get', 'kind'], 'nogo'],
        paint: { 'fill-color': '#dc2626', 'fill-opacity': 0.25 },
      })
      map.addLayer({
        id: 'zones-line',
        type: 'line',
        source: 'zones',
        paint: {
          'line-color': ['match', ['get', 'kind'], 'nogo', '#dc2626', '#f59e0b'],
          'line-width': 2,
          'line-dasharray': [3, 2],
        },
      })

      // Track
      map.addLayer({
        id: 'track-line',
        type: 'line',
        source: 'track',
        paint: { 'line-color': '#ec4899', 'line-width': 3 },
      })

      // Measure
      map.addLayer({
        id: 'measure-line',
        type: 'line',
        source: 'measure',
        paint: { 'line-color': '#f59e0b', 'line-width': 3, 'line-dasharray': [2, 2] },
      })
      map.addLayer({
        id: 'measure-pts',
        type: 'circle',
        source: 'measure',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 5, 'circle-color': '#f59e0b', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' },
      })

      // Route
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        paint: { 'line-color': '#38bdf8', 'line-width': 3.5 },
      })
      map.addLayer({
        id: 'route-pts',
        type: 'circle',
        source: 'route',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 6,
          'circle-color': ['case', ['==', ['get', 'active'], true], '#f2b705', '#0284c7'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff',
        },
      })

      // Anchor watch
      map.addLayer({
        id: 'anchor-fill',
        type: 'fill',
        source: 'anchor-ring',
        paint: {
          'fill-color': ['match', ['get', 'status'], 'breach', '#ef4444', 'warn', '#f59e0b', '#14b8a6'],
          'fill-opacity': 0.18,
        },
      })
      map.addLayer({
        id: 'anchor-outline',
        type: 'line',
        source: 'anchor-ring',
        paint: {
          'line-color': ['match', ['get', 'status'], 'breach', '#ef4444', 'warn', '#f59e0b', '#14b8a6'],
          'line-width': 2.5,
        },
      })
      map.addLayer({
        id: 'anchor-trail-line',
        type: 'line',
        source: 'anchor-trail',
        paint: { 'line-color': '#fb7185', 'line-width': 2, 'line-dasharray': [2, 2] },
      })

      // Wind vectors
      map.addLayer({
        id: 'wind-labels',
        type: 'symbol',
        source: 'wind-vec',
        layout: {
          'text-field': ['get', 'label'],
          'text-size': 12,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#0ea5e9', 'text-halo-color': '#081521', 'text-halo-width': 1.5 },
      })

      // POIs
      map.addLayer({
        id: 'pois-circle',
        type: 'circle',
        source: 'pois',
        paint: {
          'circle-radius': 7,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      })

      // AIS vessels
      map.addLayer({
        id: 'ais-pts',
        type: 'circle',
        source: 'ais',
        paint: {
          'circle-radius': 6,
          'circle-color': ['case', ['==', ['get', 'stale'], true], '#94a3b8', '#f2b705'],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#0b1f30',
        },
      })

      // Own position
      map.addLayer({
        id: 'own-pt',
        type: 'circle',
        source: 'own',
        paint: {
          'circle-radius': 8,
          'circle-color': '#e11d48',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
        },
      })

      setMapReady(true)
    })

    map.on('moveend', () => {
      const c = map.getCenter()
      const next = { lat: c.lat, lon: c.lng }
      setCenter(next)
      onChartCenterChange(next)
    })

    map.on('dragstart', () => setFollow(false))

    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [])

  // Click handler for Measure, Route, POIs, AIS, Seamarks
  const panelRef = useRef<ToolPanel>(panel)
  panelRef.current = panel

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    const onClick = (e: maplibregl.MapMouseEvent) => {
      const pt: LatLon = { lat: e.lngLat.lat, lon: e.lngLat.lng }
      if (panelRef.current === 'measure') {
        setMeasurePts((prev) => [...prev, pt])
        return
      }
      if (panelRef.current === 'route') {
        setWaypoints((prev) => [
          ...prev,
          { id: `wp-${Date.now()}-${prev.length}`, name: `WP ${prev.length + 1}`, lat: pt.lat, lon: pt.lon },
        ])
        return
      }

      // Check AIS vessels
      const aisHit = map.queryRenderedFeatures(e.point, { layers: ['ais-pts'] })
      if (aisHit.length) {
        const mmsi = String(aisHit[0].properties?.mmsi ?? '')
        const v = vesselsMapRef.current.get(mmsi)
        if (v) {
          setSelectedVessel(v)
          setSelectedPoi(null)
          setSelectedSeamark(null)
          return
        }
      }

      // Check curated POIs
      const poiHit = map.queryRenderedFeatures(e.point, { layers: ['pois-circle'] })
      if (poiHit.length) {
        const id = String(poiHit[0].properties?.id ?? '')
        const poi = CURATED_POIS.find((p) => p.id === id)
        if (poi) {
          setSelectedPoi(poi)
          setSelectedVessel(null)
          setSelectedSeamark(null)
          return
        }
      }

      // Inspect vector seamark features
      const feats = map.queryRenderedFeatures(e.point)
      const mark = feats.find((f) => {
        const props = f.properties ?? {}
        return Object.keys(props).some((k) =>
          /seamark|light|buoy|beacon|depth|sounding|harbour|name/i.test(k)
        )
      })
      if (mark?.properties) {
        const clean: Record<string, string> = {}
        for (const [k, v] of Object.entries(mark.properties)) {
          if (v != null && String(v).trim() !== '' && /seamark|light|colour|color|shape|topmark|range|height|sector|char|name|depth/i.test(k)) {
            clean[k] = String(v)
          }
        }
        if (Object.keys(clean).length > 0) {
          setSelectedSeamark(clean)
          setSelectedPoi(null)
          setSelectedVessel(null)
        }
      }
    }

    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
    }
  }, [mapReady])

  // Follow GPS
  useEffect(() => {
    if (follow && fix && mapRef.current) {
      mapRef.current.easeTo({ center: [fix.lon, fix.lat], duration: 400 })
    }
  }, [follow, fix])

  // Sync Own Position
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('own') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    src.setData({
      type: 'FeatureCollection',
      features: ownPos
        ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [ownPos.lon, ownPos.lat] }, properties: {} }]
        : [],
    })
  }, [mapReady, ownPos])

  // Sync Track
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('track') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    src.setData({
      type: 'FeatureCollection',
      features:
        trip.points.length >= 2
          ? [
              {
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: trip.points.map((p) => [p.lon, p.lat]) },
                properties: {},
              },
            ]
          : [],
    })
  }, [mapReady, trip.points])

  // Sync Measure (with Lago water-following routing when 2 points in Lago)
  const measureSummary = useMemo(() => {
    if (measurePts.length < 2) return null
    let coords: [number, number][] = []
    let totalM = 0
    if (revier === 'lago' && useWaterRoute && measurePts.length === 2) {
      const routed = routeOnWater([measurePts[0].lat, measurePts[0].lon], [measurePts[1].lat, measurePts[1].lon])
      coords = routed.path.map(([lat, lon]: [number, number]) => [lon, lat])
      totalM = routed.distanceM
    } else {
      coords = measurePts.map((p) => [p.lon, p.lat])
      for (let i = 1; i < measurePts.length; i++) {
        totalM += haversineM(measurePts[i - 1].lat, measurePts[i - 1].lon, measurePts[i].lat, measurePts[i].lon)
      }
    }
    const lastA = measurePts[measurePts.length - 2]
    const lastB = measurePts[measurePts.length - 1]
    const crs = bearingDeg(lastA.lat, lastA.lon, lastB.lat, lastB.lon)
    return { coords, totalM, courseDeg: crs, revDeg: reciprocalDeg(crs) }
  }, [measurePts, revier, useWaterRoute])

  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('measure') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    const features: GeoJSON.Feature[] = measurePts.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      properties: {},
    }))
    if (measureSummary && measureSummary.coords.length >= 2) {
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: measureSummary.coords },
        properties: {},
      })
    }
    src.setData({ type: 'FeatureCollection', features })
  }, [mapReady, measurePts, measureSummary])

  // Sync Route
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('route') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    const features: GeoJSON.Feature[] = waypoints.map((w, idx) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
      properties: { active: navActive && idx === navIndex, name: w.name },
    }))
    if (waypoints.length >= 2) {
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: waypoints.map((w) => [w.lon, w.lat]) },
        properties: {},
      })
    }
    src.setData({ type: 'FeatureCollection', features })
  }, [mapReady, waypoints, navActive, navIndex])

  // Sync Anchor Watch
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const ringSrc = mapRef.current.getSource('anchor-ring') as maplibregl.GeoJSONSource | undefined
    const trailSrc = mapRef.current.getSource('anchor-trail') as maplibregl.GeoJSONSource | undefined
    if (ringSrc) {
      ringSrc.setData({
        type: 'FeatureCollection',
        features: anchor.anchor
          ? [
              {
                type: 'Feature',
                geometry: {
                  type: 'Polygon',
                  coordinates: [circlePolygon(anchor.anchor.lat, anchor.anchor.lon, anchor.radiusM)],
                },
                properties: { status: anchor.status },
              },
            ]
          : [],
      })
    }
    if (trailSrc) {
      trailSrc.setData({
        type: 'FeatureCollection',
        features:
          anchor.driftTrail.length >= 2
            ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: anchor.driftTrail }, properties: {} }]
            : [],
      })
    }
  }, [mapReady, anchor.anchor, anchor.radiusM, anchor.status, anchor.driftTrail])

  // Sync Lago POIs & Zones
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const poiSrc = mapRef.current.getSource('pois') as maplibregl.GeoJSONSource | undefined
    if (poiSrc) {
      const show = revier === 'lago' && layers.pois
      const catColor = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.color]))
      const list = show
        ? CURATED_POIS.filter((p) => (poiFilter === 'all' ? true : p.category === poiFilter))
        : []
      poiSrc.setData({
        type: 'FeatureCollection',
        features: list.map((p) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
          properties: { id: p.id, name: p.name, color: catColor[p.category] ?? '#1C5C8C' },
        })),
      })
    }

    const zoneSrc = mapRef.current.getSource('zones') as maplibregl.GeoJSONSource | undefined
    if (zoneSrc) {
      const show = revier === 'lago' && layers.zones
      const features: GeoJSON.Feature[] = []
      if (show) {
        for (const z of ZONES) {
          features.push({
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: [z.polygon.map(([lat, lon]) => [lon, lat])] },
            properties: { kind: 'nogo', name: z.name },
          })
        }
        const shore = shoreZoneRing(150)
        if (shore.length >= 3) {
          features.push({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: shore.map(([lat, lon]) => [lon, lat]) },
            properties: { kind: 'shore' },
          })
        }
      }
      zoneSrc.setData({ type: 'FeatureCollection', features })
    }
  }, [mapReady, revier, layers.pois, layers.zones, poiFilter])

  // Toggle base Seamap layers (depths / seamarks)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const style = map.getStyle()
    if (!style?.layers) return
    for (const l of style.layers) {
      if (/depth|bathym|sounding|contour/i.test(l.id)) {
        try {
          map.setLayoutProperty(l.id, 'visibility', layers.depths ? 'visible' : 'none')
        } catch {}
      }
      if (/seamark|buoy|beacon|light|harbour/i.test(l.id)) {
        try {
          map.setLayoutProperty(l.id, 'visibility', layers.seamarks ? 'visible' : 'none')
        } catch {}
      }
    }
  }, [mapReady, layers.depths, layers.seamarks])

  // Wind vectors overlay (Lago 6 points or map center)
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('wind-vec') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    if (!layers.wind) {
      src.setData({ type: 'FeatureCollection', features: [] })
      return
    }
    let cancelled = false
    fetchLakeConditions()
      .then((conds) => {
        if (cancelled) return
        src.setData({
          type: 'FeatureCollection',
          features: conds.map((c) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
            properties: { label: `➤ ${c.windKn}kn ${cardinal16(c.dirDeg, lang)}` },
          })),
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [mapReady, layers.wind, lang])

  // RainViewer Radar Layer
  useEffect(() => {
    if (!layers.radar) {
      setRadarPlaying(false)
      const map = mapRef.current
      if (map?.getLayer('rainviewer-layer')) map.setLayoutProperty('rainviewer-layer', 'visibility', 'none')
      return
    }
    fetchRainViewerFrames()
      .then(({ host, frames }) => {
        setRadarHost(host)
        setRadarFrames(frames)
        setRadarIdx(Math.max(0, frames.length - 1))
      })
      .catch(() => {})
  }, [layers.radar])

  useEffect(() => {
    if (!radarPlaying || !radarFrames.length) return
    const id = window.setInterval(() => setRadarIdx((i) => (i + 1) % radarFrames.length), 700)
    return () => window.clearInterval(id)
  }, [radarPlaying, radarFrames.length])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !layers.radar || !radarHost || !radarFrames[radarIdx]) return
    const frame = radarFrames[radarIdx]
    const tileUrl = `${radarHost}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`
    const existing = map.getSource('rainviewer') as maplibregl.RasterTileSource | undefined
    if (existing) {
      existing.setTiles([tileUrl])
      if (map.getLayer('rainviewer-layer')) map.setLayoutProperty('rainviewer-layer', 'visibility', 'visible')
    } else {
      map.addSource('rainviewer', { type: 'raster', tiles: [tileUrl], tileSize: 256, maxzoom: 7 })
      map.addLayer({
        id: 'rainviewer-layer',
        type: 'raster',
        source: 'rainviewer',
        paint: { 'raster-opacity': 0.58, 'raster-fade-duration': 0 },
      })
    }
  }, [mapReady, layers.radar, radarHost, radarFrames, radarIdx])

  // Live-AIS WebSocket + REST fallback
  const syncAisSource = useCallback(() => {
    const list = pruneVessels(vesselsMapRef.current)
    setVessels(list)
    const src = mapRef.current?.getSource('ais') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    src.setData({
      type: 'FeatureCollection',
      features: list.map((v) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
        properties: { mmsi: v.mmsi, name: v.name, stale: isStaleVessel(v) },
      })),
    })
  }, [])

  useEffect(() => {
    const closeWs = () => {
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
    }
    if (!aisOn || !mapReady || !mapRef.current) {
      closeWs()
      setAisStatus('off')
      vesselsMapRef.current.clear()
      syncAisSource()
      return
    }

    const map = mapRef.current
    const b = map.getBounds()
    const south = b.getSouth()
    const west = b.getWest()
    const north = b.getNorth()
    const east = b.getEast()
    if (north - south > 10 || east - west > 10) {
      closeWs()
      setAisStatus('wide')
      return
    }

    const relay = getEnv().aisRelayUrl
    setAisStatus('connecting')

    const pollOnce = async () => {
      try {
        const list = await fetchAisSnapshot({ south, west, north, east }, relay)
        for (const v of list) vesselsMapRef.current.set(v.mmsi, v)
        syncAisSource()
        setAisStatus((s) => (s === 'live' ? 'live' : 'poll'))
      } catch {
        setAisStatus((s) => (s === 'live' ? 'live' : 'error'))
      }
    }

    pollOnce()
    const pollTimer = window.setInterval(pollOnce, 20000)

    if (!relay) {
      try {
        const ws = new WebSocket('wss://ais.openwaters.io/v1/stream')
        wsRef.current = ws
        ws.onopen = () => {
          ws.send(JSON.stringify({ type: 'subscribe', bbox: [[west, south, east, north]] }))
          setAisStatus('live')
        }
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as Record<string, unknown>
            const parsed = parseAisRecord(msg)
            if (parsed) {
              vesselsMapRef.current.set(parsed.mmsi, parsed)
              syncAisSource()
            }
          } catch {}
        }
        ws.onerror = () => setAisStatus('poll')
      } catch {
        setAisStatus('poll')
      }
    }

    return () => {
      window.clearInterval(pollTimer)
      closeWs()
    }
  }, [aisOn, mapReady, center, syncAisSource])

  // Route totals & active navigation metrics
  const routeStats = useMemo(() => {
    let totalNm = 0
    for (let i = 1; i < waypoints.length; i++) {
      totalNm += distNm(waypoints[i - 1], waypoints[i])
    }
    const hours = plannedKn > 0 ? totalNm / plannedKn : 0
    const eta = new Date(Date.now() + hours * 3600 * 1000)
    return { totalNm, hours, eta }
  }, [waypoints, plannedKn])

  const navMetrics = useMemo(() => {
    if (!navActive || !ownPos || !waypoints[navIndex]) return null
    const target = waypoints[navIndex]
    const prev = navIndex > 0 ? waypoints[navIndex - 1] : ownPos
    const dNm = distNm(ownPos, target)
    const brg = bearingDeg(ownPos.lat, ownPos.lon, target.lat, target.lon)
    const xte = navIndex > 0 ? crossTrackErrorNm(ownPos, prev, target) : 0
    const spd = fix?.speedKn && fix.speedKn > 0.5 ? fix.speedKn : plannedKn
    const etaWp = new Date(Date.now() + (dNm / Math.max(0.5, spd)) * 3600 * 1000)
    return { target, dNm, brg, xte, etaWp }
  }, [navActive, ownPos, waypoints, navIndex, fix?.speedKn, plannedKn])

  const handleLoadRouteWind = async () => {
    if (waypoints.length < 2) return
    setRouteWindLoading(true)
    try {
      let cumNm = 0
      const now = Date.now()
      const pts = waypoints.map((w, i) => {
        if (i > 0) cumNm += distNm(waypoints[i - 1], w)
        const courseDeg =
          i > 0
            ? bearingDeg(waypoints[i - 1].lat, waypoints[i - 1].lon, w.lat, w.lon)
            : bearingDeg(w.lat, w.lon, waypoints[1].lat, waypoints[1].lon)
        return {
          name: w.name,
          lat: w.lat,
          lon: w.lon,
          courseDeg,
          eta: new Date(now + (cumNm / Math.max(1, plannedKn)) * 3600 * 1000),
        }
      })
      const wx = await fetchRouteWeather(pts, seaModel)
      setRouteWind(wx)
    } finally {
      setRouteWindLoading(false)
    }
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    setSearchErr(null)
    const q = searchQuery.trim()
    if (!q) return
    const coords = parseCoords(q)
    if (coords) {
      mapRef.current?.flyTo({ center: [coords.lon, coords.lat], zoom: 13 })
      setSearchResults([])
      return
    }
    try {
      const res = await geocodeSearch(q)
      setSearchResults(res)
      if (!res.length) setSearchErr('Keine Treffer gefunden.')
    } catch {
      setSearchErr('Suche fehlgeschlagen.')
    }
  }

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return
    setImportError(null)
    try {
      const text = await file.text()
      const imported = parseRouteImport(text)
      setWaypoints(imported)
      if (imported[0]) {
        mapRef.current?.flyTo({ center: [imported[0].lon, imported[0].lat], zoom: 11 })
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import fehlgeschlagen')
    }
  }

  const handleCopyTrackToLogbook = () => {
    const s = trip.summary
    const noteText = `Track: ${s.distanceKm.toFixed(1)} km (${s.distanceNm.toFixed(1)} sm), ${s.durationMin} min, Ø ${s.avgSpeedKn.toFixed(1)} kn, Max ${s.maxSpeedKn.toFixed(1)} kn`
    onCopyToLogbook({
      harborFrom: s.startHarbor || 'Ascona, Porto Patriziale',
      harborTo: s.endHarbor || '',
      notes: noteText,
    })
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Anchor Alarm Full-Screen Overlay */}
      {anchor.alarmActive && (
        <div className="anchor-alarm-overlay fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center text-white">
          <Anchor className="size-16" />
          <h2 className="mt-3 font-display text-4xl font-bold uppercase tracking-wider">ANKERALARM!</h2>
          <p className="mt-2 font-mono-num text-xl">
            Abstand {Math.round(anchor.distanceM)} m / Radius {anchor.radiusM} m
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={anchor.acknowledge}
              className="min-h-12 rounded-xl bg-white px-6 text-base font-bold text-red-700"
            >
              {t.ackAlarm}
            </button>
            <button
              type="button"
              onClick={anchor.lift}
              className="min-h-12 rounded-xl border-2 border-white px-6 text-base font-bold text-white"
            >
              {t.liftAnchor}
            </button>
          </div>
        </div>
      )}

      {/* Top-Left HUD: Coordinates, UTC, SOG/COG */}
      <div className="pointer-events-none absolute top-2 left-2 z-10 flex flex-col gap-1.5">
        <div className="pointer-events-auto rounded-xl border border-line bg-surface/92 px-3 py-1.5 backdrop-blur font-mono-num text-xs">
          <div className="font-semibold">
            {formatLatLon(ownPos?.lat ?? center.lat, ownPos?.lon ?? center.lon, coordFmt)}
          </div>
          <div className="text-[11px] text-muted">
            UTC {utcNow.toISOString().slice(11, 19)}
            {fix ? ` · ±${fix.accuracy}m` : manualFix ? ` · ${t.manualPos}` : ''}
          </div>
        </div>
        {fix && (
          <div className="pointer-events-auto inline-flex items-center gap-3 rounded-xl border border-line bg-surface/92 px-3 py-1.5 backdrop-blur font-mono-num text-xs">
            <span>
              SOG <strong>{fix.speedKn != null ? formatSpeed(fix.speedKn, revier) : '0.0'}</strong>
            </span>
            {fix.heading != null && (
              <span>
                COG <strong>{Math.round(fix.heading)}°</strong>
              </span>
            )}
          </div>
        )}
        {navMetrics && (
          <div className="pointer-events-auto rounded-xl border border-[var(--accent)] bg-surface/95 px-3 py-2 font-mono-num text-xs shadow-lg">
            <div className="font-bold text-accent">
              → {navMetrics.target.name} ({navIndex + 1}/{waypoints.length})
            </div>
            <div>
              {navMetrics.dNm.toFixed(2)} sm · {Math.round(navMetrics.brg)}° · ETA {navMetrics.etaWp.toTimeString().slice(0, 5)}
            </div>
            <div className="text-muted">
              XTE: {Math.abs(navMetrics.xte).toFixed(2)} sm{' '}
              {Math.abs(navMetrics.xte) > 0.02
                ? navMetrics.xte > 0
                  ? `(${t.port} steuern)`
                  : `(${t.starboard} steuern)`
                : '(auf Kurs)'}
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Quick Actions */}
      <div className="absolute top-2 right-2 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Hineinzoomen"
          className="grid size-10 place-items-center rounded-xl border border-line bg-surface/92 font-bold shadow"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Herauszoomen"
          className="grid size-10 place-items-center rounded-xl border border-line bg-surface/92 font-bold shadow"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => {
            if (!gpsEnabled) onToggleGps()
            setFollow((f) => !f)
            if (fix) mapRef.current?.flyTo({ center: [fix.lon, fix.lat], zoom: 13 })
          }}
          aria-label={t.follow}
          className={`grid size-10 place-items-center rounded-xl border shadow ${
            follow ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface/92'
          }`}
        >
          <Crosshair className="size-4" />
        </button>
      </div>

      {/* Chart Tool Bar (floating bottom above mobile nav) */}
      <div className="absolute bottom-20 left-2 right-2 z-10 flex justify-center lg:bottom-4">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-surface/95 p-1.5 shadow-lg backdrop-blur">
          {(
            [
              ['layers', t.layers, Layers],
              ['nav', t.gps, Navigation],
              ['measure', t.measure, Ruler],
              ['route', t.route, RouteIcon],
              ['ais', 'AIS', Ship],
              ['anchor', t.anchorWatch, Anchor],
              ['search', 'Ort', Search],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = panel === id || (id === 'ais' && aisOn) || (id === 'anchor' && anchor.watching)
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPanel((p) => (p === id ? null : id))}
                className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
                  active ? 'bg-accent' : 'hover:bg-surface-2'
                }`}
              >
                <Icon className="size-4" />
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Active Tool Sheet */}
      {panel && (
        <div className="absolute bottom-36 left-2 right-2 z-20 mx-auto max-h-[52vh] max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4 shadow-2xl lg:bottom-20 lg:left-4 lg:right-auto lg:w-[390px]">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-lg font-bold">
              {panel === 'layers' && t.layers}
              {panel === 'nav' && `${t.gps} & Track`}
              {panel === 'measure' && t.measure}
              {panel === 'route' && t.route}
              {panel === 'ais' && t.ais}
              {panel === 'anchor' && t.anchorWatch}
              {panel === 'search' && t.searchPlace}
            </h3>
            <button type="button" onClick={() => setPanel(null)} aria-label={t.close} className="p-1 text-muted">
              <X className="size-4" />
            </button>
          </div>

          {panel === 'layers' && (
            <div className="space-y-2 text-sm">
              {(
                [
                  ['depths', t.depths],
                  ['seamarks', t.seamarks],
                  ['wind', t.windLayer],
                  ['radar', t.radarLayer],
                  ['clouds', t.cloudsLayer],
                  ...(revier === 'lago'
                    ? [
                        ['pois', t.poisLayer],
                        ['zones', t.zonesLayer],
                      ]
                    : []),
                ] as [keyof typeof layers, string][]
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
                    className="size-4 accent-[var(--accent)]"
                  />
                </label>
              ))}

              {layers.radar && radarFrames.length > 0 && (
                <div className="rounded-xl border border-line bg-surface-2 p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => setRadarPlaying((p) => !p)}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold"
                    >
                      {radarPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                      Radar
                    </button>
                    <span className="font-mono-num text-muted">
                      {new Date(radarFrames[radarIdx].time * 1000).toTimeString().slice(0, 5)}
                      {radarFrames[radarIdx].isNowcast ? ' (Nowcast)' : ''}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={radarFrames.length - 1}
                    value={radarIdx}
                    onChange={(e) => setRadarIdx(Number(e.target.value))}
                    className="mt-2 w-full accent-[var(--accent)]"
                  />
                </div>
              )}

              {revier === 'lago' && layers.pois && (
                <div className="pt-1">
                  <div className="mb-1.5 text-xs font-semibold text-muted">POI-Kategorie</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPoiFilter('all')}
                      className={`rounded-lg px-2 py-1 text-xs ${poiFilter === 'all' ? 'bg-accent font-semibold' : 'bg-surface-2'}`}
                    >
                      Alle ({CURATED_POIS.length})
                    </button>
                    {CATEGORIES.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => setPoiFilter(c.key)}
                        className={`rounded-lg px-2 py-1 text-xs ${poiFilter === c.key ? 'bg-accent font-semibold' : 'bg-surface-2'}`}
                      >
                        {c.emoji} {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {revier === 'lago' && layers.zones && (
                <div className="rounded-xl border border-line bg-surface-2 p-2.5 text-xs text-muted space-y-1">
                  {LAKE_RULES.map((r) => (
                    <div key={r}>• {r}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {panel === 'nav' && (
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onToggleGps}
                  className={`min-h-10 rounded-xl px-3.5 font-semibold ${gpsEnabled ? 'bg-accent' : 'border border-line bg-surface-2'}`}
                >
                  {gpsEnabled ? 'GPS aktiv' : 'GPS starten'}
                </button>
                <button
                  type="button"
                  onClick={() => setManualFix(center)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3"
                >
                  <MapPin className="size-4" /> {t.setHere}
                </button>
                {manualFix && (
                  <button
                    type="button"
                    onClick={() => setManualFix(null)}
                    className="min-h-10 rounded-xl border border-line px-3 text-xs text-muted"
                  >
                    Manuell löschen
                  </button>
                )}
              </div>
              <div className="text-xs text-muted">GPS-Status: {geoStatus}</div>

              <div className="rounded-xl border border-line bg-surface-2 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Track-Aufzeichnung</span>
                  <span className="font-mono-num text-xs text-muted">{trip.points.length} Punkte</span>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono-num text-xs">
                  <div>
                    <div className="text-muted">Strecke</div>
                    <div className="font-bold">{formatDistance(trip.summary.distanceM, revier)}</div>
                  </div>
                  <div>
                    <div className="text-muted">Dauer</div>
                    <div className="font-bold">{trip.summary.durationMin} min</div>
                  </div>
                  <div>
                    <div className="text-muted">Ø / Max</div>
                    <div className="font-bold">
                      {trip.summary.avgSpeedKn.toFixed(1)}/{trip.summary.maxSpeedKn.toFixed(1)} kn
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={trip.recording ? trip.stop : trip.start}
                    className={`min-h-9 rounded-xl px-3 text-xs font-semibold ${
                      trip.recording ? 'bg-red-600 text-white' : 'bg-accent'
                    }`}
                  >
                    {trip.recording ? t.stopTrack : t.recordTrack}
                  </button>
                  {trip.points.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => triggerDownload('marine-track.gpx', exportTrackGpx(trip.points), 'application/gpx+xml')}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 text-xs"
                      >
                        <Download className="size-3.5" /> GPX
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyTrackToLogbook}
                        className="min-h-9 rounded-xl border border-[var(--teal)] px-2.5 text-xs font-semibold text-teal"
                      >
                        {t.saveToLogbook}
                      </button>
                      <button
                        type="button"
                        onClick={trip.clear}
                        className="min-h-9 rounded-xl border border-line px-2.5 text-xs text-muted"
                      >
                        {t.clear}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {panel === 'measure' && (
            <div className="space-y-3 text-sm">
              <p className="text-xs text-muted">Tippe zwei oder mehr Punkte auf die Karte.</p>
              <div className="flex flex-wrap gap-2">
                {ownPos && (
                  <button
                    type="button"
                    onClick={() => setMeasurePts([ownPos])}
                    className="min-h-9 rounded-xl border border-line bg-surface-2 px-3 text-xs font-medium"
                  >
                    {t.measureFromOwn}
                  </button>
                )}
                {revier === 'lago' && (
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={useWaterRoute}
                      onChange={(e) => setUseWaterRoute(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    {t.waterRouting}
                  </label>
                )}
              </div>
              {measureSummary && (
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-2 p-3 font-mono-num text-xs">
                  <div>
                    <div className="text-muted">Distanz</div>
                    <div className="font-bold">{formatDistance(measureSummary.totalM, revier)}</div>
                  </div>
                  <div>
                    <div className="text-muted">Kurs rw</div>
                    <div className="font-bold">{Math.round(measureSummary.courseDeg)}°</div>
                  </div>
                  <div>
                    <div className="text-muted">Gegenkurs</div>
                    <div className="font-bold">{Math.round(measureSummary.revDeg)}°</div>
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMeasurePts((p) => p.slice(0, -1))}
                  disabled={!measurePts.length}
                  className="min-h-9 rounded-xl border border-line px-3 text-xs disabled:opacity-40"
                >
                  {t.undo}
                </button>
                <button
                  type="button"
                  onClick={() => setMeasurePts([])}
                  disabled={!measurePts.length}
                  className="min-h-9 rounded-xl border border-line px-3 text-xs disabled:opacity-40"
                >
                  {t.clear}
                </button>
              </div>
            </div>
          )}

          {panel === 'route' && (
            <div className="space-y-3 text-sm">
              <p className="text-xs text-muted">Tippe auf die Karte, um Wegpunkte zu setzen.</p>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 p-2.5 font-mono-num text-xs">
                <div>
                  <div>Gesamt: <strong>{routeStats.totalNm.toFixed(2)} sm</strong></div>
                  <div className="text-muted">
                    Dauer {routeStats.hours.toFixed(1)} h · ETA {routeStats.eta.toTimeString().slice(0, 5)}
                  </div>
                </div>
                <label className="flex items-center gap-1.5">
                  <span className="text-muted">kn</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={plannedKn}
                    onChange={(e) => setPlannedKn(Math.max(1, Number(e.target.value)))}
                    className="w-14 rounded-lg border border-line bg-surface px-2 py-1 text-right"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!waypoints.length}
                  onClick={() => {
                    setNavActive((a) => !a)
                    setNavIndex(0)
                  }}
                  className={`min-h-9 rounded-xl px-3 text-xs font-semibold disabled:opacity-40 ${
                    navActive ? 'bg-red-600 text-white' : 'bg-accent'
                  }`}
                >
                  {navActive ? t.routeNavStop : t.routeNavStart}
                </button>
                {navActive && waypoints.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setNavIndex((i) => Math.max(0, i - 1))}
                      className="min-h-9 rounded-xl border border-line px-2.5 text-xs"
                    >
                      ◀ WP
                    </button>
                    <button
                      type="button"
                      onClick={() => setNavIndex((i) => Math.min(waypoints.length - 1, i + 1))}
                      className="min-h-9 rounded-xl border border-line px-2.5 text-xs"
                    >
                      WP ▶
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={waypoints.length < 2}
                  onClick={handleLoadRouteWind}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-2 px-2.5 text-xs disabled:opacity-40"
                >
                  <Wind className="size-3.5" /> {routeWindLoading ? '…' : t.routeWind}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                <button
                  type="button"
                  disabled={!waypoints.length}
                  onClick={() => setWaypoints((w) => w.slice(0, -1))}
                  className="rounded-lg border border-line px-2.5 py-1.5 disabled:opacity-40"
                >
                  {t.undo}
                </button>
                <button
                  type="button"
                  disabled={waypoints.length < 2}
                  onClick={() => setWaypoints((w) => [...w].reverse())}
                  className="rounded-lg border border-line px-2.5 py-1.5 disabled:opacity-40"
                >
                  {t.reverseRoute}
                </button>
                <button
                  type="button"
                  disabled={!waypoints.length}
                  onClick={() => {
                    setWaypoints([])
                    setNavActive(false)
                    setRouteWind([])
                  }}
                  className="rounded-lg border border-line px-2.5 py-1.5 disabled:opacity-40"
                >
                  {t.clear}
                </button>
                <button
                  type="button"
                  disabled={!waypoints.length}
                  onClick={() => triggerDownload('marine-route.gpx', exportRouteGpx(waypoints), 'application/gpx+xml')}
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 disabled:opacity-40"
                >
                  <Download className="size-3" /> GPX
                </button>
                <button
                  type="button"
                  disabled={!waypoints.length}
                  onClick={() => triggerDownload('marine-route.json', exportRouteJson(waypoints), 'application/json')}
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 disabled:opacity-40"
                >
                  <Download className="size-3" /> JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5"
                >
                  <Upload className="size-3" /> Import
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".gpx,.json,application/gpx+xml,application/json,text/xml"
                  className="hidden"
                  onChange={(e) => {
                    handleImportFile(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </div>

              {importError && <div className="text-xs text-bad">{importError}</div>}

              {waypoints.length > 0 && (
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {waypoints.map((w, i) => (
                    <div key={w.id} className="flex items-center justify-between rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs">
                      <span className="font-mono-num">
                        {i + 1}. {w.name} ({w.lat.toFixed(3)}, {w.lon.toFixed(3)})
                      </span>
                      <button
                        type="button"
                        onClick={() => setWaypoints((prev) => prev.filter((x) => x.id !== w.id))}
                        className="text-muted hover:text-bad"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {routeWind.length > 0 && (
                <div className="rounded-xl border border-line bg-surface-2 p-2.5 space-y-1 text-xs font-mono-num">
                  <div className="font-semibold text-muted">{t.routeWind}</div>
                  {routeWind.map((rw) => {
                    const rel = relativeWind(rw.courseDeg, rw.windDir)
                    return (
                      <div key={rw.name + rw.eta.toISOString()} className="flex justify-between">
                        <span>{rw.name} ({rw.eta.toTimeString().slice(0, 5)})</span>
                        <span>
                          {rw.windKn}/{rw.gustKn}kn {cardinal16(rw.windDir, lang)} · {t[rel.pointKey]}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {panel === 'ais' && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={aisOn}
                    onChange={(e) => setAisOn(e.target.checked)}
                    className="size-4 accent-[var(--accent)]"
                  />
                  {t.aisOn}
                </label>
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs text-muted">
                  <Radio className="size-3" /> {aisStatus} ({vessels.length})
                </span>
              </div>
              {aisStatus === 'wide' && <p className="text-xs text-warn">{t.aisWide}</p>}
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {vessels.slice(0, 30).map((v) => (
                  <button
                    key={v.mmsi}
                    type="button"
                    onClick={() => {
                      setSelectedVessel(v)
                      mapRef.current?.flyTo({ center: [v.lon, v.lat], zoom: 13 })
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-left text-xs"
                  >
                    <div>
                      <div className="font-semibold">{v.name}</div>
                      <div className="text-muted">MMSI {v.mmsi} {v.dest ? `→ ${v.dest}` : ''}</div>
                    </div>
                    <div className="font-mono-num text-right">
                      <div>{v.sog != null ? `${v.sog.toFixed(1)} kn` : '–'}</div>
                      <div className="text-muted">{v.cog != null ? `${Math.round(v.cog)}°` : ''}</div>
                    </div>
                  </button>
                ))}
                {aisOn && vessels.length === 0 && aisStatus !== 'wide' && (
                  <p className="text-xs text-muted">Keine Schiffe im aktuellen Ausschnitt gemeldet.</p>
                )}
              </div>
            </div>
          )}

          {panel === 'anchor' && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-xl bg-surface-2 p-3 font-mono-num text-xs">
                <div>
                  <div className="text-muted">Status</div>
                  <div className="text-sm font-bold uppercase">{anchor.status}</div>
                </div>
                <div>
                  <div className="text-muted">Abstand / Max</div>
                  <div className="text-sm font-bold">
                    {Math.round(anchor.distanceM)} m / {Math.round(anchor.maxDistM)} m
                  </div>
                </div>
                <div>
                  <div className="text-muted">Radius</div>
                  <div className="text-sm font-bold">{anchor.radiusM} m</div>
                </div>
              </div>

              <label className="block text-xs font-semibold text-muted">
                Radius ({MIN_RADIUS_M}–{MAX_RADIUS_M} m)
                <input
                  type="range"
                  min={MIN_RADIUS_M}
                  max={MAX_RADIUS_M}
                  step={5}
                  value={anchor.radiusM}
                  onChange={(e) => anchor.setRadius(Number(e.target.value))}
                  className="mt-1 w-full accent-[var(--accent)]"
                />
              </label>

              <div className="flex gap-2">
                {!anchor.watching ? (
                  <button
                    type="button"
                    onClick={() => {
                      const pos = ownPos ?? center
                      if (!gpsEnabled) onToggleGps()
                      anchor.drop(pos.lat, pos.lon)
                      mapRef.current?.flyTo({ center: [pos.lon, pos.lat], zoom: 17 })
                    }}
                    className="min-h-10 flex-1 rounded-xl bg-accent font-semibold"
                  >
                    {t.dropAnchor}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={anchor.lift}
                    className="min-h-10 flex-1 rounded-xl bg-red-600 font-semibold text-white"
                  >
                    {t.liftAnchor}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-muted">
                Alarm ab 3 Fixes ausserhalb des Radius (Vorwarnung ab 80%). Bildschirm bleibt wach (Wake Lock). Ohne Gewähr.
              </p>
            </div>
          )}

          {panel === 'search' && (
            <form onSubmit={handleSearch} className="space-y-3 text-sm">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ascona, Split oder 46.152, 8.768"
                  className="min-h-10 flex-1 rounded-xl border border-line bg-surface-2 px-3 text-sm"
                />
                <button type="submit" className="min-h-10 rounded-xl bg-accent px-4 font-semibold">
                  {t.searchBtn}
                </button>
              </div>
              {searchErr && <div className="text-xs text-bad">{searchErr}</div>}
              <div className="space-y-1">
                {searchResults.map((r) => (
                  <button
                    key={r.name + r.lat}
                    type="button"
                    onClick={() => {
                      mapRef.current?.flyTo({ center: [r.lon, r.lat], zoom: 13 })
                      setPanel(null)
                    }}
                    className="block w-full truncate rounded-xl bg-surface-2 px-3 py-2 text-left text-xs hover:border hover:border-[var(--accent)]"
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            </form>
          )}
        </div>
      )}

      {/* Detail Popups for POI / AIS Vessel / Seamark */}
      {(selectedPoi || selectedVessel || selectedSeamark) && (
        <div className="absolute top-24 right-2 z-20 w-72 rounded-2xl border border-line bg-surface p-3.5 text-xs shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div className="font-display text-base font-bold">
              {selectedPoi?.name || selectedVessel?.name || selectedSeamark?.name || 'Seezeichen'}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedPoi(null)
                setSelectedVessel(null)
                setSelectedSeamark(null)
              }}
              className="text-muted"
            >
              <X className="size-4" />
            </button>
          </div>

          {selectedPoi && (
            <div className="mt-2 space-y-1.5">
              {selectedPoi.detail && <p className="text-muted">{selectedPoi.detail}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {selectedPoi.website && (
                  <a
                    href={selectedPoi.website}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-accent px-2.5 py-1 font-semibold"
                  >
                    Website
                  </a>
                )}
                {selectedPoi.phone && (
                  <a href={`tel:${selectedPoi.phone}`} className="rounded-lg border border-line px-2.5 py-1">
                    {selectedPoi.phone}
                  </a>
                )}
              </div>
            </div>
          )}

          {selectedVessel && (
            <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 font-mono-num">
              <dt className="text-muted">MMSI</dt><dd>{selectedVessel.mmsi}</dd>
              <dt className="text-muted">SOG / COG</dt>
              <dd>{selectedVessel.sog?.toFixed(1) ?? '–'} kn / {selectedVessel.cog != null ? `${Math.round(selectedVessel.cog)}°` : '–'}</dd>
              <dt className="text-muted">Typ / Flagge</dt><dd>{selectedVessel.shipType || '–'} {selectedVessel.flag}</dd>
              <dt className="text-muted">Länge / Tiefg.</dt>
              <dd>{selectedVessel.length ? `${selectedVessel.length}m` : '–'} / {selectedVessel.draught ? `${selectedVessel.draught}m` : '–'}</dd>
              <dt className="text-muted">Ziel</dt><dd className="truncate">{selectedVessel.dest || '–'}</dd>
              <dt className="text-muted">Status</dt><dd className="truncate">{selectedVessel.status || '–'}</dd>
            </dl>
          )}

          {selectedSeamark && (
            <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 font-mono-num">
              {Object.entries(selectedSeamark).slice(0, 10).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="truncate text-muted">{k.replace(/^seamark:/, '')}</dt>
                  <dd className="truncate">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  )
}
