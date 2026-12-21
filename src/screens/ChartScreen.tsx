import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import {
  Anchor,
  Compass,
  Globe,
  Crosshair,
  Download,
  Layers,
  MapPin,
  Navigation,
  Pause,
  Play,
  Plus,
  Radio,
  Route as RouteIcon,
  Ruler,
  Search,
  Ship,
  Waves,
  Wind,
  X,
} from 'lucide-react'
import { TideChart } from '../components/TideChart'
import { VesselFinderEmbed } from '../components/VesselFinderEmbed'
import { useAnchorWatch } from '../hooks/useAnchorWatch'
import type { GeoFix, GeoStatus } from '../hooks/useGeoPosition'
import { useTripRecorder } from '../hooks/useTripRecorder'
import { useWakeLock } from '../hooks/useWakeLock'
import {
  AIS_MIN_ZOOM,
  fetchAisSnapshot,
  isStaleVessel,
  isStaticAisEvent,
  mergeAisVessel,
  parseAisRecord,
  pruneVessels,
  VESSEL_COLORS,
  type AisBbox,
  type AisStatus,
  type AisVessel,
  type VesselCategory,
} from '../lib/ais'
import { MAX_RADIUS_M, MIN_RADIUS_M } from '../lib/anchor'
import { getEnv } from '../lib/env'
import {
  bearingDeg,
  crossTrackErrorNm,
  distNm,
  formatDistance,
  formatLatLon,
  formatSpeed,
  haversineM,
  parseCoords,
  reciprocalDeg,
  type CoordFmt,
  type LatLon,
  type Revier,
} from '../lib/geo'
import { exportTrackGpx, triggerDownload, type Waypoint } from '../lib/gpx'
import { I18N, type Lang } from '../lib/i18n'
import {
  fetchRainViewerFrames,
  fetchTides,
  geocodeSearch,
  type GeocodeResult,
  type RadarFrame,
  type SeaWeatherModel,
  type TideData,
} from '../lib/liveData'
import { CATEGORIES, CURATED_POIS, type CategoryKey, type Poi } from '../lib/mapData'
import { routeOnWater, shoreZoneRing } from '../lib/route'
import {
  fetchViewportWeatherGrid,
  sampleGridAt,
  windSpeedColor,
  type ViewportWeatherGrid,
} from '../lib/windField'
import { LAKE_RULES, ZONES } from '../lib/zones'
import type { LogbookPrefill } from './LogbuchScreen'

const SEAMAP_STYLE = 'https://tiles.openwaters.io/seamap/style.json'
const KIEL_START: LatLon = { lat: 54.3667, lon: 10.15 }
const LAGO_START: LatLon = { lat: 46.08, lon: 8.71 }

type ToolPanel = null | 'layers' | 'nav' | 'measure' | 'route' | 'tides' | 'anchor' | 'search'

interface ChartScreenProps {
  revier: Revier
  visible: boolean
  lang: Lang
  coordFmt: CoordFmt
  seaModel: SeaWeatherModel
  gpsEnabled: boolean
  onToggleGps: () => void
  fix: GeoFix | null
  geoStatus: GeoStatus
  onKeepAliveChange: (keep: boolean) => void
  onChartCenterChange: (center: LatLon) => void
  onChartViewChange?: (view: { lat: number; lon: number; zoom: number }) => void
  onCopyToLogbook: (prefill: LogbookPrefill) => void
  // Shared Route state
  waypoints: Waypoint[]
  onChangeWaypoints: (next: Waypoint[]) => void
  plannedKn: number
  navActive: boolean
  onToggleNav: () => void
  onOpenRouteTab?: () => void
  // Shared AIS state
  aisOn: boolean
  onToggleAis: () => void
  aisStatus: AisStatus
  onAisStatusChange: (s: AisStatus) => void
  vessels: AisVessel[]
  onVesselsChange: (v: AisVessel[]) => void
  // External fly-to request (e.g. from ShipsScreen or RouteScreen)
  flyTarget: { lat: number; lon: number; zoom?: number; vesselMmsi?: string; nonce: number } | null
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

const VESSEL_CATEGORIES: VesselCategory[] = [
  'cargo',
  'tanker',
  'passenger',
  'pleasure',
  'fishing',
  'sar',
  'aton',
  'other',
]

/** Erzeugt scharfe, vor-eingefärbte Non-SDF Schiffspfeile mit Kontrast-Umrandung für Tag & Nacht */
function createShipIcon(
  fillColor: string,
  shape: 'vessel' | 'aton' = 'vessel'
): { width: number; height: number; data: Uint8Array } {
  const size = 40
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)
  ctx.lineJoin = 'round'

  ctx.beginPath()
  if (shape === 'aton') {
    ctx.moveTo(20, 4)
    ctx.lineTo(34, 20)
    ctx.lineTo(20, 36)
    ctx.lineTo(6, 20)
  } else {
    ctx.moveTo(20, 3)
    ctx.lineTo(33, 34)
    ctx.lineTo(20, 27)
    ctx.lineTo(7, 34)
  }
  ctx.closePath()

  // Dark outer outline for daylight readability
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 4.5
  ctx.stroke()

  // Crisp white inner halo for night/dusk contrast
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = fillColor
  ctx.fill()

  const img = ctx.getImageData(0, 0, size, size)
  return { width: size, height: size, data: new Uint8Array(img.data.buffer) }
}

/** Isolierte UTC-Uhr, damit ChartScreen nicht jede Sekunde komplett neu rendert */
const UtcClock = memo(function UtcClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return <>UTC {now.toISOString().slice(11, 19)}</>
})

export function ChartScreen({
  revier,
  visible,
  lang,
  coordFmt,
  seaModel,
  gpsEnabled,
  onToggleGps,
  fix,
  geoStatus,
  onKeepAliveChange,
  onChartCenterChange,
  onChartViewChange,
  onCopyToLogbook,
  waypoints,
  onChangeWaypoints,
  plannedKn,
  navActive,
  onToggleNav,
  onOpenRouteTab,
  aisOn,
  onToggleAis,
  aisStatus,
  onAisStatusChange,
  vessels,
  onVesselsChange,
  flyTarget,
}: ChartScreenProps) {
  const t = I18N[lang]
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const windCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const precipCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const onChartViewChangeRef = useRef(onChartViewChange)
  onChartViewChangeRef.current = onChartViewChange

  const [mapReady, setMapReady] = useState(false)
  const [center, setCenter] = useState<LatLon>(revier === 'lago' ? LAGO_START : KIEL_START)
  const [follow, setFollow] = useState(false)
  const [manualFix, setManualFix] = useState<LatLon | null>(null)
  const [panel, setPanel] = useState<ToolPanel>(null)
  const [viewportTick, setViewportTick] = useState(0)
  const scaleCtrlRef = useRef<maplibregl.ScaleControl | null>(null)
  const revierRef = useRef<Revier>(revier)
  revierRef.current = revier
  const revierViewsRef = useRef<Record<Revier, { center: [number, number]; zoom: number }>>({
    sea: { center: [KIEL_START.lon, KIEL_START.lat], zoom: 10.2 },
    lago: { center: [LAGO_START.lon, LAGO_START.lat], zoom: 10.6 },
  })

  // Explicit tap-to-drop mode (so normal panning NEVER accidentally adds waypoints!)
  const [dropWaypointMode, setDropWaypointMode] = useState(false)
  const [navIndex, setNavIndex] = useState(0)

  // Layers (Wind animated ON by default in Fahrwasser!)
  const [layers, setLayers] = useState({
    depths: true,
    seamarks: true,
    wind: revier === 'sea',
    radar: false,
    clouds: false,
    pois: true,
    zones: true,
  })
  const [poiFilter, setPoiFilter] = useState<CategoryKey | 'all'>('all')

  // 72h Weather Grid for Wind Particles & Precip/Clouds
  const [wxGrid, setWxGrid] = useState<ViewportWeatherGrid | null>(null)
  const [wxHour, setWxHour] = useState(0)
  const [wxPlaying, setWxPlaying] = useState(false)

  // RainViewer Radar
  const [radarHost, setRadarHost] = useState('')
  const [radarFrames, setRadarFrames] = useState<RadarFrame[]>([])
  const [radarIdx, setRadarIdx] = useState(0)
  const [radarPlaying, setRadarPlaying] = useState(false)

  // Quick Tides sheet on Chart
  const [tides, setTides] = useState<TideData | null>(null)
  const [tidesLoading, setTidesLoading] = useState(false)

  // Popups
  const [selectedPoi, setSelectedPoi] = useState<Poi | null>(null)
  const [selectedVessel, setSelectedVessel] = useState<AisVessel | null>(null)
  const [vfOpen, setVfOpen] = useState(false)
  // Wenn Open Waters im Ausschnitt 0 Schiffe meldet, VesselFinder automatisch einmal öffnen
  const vfAutoShownRef = useRef(false)
  const vfDismissedRef = useRef(false)
  const vfNoCoverage =
    revier === 'sea' && aisOn && vessels.length === 0 && (aisStatus === 'live' || aisStatus === 'poll')
  useEffect(() => {
    if (!vfNoCoverage) {
      vfAutoShownRef.current = false
      return
    }
    if (!visible || vfAutoShownRef.current || vfDismissedRef.current) return
    // Kurz warten: Beim Start ist die Liste kurz leer, bis der erste Abruf da ist
    const id = window.setTimeout(() => {
      if (vfDismissedRef.current) return
      vfAutoShownRef.current = true
      setVfOpen(true)
    }, 6000)
    return () => window.clearTimeout(id)
  }, [vfNoCoverage, visible])

  // Automatisch geöffnetes VesselFinder wieder schliessen, sobald Open Waters Schiffe liefert
  useEffect(() => {
    if (vessels.length > 0 && vfAutoShownRef.current) {
      vfAutoShownRef.current = false
      setVfOpen(false)
    }
  }, [vessels.length])
  const [selectedSeamark, setSelectedSeamark] = useState<Record<string, string> | null>(null)

  // Measure
  const [measurePts, setMeasurePts] = useState<LatLon[]>([])
  const [useWaterRoute, setUseWaterRoute] = useState(true)

  // Search
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([])
  const [searchErr, setSearchErr] = useState<string | null>(null)

  // AIS map ref
  const vesselsMapRef = useRef<Map<string, AisVessel>>(new Map())
  const wsRef = useRef<WebSocket | null>(null)

  // Anchor & Track
  const anchor = useAnchorWatch(fix)
  const trip = useTripRecorder(fix)
  useWakeLock(anchor.watching || trip.recording)

  useEffect(() => {
    onKeepAliveChange(anchor.watching || trip.recording)
  }, [anchor.watching, trip.recording, onKeepAliveChange])



  const ownPos: LatLon | null = fix ? { lat: fix.lat, lon: fix.lon } : manualFix

  // External fly-to request (e.g. tap vessel in ShipsScreen or "Auf Karte" in RouteScreen)
  useEffect(() => {
    if (!flyTarget || !mapRef.current) return
    mapRef.current.flyTo({ center: [flyTarget.lon, flyTarget.lat], zoom: flyTarget.zoom ?? 12.5, duration: 800 })
    if (flyTarget.vesselMmsi) {
      const found = vesselsMapRef.current.get(flyTarget.vesselMmsi) ?? vessels.find((v) => v.mmsi === flyTarget.vesselMmsi)
      if (found) setSelectedVessel(found)
    }
  }, [flyTarget])

  // Switch map viewport cleanly per Revier (remembering last center/zoom) & update ScaleControl unit
  const prevRevierRef = useRef<Revier>(revier)
  useEffect(() => {
    if (prevRevierRef.current === revier) return
    const prevRevier = prevRevierRef.current
    prevRevierRef.current = revier
    const map = mapRef.current
    if (!map) return
    const curCenter = map.getCenter()
    revierViewsRef.current[prevRevier] = {
      center: [curCenter.lng, curCenter.lat],
      zoom: map.getZoom(),
    }
    scaleCtrlRef.current?.setUnit(revier === 'lago' ? 'metric' : 'nautical')
    const saved = revierViewsRef.current[revier]
    map.jumpTo({ center: saved.center, zoom: saved.zoom })
  }, [revier])

  // Initialize MapLibre
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return
    const start = revier === 'lago' ? LAGO_START : KIEL_START
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: SEAMAP_STYLE,
      center: [start.lon, start.lat],
      zoom: revier === 'lago' ? 10.6 : 10.2,
      attributionControl: false,
    })
    const scaleCtrl = new maplibregl.ScaleControl({ unit: revier === 'lago' ? 'metric' : 'nautical' })
    scaleCtrlRef.current = scaleCtrl
    map.addControl(scaleCtrl, 'bottom-left')

    map.on('load', () => {
      for (const cat of VESSEL_CATEGORIES) {
        const id = `ais-${cat}`
        if (!map.hasImage(id)) {
          map.addImage(id, createShipIcon(VESSEL_COLORS[cat], cat === 'aton' ? 'aton' : 'vessel'), { pixelRatio: 2 })
        }
      }
      if (!map.hasImage('ais-stale')) {
        map.addImage('ais-stale', createShipIcon('#94a3b8', 'vessel'), { pixelRatio: 2 })
      }

      const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
      for (const src of ['own', 'track', 'measure', 'route', 'anchor-ring', 'anchor-trail', 'pois', 'zones', 'ais']) {
        map.addSource(src, { type: 'geojson', data: emptyFc })
      }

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

      map.addLayer({
        id: 'track-line',
        type: 'line',
        source: 'track',
        paint: { 'line-color': '#ec4899', 'line-width': 3 },
      })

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
          'circle-radius': 7,
          'circle-color': ['case', ['==', ['get', 'active'], true], '#f2b705', '#0284c7'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff',
        },
      })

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

      // Directional rotated non-SDF AIS ship icons + ship names at zoom >= 11.8
      map.addLayer({
        id: 'ais-symbols',
        type: 'symbol',
        source: 'ais',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': 0.9,
          'icon-rotate': ['get', 'rot'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'text-field': ['step', ['zoom'], '', 11.8, ['get', 'name']],
          'text-size': 11,
          'text-offset': [0, 1.35],
          'text-optional': true,
        },
        paint: {
          'icon-opacity': ['case', ['==', ['get', 'stale'], true], 0.55, 1],
          'text-color': '#ffffff',
          'text-halo-color': '#0f172a',
          'text-halo-width': 1.6,
        },
      })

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
      {
        const c0 = map.getCenter()
        onChartViewChangeRef.current?.({ lat: c0.lat, lon: c0.lng, zoom: map.getZoom() })
      }
      setViewportTick((x) => x + 1)
    })

    map.on('moveend', () => {
      const c = map.getCenter()
      const next = { lat: c.lat, lon: c.lng }
      revierViewsRef.current[revierRef.current] = { center: [c.lng, c.lat], zoom: map.getZoom() }
      setCenter(next)
      onChartCenterChange(next)
      onChartViewChangeRef.current?.({ lat: c.lat, lon: c.lng, zoom: map.getZoom() })
      setViewportTick((x) => x + 1)
    })

    map.on('dragstart', () => setFollow(false))

    const ro = new ResizeObserver(() => {
      const el = mapContainerRef.current
      if (el && el.clientWidth > 0 && el.clientHeight > 0) {
        map.resize()
      }
    })
    ro.observe(mapContainerRef.current)

    mapRef.current = map
    return () => {
      ro.disconnect()
      scaleCtrlRef.current = null
      map.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [])

  // Resize MapLibre cleanly whenever chart tab becomes visible (fixes display:none mount)
  useEffect(() => {
    if (!visible || !mapReady || !mapRef.current) return
    mapRef.current.resize()
    const raf = requestAnimationFrame(() => mapRef.current?.resize())
    return () => cancelAnimationFrame(raf)
  }, [visible, mapReady])

  // Fetch 72h viewport weather grid when Wind or Clouds layer is enabled
  useEffect(() => {
    if (!mapReady || !mapRef.current || (!layers.wind && !layers.clouds)) return
    const b = mapRef.current.getBounds()
    let cancelled = false
    const timer = window.setTimeout(() => {
      fetchViewportWeatherGrid(
        { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() },
        seaModel
      )
        .then((g) => {
          if (!cancelled) setWxGrid(g)
        })
        .catch(() => {})
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [mapReady, layers.wind, layers.clouds, viewportTick, seaModel])

  // 72h Weather Simulation Play/Pause
  useEffect(() => {
    if (!wxPlaying || !wxGrid?.times.length) return
    const id = window.setInterval(() => setWxHour((h) => (h + 1) % wxGrid.times.length), 650)
    return () => window.clearInterval(id)
  }, [wxPlaying, wxGrid?.times.length])

  const wxGridRef = useRef<ViewportWeatherGrid | null>(wxGrid)
  wxGridRef.current = wxGrid
  const wxHourRef = useRef(wxHour)
  wxHourRef.current = wxHour
  const hasWxGrid = wxGrid != null

  // Animated Wind Particle Streamline Canvas synced to MapLibre (pauses when hidden, smooth across wxHour)
  useEffect(() => {
    const canvas = windCanvasRef.current
    const map = mapRef.current
    if (!canvas || !map || !mapReady || !visible || !layers.wind || !hasWxGrid) {
      if (canvas) {
        const ctx = canvas.getContext('2d')
        ctx?.clearRect(0, 0, canvas.width, canvas.height)
      }
      return
    }

    const resize = () => {
      const rect = map.getContainer().getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      const ctx = canvas.getContext('2d')
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    map.on('resize', resize)

    const count = 240
    const initRect = map.getContainer().getBoundingClientRect()
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * Math.max(1, initRect.width),
      y: Math.random() * Math.max(1, initRect.height),
      age: Math.floor(Math.random() * 60),
    }))

    let raf = 0
    const ctx = canvas.getContext('2d')!
    const clearOnMove = () => {
      const w = map.getContainer().clientWidth
      const h = map.getContainer().clientHeight
      ctx.clearRect(0, 0, w, h)
    }
    map.on('movestart', clearOnMove)

    const frame = () => {
      const grid = wxGridRef.current
      const hour = wxHourRef.current
      const w = map.getContainer().clientWidth
      const h = map.getContainer().clientHeight
      if (grid && w > 0 && h > 0) {
        // Fade previous trails smoothly
        ctx.globalCompositeOperation = 'destination-in'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.88)'
        ctx.fillRect(0, 0, w, h)
        ctx.globalCompositeOperation = 'source-over'
        ctx.lineWidth = 1.6

        for (const p of particles) {
          const ll = map.unproject([p.x, p.y])
          const s = sampleGridAt(grid, ll.lat, ll.lng, hour)
          const scale = 0.14
          const nx = p.x + s.u * scale
          const ny = p.y - s.v * scale
          ctx.strokeStyle = windSpeedColor(s.speedKn)
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(nx, ny)
          ctx.stroke()

          p.x = nx
          p.y = ny
          p.age += 1
          if (p.age > 65 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
            p.x = Math.random() * w
            p.y = Math.random() * h
            p.age = 0
          }
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      map.off('resize', resize)
      map.off('movestart', clearOnMove)
    }
  }, [mapReady, visible, layers.wind, hasWxGrid])

  // Precipitation & Clouds Canvas Overlay (updates smoothly on move & moveend)
  useEffect(() => {
    const canvas = precipCanvasRef.current
    const map = mapRef.current
    if (!canvas || !map || !mapReady || !visible || !layers.clouds || !wxGrid) {
      if (canvas) {
        const ctx = canvas.getContext('2d')
        ctx?.clearRect(0, 0, canvas.width, canvas.height)
      }
      return
    }

    let drawRaf = 0
    const draw = () => {
      drawRaf = 0
      const w = map.getContainer().clientWidth
      const h = map.getContainer().clientHeight
      if (w <= 0 || h <= 0) return
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, w, h)
      const step = 28
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const ll = map.unproject([x + step / 2, y + step / 2])
          const s = sampleGridAt(wxGrid, ll.lat, ll.lng, wxHour)
          if (s.precipMm > 0.1) {
            const alpha = Math.min(0.55, 0.15 + s.precipMm * 0.1)
            ctx.fillStyle = `rgba(56, 189, 248, ${alpha.toFixed(2)})`
            ctx.fillRect(x, y, step, step)
          } else if (s.cloudPct > 25) {
            const alpha = Math.min(0.32, (s.cloudPct / 100) * 0.32)
            ctx.fillStyle = `rgba(203, 213, 225, ${alpha.toFixed(2)})`
            ctx.fillRect(x, y, step, step)
          }
        }
      }
    }

    const scheduleDraw = () => {
      if (!drawRaf) drawRaf = requestAnimationFrame(draw)
    }

    draw()
    map.on('move', scheduleDraw)
    map.on('moveend', scheduleDraw)
    map.on('resize', scheduleDraw)

    return () => {
      if (drawRaf) cancelAnimationFrame(drawRaf)
      map.off('move', scheduleDraw)
      map.off('moveend', scheduleDraw)
      map.off('resize', scheduleDraw)
    }
  }, [mapReady, visible, layers.clouds, wxGrid, wxHour])

  // Click handler (Measure / Explicit Drop-Waypoint / AIS / POI / Seamarks)
  const panelRef = useRef<ToolPanel>(panel)
  panelRef.current = panel
  const dropModeRef = useRef(dropWaypointMode)
  dropModeRef.current = dropWaypointMode
  const waypointsRef = useRef(waypoints)
  waypointsRef.current = waypoints

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    const onClick = (e: maplibregl.MapMouseEvent) => {
      const pt: LatLon = { lat: e.lngLat.lat, lon: e.lngLat.lng }
      if (panelRef.current === 'measure') {
        setMeasurePts((prev) => [...prev, pt])
        return
      }
      if (dropModeRef.current) {
        const cur = waypointsRef.current
        onChangeWaypoints([
          ...cur,
          { id: `wp-${Date.now()}-${cur.length}`, name: `WP ${cur.length + 1}`, lat: pt.lat, lon: pt.lon },
        ])
        return
      }

      // AIS vessel tap
      const aisHit = map.queryRenderedFeatures(e.point, { layers: ['ais-symbols'] })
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

      // Lago POI tap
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

      // Seamark tap (nur echte Seezeichen / Navigationshilfen, niemals Ortsnamen oder Tiefenzahlen)
      const feats = map.queryRenderedFeatures(e.point)
      const mark = feats.find((f) => {
        const lid = f.layer?.id ?? ''
        if (/lightrail|rail|transit|road|bridge|tunnel|place|city|town/i.test(lid)) return false
        const props = f.properties ?? {}
        const hasSeamarkProp = Object.keys(props).some((k) => /^seamark:/i.test(k))
        const isSeamarkLayer = /seamark|buoy|beacon|light|racon|harbour/i.test(lid)
        return hasSeamarkProp || isSeamarkLayer
      })
      if (mark?.properties) {
        const clean: Record<string, string> = {}
        for (const [k, v] of Object.entries(mark.properties)) {
          if (
            v != null &&
            String(v).trim() !== '' &&
            (/^seamark:/i.test(k) || /^(name|colour|color|shape|topmark|range|height|sector|character|light|buoy|beacon)/i.test(k))
          ) {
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
  }, [mapReady, onChangeWaypoints])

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
    src?.setData({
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
    src?.setData({
      type: 'FeatureCollection',
      features:
        trip.points.length >= 2
          ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: trip.points.map((p) => [p.lon, p.lat]) }, properties: {} }]
          : [],
    })
  }, [mapReady, trip.points])

  // Sync Measure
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
      features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: measureSummary.coords }, properties: {} })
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
    ringSrc?.setData({
      type: 'FeatureCollection',
      features: anchor.anchor
        ? [
            {
              type: 'Feature',
              geometry: { type: 'Polygon', coordinates: [circlePolygon(anchor.anchor.lat, anchor.anchor.lon, anchor.radiusM)] },
              properties: { status: anchor.status },
            },
          ]
        : [],
    })
    trailSrc?.setData({
      type: 'FeatureCollection',
      features:
        anchor.driftTrail.length >= 2
          ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: anchor.driftTrail }, properties: {} }]
          : [],
    })
  }, [mapReady, anchor.anchor, anchor.radiusM, anchor.status, anchor.driftTrail])

  // Sync Lago POIs & Zones
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const poiSrc = mapRef.current.getSource('pois') as maplibregl.GeoJSONSource | undefined
    if (poiSrc) {
      const show = revier === 'lago' && layers.pois
      const catColor = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.color]))
      const list = show ? CURATED_POIS.filter((p) => (poiFilter === 'all' ? true : p.category === poiFilter)) : []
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

  // Toggle base Seamap layers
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
      if (!/lightrail|rail|transit|road|bridge|tunnel/i.test(l.id) && /seamark|buoy|beacon|light|racon|harbour/i.test(l.id)) {
        try {
          map.setLayoutProperty(l.id, 'visibility', layers.seamarks ? 'visible' : 'none')
        } catch {}
      }
    }
  }, [mapReady, layers.depths, layers.seamarks])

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
    const id = window.setInterval(() => setRadarIdx((i) => (i + 1) % radarFrames.length), 650)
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
      map.addLayer(
        {
          id: 'rainviewer-layer',
          type: 'raster',
          source: 'rainviewer',
          paint: { 'raster-opacity': 0.6, 'raster-fade-duration': 0 },
        },
        'ais-symbols'
      )
    }
  }, [mapReady, layers.radar, radarHost, radarFrames, radarIdx])

  // Live-AIS: Ein persistenter WebSocket + entprelltes Re-Subscribe + REST-Fallback mit AbortController
  const aisBboxRef = useRef<AisBbox | null>(null)
  const syncTimerRef = useRef<number | null>(null)

  const syncAisSource = useCallback(
    (bounds?: AisBbox | null) => {
      const list = pruneVessels(vesselsMapRef.current, Date.now(), bounds ?? aisBboxRef.current)
      onVesselsChange(list)
      const src = mapRef.current?.getSource('ais') as maplibregl.GeoJSONSource | undefined
      if (!src) return
      src.setData({
        type: 'FeatureCollection',
        features: list.map((v) => {
          const stale = isStaleVessel(v)
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
            properties: {
              mmsi: v.mmsi,
              name: v.name,
              rot: v.heading ?? v.cog ?? 0,
              icon: stale ? 'ais-stale' : `ais-${v.category}`,
              stale,
            },
          }
        }),
      })
    },
    [onVesselsChange]
  )

  const scheduleAisSync = useCallback(() => {
    if (syncTimerRef.current != null) return
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null
      syncAisSource()
    }, 350)
  }, [syncAisSource])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return

    // Nutzer hat AIS explizit abgeschaltet -> Daten leeren
    if (!aisOn) {
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
      vesselsMapRef.current.clear()
      aisBboxRef.current = null
      syncAisSource(null)
      onAisStatusChange('off')
      return
    }

    // Im Bordbuch (Lago Maggiore) nur pausieren, NICHT die Schiffsliste leeren!
    if (revier !== 'sea') {
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
      return
    }

    let cancelled = false
    let reconnectTimer: number | null = null
    let moveDebounceTimer: number | null = null
    let pollAbort: AbortController | null = null
    let backoffMs = 3000
    const relay = getEnv().aisRelayUrl

    const readValidBbox = (): AisBbox | null => {
      const m = mapRef.current
      if (!m) return null
      if (m.getZoom() < AIS_MIN_ZOOM) return null
      const b = m.getBounds()
      const south = b.getSouth()
      const west = b.getWest()
      const north = b.getNorth()
      const east = b.getEast()
      if (north - south > 10 || east - west > 10 || east <= west) return null
      return { south, west, north, east }
    }

    const sendSubscribe = (bbox: AisBbox) => {
      const ws = wsRef.current
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'subscribe', bbox: [[bbox.south, bbox.west, bbox.north, bbox.east]] }))
      }
    }

    const pollOnce = async () => {
      if (cancelled) return
      const bbox = aisBboxRef.current
      if (!bbox) return
      pollAbort?.abort()
      const ctrl = new AbortController()
      pollAbort = ctrl
      try {
        const list = await fetchAisSnapshot(bbox, relay, ctrl.signal)
        if (cancelled || ctrl.signal.aborted) return
        for (const v of list) {
          const prev = vesselsMapRef.current.get(v.mmsi)
          vesselsMapRef.current.set(v.mmsi, mergeAisVessel(prev, v))
        }
        syncAisSource(bbox)
        onAisStatusChange(wsRef.current?.readyState === WebSocket.OPEN ? 'live' : 'poll')
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return
        if (wsRef.current?.readyState !== WebSocket.OPEN) onAisStatusChange('error')
      }
    }

    const connectWs = () => {
      if (cancelled || relay) return
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
        return
      }
      try {
        const ws = new WebSocket('wss://ais.openwaters.io/v1/stream')
        wsRef.current = ws
        ws.onopen = () => {
          if (cancelled || wsRef.current !== ws) {
            ws.close()
            return
          }
          backoffMs = 3000
          if (aisBboxRef.current) {
            sendSubscribe(aisBboxRef.current)
            onAisStatusChange('live')
          }
        }
        ws.onmessage = (ev) => {
          if (cancelled || wsRef.current !== ws) return
          try {
            const msg = JSON.parse(String(ev.data)) as Record<string, unknown>
            if (msg.type !== 'event') return
            const parsed = parseAisRecord(msg)
            if (parsed) {
              const prev = vesselsMapRef.current.get(parsed.mmsi)
              vesselsMapRef.current.set(
                parsed.mmsi,
                mergeAisVessel(prev, parsed, { isStaticReport: isStaticAisEvent(msg) })
              )
              scheduleAisSync()
            }
          } catch {}
        }
        ws.onerror = () => {
          if (!cancelled && wsRef.current === ws && aisBboxRef.current) {
            onAisStatusChange('poll')
          }
        }
        ws.onclose = () => {
          if (wsRef.current === ws) wsRef.current = null
          if (cancelled) return
          if (aisBboxRef.current) onAisStatusChange('poll')
          // Exponential Backoff (3s -> 6s -> 12s -> 24s -> 30s), bleibt deutlich unter 10 connects/min
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null
            connectWs()
          }, backoffMs)
          backoffMs = Math.min(30000, backoffMs * 2)
        }
      } catch {
        onAisStatusChange('poll')
      }
    }

    const applyViewport = () => {
      if (cancelled) return
      const nextBbox = readValidBbox()
      aisBboxRef.current = nextBbox
      if (!nextBbox) {
        pollAbort?.abort()
        onAisStatusChange('wide')
        const src = mapRef.current?.getSource('ais') as maplibregl.GeoJSONSource | undefined
        src?.setData({ type: 'FeatureCollection', features: [] })
        onVesselsChange([])
        return
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        sendSubscribe(nextBbox)
        onAisStatusChange('live')
      } else {
        onAisStatusChange('connecting')
        connectWs()
      }
      syncAisSource(nextBbox)
      void pollOnce()
    }

    const onMoveEnd = () => {
      if (moveDebounceTimer != null) window.clearTimeout(moveDebounceTimer)
      moveDebounceTimer = window.setTimeout(() => {
        moveDebounceTimer = null
        applyViewport()
      }, 500)
    }

    const onRecover = () => {
      if (document.visibilityState === 'hidden') return
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        backoffMs = 3000
        connectWs()
      }
      void pollOnce()
    }

    applyViewport()
    map.on('moveend', onMoveEnd)
    document.addEventListener('visibilitychange', onRecover)
    window.addEventListener('online', onRecover)
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void pollOnce()
    }, 20000)

    return () => {
      cancelled = true
      map.off('moveend', onMoveEnd)
      document.removeEventListener('visibilitychange', onRecover)
      window.removeEventListener('online', onRecover)
      if (moveDebounceTimer != null) window.clearTimeout(moveDebounceTimer)
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer)
      if (syncTimerRef.current != null) {
        window.clearTimeout(syncTimerRef.current)
        syncTimerRef.current = null
      }
      window.clearInterval(pollTimer)
      pollAbort?.abort()
      if (wsRef.current) {
        const ws = wsRef.current
        wsRef.current = null
        ws.onclose = null
        ws.close()
      }
    }
  }, [aisOn, revier, mapReady, syncAisSource, scheduleAisSync, onAisStatusChange, onVesselsChange])

  // Load Tides when quick Tides sheet opens
  const loadChartTides = useCallback(async () => {
    setTidesLoading(true)
    try {
      const td = await fetchTides(center.lat, center.lon)
      setTides(td)
    } finally {
      setTidesLoading(false)
    }
  }, [center.lat, center.lon])

  useEffect(() => {
    if (panel === 'tides') loadChartTides()
  }, [panel, loadChartTides])

  // Active navigation metrics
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

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    setSearchErr(null)
    const q = searchQuery.trim()
    if (!q) return
    const coords = parseCoords(q)
    if (coords) {
      setSearchResults([{ name: `Koordinate ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`, lat: coords.lat, lon: coords.lon }])
      mapRef.current?.flyTo({ center: [coords.lon, coords.lat], zoom: 12.5 })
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

  const addWaypointAt = (name: string, lat: number, lon: number) => {
    onChangeWaypoints([
      ...waypoints,
      { id: `wp-${Date.now()}-${waypoints.length}`, name: name.split(',')[0].trim() || `WP ${waypoints.length + 1}`, lat, lon },
    ])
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

  const centerWind = useMemo(() => {
    if (!wxGrid) return null
    return sampleGridAt(wxGrid, center.lat, center.lon, wxHour)
  }, [wxGrid, center.lat, center.lon, wxHour])

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={mapContainerRef} className="h-full w-full" />
      <canvas ref={precipCanvasRef} className="pointer-events-none absolute inset-0 z-[2] h-full w-full" />
      <canvas ref={windCanvasRef} className="pointer-events-none absolute inset-0 z-[3] h-full w-full" />

      {/* Center crosshair when Drop-Waypoint mode or Route panel is open */}
      {(dropWaypointMode || panel === 'route') && (
        <div className="pointer-events-none absolute inset-0 z-[6] grid place-items-center">
          <div className="size-7 rounded-full border-2 border-[var(--accent)] shadow-[0_0_0_2px_rgba(0,0,0,0.45)]" />
        </div>
      )}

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

      {/* Top-Left HUD: Coordinates, AIS Pill, Wind Pill */}
      <div className="pointer-events-none absolute top-2 left-2 right-14 z-10 flex flex-col items-start gap-1.5">
        <div className="pointer-events-auto rounded-xl border border-line bg-surface/95 px-3 py-1.5 shadow-md backdrop-blur-md font-mono-num text-xs">
          <div className="font-semibold">
            {formatLatLon(ownPos?.lat ?? center.lat, ownPos?.lon ?? center.lon, coordFmt)}
          </div>
          <div className="text-[11px] font-medium text-muted">
            <UtcClock />
            {fix ? ` · ±${fix.accuracy}m` : manualFix ? ` · ${t.manualPos}` : ''}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap gap-1.5">
          {revier === 'sea' && (
            <button
              type="button"
              onClick={onToggleAis}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono-num text-xs font-semibold shadow-md backdrop-blur-md ${
                aisOn ? 'border-[var(--accent)] bg-surface/95 text-ink' : 'border-line bg-surface/92 text-muted'
              }`}
            >
              <Ship className="size-3.5 text-accent" />
              AIS: {aisOn ? (aisStatus === 'wide' ? 'Weiter reinzoomen' : `${vessels.length} (${aisStatus})`) : 'Aus'}
            </button>
          )}
          {revier === 'sea' && (
            <button
              type="button"
              onClick={() => {
                vfDismissedRef.current = false
                setVfOpen(true)
              }}
              aria-label="Weltweit-AIS (VesselFinder) öffnen"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono-num text-xs font-semibold shadow-md backdrop-blur-md ${
                aisOn && aisStatus !== 'wide' && vessels.length === 0
                  ? 'border-[var(--accent)] bg-accent'
                  : 'border-line bg-surface/95 text-ink'
              }`}
            >
              <Globe className="size-3.5" />
              {aisOn && aisStatus !== 'wide' && vessels.length === 0
                ? 'Open Waters: 0 · VesselFinder öffnen'
                : 'Weltweit-AIS (VesselFinder)'}
            </button>
          )}
          {layers.wind && centerWind && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface/95 px-2.5 py-1 font-mono-num text-xs shadow-md backdrop-blur-md">
              <Wind className="size-3.5 text-teal" />
              <span>{Math.round(centerWind.speedKn)} kn</span>
            </div>
          )}
        </div>

        {fix && (
          <div className="pointer-events-auto inline-flex items-center gap-3 rounded-xl border border-line bg-surface/95 px-3 py-1.5 shadow-md backdrop-blur-md font-mono-num text-xs">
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

      {/* Top-Right Quick Controls */}
      <div className="absolute top-2 right-2 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Hineinzoomen"
          className="grid size-10 place-items-center rounded-xl border border-line bg-surface/95 font-bold shadow-md"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Herauszoomen"
          className="grid size-10 place-items-center rounded-xl border border-line bg-surface/95 font-bold shadow-md"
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
            follow ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface/95'
          }`}
        >
          <Crosshair className="size-4" />
        </button>
      </div>

      {/* Compact On-Map 72h Wind/Weather Timeline OR RainViewer Radar Timeline */}
      {!panel && (layers.wind || layers.clouds) && wxGrid && (
        <div className="absolute bottom-36 left-2 right-2 z-10 mx-auto max-w-md rounded-2xl border border-line bg-surface/95 px-3 py-2 shadow-lg backdrop-blur-md lg:bottom-20">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setWxPlaying((p) => !p)}
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent"
              aria-label="Wetter-Simulation"
            >
              {wxPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0, wxGrid.times.length - 1)}
              value={wxHour}
              onChange={(e) => {
                setWxPlaying(false)
                setWxHour(Number(e.target.value))
              }}
              className="flex-1 accent-[var(--accent)]"
            />
            <span className="shrink-0 font-mono-num text-[11px] font-semibold">
              +{wxHour}h ({wxGrid.times[wxHour]?.slice(11, 16) ?? ''})
            </span>
          </div>
          {layers.wind && (
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-mono-num text-muted">
              <span>Wind (kn):</span>
              <div className="flex flex-1 items-center gap-1">
                {[
                  ['<5', '#38bdf8'],
                  ['10', '#2dd4bf'],
                  ['16', '#22c55e'],
                  ['22', '#facc15'],
                  ['30', '#f97316'],
                  ['30+', '#ef4444'],
                ].map(([lbl, col]) => (
                  <span key={lbl} className="flex flex-1 items-center gap-1">
                    <span className="h-2 flex-1 rounded-full" style={{ background: col }} />
                    <span>{lbl}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!panel && layers.radar && radarFrames.length > 0 && !layers.wind && !layers.clouds && (
        <div className="absolute bottom-36 left-2 right-2 z-10 mx-auto max-w-md rounded-2xl border border-line bg-surface/95 px-3 py-2 shadow-lg backdrop-blur-md lg:bottom-20">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setRadarPlaying((p) => !p)}
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent"
              aria-label="Radar Play"
            >
              {radarPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            </button>
            <input
              type="range"
              min={0}
              max={radarFrames.length - 1}
              value={radarIdx}
              onChange={(e) => {
                setRadarPlaying(false)
                setRadarIdx(Number(e.target.value))
              }}
              className="flex-1 accent-[var(--accent)]"
            />
            <span className="shrink-0 font-mono-num text-[11px] font-semibold">
              Radar {new Date(radarFrames[radarIdx].time * 1000).toTimeString().slice(0, 5)}
            </span>
          </div>
        </div>
      )}

      {/* Floating Chart Tool Bar */}
      <div className="absolute bottom-20 left-2 right-2 z-10 flex justify-center lg:bottom-4">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-surface/96 p-1.5 shadow-lg backdrop-blur-md">
          {(
            [
              ['layers', t.layers, Layers],
              ['nav', t.gps, Navigation],
              ['measure', t.measure, Ruler],
              ['route', t.route, RouteIcon],
              ...(revier === 'sea' ? ([['tides', 'Gezeiten', Waves]] as const) : []),
              ['anchor', t.anchorWatch, Anchor],
              ['search', 'Ort', Search],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = panel === id || (id === 'anchor' && anchor.watching) || (id === 'route' && dropWaypointMode)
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

      {/* Tool Sheet Drawer */}
      {panel && (
        <div className="absolute bottom-36 left-2 right-2 z-20 mx-auto max-h-[54vh] max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4 shadow-2xl lg:bottom-20 lg:left-4 lg:right-auto lg:w-[400px]">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-lg font-bold">
              {panel === 'layers' && t.layers}
              {panel === 'nav' && `${t.gps} & Track`}
              {panel === 'measure' && t.measure}
              {panel === 'route' && `${t.route} (${waypoints.length} WP)`}
              {panel === 'tides' && t.tides}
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
                  ['depths', 'Tiefen & Konturen'],
                  ['seamarks', 'Seezeichen'],
                  ['wind', 'Wind-Layer (animiert, 72 h)'],
                  ['radar', 'Regenradar (RainViewer)'],
                  ['clouds', 'Wolken & Niederschlag'],
                  ...(revier === 'lago'
                    ? [
                        ['pois', 'Lago-POIs'],
                        ['zones', 'See-Regeln & Zonen'],
                      ]
                    : []),
                ] as [keyof typeof layers, string][]
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
                    className="size-4 accent-[var(--accent)]"
                  />
                </label>
              ))}

              {revier === 'sea' && (
                <label className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Radio className="size-4 text-accent" /> AIS-Schiffe ({vessels.length})
                  </span>
                  <input
                    type="checkbox"
                    checked={aisOn}
                    onChange={onToggleAis}
                    className="size-4 accent-[var(--accent)]"
                  />
                </label>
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

          {panel === 'tides' && <TideChart tides={tides} loading={tidesLoading} onRefresh={loadChartTides} compact />}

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
              <p className="text-xs text-muted">
                Verschiebe die Karte frei, ohne versehentlich Punkte zu setzen. Nutze das Fadenkreuz oder aktiviere «Punkte setzen».
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => addWaypointAt(`WP ${waypoints.length + 1}`, center.lat, center.lon)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold"
                >
                  <Plus className="size-4" /> Mitte als Wegpunkt
                </button>
                <button
                  type="button"
                  onClick={() => setDropWaypointMode((d) => !d)}
                  className={`min-h-11 rounded-xl border px-3 text-xs font-semibold ${
                    dropWaypointMode ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2'
                  }`}
                >
                  {dropWaypointMode ? 'Punkte setzen: AN' : 'Punkte setzen: AUS'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!waypoints.length}
                  onClick={() => {
                    onToggleNav()
                    setNavIndex(0)
                  }}
                  className={`min-h-10 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-40 ${
                    navActive ? 'bg-red-600 text-white' : 'border border-line bg-surface-2'
                  }`}
                >
                  {navActive ? t.routeNavStop : t.routeNavStart}
                </button>
                {navActive && waypoints.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setNavIndex((i) => Math.max(0, i - 1))}
                      className="min-h-10 rounded-xl border border-line px-3 text-xs"
                    >
                      ◀ WP
                    </button>
                    <button
                      type="button"
                      onClick={() => setNavIndex((i) => Math.min(waypoints.length - 1, i + 1))}
                      className="min-h-10 rounded-xl border border-line px-3 text-xs"
                    >
                      WP ▶
                    </button>
                  </>
                )}
                {onOpenRouteTab && (
                  <button
                    type="button"
                    onClick={onOpenRouteTab}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold"
                  >
                    <Compass className="size-3.5" /> Vollansicht &amp; Suche
                  </button>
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
                  placeholder="Laboe, Split, Ascona oder 54.37, 10.15"
                  className="min-h-11 flex-1 rounded-xl border border-line bg-surface-2 px-3 text-sm"
                />
                <button type="submit" className="min-h-11 rounded-xl bg-accent px-4 font-semibold">
                  {t.searchBtn}
                </button>
              </div>
              {searchErr && <div className="text-xs text-bad">{searchErr}</div>}
              <div className="space-y-1.5">
                {searchResults.map((r) => (
                  <div
                    key={r.name + r.lat}
                    className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs"
                  >
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <button
                      type="button"
                      onClick={() => addWaypointAt(r.name, r.lat, r.lon)}
                      className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 font-semibold"
                    >
                      <Plus className="size-3.5" /> WP
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        mapRef.current?.flyTo({ center: [r.lon, r.lat], zoom: 12.5 })
                        setPanel(null)
                      }}
                      className="min-h-8 shrink-0 rounded-lg border border-line bg-surface px-2.5"
                    >
                      Karte
                    </button>
                  </div>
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
              <dt className="text-muted">Kurs (HDG)</dt>
              <dd>{selectedVessel.heading != null ? `${Math.round(selectedVessel.heading)}°` : '–'}</dd>
              <dt className="text-muted">Typ / Flagge</dt><dd>{selectedVessel.shipType} {selectedVessel.flag}</dd>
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
      {/* Weltweit-AIS: offizielle VesselFinder-Einbettung über der Seekarte */}
      {vfOpen && revier === 'sea' && (
        <div className="absolute inset-0 z-40 flex flex-col bg-app/80 p-2 pb-20 backdrop-blur-sm lg:p-4 lg:pb-4">
          <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-2">
            <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 shadow-md">
              <span className="text-xs font-bold text-ink">Weltweit-AIS (VesselFinder)</span>
              <button
                type="button"
                onClick={() => {
                  vfDismissedRef.current = true
                  setVfOpen(false)
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink"
              >
                <X className="size-4" />
                Zurück zur Seekarte
              </button>
            </div>
            <VesselFinderEmbed
              getView={() => {
                const m = mapRef.current
                if (!m) return { lat: center.lat, lon: center.lon, zoom: 9 }
                const cc = m.getCenter()
                return { lat: cc.lat, lon: cc.lng, zoom: m.getZoom() }
              }}
              className="min-h-0 flex-1"
            />
          </div>
        </div>
      )}
    </div>
  )
}
