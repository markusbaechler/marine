import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import {
  Anchor,
  ArrowLeft,
  Check,
  Compass,
  Trash2,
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
  Pencil,
  Undo2,
  ArrowLeftRight,
  Ruler,
  Search,
  Ship,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Moon,
  Waves,
  Globe,
  Map as MapIcon,
  Wind,
  CloudRain,
  X,
} from 'lucide-react'
import { BottomSheet } from '../components/BottomSheet'
import { OfflinePackCard } from '../components/OfflinePackCard'
import { DiveConditionsSheet } from '../components/DiveConditionsSheet'
import { WORLD_DIVE_SITES, dedupeDiveSites, fetchOverpassDiveSites, filterDiveSites, getCachedGlobalDiveSites, loadCombinedDiveSites, searchDiveSites, type DiveDifficulty, type DiveSite, type DiveSiteType } from '../lib/diveSites'
import { loadAllWorldDives, loadWorldView, restoreCachedWorldDives, subscribeWorldDives } from '../lib/worldDives'
import { extractLandRingsFromFeatures, getVisibleWorldLandRings, getWorldLandRings, isPointOnLand, loadWorldLandRings, type WorldLandRing } from '../lib/worldLand'
import {
  cardinalDirection,
  classifyCurrentStrength,
  currentLegendStops,
  currentFilamentColors,
  currentWashRgba,
  getGridSummaryForHour,
  FALLBACK_LAND_POLYGONS,
  fetchViewportCoastAndReefs,
  fetchViewportCurrentGrid,
  type CoastAndReefData,
  sampleCurrentGridAt,
  strengthMeta,
  type ViewportCurrentGrid,
} from '../lib/oceanCurrents'
import { fetchOverpassSeaPois, formatPoiDistance, LAGO_SHORE_RULE, LAGO_SKIPPER_POIS, SEA_SKIPPER_POIS, windShelterHint, type SkipperPoi } from '../lib/skipperPois'
import { buildTripLogbookPrefill, formatElapsed } from '../lib/tripHelpers'
import { fetchWind, type WindNow } from '../lib/liveData'
import { TideChart } from '../components/TideChart'
import { useAnchorWatch } from '../hooks/useAnchorWatch'
import type { GeoFix, GeoStatus } from '../hooks/useGeoPosition'
import { useTripRecorder } from '../hooks/useTripRecorder'
import { useWakeLock } from '../hooks/useWakeLock'
import type { DisplayMode } from '../hooks/useThemeMode'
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
import { ESRI_CLEAR_TILES, registerEsriClearProtocol } from '../lib/esriClearProtocol'
import { MvChartFlowOverlay } from '../components/mv/MvChartFlowOverlay'
import { computeReefFlow, domainForView, streamlineCount, traceStreamlines, type ReefFlowField, type Streamline } from '../lib/mv/reefFlow'
import { loadReefTilesForBounds, obstaclesFromTiles, metresPerDegLon } from '../lib/mv/reefTiles'
import {
  bearingDeg,
  crossTrackErrorNm,
  distNm,
  formatDistance,
  formatLatLon,
  formatSpeed,
  isNearLagoMaggiore,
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
import { approachLineCoords, formatBearing, formatLegDistance, legToWaypoint } from '../lib/navLeg'
import {
  activeIndexAfterInsert,
  activeIndexAfterRemove,
  activeIndexAfterReverse,
  appendWaypoint,
  insertWaypointAt,
  legInfo,
  legMidpoint,
  moveWaypoint,
  removeWaypoint,
  renameWaypoint,
  reverseWaypoints,
  routeDistanceNm,
} from '../lib/routeEdit'
import { cogVectorLengthForZoomNm, courseDeviationDeg, destinationPoint, steeringSide } from '../lib/navCourse'
import { NAV_PREFS_EVENT, notifyNavPrefs, readKeepAwakePref, saveKeepAwakePref, shouldKeepScreenAwake } from '../lib/wakeLock'
import { evaluateAutoAdvance, readAutoAdvancePref, saveAutoAdvancePref } from '../lib/autoAdvance'
import {
  formatBearingLabel,
  formatLegLabel,
  formatMeasureTotal,
  measurePath,
  moveMeasurePoint,
} from '../lib/measure'

import type { LogbookPrefill } from './LogbuchScreen'


// Weite Zoomstufen: OSM-Raster zeigt Binnenseen blau und pixelige Treppenkuesten.
// Kacheln bis Zoom 7 werden anhand der Natural-Earth-Aussenringe nachgefaerbt,
// damit Binnenseen Landfarbe bekommen und die Kueste der Vektorkueste folgt.
let landFixProtocolReady = false
function ensureLandFixProtocol() {
  if (landFixProtocolReady || typeof maplibregl.addProtocol !== 'function') return
  landFixProtocolReady = true
  maplibregl.addProtocol('landfix', async (params) => {
    const raw = params.url.replace(/^landfix:\/\//, 'https://')
    const res = await fetch(raw)
    const buf = await res.arrayBuffer()
    const m = raw.match(/\/(\d+)\/(\d+)\/(\d+)\.png/)
    if (!m) return { data: buf }
    const z = Number(m[1])
    const tx = Number(m[2])
    const ty = Number(m[3])
    if (z > 7) return { data: buf }
    let rings = getWorldLandRings()
    if (!rings.length) rings = await loadWorldLandRings()
    if (!rings.length) return { data: buf }
    const cacheKey = z + '/' + tx + '/' + ty
    const cached = landFixCache.get(cacheKey)
    if (cached) return { data: cached.slice(0) }
    try {
      const bmp = await createImageBitmap(new Blob([buf]))
      const c = document.createElement('canvas')
      c.width = bmp.width
      c.height = bmp.height
      const ctx = c.getContext('2d', { willReadFrequently: true })
      if (!ctx) return { data: buf }
      ctx.drawImage(bmp, 0, 0)
      bmp.close()
      const img = ctx.getImageData(0, 0, c.width, c.height)
      const landMask = rasterizeLandMask(z, tx, ty, c.width, c.height, rings)
      recolorLowZoomBasemap(img, landMask)
      ctx.putImageData(img, 0, 0)
      const outBuf = await canvasPngBuffer(c)
      if (landFixCache.size > 96) {
        const first = landFixCache.keys().next().value
        if (first) landFixCache.delete(first)
      }
      landFixCache.set(cacheKey, outBuf)
      return { data: outBuf.slice(0) }
    } catch {
      return { data: buf }
    }
  })
}

const landFixCache = new Map<string, ArrayBuffer>()

function canvasPngBuffer(c: HTMLCanvasElement): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    c.toBlob((blob) => {
      if (!blob) reject(new Error('png'))
      else blob.arrayBuffer().then(resolve, reject)
    }, 'image/png')
  })
}

/** Rasterisiert Natural-Earth-Aussenringe einmal als Pfad statt Punkt-in-Polygon pro Pixel (~1 s/Kachel). */
function rasterizeLandMask(
  z: number,
  tx: number,
  ty: number,
  w: number,
  h: number,
  rings: WorldLandRing[],
): Uint8Array {
  const mask = new Uint8Array(w * h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return mask
  const n = 2 ** z
  const lonL = (tx / n) * 360 - 180
  const lonR = ((tx + 1) / n) * 360 - 180
  const yTop = ty / n
  const yBot = (ty + 1) / n
  const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI
  const north = latOf(yTop)
  const south = latOf(yBot)
  ctx.fillStyle = '#000'
  ctx.beginPath()
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i]
    const b = ring.b
    if (b[2] < lonL || b[0] > lonR || b[3] < south || b[1] > north) continue
    const p = ring.p
    if (p.length < 6) continue
    for (let k = 0; k < p.length; k += 2) {
      const lon = p[k]
      const lat = Math.max(-85.05, Math.min(85.05, p[k + 1]))
      const x = ((lon - lonL) / (lonR - lonL)) * w
      const latRad = (lat * Math.PI) / 180
      const merc = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2
      const y = ((merc - yTop) / (yBot - yTop)) * h
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
  }
  ctx.fill('nonzero')
  const pix = ctx.getImageData(0, 0, w, h).data
  for (let i = 0; i < w * h; i++) mask[i] = pix[i * 4 + 3] >= 128 ? 1 : 0
  return mask
}

function recolorLowZoomBasemap(img: ImageData, landMask: Uint8Array) {
  const w = img.width
  const h = img.height
  const data = img.data
  let lr = 0, lg = 0, lb = 0, ln = 0
  let wr = 0, wg = 0, wb = 0, wn = 0
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    const r = data[o], g = data[o + 1], b = data[o + 2]
    const landTone = r > 188 && g > 170 && b > 140 && r > b + 6 && g >= b - 2
    const blue = b > r + 16 && b >= g - 2 && b > 105
    if (landMask[i] && landTone) { lr += r; lg += g; lb += b; ln++ }
    if (!landMask[i] && blue) { wr += r; wg += g; wb += b; wn++ }
  }
  const landCol = ln ? [Math.round(lr / ln), Math.round(lg / ln), Math.round(lb / ln)] : [241, 232, 207]
  const waterCol = wn ? [Math.round(wr / wn), Math.round(wg / wn), Math.round(wb / wn)] : [186, 216, 232]
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    const r = data[o], g = data[o + 1], b = data[o + 2]
    const blue = b > r + 14 && b >= g - 4 && b > 95
    const landTone = r > 186 && g > 168 && b > 138 && r > b + 5 && g >= b - 4
    if (landMask[i] && blue) {
      data[o] = landCol[0]
      data[o + 1] = landCol[1]
      data[o + 2] = landCol[2]
    } else if (!landMask[i] && landTone) {
      data[o] = waterCol[0]
      data[o + 1] = waterCol[1]
      data[o + 2] = waterCol[2]
    }
  }
}

function worldLandToGeoJSON(rings: WorldLandRing[]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  for (const ring of rings) {
    const p = ring.p
    if (p.length < 6) continue
    const coords: [number, number][] = []
    for (let i = 0; i < p.length; i += 2) coords.push([p[i], p[i + 1]])
    const first = coords[0]
    const last = coords[coords.length - 1]
    if (first[0] !== last[0] || first[1] !== last[1]) coords.push([first[0], first[1]])
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } })
  }
  return { type: 'FeatureCollection', features }
}
const SEAMAP_STYLE = 'https://tiles.openwaters.io/seamap/style.json'

export type { ChartStyle } from '../lib/chartStyle'
import { CHART_STYLE_KEY as BASE_STYLE_KEY, normalizeChartStyle, type ChartStyle } from '../lib/chartStyle'
function readChartStyle(revier: string): ChartStyle {
  let v: string | null = null
  try {
    v = localStorage.getItem(BASE_STYLE_KEY + revier)
  } catch {}
  return normalizeChartStyle(v, revier)
}

// Reihenfolge = Zeichenreihenfolge: OSM unten, Esri-Bathymetrie darueber (nur weit draussen sichtbar), dann Seezeichen
// Reihenfolge = Zeichenreihenfolge: EOX Sentinel-2 (lueckenloser Untergrund), Esri World Imagery (hochaufgeloest), Esri-Beschriftung, dann Seezeichen
const RASTER_BASEMAP_LAYERS = ['bm-satellite', 'bm-esri', 'bm-sat-ref', 'bm-seamarks']
// Open Waters Seascape: Ebenen aus style.json, mit Praefix ss- in die bestehende Karte eingehaengt (kein setStyle, Overlays bleiben erhalten)
const SEASCAPE_PREFIX = 'ss-'
const SEASCAPE_LAYERS = ['ss-osm-base', 'ss-depth-shading', 'ss-depth-areas', 'ss-depth-hillshade', 'ss-contour-lines', 'ss-contour-labels', 'ss-soundings']
const SAFETY_DEPTHS = [1, 2, 3, 5, 10] as const
const SAFETY_KEY = 'marine:safety-depth-m'
function readSafetyDepth(): number {
  try {
    const v = Number(localStorage.getItem(SAFETY_KEY))
    if ((SAFETY_DEPTHS as readonly number[]).includes(v)) return v
  } catch {}
  return 3
}
const seascapeStyleCache = new Map<number, Promise<maplibregl.StyleSpecification>>()
function loadSeascapeStyle(safety: number): Promise<maplibregl.StyleSpecification> {
  let pr = seascapeStyleCache.get(safety)
  if (!pr) {
    pr = fetch('https://tiles.openwaters.io/seascape/style.json?unit=m&safety=' + safety).then((r) => {
      if (!r.ok) throw new Error('seascape ' + r.status)
      return r.json() as Promise<maplibregl.StyleSpecification>
    })
    pr.catch(() => seascapeStyleCache.delete(safety))
    seascapeStyleCache.set(safety, pr)
  }
  return pr
}
const CUSTOM_SOURCES = ['own', 'track', 'measure', 'route', 'route-legs', 'approach', 'cog-vector', 'anchor-ring', 'anchor-trail', 'pois', 'zones', 'ais', 'reef-outlines', 'dive-sites']

/** Standard-Start Meer: Elba · Mittelmeer */
const SEA_START: LatLon = { lat: 42.814, lon: 10.331 }
const LAGO_START: LatLon = { lat: 46.08, lon: 8.71 }
const DIVE_START: LatLon = { lat: 3.56, lon: 72.90 }

type ToolPanel = null | 'layers' | 'nav' | 'measure' | 'route' | 'tides' | 'anchor' | 'search' | 'navsettings'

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
  flyTarget: { lat: number; lon: number; zoom?: number; vesselMmsi?: string; diveSiteId?: string; nonce: number } | null
  // Native navigation & cross-tab triggers
  onGoHome?: () => void
  dropWaypointRequest?: number
  editRouteRequest?: number
  layerPresetRequest?: { layer: 'wind' | 'radar'; nonce: number } | null
  openToolRequest?: { panel: 'anchor' | 'nav'; nonce: number } | null
  // Darstellung (Hell / Daemmerung / Nacht) direkt aus der Karte
  mode?: DisplayMode
  onModeChange?: (m: DisplayMode) => void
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

/** Erzeugt einen scharfen Strömungspfeil (nach oben = 0° Nord, wird per icon-rotate gedreht) */
function createDiveArrowIcon(fillColor: string): { width: number; height: number; data: Uint8Array } {
  const size = 44
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = fillColor
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)'
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(22, 8)
  ctx.lineTo(32, 24)
  ctx.lineTo(25.5, 24)
  ctx.lineTo(25.5, 35)
  ctx.lineTo(18.5, 35)
  ctx.lineTo(18.5, 24)
  ctx.lineTo(12, 24)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  const img = ctx.getImageData(0, 0, size, size)
  return { width: size, height: size, data: new Uint8Array(img.data.buffer) }
}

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

  onAisStatusChange,
  vessels,
  onVesselsChange,
  flyTarget,
  onGoHome,
  dropWaypointRequest,
  editRouteRequest,
  layerPresetRequest,
  openToolRequest,
  mode,
  onModeChange,
}: ChartScreenProps) {
  const t = I18N[lang]
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const [mapError, setMapError] = useState<string | null>(() => {
    try {
      const c = document.createElement('canvas')
      return window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))
        ? null
        : lang === 'de'
          ? 'Karte ohne WebGL nicht verfügbar.'
          : 'Chart unavailable without WebGL.'
    } catch {
      return lang === 'de' ? 'Karte ohne WebGL nicht verfügbar.' : 'Chart unavailable without WebGL.'
    }
  })
  const [mapRetryKey, setMapRetryKey] = useState(0)
  const windCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const currentCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const precipCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const onChartViewChangeRef = useRef(onChartViewChange)
  onChartViewChangeRef.current = onChartViewChange

  const [mapReady, setMapReady] = useState(false)
  const [center, setCenter] = useState<LatLon>(revier === 'lago' ? LAGO_START : revier === 'dive' ? DIVE_START : SEA_START)
  const [follow, setFollow] = useState(false)
  const autoCenteredRef = useRef(false)
  // Lago: Nutzer hat die Lago-Karte selbst verschoben/gesucht oder bewusst per GPS/«Hier» positioniert
  const lagoUserMovedRef = useRef(false)
  const userMovedMapRef = useRef(false)
  const [secureCtx] = useState(() => typeof window === 'undefined' || window.isSecureContext !== false)
  const [gpsMsgDismissed, setGpsMsgDismissed] = useState(false)
  const [manualFix, setManualFix] = useState<LatLon | null>(null)
  const [panel, setPanel] = useState<ToolPanel>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [tileCacheNote, setTileCacheNote] = useState<string | null>(null)
  const [viewportTick, setViewportTick] = useState(0)
  const scaleCtrlRef = useRef<maplibregl.ScaleControl | null>(null)
  const revierRef = useRef<Revier>(revier)
  revierRef.current = revier
  const revierViewsRef = useRef<Record<Revier, { center: [number, number]; zoom: number }>>({
    sea: { center: [SEA_START.lon, SEA_START.lat], zoom: 10.2 },
    lago: { center: [LAGO_START.lon, LAGO_START.lat], zoom: 10.6 },
    dive: { center: [DIVE_START.lon, DIVE_START.lat], zoom: 10.6 },
  })
  const isMarine = revier === 'sea' || revier === 'dive'

  // Explicit tap-to-drop mode (so normal panning NEVER accidentally adds waypoints!)
  const [dropWaypointMode, setDropWaypointMode] = useState(false)
  const [navIndex, setNavIndex] = useState(0)
  // Live-Bearbeiten der Route direkt auf der Karte
  const [editRouteMode, setEditRouteMode] = useState(false)
  const editRouteModeRef = useRef(false)
  editRouteModeRef.current = editRouteMode
  const [undoStack, setUndoStack] = useState<Waypoint[][]>([])
  const [selectedWpId, setSelectedWpId] = useState<string | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !map.getLayer('route-leg-labels')) return
    try {
      map.setLayoutProperty('route-leg-labels', 'visibility', editRouteMode ? 'none' : 'visible')
    } catch {}
  }, [mapReady, editRouteMode])
  const [wpNameDraft, setWpNameDraft] = useState('')
  const wpMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map())
  const midMarkersRef = useRef<maplibregl.Marker[]>([])
  const draggingRef = useRef(false)
  const dragWpRef = useRef<Waypoint[] | null>(null)

  // Layers (Wind-Simulation standardmaessig AUS, damit die Seekarte frei bleibt)
  const [layers, setLayers] = useState({
    depths: true,
    seamarks: true,
    wind: false,
    radar: false,
    clouds: false,
    pois: true,
    seaPois: true,
    zones: true,
    currents: revier === 'dive',
    diveSites: revier === 'dive',
  })
  const [currentGrid, setCurrentGrid] = useState<ViewportCurrentGrid | null>(null)
  const currentGridRef = useRef<ViewportCurrentGrid | null>(null)
  currentGridRef.current = currentGrid
  const [currentHourIdx, setCurrentHourIdx] = useState(0)
  const [chartFlow, setChartFlow] = useState<{ field: ReefFlowField; lines: Streamline[]; lat: number; lon: number } | null>(null)
  const [chartFlowZoomOk, setChartFlowZoomOk] = useState(true)
  const currentHourIdxRef = useRef(0)
  currentHourIdxRef.current = currentHourIdx
  const [currentPlaying, setCurrentPlaying] = useState(false)
  const [scrubberExpanded, setScrubberExpanded] = useState(false)
  const [selectedDiveSite, setSelectedDiveSite] = useState<DiveSite | null>(null)
  const [globalDiveSites, setGlobalDiveSites] = useState<DiveSite[]>(() => getCachedGlobalDiveSites())
  const globalDiveSitesRef = useRef<DiveSite[]>(WORLD_DIVE_SITES)
  globalDiveSitesRef.current = globalDiveSites
  const [diveTypeFilter, setDiveTypeFilter] = useState<DiveSiteType | 'all'>('all')
  const [diveDiffFilter, setDiveDiffFilter] = useState<DiveDifficulty | 'all'>('all')
  const [overpassDiveSites, setOverpassDiveSites] = useState<DiveSite[]>([])
  const worldDedupeCache = useRef<{ global: DiveSite[]; osm: DiveSite[]; result: DiveSite[] } | null>(null)
  const overpassDiveSitesRef = useRef<DiveSite[]>([])
  overpassDiveSitesRef.current = overpassDiveSites
  useEffect(() => {
    if (!isMarine || !layers.diveSites) return
    let active = true
    const sync = () => {
      if (!active) return
      const all = getCachedGlobalDiveSites()
      if (all.length >= WORLD_DIVE_SITES.length) setGlobalDiveSites(all)
    }
    loadCombinedDiveSites().then(() => {
      if (!active) return
      sync()
      void restoreCachedWorldDives()
    }).catch(() => undefined)
    const unsubscribe = subscribeWorldDives(sync)
    return () => { active = false; unsubscribe() }
  }, [isMarine, layers.diveSites])
  const [coastData, setCoastData] = useState<CoastAndReefData>({ landPolygons: FALLBACK_LAND_POLYGONS, reefOutlines: [], fetchedAt: 0 })
  const coastDataRef = useRef<CoastAndReefData>(coastData)
  coastDataRef.current = coastData
  const worldLandRef = useRef<WorldLandRing[]>([])
  const vectorLandRef = useRef<WorldLandRing[]>([])
  useEffect(() => {
    if (!isMarine || !layers.currents) return
    loadWorldLandRings().then((rings) => {
      worldLandRef.current = rings
    })
  }, [revier, layers.currents])
  const [selectedSkipperPoi, setSelectedSkipperPoi] = useState<SkipperPoi | null>(null)
  const [overpassPois, setOverpassPois] = useState<SkipperPoi[]>([])
  const overpassPoisRef = useRef<SkipperPoi[]>([])
  overpassPoisRef.current = overpassPois
  const [tripWindSnap, setTripWindSnap] = useState<WindNow | null>(null)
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
  const [chartStyle, setChartStyleState] = useState<ChartStyle>(() => readChartStyle(revier))
  const chartStyleRef = useRef<ChartStyle>(chartStyle)
  chartStyleRef.current = chartStyle
  const baseLayerIdsRef = useRef<string[]>([])
  const [safetyDepth, setSafetyDepthState] = useState<number>(() => readSafetyDepth())
  const setSafetyDepth = (m: number) => {
    setSafetyDepthState(m)
    try {
      localStorage.setItem(SAFETY_KEY, String(m))
    } catch {}
  }
  const setChartStyle = (st: ChartStyle) => {
    setChartStyleState(st)
    try {
      localStorage.setItem(BASE_STYLE_KEY + revierRef.current, st)
    } catch {}
  }
  const [selectedSeamark, setSelectedSeamark] = useState<Record<string, string> | null>(null)

  // Measure
  const [measurePts, setMeasurePts] = useState<LatLon[]>([])
  const [measureMode, setMeasureMode] = useState(false)
  const measureModeRef = useRef(false)
  measureModeRef.current = measureMode
  const measurePtsRef = useRef<LatLon[]>([])
  measurePtsRef.current = measurePts
  const measureMarkersRef = useRef<maplibregl.Marker[]>([])
  const measureDraggingRef = useRef(false)
  const measureDragPtsRef = useRef<LatLon[] | null>(null)
  const [useWaterRoute, setUseWaterRoute] = useState(false)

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
  const [keepAwake, setKeepAwake] = useState<boolean>(() => readKeepAwakePref())
  const toggleKeepAwake = () => {
    setKeepAwake((v) => {
      const next = !v
      saveKeepAwakePref(next)
      notifyNavPrefs()
      return next
    })
  }
  useEffect(() => {
    const sync = () => {
      setKeepAwake(readKeepAwakePref())
      setAutoAdvance(readAutoAdvancePref())
    }
    window.addEventListener(NAV_PREFS_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(NAV_PREFS_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const wakeActive = shouldKeepScreenAwake({ userPref: keepAwake, anchorWatching: anchor.watching, tripRecording: trip.recording })
  const wakeLocked = useWakeLock(wakeActive)

  // «Kurs oben» (Course-Up) Kartenausrichtung
  const [courseUp, setCourseUp] = useState(false)
  const userInteractingRef = useRef(false)

  // Auto-Weiter zum naechsten Wegpunkt (100 m Ankunftsradius)
  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => readAutoAdvancePref())
  const [autoToast, setAutoToast] = useState<string | null>(null)
  const lastArrivedIdRef = useRef<string | null>(null)
  const autoToastTimerRef = useRef<number | null>(null)
  const toggleAutoAdvance = () => {
    setAutoAdvance((v) => {
      const next = !v
      saveAutoAdvancePref(next)
      notifyNavPrefs()
      return next
    })
  }
  useEffect(() => {
    lastArrivedIdRef.current = null
  }, [waypoints])
  useEffect(() => {
    if (!fix || !waypoints.length || !autoAdvance) return
    const decision = evaluateAutoAdvance({
      pos: fix,
      waypoints,
      activeIndex: navIndex,
      enabled: autoAdvance,
      lastArrivedId: lastArrivedIdRef.current,
    })
    if (decision.action === 'none') return
    lastArrivedIdRef.current = decision.reachedWp.id
    let msg = ''
    if (decision.action === 'advance') {
      setNavIndex(decision.nextIndex)
      const nextLabel = decision.nextWp.name || `WP ${decision.nextIndex + 1}`
      msg = lang === 'de'
        ? `Wegpunkt ${navIndex + 1} erreicht → Weiter zu ${nextLabel}`
        : `Waypoint ${navIndex + 1} reached → Next: ${nextLabel}`
    } else {
      const finalLabel = decision.reachedWp.name || `WP ${navIndex + 1}`
      msg = lang === 'de' ? `Ziel erreicht: ${finalLabel}` : `Destination reached: ${finalLabel}`
    }
    setAutoToast(msg)
    try { navigator.vibrate?.([120, 60, 120]) } catch {}
    if (autoToastTimerRef.current != null) window.clearTimeout(autoToastTimerRef.current)
    autoToastTimerRef.current = window.setTimeout(() => setAutoToast(null), 4000)
  }, [fix, waypoints, navIndex, autoAdvance, lang])

  useEffect(() => {
    onKeepAliveChange(anchor.watching || trip.recording)
  }, [anchor.watching, trip.recording, onKeepAliveChange])



  const ownPos: LatLon | null = fix ? { lat: fix.lat, lon: fix.lon } : manualFix

  // External fly-to request (e.g. tap vessel in ShipsScreen or "Auf Karte" in RouteScreen)
  useEffect(() => {
    if (!flyTarget || !mapRef.current) return
    userMovedMapRef.current = true
    setFollow(false)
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
    setChartStyleState(readChartStyle(revier))
    setFollow(false)
    if (revier === 'dive') {
      setLayers((prev) => ({ ...prev, currents: true, diveSites: true }))
    } else if (revier === 'sea') {
      setLayers((prev) => ({ ...prev, currents: false, diveSites: false }))
    }
    try {
      const zMin = revier === 'dive' ? 5.5 : 7.5
      for (const lid of ['dive-sites-clusters', 'dive-sites-cluster-count', 'dive-sites-circle', 'dive-sites-symbol']) {
        if (map.getLayer(lid)) map.setLayerZoomRange(lid, zMin, 24)
      }
    } catch {}
    let saved = revierViewsRef.current[revier]
    if (revier === 'lago' && !lagoUserMovedRef.current && !isNearLagoMaggiore(saved.center[1], saved.center[0])) {
      saved = { center: [LAGO_START.lon, LAGO_START.lat], zoom: 10.6 }
      revierViewsRef.current.lago = saved
    }
    map.jumpTo({ center: saved.center, zoom: saved.zoom })
  }, [revier])

  // Initialize MapLibre
  useEffect(() => {
    if (mapError || !mapContainerRef.current || mapRef.current) return
    const start = revier === 'lago' ? LAGO_START : revier === 'dive' ? DIVE_START : SEA_START
    ensureLandFixProtocol()
    registerEsriClearProtocol()
    let map: maplibregl.Map
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: SEAMAP_STYLE,
        center: [start.lon, start.lat],
        zoom: revier === 'lago' ? 10.6 : revier === 'dive' ? 10.6 : 10.2,
        attributionControl: false,
      })
    } catch (err) {
      setMapError(err instanceof Error ? err.message : lang === 'de' ? 'Karte ohne WebGL nicht verfügbar.' : 'Chart unavailable without WebGL.')
      return
    }
    const mapCanvas = map.getCanvas()
    const onWebglLost = (e: Event) => {
      e.preventDefault()
      setMapError(
        lang === 'de'
          ? 'Karten-Grafik unterbrochen (WebGL-Kontext verloren).'
          : 'Chart graphics interrupted (WebGL context lost).',
      )
    }
    const onWebglRestored = () => {
      setMapError(null)
    }
    mapCanvas.addEventListener('webglcontextlost', onWebglLost, false)
    mapCanvas.addEventListener('webglcontextrestored', onWebglRestored, false)
    const scaleCtrl = new maplibregl.ScaleControl({ unit: revier === 'lago' ? 'metric' : 'nautical' })
    scaleCtrlRef.current = scaleCtrl
    map.addControl(scaleCtrl, 'top-left')

    map.on('load', async () => {
      for (const cat of VESSEL_CATEGORIES) {
        const id = `ais-${cat}`
        if (!map.hasImage(id)) {
          map.addImage(id, createShipIcon(VESSEL_COLORS[cat], cat === 'aton' ? 'aton' : 'vessel'), { pixelRatio: 2 })
        }
      }
      if (!map.hasImage('ais-stale')) {
        map.addImage('ais-stale', createShipIcon('#94a3b8', 'vessel'), { pixelRatio: 2 })
      }
      for (const st of ['weak', 'moderate', 'strong', 'very_strong'] as const) {
        const id = 'dive-arrow-' + st
        if (!map.hasImage(id)) {
          map.addImage(id, createDiveArrowIcon(strengthMeta(st, 'de').color), { pixelRatio: 2 })
        }
      }

      // Basiskarten: Esri Ozean-Bathymetrie / Esri Satellit + OpenSeaMap-Seezeichen (unter allen Overlays)
      baseLayerIdsRef.current = (map.getStyle().layers ?? []).map((l) => l.id)
      // Esri World Imagery: hochaufgeloest bis Zoom 19; EOX Sentinel-2 liegt darunter als lueckenloser Untergrund
      map.addSource('bm-esri', { type: 'raster', tiles: [ESRI_CLEAR_TILES], tileSize: 256, maxzoom: 10, attribution: 'Esri, Maxar, Earthstar Geographics' })
      map.addSource('bm-satellite', { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 15, attribution: 'Sentinel-2 cloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2021)' })
      map.addSource('bm-sat-ref', { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Esri' })
      map.addSource('bm-seamarks', { type: 'raster', tiles: ['https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 18, attribution: 'OpenSeaMap' })
      // Normale Landkarte: OpenStreetMap Standard (frei, ohne API-Key)
      map.addSource('bm-land', { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap-Mitwirkende' })
      for (const id of RASTER_BASEMAP_LAYERS) {
        map.addLayer({
          id,
          type: 'raster',
          source: id,
          layout: { visibility: 'none' },
          paint: {
            'raster-fade-duration': 180,
            ...(id === 'bm-sat-ref' ? { 'raster-opacity': 0.85 } : {}),
          },
        })
      }
      map.addLayer(
        { id: 'bm-land', type: 'raster', source: 'bm-land', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 180 } },
        'bm-seamarks',
      )

      // Open Waters Seascape (Standard-Seekarte im Meer): OSM + Tiefenschattierung, Tiefenlinien, Lotungen; Sicherheitstiefe spaeter per Paint
      try {
        const ss = await loadSeascapeStyle(readSafetyDepth())
        for (const [sid, src] of Object.entries(ss.sources)) {
          const id = SEASCAPE_PREFIX + sid
          if (!map.getSource(id)) map.addSource(id, src as maplibregl.SourceSpecification)
        }
        for (const l of ss.layers) {
          if (!(l as { source?: string }).source) continue
          if ((l.layout as { visibility?: string } | undefined)?.visibility === 'none') continue
          const id = SEASCAPE_PREFIX + l.id
          if (map.getLayer(id)) continue
          const layer = { ...l, id, source: SEASCAPE_PREFIX + (l as { source: string }).source, layout: { ...(l.layout ?? {}), visibility: 'none' } }
          map.addLayer(layer as maplibregl.LayerSpecification, 'bm-seamarks')
        }
        const osmSrc = map.getSource('ss-osm') as maplibregl.RasterTileSource | undefined
        if (osmSrc && typeof osmSrc.setTiles === 'function') {
          osmSrc.setTiles(['landfix://tile.openstreetmap.org/{z}/{x}/{y}.png'])
        }
      } catch {}

      // Unsichtbare Vektor-Landmaske (Open Waters seamap/land, Zoom 0-22 weltweit) fuer pixelgenaues Stroemungs-Clipping auf allen Basiskarten
      if (map.getSource('seamap') && !map.getLayer('current-land-probe')) {
        map.addLayer({
          id: 'current-land-probe',
          type: 'fill',
          source: 'seamap',
          'source-layer': 'land',
          paint: { 'fill-color': '#000000', 'fill-opacity': 0.001 },
        })
      }

      // Weite Zoomstufen: Tiefen-Relief (nearest) zeichnet Binnenseen blau und Treppenkuesten.
      // Natural-Earth-Aussenringe decken Land bis Zoom 8 mit Landfarbe ab, Beschriftung bleibt darunter lesbar wenn Deckkraft < 1.
      if (!map.getSource('world-land-cover')) {
        map.addSource('world-land-cover', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      }
      if (!map.getLayer('world-land-cover')) {
        map.addLayer({
          id: 'world-land-cover',
          type: 'fill',
          source: 'world-land-cover',
          maxzoom: 8,
          paint: {
            'fill-color': '#f1e8cf',
            'fill-opacity': 0,
            'fill-antialias': true,
          },
        })
      }
      loadWorldLandRings().then((rings) => {
        const src = map.getSource('world-land-cover') as maplibregl.GeoJSONSource | undefined
        if (src && rings.length) src.setData(worldLandToGeoJSON(rings))
      })
      if (map.getLayer('ss-depth-shading')) {
        try { map.setPaintProperty('ss-depth-shading', 'resampling', 'linear') } catch {}
      }

      const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
      for (const src of CUSTOM_SOURCES) {
        if (src === 'dive-sites') {
          map.addSource(src, { type: 'geojson', data: emptyFc, cluster: true, clusterRadius: 36, clusterMaxZoom: 11 })
        } else {
          map.addSource(src, { type: 'geojson', data: emptyFc })
        }
      }

      // Anfahrtsschenkel: eigene Position -> WP 1 (gestrichelt)
      map.addLayer({
        id: 'approach-casing',
        type: 'line',
        source: 'approach',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.95 },
      })
      map.addLayer({
        id: 'approach-line',
        type: 'line',
        source: 'approach',
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': '#00e5ff', 'line-width': 4, 'line-dasharray': [2.2, 1.6] },
      })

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
        id: 'measure-casing',
        type: 'line',
        source: 'measure',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 },
      })
      map.addLayer({
        id: 'measure-line',
        type: 'line',
        source: 'measure',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#c026d3', 'line-width': 3.5, 'line-dasharray': [2, 1.6] },
      })
      map.addLayer({
        id: 'measure-pts',
        type: 'circle',
        source: 'measure',
        filter: ['==', ['get', 'kind'], 'none'],
        paint: { 'circle-radius': 4, 'circle-color': '#c026d3', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' },
      })
      map.addLayer({
        id: 'measure-leg-labels',
        type: 'symbol',
        source: 'measure',
        filter: ['==', ['get', 'kind'], 'leg'],
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans SemiBold'],
          'text-size': 11.5,
          'text-offset': [0, -0.9],
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#86198f', 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 },
      })

      map.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'route',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.95 },
      })
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ff5a1f', 'line-width': 5 },
      })
      map.addLayer({
        id: 'route-pts',
        type: 'circle',
        source: 'route',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 12,
          'circle-color': ['case', ['==', ['get', 'active'], true], '#f2b705', '#ff5a1f'],
          'circle-stroke-width': 3,
          'circle-stroke-color': '#fff',
        },
      })
      map.addLayer({
        id: 'route-labels',
        type: 'symbol',
        source: 'route',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': ['to-string', ['get', 'idx']],
          'text-font': ['Noto Sans SemiBold'],
          'text-size': 13,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#7a2400',
          'text-halo-width': 1,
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

      // Dezente goldene Riff- & Insel-Konturen im Meer (wie Tauchkarte)
      map.addLayer({
        id: 'reef-outlines-line',
        type: 'line',
        source: 'reef-outlines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#facc15',
          'line-width': 1.4,
          'line-opacity': 0.72,
        },
      })

      // Tauchplaetze: im Tauchen-Modus ab Zoom 5.5 geclustert, im Meer-Modus ab Zoom 7.5
      const diveMinZoom = revierRef.current === 'dive' ? 5.5 : 7.5
      map.addLayer({
        id: 'dive-sites-clusters',
        type: 'circle',
        source: 'dive-sites',
        minzoom: diveMinZoom,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#0d9488',
          'circle-radius': ['step', ['get', 'point_count'], 15, 10, 18, 25, 21],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.92,
        },
      })
      map.addLayer({
        id: 'dive-sites-cluster-count',
        type: 'symbol',
        source: 'dive-sites',
        minzoom: diveMinZoom,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
        },
      })
      map.addLayer({
        id: 'dive-sites-circle',
        type: 'circle',
        source: 'dive-sites',
        minzoom: diveMinZoom,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 5.5, 11, 8.5, 13, 12.5],
          'circle-color': 'rgba(15, 23, 42, 0.78)',
          'circle-stroke-width': 1.9,
          'circle-stroke-color': ['get', 'ring'],
        },
      })
      map.addLayer({
        id: 'dive-sites-symbol',
        type: 'symbol',
        source: 'dive-sites',
        minzoom: diveMinZoom,
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.36, 11, 0.54, 13, 0.78],
          'icon-rotate': ['get', 'dir'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'text-field': ['step', ['zoom'], '', 11.2, ['get', 'name']],
          'text-font': ['Noto Sans SemiBold'],
          'text-size': 11,
          'text-offset': [0, 1.7],
          'text-optional': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#0f172a',
          'text-halo-width': 2,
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
          'circle-opacity': ['case', ['==', ['get', 'hasHdg'], true], 0, 1],
          'circle-stroke-opacity': ['case', ['==', ['get', 'hasHdg'], true], 0, 1],
        },
      })

      // Bootspfeil fuer Kurs ueber Grund (zeigt in Fahrtrichtung)
      if (!map.hasImage('own-boat')) {
        const size = 48
        const c = document.createElement('canvas')
        c.width = size
        c.height = size
        const ctx = c.getContext('2d')!
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(24, 3)
        ctx.lineTo(41, 43)
        ctx.lineTo(24, 34)
        ctx.lineTo(7, 43)
        ctx.closePath()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 7
        ctx.stroke()
        ctx.fillStyle = '#e11d48'
        ctx.fill()
        ctx.strokeStyle = '#7f0d2a'
        ctx.lineWidth = 1.5
        ctx.stroke()
        const img = ctx.getImageData(0, 0, size, size)
        map.addImage('own-boat', { width: size, height: size, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 })
      }
      // Aktives Ziel: heller Cyan-Ring
      map.addLayer({
        id: 'route-active-ring',
        type: 'circle',
        source: 'route',
        filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'target'], true]],
        paint: { 'circle-radius': 19, 'circle-color': 'rgba(0,229,255,0.18)', 'circle-stroke-color': '#00e5ff', 'circle-stroke-width': 3.5 },
      }, 'route-casing')
      // Schenkel-Beschriftung (Distanz · Kurs)
      map.addLayer({
        id: 'route-leg-labels',
        type: 'symbol',
        source: 'route-legs',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans SemiBold'],
          'text-size': 11,
          'text-offset': [0, 1.1],
          'text-allow-overlap': false,
        },
        paint: { 'text-color': '#7a2400', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      })
      // COG-Vorausvektor (weisse Kontur + kraeftige rote gestrichelte Linie)
      map.addLayer({
        id: 'cog-vector-casing',
        type: 'line',
        source: 'cog-vector',
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.9 },
      })
      map.addLayer({
        id: 'cog-vector-line',
        type: 'line',
        source: 'cog-vector',
        layout: { 'line-cap': 'butt' },
        paint: { 'line-color': '#e11d48', 'line-width': 3.2, 'line-dasharray': [2.2, 1.5], 'line-opacity': 0.98 },
      })
      map.addLayer({
        id: 'own-boat',
        type: 'symbol',
        source: 'own',
        filter: ['==', ['get', 'hasHdg'], true],
        layout: { 'icon-image': 'own-boat', 'icon-rotate': ['get', 'hdg'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
      })
      map.setPaintProperty('own-pt', 'circle-opacity', 1)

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

    map.on('dragstart', () => {
      setFollow(false)
      userMovedMapRef.current = true
      if (revierRef.current === 'lago') lagoUserMovedRef.current = true
    })

    const ro = new ResizeObserver(() => {
      const el = mapContainerRef.current
      if (el && el.clientWidth > 0 && el.clientHeight > 0) {
        map.resize()
      }
    })
    ro.observe(mapContainerRef.current)

    mapRef.current = map
    return () => {
      mapCanvas.removeEventListener('webglcontextlost', onWebglLost, false)
      mapCanvas.removeEventListener('webglcontextrestored', onWebglRestored, false)
      ro.disconnect()
      scaleCtrlRef.current = null
      map.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [mapError, mapRetryKey])

  // Resize MapLibre cleanly whenever chart tab becomes visible (fixes display:none mount)
  useEffect(() => {
    if (!visible || !mapReady || !mapRef.current) return
    const map = mapRef.current
    map.resize()
    // Lago: Falls ein entfernter GPS-Fix die (versteckt gemountete) Karte weggezogen hat,
    // beim Einblenden wieder auf den Lago Maggiore zentrieren – ausser der Nutzer hat selbst bewegt.
    if (revierRef.current === 'lago' && !lagoUserMovedRef.current) {
      const c = map.getCenter()
      if (!isNearLagoMaggiore(c.lat, c.lng)) {
        setFollow(false)
        map.jumpTo({ center: [LAGO_START.lon, LAGO_START.lat], zoom: 10.6 })
      }
    }
    const raf = requestAnimationFrame(() => mapRef.current?.resize())
    return () => cancelAnimationFrame(raf)
  }, [visible, mapReady])

  // v48: Bei jedem Öffnen der Karte automatisch auf die GPS-Position ausrichten.
  // Ausnahme: Ein gezielter Sprung (z. B. «Auf Karte zeigen») hat Vorrang. Ohne Fix bleibt der bisherige Ausschnitt.
  const openHandledRef = useRef(false)
  const flyNonceAtHideRef = useRef<number | null>(null)
  const fixRef = useRef(fix)
  fixRef.current = fix
  const flyTargetRef = useRef(flyTarget)
  flyTargetRef.current = flyTarget
  const pendingOpenCenterRef = useRef(false)
  const centerOnGpsForOpen = () => {
    const map = mapRef.current
    const f = fixRef.current
    if (!map || !f) return false
    if (revierRef.current === 'lago' && !isNearLagoMaggiore(f.lat, f.lon)) return true
    autoCenteredRef.current = true
    setFollow(true)
    map.jumpTo({ center: [f.lon, f.lat], zoom: Math.max(map.getZoom(), 12.5) })
    return true
  }
  useEffect(() => {
    if (!visible) {
      if (openHandledRef.current) flyNonceAtHideRef.current = flyTargetRef.current?.nonce ?? null
      openHandledRef.current = false
      pendingOpenCenterRef.current = false
      return
    }
    if (openHandledRef.current || !mapReady || !mapRef.current) return
    openHandledRef.current = true
    const ft = flyTargetRef.current
    if (ft && ft.nonce !== flyNonceAtHideRef.current) return
    if (!centerOnGpsForOpen()) pendingOpenCenterRef.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, mapReady])
  // Fix kommt erst nach dem Öffnen: dann einmalig ausrichten, ausser der Nutzer hat inzwischen selbst verschoben.
  useEffect(() => {
    if (!pendingOpenCenterRef.current || !fix || !visible || !mapReady) return
    pendingOpenCenterRef.current = false
    if (userMovedMapRef.current) return
    centerOnGpsForOpen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, visible, mapReady])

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

  // Unterwasserstroemungs-Raster im Meer abrufen (Open-Meteo Marine Batch, 30-Min-Cache)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !visible || !isMarine || (!layers.currents && !layers.diveSites)) return
    let cancelled = false
    let timer: number | undefined
    const load = () => {
      const b = map.getBounds()
      fetchViewportCurrentGrid({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() }, { zoom: map.getZoom() })
        .then((g) => {
          if (!cancelled) setCurrentGrid(g)
        })
        .catch(() => undefined)
    }
    const schedule = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(load, 550)
    }
    load()
    map.on('moveend', schedule)
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
      map.off('moveend', schedule)
    }
  }, [mapReady, visible, revier, layers.currents, layers.diveSites])

  // InDive-Weltatlas: nur Regionen im sichtbaren Kartenausschnitt nachladen.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !visible || !isMarine || !layers.diveSites) return
    let timer: number | undefined
    const load = () => {
      try {
        const minZoom = revierRef.current === 'dive' ? 5.5 : 7.5
        if (map.getZoom() < minZoom) return
        const b = map.getBounds()
        void loadCombinedDiveSites().then(() => loadWorldView({
          south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast(),
        })).catch(() => undefined)
      } catch { /* Karte wurde zwischenzeitlich entfernt */ }
    }
    const schedule = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(load, 300)
    }
    schedule()
    map.on('moveend', schedule)
    return () => {
      if (timer) window.clearTimeout(timer)
      map.off('moveend', schedule)
    }
  }, [mapReady, visible, revier, isMarine, layers.diveSites])

  // Optionaler OSM-Overpass-Abruf fuer weitere Tauchplaetze weltweit (gecacht)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !visible || !isMarine || !layers.diveSites) return
    let cancelled = false
    let timer: number | undefined
    const load = () => {
      if (map.getZoom() < 9) return
      const b = map.getBounds()
      fetchOverpassDiveSites({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() })
        .then((sites) => {
          if (!cancelled && sites.length) setOverpassDiveSites(sites)
        })
        .catch(() => undefined)
    }
    const schedule = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(load, 900)
    }
    schedule()
    map.on('moveend', schedule)
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
      map.off('moveend', schedule)
    }
  }, [mapReady, visible, revier, layers.diveSites])

  // GeoJSON-Daten fuer Tauchplaetze inkl. Live-Stroemungsrichtung & Staerke-Ring
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const src = map.getSource('dive-sites') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    if (!isMarine || !layers.diveSites) {
      src.setData({ type: 'FeatureCollection', features: [] })
      return
    }
    const dedupe = worldDedupeCache.current
    const mergedSites = dedupe && dedupe.global === globalDiveSites && dedupe.osm === overpassDiveSites
      ? dedupe.result
      : dedupeDiveSites(globalDiveSites, overpassDiveSites)
    worldDedupeCache.current = { global: globalDiveSites, osm: overpassDiveSites, result: mergedSites }
    const activeSites = revier === 'dive' ? filterDiveSites(mergedSites, { type: diveTypeFilter, difficulty: diveDiffFilter }) : mergedSites
    const features: GeoJSON.Feature[] = []
    for (const site of activeSites) {
      const sample = currentGrid ? sampleCurrentGridAt(currentGrid, site.lat, site.lon, currentHourIdx) : null
      const spd = sample ? sample.speedKn : 0.5
      const dir = sample ? sample.directionDeg : 270
      const st = classifyCurrentStrength(spd)
      const meta = strengthMeta(st, 'de')
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [site.lon, site.lat] },
        properties: {
          id: site.id,
          name: site.name,
          dir: Math.round(dir),
          ring: meta.ringColor,
          icon: 'dive-arrow-' + st,
        },
      })
    }
    src.setData({ type: 'FeatureCollection', features })
  }, [mapReady, revier, isMarine, layers.diveSites, currentGrid, currentHourIdx, globalDiveSites, overpassDiveSites, diveTypeFilter, diveDiffFilter])

  // OSM-Kuesten- & Riffpolygone fuer Land-Maskierung (nie Stroemung ueber Inseln!) + goldene Riff-Konturen
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !visible || !isMarine || (!layers.currents && !layers.diveSites)) return
    let cancelled = false
    let timer: number | undefined
    const load = () => {
      if (map.getZoom() < 9.5) return
      const b = map.getBounds()
      fetchViewportCoastAndReefs({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() })
        .then((d) => {
          if (!cancelled) setCoastData(d)
        })
        .catch(() => undefined)
    }
    const schedule = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(load, 650)
    }
    load()
    map.on('moveend', schedule)
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
      map.off('moveend', schedule)
    }
  }, [mapReady, visible, revier, layers.currents, layers.diveSites])

  // GeoJSON-Daten fuer dezente goldene Riff- & Insel-Konturen
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const src = map.getSource('reef-outlines') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    if (!isMarine || (!layers.currents && !layers.diveSites)) {
      src.setData({ type: 'FeatureCollection', features: [] })
      return
    }
    const features: GeoJSON.Feature[] = coastData.reefOutlines.map((ring) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: ring },
      properties: {},
    }))
    src.setData({ type: 'FeatureCollection', features })
  }, [mapReady, revier, layers.currents, layers.diveSites, coastData])

  // 48h-Zeitraffer fuer Unterwasserstroemungen (700 ms pro Stunde, Endlosschleife 0..47)
  useEffect(() => {
    if (!currentPlaying || !isMarine || !layers.currents) return
    const maxH = (currentGrid?.hours?.length ?? 1) - 1
    if (maxH <= 0) return
    const timer = window.setInterval(() => {
      setCurrentHourIdx((prev) => (prev >= maxH ? 0 : prev + 1))
    }, 700)
    return () => window.clearInterval(timer)
  }, [currentPlaying, revier, layers.currents, currentGrid?.hours?.length])

  useEffect(() => {
    if (!layers.currents || !isMarine) {
      setCurrentPlaying(false)
      setCurrentHourIdx(0)
    }
  }, [layers.currents, revier])


  // v58: hindernisbewusste Stromlinien fuer die grosse Tauchkarte.
  // Unter Zoom 6.5 sind Atolle und Riffe zu klein fuer die Hindernisse, dort bleibt die Animation aus.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !visible || revier !== 'dive' || !layers.currents) {
      setChartFlow(null)
      return
    }
    let cancelled = false
    let timer: number | undefined
    const rebuild = () => {
      const zoom = map.getZoom()
      if (zoom < 6.5) {
        setChartFlowZoomOk(false)
        setChartFlow(null)
        return
      }
      setChartFlowZoomOk(true)
      const b = map.getBounds()
      const west = b.getWest()
      const east = b.getEast()
      const south = b.getSouth()
      const north = b.getNorth()
      const lat = (south + north) / 2
      const lon = (west + east) / 2
      const kx = metresPerDegLon(lat)
      const view = {
        west: (west - lon) * kx,
        east: (east - lon) * kx,
        south: (south - lat) * 110540,
        north: (north - lat) * 110540,
      }
      const domain = domainForView(view, 1.18, 900, 80000)
      const geo = { west, south, east, north }
      void loadReefTilesForBounds(geo).then((tiles) => {
        if (cancelled || !tiles) return
        const { set, lagoons } = obstaclesFromTiles('chart', tiles, lat, lon, geo)
        const sample = currentGrid ? sampleCurrentGridAt(currentGrid, lat, lon, currentHourIdx) : null
        const ux = sample ? sample.u : 1
        const uy = sample ? sample.v : 0
        const n = domain.halfM > 18000 ? 160 : 128
        const field = computeReefFlow(set, ux, uy, { halfM: domain.halfM, originX: domain.cx, originY: domain.cy, n }, lagoons)
        const lines = traceStreamlines(field, streamlineCount(Math.min(domain.halfM, 6000)))
        if (!cancelled) setChartFlow({ field, lines, lat, lon })
      }).catch(() => undefined)
    }
    const schedule = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(rebuild, 280)
    }
    rebuild()
    map.on('moveend', schedule)
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
      map.off('moveend', schedule)
    }
  }, [mapReady, visible, revier, layers.currents, currentGrid, currentHourIdx])

  // Dual-Layer Ozeanstroemung (Layer A: gecachter Velocity-Wash + Layer B: seidig verjuengte Geodaesie-Stromlinien mit Richtungskopf, 0 px auf Land)
  const hasCurrentGrid = currentGrid != null
  useEffect(() => {
    const canvas = currentCanvasRef.current
    const map = mapRef.current
    // v58: die grosse Tauchkarte zeichnet die hindernisbewusste Stroemung, nicht die Windstriche.
    if (!canvas || !map || !mapReady || !visible || !isMarine || !layers.currents || !hasCurrentGrid || revier === 'dive') {
      if (canvas) {
        const ctx = canvas.getContext('2d')
        ctx?.clearRect(0, 0, canvas.width, canvas.height)
      }
      return
    }

    const washSmall = document.createElement('canvas')
    const washCache = document.createElement('canvas')
    let washDirty = true
    let lastWashHour = -1
    let lastWashStyle = ''

    const landMaskCanvas = document.createElement('canvas')
    let landMaskDirty = true
    let landMaskBits: Uint8Array | null = null
    let landMaskW = 0
    let landMaskH = 0
    const screenOnLand = (x: number, y: number): boolean | null => {
      if (!landMaskBits || landMaskW <= 0 || landMaskH <= 0) return null
      const px = Math.floor(x)
      const py = Math.floor(y)
      if (px < 0 || py < 0 || px >= landMaskW || py >= landMaskH) return false
      return landMaskBits[py * landMaskW + px] === 1
    }
    const pointOnLand = (x: number, y: number, lat: number, lon: number) => {
      const cached = screenOnLand(x, y)
      if (cached != null) return cached
      return isPointOnLand(lat, lon, coastDataRef.current.landPolygons, worldLandRef.current, vectorLandRef.current)
    }
    const overlayDpr = () => {
      // DPR bis 2: gestochen scharfe Stromlinien auf Retina-Smartphones (DPR 3), Wash bleibt leichtgewichtig gecacht
      return Math.min(window.devicePixelRatio || 1, 2)
    }
    const resize = () => {
      const rect = map.getContainer().getBoundingClientRect()
      const dpr = overlayDpr()
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      const ctx = canvas.getContext('2d')
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
      washCache.width = Math.max(1, Math.floor(rect.width))
      washCache.height = Math.max(1, Math.floor(rect.height))
      landMaskCanvas.width = Math.max(1, Math.floor(rect.width))
      landMaskCanvas.height = Math.max(1, Math.floor(rect.height))
      washDirty = true
      landMaskDirty = true
    }
    resize()
    map.on('resize', resize)

    const initRect = map.getContainer().getBoundingClientRect()
    const COUNT = initRect.width < 640 ? 185 : 290
    const MAX_TRAIL = 50
    const TRAIL_STEP = 1.65
    interface TrailPoint {
      x: number
      y: number
      lng: number
      lat: number
    }
    interface Streamline {
      x: number
      y: number
      pts: TrailPoint[]
      age: number
      maxAge: number
      speedKn: number
      distAcc: number
    }

    const fieldStep = (
      x: number,
      y: number,
      stepPx: number,
      hIdx: number
    ): { x: number; y: number; speedKn: number } | null => {
      const grid = currentGridRef.current
      if (!grid) return null
      const ll = map.unproject([x, y])
      if (pointOnLand(x, y, ll.lat, ll.lng)) return null
      const s = sampleCurrentGridAt(grid, ll.lat, ll.lng, hIdx)
      if (!s) return null
      const mag = Math.max(0.001, s.speedKn)
      const nx = x + (s.u / mag) * stepPx
      const ny = y - (s.v / mag) * stepPx
      const nextLl = map.unproject([nx, ny])
      if (pointOnLand(nx, ny, nextLl.lat, nextLl.lng)) return null
      return { x: nx, y: ny, speedKn: s.speedKn }
    }

    const seedTrail = (st: Streamline, hIdx: number) => {
      st.pts = [mkPt(st.x, st.y)]
      // 36–48 Schritte à ~1.65 px entlang des echten (u,v)-Feldes -> sofort 55–90 px lange Kurven
      const steps = 40 + Math.floor(Math.random() * 8)
      for (let k = 0; k < steps; k++) {
        const nxt = fieldStep(st.x, st.y, TRAIL_STEP, hIdx)
        if (!nxt) break
        st.x = nxt.x
        st.y = nxt.y
        st.speedKn = nxt.speedKn
        st.pts.push(mkPt(st.x, st.y))
        if (st.pts.length > MAX_TRAIL) st.pts.shift()
      }
    }

    const spawnStreamline = (w: number, h: number, randomAge = false): Streamline => {
      const g = currentGridRef.current
      const hIdx = currentHourIdxRef.current
      let x = Math.random() * Math.max(1, w)
      let y = Math.random() * Math.max(1, h)
      let speedKn = 0.4
      for (let tries = 0; tries < 18; tries++) {
        const ll = map.unproject([x, y])
        const onLand = pointOnLand(x, y, ll.lat, ll.lng)
        const sample = g ? sampleCurrentGridAt(g, ll.lat, ll.lng, hIdx) : null
        if (!onLand && sample) {
          speedKn = sample.speedKn
          break
        }
        x = Math.random() * Math.max(1, w)
        y = Math.random() * Math.max(1, h)
      }
      const maxAge = 220 + Math.floor(Math.random() * 140)
      const st: Streamline = {
        x,
        y,
        pts: [],
        age: randomAge ? Math.floor(Math.random() * maxAge) : 0,
        maxAge,
        speedKn,
        distAcc: 0,
      }
      seedTrail(st, hIdx)
      return st
    }

    // Geografische Lage jedes Spurpunkts merken, damit Stromlinien bei programmatischen
    // Kamerabewegungen (GPS-Follow easeTo, Kurs-oben-Drehung) an der Karte haften bleiben.
    const mkPt = (x: number, y: number): TrailPoint => {
      const ll = map.unproject([x, y])
      return { x, y, lng: ll.lng, lat: ll.lat }
    }
    const cameraSig = () => {
      const c = map.getCenter()
      return c.lng.toFixed(7) + ',' + c.lat.toFixed(7) + ',' + map.getZoom().toFixed(4) + ',' + map.getBearing().toFixed(2) + ',' + map.getPitch().toFixed(2)
    }
    let lastCamSig = cameraSig()
    let camAnchor = map.getCenter()
    let camAnchorPx = map.project(camAnchor)
    let camZoom = map.getZoom()
    let camBearing = map.getBearing()
    let programmaticCameraDirty = false
    const shiftCanvas = (cv: HTMLCanvasElement, dx: number, dy: number) => {
      const tmp = document.createElement('canvas')
      tmp.width = cv.width
      tmp.height = cv.height
      const tctx = tmp.getContext('2d')
      if (!tctx) return
      tctx.drawImage(cv, 0, 0)
      const cctx = cv.getContext('2d')
      if (!cctx) return
      cctx.setTransform(1, 0, 0, 1, 0, 0)
      cctx.clearRect(0, 0, cv.width, cv.height)
      cctx.drawImage(tmp, dx, dy)
    }
    const syncToCamera = (lines: Streamline[]) => {
      const sig = cameraSig()
      if (sig === lastCamSig) return
      lastCamSig = sig
      for (let i = 0; i < lines.length; i++) {
        const st = lines[i]
        for (let k = 0; k < st.pts.length; k++) {
          const p = st.pts[k]
          const q = map.project([p.lng, p.lat])
          p.x = q.x
          p.y = q.y
        }
        const head = st.pts[st.pts.length - 1]
        if (head) {
          st.x = head.x
          st.y = head.y
        }
      }
      const z = map.getZoom()
      const br = map.getBearing()
      const purePan = Math.abs(z - camZoom) < 1e-4 && Math.abs(br - camBearing) < 1e-3
      if (purePan) {
        const now = map.project(camAnchor)
        const dx = now.x - camAnchorPx.x
        const dy = now.y - camAnchorPx.y
        shiftCanvas(washCache, dx, dy)
        shiftCanvas(landMaskCanvas, dx, dy)
        if (landMaskBits) {
          const w = landMaskW
          const h = landMaskH
          const next = new Uint8Array(w * h)
          const idx = Math.round(dx)
          const idy = Math.round(dy)
          for (let y = 0; y < h; y++) {
            const sy = y - idy
            if (sy < 0 || sy >= h) continue
            for (let x = 0; x < w; x++) {
              const sx = x - idx
              if (sx < 0 || sx >= w) continue
              next[y * w + x] = landMaskBits[sy * w + sx]
            }
          }
          landMaskBits = next
        }
      } else {
        washDirty = true
        landMaskDirty = true
      }
      camAnchor = map.getCenter()
      camAnchorPx = map.project(camAnchor)
      camZoom = z
      camBearing = br
    }

    const clipLandOn = (targetCtx: CanvasRenderingContext2D, w: number, h: number, strokePad: number, composite: GlobalCompositeOperation = 'destination-out') => {
      if (w <= 0 || h <= 0) return
      const polys = coastDataRef.current.landPolygons
      const b = map.getBounds()
      const visWorld = getVisibleWorldLandRings(
        { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() },
        worldLandRef.current
      )
      const vecLand = vectorLandRef.current
      if (vecLand.length === 0 && visWorld.length === 0 && polys.length === 0) return
      targetCtx.save()
      targetCtx.globalCompositeOperation = composite
      targetCtx.globalAlpha = 1
      targetCtx.filter = 'none'
      targetCtx.fillStyle = 'rgba(0, 0, 0, 1)'
      targetCtx.strokeStyle = 'rgba(0, 0, 0, 1)'
      targetCtx.lineWidth = strokePad
      const drawFlat = (p: number[]) => {
        if (p.length < 6) return
        targetCtx.beginPath()
        for (let k = 0; k < p.length; k += 2) {
          const pt = map.project([p[k], p[k + 1]])
          if (k === 0) targetCtx.moveTo(pt.x, pt.y)
          else targetCtx.lineTo(pt.x, pt.y)
        }
        targetCtx.closePath()
        targetCtx.fill()
        if (strokePad > 0) targetCtx.stroke()
      }
      // Nur Aussenringe: world-land-50m speichert Landmassen ohne separate Loch-Ringe;
      // jeder Ring wird als solide Landflaeche gefuellt, damit Binnenseen mit ausmaskiert bleiben.
      for (const vr of vecLand) drawFlat(vr.p)
      for (const wr of visWorld) drawFlat(wr.p)
      for (const ring of polys) {
        if (ring.length < 3) continue
        targetCtx.beginPath()
        for (let k = 0; k < ring.length; k++) {
          const pt = map.project([ring[k][0], ring[k][1]])
          if (k === 0) targetCtx.moveTo(pt.x, pt.y)
          else targetCtx.lineTo(pt.x, pt.y)
        }
        targetCtx.closePath()
        targetCtx.fill()
        if (strokePad > 0) targetCtx.stroke()
      }
      targetCtx.restore()
    }

    // Layer A: 96px breites Offscreen-Geschwindigkeitsfeld, hochwertig hochskaliert + weichgezeichnet, DANACH scharfe Vektor-Landmaske
    const rebuildWash = (w: number, h: number, hIdx: number, isDarkBase: boolean, isNight: boolean, isSatellite = false) => {
      const grid = currentGridRef.current
      const wCtx = washCache.getContext('2d')
      if (!grid || !wCtx || w <= 0 || h <= 0) return
      const sw = 96
      const sh = Math.max(64, Math.round((h / Math.max(1, w)) * sw))
      washSmall.width = sw
      washSmall.height = sh
      const sCtx = washSmall.getContext('2d')
      if (!sCtx) return
      const img = sCtx.createImageData(sw, sh)
      const data = img.data

      for (let py = 0; py < sh; py++) {
        const sy = ((py + 0.5) / sh) * h
        for (let px = 0; px < sw; px++) {
          const sx = ((px + 0.5) / sw) * w
          const ll = map.unproject([sx, sy])
          const off = (py * sw + px) * 4
          if (pointOnLand(sx, sy, ll.lat, ll.lng)) {
            data[off + 3] = 0
            continue
          }
          const sample = sampleCurrentGridAt(grid, ll.lat, ll.lng, hIdx)
          if (!sample) {
            data[off + 3] = 0
            continue
          }
          const [r, g, b, aRaw] = currentWashRgba(sample.speedKn, isDarkBase, isNight)
          // Satellit: dezenter Wash, damit Riffe und Lagunenfarben sichtbar bleiben
          const a = isSatellite && !isNight ? Math.round(aRaw * 0.5) : aRaw
          data[off] = r
          data[off + 1] = g
          data[off + 2] = b
          data[off + 3] = a
        }
      }
      sCtx.putImageData(img, 0, 0)
      if (washCache.width !== Math.floor(w) || washCache.height !== Math.floor(h)) {
        washCache.width = Math.max(1, Math.floor(w))
        washCache.height = Math.max(1, Math.floor(h))
      }
      wCtx.clearRect(0, 0, washCache.width, washCache.height)
      wCtx.imageSmoothingEnabled = true
      wCtx.imageSmoothingQuality = 'high'
      wCtx.filter = 'none'
      wCtx.drawImage(washSmall, 0, 0, washCache.width, washCache.height)
      washDirty = false
      lastWashHour = hIdx
      lastWashStyle = isNight ? 'n' : isSatellite ? 's' : isDarkBase ? 'd' : 'l'
    }

    let lastTrailGrid: ViewportCurrentGrid | null = currentGridRef.current
    let lastTrailHour = currentHourIdxRef.current
    const ctx = canvas.getContext('2d')!
    let isMoving = false
    let raf = 0
    let resumeTimer: number | undefined
    let loopRunning = false
    const perf = { draws: 0, strokes: 0, drawMs: 0, lastDrawMs: 0 }
    ;(window as unknown as { __marineCurrent?: typeof perf & { interacting: boolean } }).__marineCurrent = Object.assign(perf, { interacting: false })
    canvas.style.pointerEvents = 'none'
    canvas.style.willChange = 'opacity'
    canvas.style.transition = 'opacity 200ms ease-in'
    canvas.style.opacity = '1' 

    const advectOnce = (w: number, h: number, hIdx: number) => {
      const grid = currentGridRef.current
      if (!grid || w <= 0 || h <= 0) return

      for (let i = 0; i < streamlines.length; i++) {
        const st = streamlines[i]
        const ll = map.unproject([st.x, st.y])
        if (pointOnLand(st.x, st.y, ll.lat, ll.lng)) {
          streamlines[i] = spawnStreamline(w, h, false)
          continue
        }
        const s = sampleCurrentGridAt(grid, ll.lat, ll.lng, hIdx)
        if (!s) {
          streamlines[i] = spawnStreamline(w, h, false)
          continue
        }
        const spdPx = Math.max(0.55, Math.min(1.05, 0.50 + s.speedKn * 0.38))
        const mag = Math.max(0.001, s.speedKn)
        const nx = st.x + (s.u / mag) * spdPx
        const ny = st.y - (s.v / mag) * spdPx

        const nextLl = map.unproject([nx, ny])
        const hitLand = pointOnLand(nx, ny, nextLl.lat, nextLl.lng)
        st.age += 1
        if (hitLand || st.age >= st.maxAge || nx < -12 || nx > w + 12 || ny < -12 || ny > h + 12) {
          streamlines[i] = spawnStreamline(w, h, false)
          continue
        }
        st.distAcc += Math.hypot(nx - st.x, ny - st.y)
        st.x = nx
        st.y = ny
        st.speedKn = s.speedKn
        if (st.distAcc >= TRAIL_STEP) {
          st.distAcc = 0
          st.pts.push(mkPt(nx, ny))
          if (st.pts.length > MAX_TRAIL) st.pts.shift()
        } else if (st.pts.length > 0) {
          st.pts[st.pts.length - 1] = mkPt(nx, ny)
        }
      }
    }


    const rebuildLandMask = (w: number, h: number) => {
      const mctx = landMaskCanvas.getContext('2d')
      if (!mctx || w <= 0 || h <= 0) return
      if (landMaskCanvas.width !== Math.max(1, Math.floor(w)) || landMaskCanvas.height !== Math.max(1, Math.floor(h))) {
        landMaskCanvas.width = Math.max(1, Math.floor(w))
        landMaskCanvas.height = Math.max(1, Math.floor(h))
      }
      mctx.setTransform(1, 0, 0, 1, 0, 0)
      mctx.clearRect(0, 0, landMaskCanvas.width, landMaskCanvas.height)
      mctx.globalCompositeOperation = 'source-over'
      clipLandOn(mctx, landMaskCanvas.width, landMaskCanvas.height, 3, 'source-over')
      const pix = mctx.getImageData(0, 0, landMaskCanvas.width, landMaskCanvas.height).data
      landMaskW = landMaskCanvas.width
      landMaskH = landMaskCanvas.height
      landMaskBits = new Uint8Array(landMaskW * landMaskH)
      for (let i = 0; i < landMaskBits.length; i++) landMaskBits[i] = pix[i * 4 + 3] > 20 ? 1 : 0
      landMaskDirty = false
    }

    rebuildLandMask(initRect.width, initRect.height)
    const streamlines: Streamline[] = Array.from({ length: COUNT }, () => spawnStreamline(initRect.width, initRect.height, true))

    const colorBucket = (speedKn: number, isNight: boolean) => {
      if (isNight) return speedKn >= 1.2 ? 1 : 0
      if (speedKn >= 1.5) return 3
      if (speedKn >= 1.0) return 2
      if (speedKn >= 0.5) return 1
      return 0
    }

    const renderFrame = (w: number, h: number) => {
      const t0 = performance.now()
      const grid = currentGridRef.current
      if (!grid || w <= 0 || h <= 0) return
      if (isMoving) return
      ctx.clearRect(0, 0, w, h)

      syncToCamera(streamlines)
      const hIdx = currentHourIdxRef.current
      if (grid !== lastTrailGrid || hIdx !== lastTrailHour) {
        lastTrailGrid = grid
        lastTrailHour = hIdx
        washDirty = true
        for (let i = 0; i < streamlines.length; i++) {
          streamlines[i] = spawnStreamline(w, h, true)
        }
      }
      const mode = document.documentElement.dataset.mode
      const isNight = mode === 'night'
      const isSatellite = chartStyleRef.current === 'satellite'
      const isDarkBase = mode === 'dusk' || isSatellite
      const styleKey = isNight ? 'n' : isSatellite ? 's' : isDarkBase ? 'd' : 'l'

      if (landMaskDirty) rebuildLandMask(w, h)

      if (washDirty || hIdx !== lastWashHour || styleKey !== lastWashStyle) {
        rebuildWash(w, h, hIdx, isDarkBase, isNight, isSatellite)
      }

      ctx.drawImage(washCache, 0, 0, w, h)

      advectOnce(w, h, hIdx)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      // Seidiger Kopf-zu-Schwanz-Verlauf: jede Stromlinie wird als BANDS ineinanderliegende
      // Teilstuecke gezeichnet (Schwanz..Kopf, Schwanz+1..Kopf, ..., nur Kopf). Jedes Teilstueck ist ein
      // zusammenhaengender Pfad; die Deckkraft summiert sich zur Spitze hin auf, die Breite waechst mit.
      // Gruppiert nach Teilstueck x Farbklasse x Lebensphase -> hoechstens ~72 stroke() pro Frame.
      const BANDS = 6
      const LIFE = 3
      const buckets: Path2D[] = Array.from({ length: BANDS * 4 * LIFE }, () => new Path2D())
      const used = new Uint8Array(buckets.length)
      const haloPaths: Path2D[] = Array.from({ length: LIFE * BANDS }, () => new Path2D())
      const haloUsed = new Uint8Array(LIFE * BANDS)
      const satLook = isSatellite && !isNight
      // Anteil der Deckkraft, den jedes Teilstueck beitraegt (Summe = 1)
      const passShare = [0.05, 0.08, 0.12, 0.17, 0.24, 0.34]
      const passWidth = [0.45, 0.75, 1.05, 1.35, 1.62, 1.75]
      const lifeRep = [0.5, 0.8, 1]
      const bandStart = (n: number, b: number) => 1 + Math.floor((b * (n - 1)) / BANDS)

      const traceRange = (path: Path2D, pts: { x: number; y: number }[], n: number, k0: number) => {
        for (let k = Math.max(1, k0); k < n; k++) {
          const p0 = pts[k - 1]
          const p1 = pts[k]
          if (k > 1 && k < n - 1) {
            const prev = pts[k - 2]
            const mx0 = (prev.x + p0.x) / 2
            const my0 = (prev.y + p0.y) / 2
            const mx1 = (p0.x + p1.x) / 2
            const my1 = (p0.y + p1.y) / 2
            if (k === k0) path.moveTo(mx0, my0)
            path.quadraticCurveTo(p0.x, p0.y, mx1, my1)
          } else if (k === 1) {
            if (k === k0) path.moveTo(p0.x, p0.y)
            path.lineTo(p1.x, p1.y)
          } else {
            // letztes Segment: vom Mittelpunkt davor bis zur Spitze
            const prev = pts[k - 2]
            if (k === k0) path.moveTo((prev.x + p0.x) / 2, (prev.y + p0.y) / 2)
            path.quadraticCurveTo(p0.x, p0.y, p1.x, p1.y)
          }
        }
      }

      for (let i = 0; i < streamlines.length; i++) {
        const st = streamlines[i]
        const n = st.pts.length
        if (n < 4) continue
        const lifeAlpha = Math.sin((st.age / st.maxAge) * Math.PI)
        if (lifeAlpha <= 0.04) continue
        const lifeBin = lifeAlpha < 0.45 ? 0 : lifeAlpha < 0.8 ? 1 : 2
        const colBin = colorBucket(st.speedKn, isNight)
        for (let b = 0; b < BANDS; b++) {
          const k0 = bandStart(n, b)
          const k1 = bandStart(n, b + 1)
          if (b < BANDS - 1 && k1 <= k0) continue
          const bi = (lifeBin * 4 + colBin) * BANDS + b
          traceRange(buckets[bi], st.pts, n, k0)
          used[bi] = 1
        }
        if (satLook) {
          // Kontrast-Unterstrich folgt denselben Teilstuecken, damit auch er sich zur Spitze verjuengt
          for (let b = 0; b < BANDS; b++) {
            const hi = lifeBin * BANDS + b
            traceRange(haloPaths[hi], st.pts, n, bandStart(n, b))
            haloUsed[hi] = 1
          }
        }
      }

      let strokes = 0
      if (satLook) {
        // Satellit: sanfter dunkler Kontrast-Unterstrich, damit helle Stromlinien auf tuerkisen Riffen lesbar bleiben
        ctx.lineCap = 'round'
        for (let hi = 0; hi < haloPaths.length; hi++) {
          if (!haloUsed[hi]) continue
          const lb = Math.floor(hi / BANDS)
          const b = hi % BANDS
          const haloAlpha = lifeRep[lb] * (0.06 + 0.2 * (b / (BANDS - 1)))
          ctx.strokeStyle = 'rgba(2, 16, 32, ' + haloAlpha.toFixed(3) + ')'
          ctx.lineWidth = passWidth[b] * 1.15 + 1.1
          ctx.stroke(haloPaths[hi])
          strokes++
        }
      }
      for (let bi = 0; bi < buckets.length; bi++) {
        if (!used[bi]) continue
        const band = bi % BANDS
        const colBin = Math.floor(bi / BANDS) % 4
        const lifeBin = Math.floor(bi / (BANDS * 4))
        const speedSample = [0.25, 0.75, 1.25, 1.8][colBin]
        let rgb = currentFilamentColors(isNight && colBin === 0 ? 0.4 : speedSample, isDarkBase, isNight).rgb
        if (satLook) rgb = ['214, 240, 255', '190, 250, 240', '214, 232, 255', '236, 226, 255'][colBin]
        const peak = satLook ? 1.25 : 1.2
        const floor = satLook ? 0.16 : 0.05
        // Grunddeckkraft nur im ersten (ganzen) Teilstueck, damit sie sich nicht pro Durchgang aufsummiert
        const segAlpha = lifeRep[lifeBin] * ((peak - floor) * passShare[band] + (band === 0 ? floor : 0))
        ctx.strokeStyle = 'rgba(' + rgb + ', ' + Math.min(0.9, segAlpha).toFixed(3) + ')'
        ctx.lineWidth = passWidth[band] * (satLook ? 1.15 : 1.08)
        ctx.stroke(buckets[bi])
        strokes++
      }
      ctx.globalAlpha = 1

      if (landMaskDirty) rebuildLandMask(w, h)
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.drawImage(landMaskCanvas, 0, 0, w, h)
      ctx.restore()

      const dt = performance.now() - t0
      perf.draws++
      perf.strokes += strokes
      perf.drawMs += dt
      perf.lastDrawMs = dt
    }

    const stopLoop = () => {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      loopRunning = false
    }
    const startLoop = () => {
      if (loopRunning || isMoving) return
      loopRunning = true
      raf = requestAnimationFrame(frame)
    }
    const onMoveStart = (e?: { originalEvent?: unknown }) => {
      // Programmatische Kamerabewegung (GPS-Follow, Kurs oben, flyTo): nicht ausblenden, Stromlinien bleiben sichtbar
      if (!e || !e.originalEvent) {
        programmaticCameraDirty = true
        return
      }
      if (resumeTimer != null) {
        window.clearTimeout(resumeTimer)
        resumeTimer = undefined
      }
      isMoving = true
      const dbg = (window as unknown as { __marineCurrent?: { interacting: boolean } }).__marineCurrent
      if (dbg) dbg.interacting = true
      stopLoop()
      canvas.style.transition = 'opacity 120ms ease-out'
      canvas.style.opacity = '0'
    }
    const finishMove = () => {
      resumeTimer = undefined
      if (programmaticCameraDirty && !isMoving) {
        programmaticCameraDirty = false
        return
      }
      if (map.isMoving()) {
        resumeTimer = window.setTimeout(finishMove, 120)
        return
      }
      const w = map.getContainer().clientWidth
      const h = map.getContainer().clientHeight
      washDirty = true
      landMaskDirty = true
      syncVectorLand(true)
      for (let i = 0; i < streamlines.length; i++) {
        streamlines[i] = spawnStreamline(w, h, true)
      }
      isMoving = false
      const dbg = (window as unknown as { __marineCurrent?: { interacting: boolean } }).__marineCurrent
      if (dbg) dbg.interacting = false
      renderFrame(w, h)
      canvas.style.transition = 'opacity 200ms ease-in'
      canvas.style.opacity = '1'
      startLoop()
    }
    const onMoveEnd = () => {
      if (!isMoving) {
        // Ende einer programmatischen Bewegung: Wash/Maske einmal sauber neu aufbauen, ohne Neu-Aussaat
        programmaticCameraDirty = false
        washDirty = true
        landMaskDirty = true
        return
      }
      if (resumeTimer != null) window.clearTimeout(resumeTimer)
      resumeTimer = window.setTimeout(finishMove, 120)
    }
    map.on('movestart', onMoveStart)
    map.on('zoomstart', onMoveStart)
    map.on('moveend', onMoveEnd)
    map.on('zoomend', onMoveEnd)

    let lastProbeAt = 0
    let vectorLandSig = ''
    const syncVectorLand = (force = false) => {
      if (isMoving && !force) return
      if (!map.getLayer('current-land-probe')) return
      try {
        const feats = map.queryRenderedFeatures({ layers: ['current-land-probe'] })
        const rings = extractLandRingsFromFeatures(feats as unknown as Array<{ geometry?: { type?: string; coordinates?: unknown } | null }>)
        let sig = String(rings.length)
        for (let i = 0; i < rings.length; i++) sig += ':' + rings[i].p.length + ':' + rings[i].b[0].toFixed(4)
        if (sig === vectorLandSig) return
        vectorLandSig = sig
        vectorLandRef.current = rings
        washDirty = true
        landMaskDirty = true
      } catch {}
    }
    const onSourceData = (e: { sourceId?: string }) => {
      if (isMoving) return
      if (e.sourceId !== 'seamap') return
      const now = performance.now()
      if (now - lastProbeAt < 160) return
      lastProbeAt = now
      syncVectorLand()
    }
    syncVectorLand(true)
    map.on('idle', syncVectorLand)
    map.on('sourcedata', onSourceData)

    const frame = () => {
      if (isMoving) {
        loopRunning = false
        raf = 0
        return
      }
      const w = map.getContainer().clientWidth
      const h = map.getContainer().clientHeight
      renderFrame(w, h)
      raf = requestAnimationFrame(frame)
    }
    startLoop()

    return () => {
      cancelAnimationFrame(raf)
      map.off('resize', resize)
      if (resumeTimer != null) window.clearTimeout(resumeTimer)
      map.off('movestart', onMoveStart)
      map.off('zoomstart', onMoveStart)
      map.off('moveend', onMoveEnd)
      map.off('zoomend', onMoveEnd)
      map.off('idle', syncVectorLand)
      map.off('sourcedata', onSourceData)
      canvas.style.opacity = '1'
      canvas.style.transition = '' 
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [mapReady, visible, revier, layers.currents, hasCurrentGrid])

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
      if (measureModeRef.current || panelRef.current === 'measure') {
        setMeasurePts((prev) => [...prev, pt])
        return
      }
      if (editRouteModeRef.current) {
        const cur = waypointsRef.current
        pushUndoRef.current(cur)
        onChangeWaypoints(appendWaypoint(cur, pt.lat, pt.lon))
        setSelectedWpId(null)
        return
      }
      if (selectedWpIdRef.current) {
        setSelectedWpId(null)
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

      // Tauchplatz-Cluster-Tap -> sanft hineinzoomen
      const clusterHit = map.queryRenderedFeatures(e.point, { layers: ['dive-sites-clusters'] })
      if (clusterHit.length) {
        const cid = Number(clusterHit[0].properties?.cluster_id)
        const src = map.getSource('dive-sites') as maplibregl.GeoJSONSource | undefined
        const geom = clusterHit[0].geometry as GeoJSON.Point | undefined
        if (src && Number.isFinite(cid) && geom?.coordinates) {
          src.getClusterExpansionZoom(cid).then((z) => {
            map.easeTo({ center: geom.coordinates as [number, number], zoom: Math.min(13.5, z + 0.6), duration: 420 })
          }).catch(() => undefined)
        }
        return
      }

      // Tauchplatz-Tap (oeffnet Tauchbedingungen-Sheet)
      const diveHit = map.queryRenderedFeatures(e.point, { layers: ['dive-sites-circle', 'dive-sites-symbol'] })
      if (diveHit.length) {
        const ids = diveHit.map((f) => String(f.properties?.id ?? ''))
        const ds = globalDiveSitesRef.current.find((s) => ids.includes(s.id)) ?? overpassDiveSitesRef.current.find((s) => ids.includes(s.id))
        if (ds) {
          setSelectedDiveSite(ds)
          setSelectedSkipperPoi(null)
          setSelectedPoi(null)
          setSelectedVessel(null)
          setSelectedSeamark(null)
          return
        }
      }

      // Skipper- & Lago-POI tap
      const poiHit = map.queryRenderedFeatures(e.point, { layers: ['pois-circle'] })
      if (poiHit.length) {
        const id = String(poiHit[0].properties?.id ?? '')
        const sp = LAGO_SKIPPER_POIS.find((p) => p.id === id) ?? SEA_SKIPPER_POIS.find((p) => p.id === id) ?? overpassPoisRef.current.find((p) => p.id === id)
        if (sp) {
          setSelectedSkipperPoi(sp); setSelectedPoi(null); setSelectedVessel(null); setSelectedSeamark(null)
          return
        }
        const poi = CURATED_POIS.find((p) => p.id === id)
        if (poi) {
          setSelectedPoi(poi); setSelectedSkipperPoi(null); setSelectedVessel(null); setSelectedSeamark(null)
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

  // Erster GPS-Fix: Karte automatisch auf die Position zentrieren (ausser Nutzer hat
  // bereits selbst verschoben/gesucht oder «Hier» manuell gesetzt).
  useEffect(() => {
    if (!fix || autoCenteredRef.current || !mapReady || !mapRef.current) return
    autoCenteredRef.current = true
    if (manualFix || userMovedMapRef.current) return
    // Lago: entfernter GPS-Fix (z. B. nach einem Ausflug in die Meerkarte) darf die Lago-Karte nicht wegziehen
    if (revierRef.current === 'lago' && !isNearLagoMaggiore(fix.lat, fix.lon)) return
    setFollow(true)
    mapRef.current.flyTo({ center: [fix.lon, fix.lat], zoom: Math.max(mapRef.current.getZoom(), 12.5), duration: 900 })
  }, [fix, mapReady, manualFix])

  // Follow GPS & Kurs oben (Course-Up)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || userInteractingRef.current) return
    const hdg = fix?.heading
    const validCog = hdg != null && Number.isFinite(hdg) && (fix?.speedKn == null || fix.speedKn >= 0.4)
    const lagoBlocksFollow =
      revierRef.current === 'lago' && !!fix && !lagoUserMovedRef.current && !isNearLagoMaggiore(fix.lat, fix.lon)
    if (follow && fix && !lagoBlocksFollow) {
      map.easeTo({ center: [fix.lon, fix.lat], ...(courseUp && validCog ? { bearing: hdg } : {}), duration: 400 })
    } else if (courseUp && validCog) {
      map.easeTo({ bearing: hdg, duration: 400 })
    }
  }, [follow, fix, courseUp, mapReady])

  // Sync Own Position
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('own') as maplibregl.GeoJSONSource | undefined
    src?.setData({
      type: 'FeatureCollection',
      features: ownPos
        ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [ownPos.lon, ownPos.lat] }, properties: { hdg: fix?.heading ?? 0, hasHdg: fix?.heading != null } }]
        : [],
    })
    const cogSrc = mapRef.current.getSource('cog-vector') as maplibregl.GeoJSONSource | undefined
    const hdg = fix?.heading
    const moving = fix?.speedKn == null || fix.speedKn >= 0.4
    if (cogSrc) {
      if (ownPos && hdg != null && Number.isFinite(hdg) && moving) {
        const z = mapRef.current?.getZoom() ?? 12
        const lenNm = cogVectorLengthForZoomNm(z, ownPos.lat, fix?.speedKn)
        const end = destinationPoint(ownPos.lat, ownPos.lon, hdg, lenNm)
        cogSrc.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[ownPos.lon, ownPos.lat], [end.lon, end.lat]] }, properties: {} }] })
      } else {
        cogSrc.setData({ type: 'FeatureCollection', features: [] })
      }
    }
  }, [mapReady, ownPos, fix?.heading, fix?.speedKn, viewportTick])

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
    const base = measurePath(measurePts)
    let coords: [number, number][] = measurePts.map((p) => [p.lon, p.lat])
    let totalM = base.totalM
    let routed = false
    if (revier === 'lago' && useWaterRoute && measurePts.length === 2) {
      const r = routeOnWater([measurePts[0].lat, measurePts[0].lon], [measurePts[1].lat, measurePts[1].lon])
      if (r.path.length >= 2) {
        coords = r.path.map(([lat, lon]: [number, number]) => [lon, lat])
        totalM = r.distanceM
        routed = true
      }
    }
    const lastA = measurePts[measurePts.length - 2]
    const lastB = measurePts[measurePts.length - 1]
    const crs = bearingDeg(lastA.lat, lastA.lon, lastB.lat, lastB.lon)
    return { coords, totalM, courseDeg: crs, revDeg: reciprocalDeg(crs), legs: base.legs, routed }
  }, [measurePts, revier, useWaterRoute])

  const paintMeasure = (pts: LatLon[]) => {
    const map = mapRef.current
    if (!map) return
    const src = map.getSource('measure') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    const features: GeoJSON.Feature[] = pts.map((p, i) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      properties: { kind: 'pt', n: i + 1 },
    }))
    if (pts.length >= 2) {
      const waterRoute = revier === 'lago' && useWaterRoute && pts.length === 2
      const summary = waterRoute ? null : measurePath(pts)
      let coords: [number, number][] = pts.map((p) => [p.lon, p.lat])
      if (waterRoute) {
        const r = routeOnWater([pts[0].lat, pts[0].lon], [pts[1].lat, pts[1].lon])
        if (r.path.length >= 2) coords = r.path.map(([lat, lon]: [number, number]) => [lon, lat])
      }
      features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: { kind: 'line' } })
      const legs = (summary ?? measurePath(pts)).legs
      for (const leg of legs) {
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [leg.mid.lon, leg.mid.lat] },
          properties: {
            kind: 'leg',
            label: formatLegLabel(leg.distanceM, revier === 'lago', lang) + ' · ' + formatBearingLabel(leg.bearingDeg),
          },
        })
      }
    }
    src.setData({ type: 'FeatureCollection', features })
  }
  const paintMeasureRef = useRef(paintMeasure)
  paintMeasureRef.current = paintMeasure

  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    if (measureDraggingRef.current) return
    paintMeasureRef.current(measurePts)
  }, [mapReady, measurePts, measureSummary, lang, revier])

  // Messpunkte als ziehbare Marker (nummeriert)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    if (measureDraggingRef.current) return
    for (const m of measureMarkersRef.current) m.remove()
    measureMarkersRef.current = []
    const show = measureMode || panel === 'measure' || measurePts.length > 0
    if (!show) return
    measurePts.forEach((p, idx) => {
      const el = document.createElement('div')
      el.className = 'marine-measure-marker'
      el.dataset.testid = 'measure-marker-' + (idx + 1)
      el.textContent = String(idx + 1)
      const m = new maplibregl.Marker({ element: el, draggable: measureMode, anchor: 'center' })
        .setLngLat([p.lon, p.lat])
        .addTo(map)
      m.on('dragstart', () => {
        measureDraggingRef.current = true
        measureDragPtsRef.current = measurePtsRef.current.map((x) => ({ ...x }))
      })
      m.on('drag', () => {
        const ll = m.getLngLat()
        measureDragPtsRef.current = moveMeasurePoint(measureDragPtsRef.current ?? measurePtsRef.current, idx, ll.lat, ll.lng)
        paintMeasureRef.current(measureDragPtsRef.current)
      })
      m.on('dragend', () => {
        const ll = m.getLngLat()
        measureDraggingRef.current = false
        measureDragPtsRef.current = null
        setMeasurePts((prev) => moveMeasurePoint(prev, idx, ll.lat, ll.lng))
      })
      measureMarkersRef.current.push(m)
    })
  }, [mapReady, measurePts, measureMode, panel])

  const startMeasure = () => {
    setPanel(null)
    setSearchOpen(false)
    setDropWaypointMode(false)
    if (editRouteMode) setEditRouteMode(false)
    setSelectedWpId(null)
    setMeasureMode(true)
  }
  const finishMeasure = () => {
    setMeasureMode(false)
    setMeasurePts([])
  }

  // Messen -> Route: Messpunkte werden zu Wegpunkten der aktiven Route
  const measureToRoute = () => {
    const pts = measurePtsRef.current.length ? measurePtsRef.current : measurePts
    if (pts.length < 2) return
    if (waypoints.length) pushUndo(waypoints)
    const stamp = Date.now()
    onChangeWaypoints(pts.map((pt, idx) => ({ id: `wp-${stamp}-${idx}`, name: `WP ${idx + 1}`, lat: pt.lat, lon: pt.lon })))
    setNavIndex(0)
    setMeasureMode(false)
    setMeasurePts([])
    setPanel(null)
    setSelectedWpId(null)
    // Routenbearbeitung nach dem Uebernehmen auch auf dem Lago Maggiore oeffnen
    setEditRouteMode(true)
    setAutoToast(
      lang === 'de'
        ? `Messung als Route übernommen (${pts.length} Wegpunkte)`
        : `Measurement used as route (${pts.length} waypoints)`,
    )
    if (autoToastTimerRef.current != null) window.clearTimeout(autoToastTimerRef.current)
    autoToastTimerRef.current = window.setTimeout(() => setAutoToast(null), 4000)
  }

  // Sync Route
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('route') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    const features: GeoJSON.Feature[] = waypoints.map((w, idx) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
      properties: { active: navActive && idx === navIndex, target: idx === navIndex, name: w.name, idx: idx + 1 },
    }))
    if (waypoints.length >= 2) {
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: waypoints.map((w) => [w.lon, w.lat]) },
        properties: {},
      })
    }
    src.setData({ type: 'FeatureCollection', features })
    const legSrc = mapRef.current.getSource('route-legs') as maplibregl.GeoJSONSource | undefined
    if (legSrc) {
      const legs: GeoJSON.Feature[] = []
      for (let i = 1; i < waypoints.length; i++) {
        const a = waypoints[i - 1]
        const b = waypoints[i]
        const mid = legMidpoint(a, b)
        const info = legInfo(a, b)
        legs.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [mid.lon, mid.lat] }, properties: { label: formatLegDistance(info.distanceNm, revier === 'lago') + ' · ' + formatBearing(info.bearingDeg) } })
      }
      legSrc.setData({ type: 'FeatureCollection', features: legs })
    }
  }, [mapReady, waypoints, navActive, navIndex, revier])

  // Sync Zielkurs-Linie: eigene Position (GPS bzw. manuelle Position) -> aktives Ziel
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const src = mapRef.current.getSource('approach') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    const coords = approachLineCoords(ownPos, waypoints, Math.min(navIndex, Math.max(0, waypoints.length - 1)))
    src.setData({
      type: 'FeatureCollection',
      features: coords ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} }] : [],
    })
  }, [mapReady, ownPos, waypoints, navIndex])

  // Basiskarte umschalten (Ozean / Satellit / Landkarte / Vektor)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const raster = chartStyle !== 'vector'
    for (const id of baseLayerIdsRef.current) {
      if (!map.getLayer(id)) continue
      try {
        map.setLayoutProperty(id, 'visibility', raster ? 'none' : 'visible')
      } catch {}
    }
    const vis: Record<string, boolean> = {
      'bm-satellite': chartStyle === 'satellite',
      'bm-esri': chartStyle === 'satellite',
      'bm-sat-ref': chartStyle === 'satellite',
      'bm-land': chartStyle === 'land',
      'bm-seamarks': raster && layers.seamarks,
    }
    for (const [id, on] of Object.entries(vis)) {
      if (!map.getLayer(id)) continue
      try {
        map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
      } catch {}
    }
    const wide = map.getZoom() < 7.5
    for (const id of SEASCAPE_LAYERS) {
      if (!map.getLayer(id)) continue
      // Unter Zoom 7.5 faerbt das Tiefenrelief (nearest) Binnenseen blau und macht Kueste treppig.
      const depthOk = layers.depths && !(wide && id !== 'ss-osm-base')
      const on = chartStyle === 'ocean' && (id === 'ss-osm-base' || depthOk)
      try {
        map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
      } catch {}
    }
    if (!raster) {
      for (const l of map.getStyle().layers ?? []) {
        if (CUSTOM_SOURCES.includes((l as { source?: string }).source ?? '')) continue
        if (/depth|bathym|sounding|contour/i.test(l.id)) {
          try { map.setLayoutProperty(l.id, 'visibility', layers.depths ? 'visible' : 'none') } catch {}
        }
        if (!/lightrail|rail|transit|road|bridge|tunnel/i.test(l.id) && /seamark|buoy|beacon|light|racon|harbour/i.test(l.id)) {
          try { map.setLayoutProperty(l.id, 'visibility', layers.seamarks ? 'visible' : 'none') } catch {}
        }
      }
    }
    let depthWide = map.getZoom() < 7.5
    const onZoomDepth = () => {
      const wide = map.getZoom() < 7.5
      if (wide === depthWide) return
      depthWide = wide
      for (const id of SEASCAPE_LAYERS) {
        if (!map.getLayer(id)) continue
        const depthOk = layers.depths && !(wide && id !== 'ss-osm-base')
        const on = chartStyle === 'ocean' && (id === 'ss-osm-base' || depthOk)
        try {
          map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
        } catch {}
      }
    }
    map.on('zoom', onZoomDepth)
    return () => {
      map.off('zoom', onZoomDepth)
    }
  }, [mapReady, chartStyle, layers.depths, layers.seamarks])

  // Sicherheitstiefe (Untiefen-Warnung) der Seascape-Karte umschalten: nur Paint/Filter anpassen, Quellen und Overlays bleiben
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    let cancelled = false
    loadSeascapeStyle(safetyDepth)
      .then((ss) => {
        if (cancelled || mapRef.current !== map) return
        for (const l of ss.layers) {
          const id = SEASCAPE_PREFIX + l.id
          if (!map.getLayer(id)) continue
          try {
            if ('filter' in l) map.setFilter(id, ((l as { filter?: unknown }).filter ?? null) as never)
            for (const [k, v] of Object.entries(l.paint ?? {})) map.setPaintProperty(id, k, v as never)
            for (const [k, v] of Object.entries(l.layout ?? {})) {
              if (k !== 'visibility') map.setLayoutProperty(id, k, v as never)
            }
          } catch {}
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [mapReady, safetyDepth])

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

  // Optionaler Overpass-Abruf fuer Buchten & Haefen im Meer-Modus
  useEffect(() => {
    if (!mapReady || !mapRef.current || revier !== 'sea' || !layers.seaPois) return
    const map = mapRef.current
    const ctrl = new AbortController()
    const run = () => {
      if (map.getZoom() < 9.5) return
      const b = map.getBounds()
      fetchOverpassSeaPois({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() }, ctrl.signal)
        .then((list) => { if (list.length) setOverpassPois(list) }).catch(() => undefined)
    }
    run(); map.on('moveend', run)
    return () => { ctrl.abort(); map.off('moveend', run) }
  }, [mapReady, revier, layers.seaPois])
  // Sync Lago & Sea Skipper-POIs & Zones (inkl. 300-m-Uferzone)
  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const poiSrc = mapRef.current.getSource('pois') as maplibregl.GeoJSONSource | undefined
    if (poiSrc) {
      const features: GeoJSON.Feature[] = []
      if (revier === 'lago' && layers.pois) {
        const catColor = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.color]))
        for (const p of CURATED_POIS.filter((p) => (poiFilter === 'all' ? true : p.category === poiFilter))) {
          features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { id: p.id, name: p.name, color: catColor[p.category] ?? '#1C5C8C' } })
        }
        if (poiFilter === 'all') {
          for (const sp of LAGO_SKIPPER_POIS) {
            features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [sp.lon, sp.lat] }, properties: { id: sp.id, name: sp.name, color: sp.category === 'fuel' ? '#d97706' : '#0b7b82' } })
          }
        }
      } else if (revier === 'sea' && layers.seaPois) {
        const seen = new Set<string>()
        for (const sp of [...SEA_SKIPPER_POIS, ...overpassPois]) {
          const k = sp.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k)
          features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [sp.lon, sp.lat] }, properties: { id: sp.id, name: sp.name, color: sp.category === 'anchorage' ? '#0b7b82' : '#0f4c81' } })
        }
      }
      poiSrc.setData({ type: 'FeatureCollection', features })
    }
    const zoneSrc = mapRef.current.getSource('zones') as maplibregl.GeoJSONSource | undefined
    if (zoneSrc) {
      const show = revier === 'lago' && layers.zones
      const features: GeoJSON.Feature[] = []
      if (show) {
        for (const z of ZONES) features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [z.polygon.map(([lat, lon]) => [lon, lat])] }, properties: { kind: 'nogo', name: z.name } })
        for (const meters of [150, 300]) {
          const shore = shoreZoneRing(meters)
          if (shore.length >= 3) features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: shore.map(([lat, lon]) => [lon, lat]) }, properties: { kind: 'shore' } })
        }
      }
      zoneSrc.setData({ type: 'FeatureCollection', features })
    }
  }, [mapReady, revier, layers.pois, layers.seaPois, layers.zones, poiFilter, overpassPois])

  // Tiefenfarben intuitiv: je tiefer, desto dunkler (Standard-Seekarten faerben tiefes Wasser hell)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const areaColor = [
      'case',
      ['!', ['has', 'drval1']], '#3b82b8',
      ['<', ['get', 'drval1'], 0], '#9fe3d8',
      ['step', ['get', 'drval1'],
        '#a9ecec',
        2, '#86dcef',
        5, '#5cc3ea',
        10, '#3a9bd6',
        20, '#2478bd',
        50, '#175a9c',
        200, '#0f4478',
        1000, '#0a3059'],
    ]
    const reliefColor = [
      'interpolate', ['linear'], ['elevation'],
      -10000, '#0a3059',
      -1000, '#0f4478',
      -200, '#175a9c',
      -50, '#2478bd',
      -20, '#3a9bd6',
      -10, '#5cc3ea',
      -5, '#86dcef',
      -2, '#a9ecec',
      0, '#a9ecec',
      0.00390625, '#58af9c',
      1.99609375, '#58af9c',
      2, 'rgba(247,240,221,0.66)',
    ]
    try {
      if (map.getLayer('depth-areas')) map.setPaintProperty('depth-areas', 'fill-color', areaColor as never)
    } catch {}
    try {
      if (map.getLayer('depth-shading')) map.setPaintProperty('depth-shading', 'color-relief-color', reliefColor as never)
    } catch {}
    for (const id of ['contour-labels', 'soundings']) {
      try {
        if (map.getLayer(id)) {
          map.setPaintProperty(id, 'text-color', '#0b2540')
          map.setPaintProperty(id, 'text-halo-color', 'rgba(255,255,255,0.85)')
          map.setPaintProperty(id, 'text-halo-width', 1.4)
        }
      } catch {}
    }
  }, [mapReady])

  // Toggle base Seamap layers
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const style = map.getStyle()
    if (!style?.layers) return
    if (chartStyle !== 'vector') {
      if (map.getLayer('bm-seamarks')) {
        try { map.setLayoutProperty('bm-seamarks', 'visibility', layers.seamarks ? 'visible' : 'none') } catch {}
      }
      return
    }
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
  }, [mapReady, layers.depths, layers.seamarks, chartStyle])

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

  useEffect(() => {
    if (!dropWaypointRequest) return
    setPanel(null)
    setSearchOpen(false)
    setDropWaypointMode(true)
  }, [dropWaypointRequest])

  useEffect(() => {
    if (!layerPresetRequest) return
    setPanel(null)
    setSearchOpen(false)
    if (layerPresetRequest.layer === 'wind') {
      setLayers((prev) => ({ ...prev, wind: true }))
    } else if (layerPresetRequest.layer === 'radar') {
      setLayers((prev) => ({ ...prev, radar: true }))
    }
  }, [layerPresetRequest])

  useEffect(() => {
    if (!openToolRequest) return
    setSearchOpen(false)
    setPanel(openToolRequest.panel)
  }, [openToolRequest])

  const clearOfflineTileCache = () => {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage('CLEAR_TILES')
    }
    setTileCacheNote(lang === 'de' ? 'Karten-Cache geleert.' : 'Tile cache cleared.')
    window.setTimeout(() => setTileCacheNote(null), 2600)
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    setSearchErr(null)
    const q = searchQuery.trim()
    if (!q) return
    const coords = parseCoords(q)
    if (coords) {
      setSearchResults([{ name: `Koordinate ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`, lat: coords.lat, lon: coords.lon }])
      mapRef.current?.flyTo({ center: [coords.lon, coords.lat], zoom: 12.5 })
      userMovedMapRef.current = true
      if (revierRef.current === 'lago') lagoUserMovedRef.current = true
      setFollow(false)
      setSearchOpen(false)
      setSearchResults([])
      return
    }
    const diveMatches: GeocodeResult[] =
      revierRef.current === 'sea' || revierRef.current === 'dive'
        ? (await (async () => {
            await loadCombinedDiveSites().catch(() => undefined)
            if (revierRef.current === 'dive') {
              // Weltweite Suche: kurz warten, restliche Regionen erscheinen anschliessend auf der Karte.
              const all = loadAllWorldDives()
              await Promise.race([all, new Promise((r) => window.setTimeout(r, 4000))])
            }
            return searchDiveSites(q, 5, getCachedGlobalDiveSites())
          })()).map((s) => ({
            name: s.name + ' · ' + s.region,
            lat: s.lat,
            lon: s.lon,
          }))
        : []
    try {
      const geoRes = await geocodeSearch(q)
      const combined = [...diveMatches, ...geoRes]
      setSearchResults(combined)
      if (!combined.length) setSearchErr('Keine Treffer gefunden.')
    } catch {
      if (diveMatches.length) {
        setSearchResults(diveMatches)
      } else {
        setSearchErr('Suche fehlgeschlagen.')
      }
    }
  }

  const addWaypointAt = (name: string, lat: number, lon: number) => {
    onChangeWaypoints([
      ...waypoints,
      { id: `wp-${Date.now()}-${waypoints.length}`, name: name.split(',')[0].trim() || `WP ${waypoints.length + 1}`, lat, lon },
    ])
  }

  const handleStartQuickTrip = () => {
    trip.start()
    if (!gpsEnabled) onToggleGps()
    fetchWind().then((w) => setTripWindSnap(w)).catch(() => undefined)
  }
  const handleFinishQuickTrip = () => {
    const prefill = buildTripLogbookPrefill({ summary: trip.summary, elapsedSec: trip.elapsedSec, windSnapshot: tripWindSnap, pointCount: trip.points.length })
    trip.stop()
    onCopyToLogbook(prefill)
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

  const panelTitle =
    panel === 'layers'
      ? lang === 'de' ? 'Karten-Ebenen' : 'Chart Layers'
      : panel === 'nav'
        ? lang === 'de' ? 'Position & Track' : 'Position & Track'
        : panel === 'measure'
          ? t.measure
          : panel === 'route'
            ? `${t.route} (${waypoints.length} WP)`
            : panel === 'tides'
              ? t.tides
              : panel === 'anchor'
                ? t.anchorWatch
                : panel === 'navsettings'
                  ? lang === 'de'
                    ? 'Navigation & Display'
                    : 'Navigation & display'
                  : ''


  // ---- Live-Routenbearbeitung auf der Karte ----
  const selectedWpIdRef = useRef<string | null>(null)
  selectedWpIdRef.current = selectedWpId
  const navIndexRef = useRef(navIndex)
  navIndexRef.current = navIndex
  const pushUndo = (snapshot: Waypoint[]) => setUndoStack((st) => [...st.slice(-29), snapshot.map((w) => ({ ...w }))])
  const pushUndoRef = useRef(pushUndo)
  pushUndoRef.current = pushUndo

  const startEditRoute = () => {
    setPanel(null)
    setSearchOpen(false)
    setDropWaypointMode(false)
    setSelectedWpId(null)
    setMeasureMode(false)
    setMeasurePts([])
    setEditRouteMode(true)
  }
  const finishEditRoute = () => {
    setEditRouteMode(false)
    setSelectedWpId(null)
    setUndoStack([])
  }
  const undoEdit = () => {
    setUndoStack((st) => {
      if (!st.length) return st
      const prev = st[st.length - 1]
      onChangeWaypoints(prev)
      setNavIndex((i) => Math.max(0, Math.min(i, prev.length - 1)))
      return st.slice(0, -1)
    })
    setSelectedWpId(null)
  }

  useEffect(() => {
    if (!editRouteRequest) return
    startEditRoute()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRouteRequest])

  // Aktives Ziel begrenzen, wenn Wegpunkte geloescht werden
  useEffect(() => {
    if (navIndex > 0 && navIndex >= waypoints.length) setNavIndex(Math.max(0, waypoints.length - 1))
  }, [waypoints.length, navIndex])

  // Route waehrend des Ziehens direkt in die Quellen zeichnen (ohne React-Render)
  const paintRouteLive = (wps: Waypoint[]) => {
    const map = mapRef.current
    if (!map) return
    const routeSrc = map.getSource('route') as maplibregl.GeoJSONSource | undefined
    if (routeSrc) {
      const features: GeoJSON.Feature[] = wps.map((w, idx) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
        properties: { active: navActive && idx === navIndexRef.current, target: idx === navIndexRef.current, name: w.name, idx: idx + 1 },
      }))
      if (wps.length >= 2) features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: wps.map((w) => [w.lon, w.lat]) }, properties: {} })
      routeSrc.setData({ type: 'FeatureCollection', features })
    }
    const legSrc = map.getSource('route-legs') as maplibregl.GeoJSONSource | undefined
    if (legSrc) {
      const legs: GeoJSON.Feature[] = []
      for (let i = 1; i < wps.length; i++) {
        const mid = legMidpoint(wps[i - 1], wps[i])
        const info = legInfo(wps[i - 1], wps[i])
        legs.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [mid.lon, mid.lat] }, properties: { label: formatLegDistance(info.distanceNm, revier === 'lago') + ' · ' + formatBearing(info.bearingDeg) } })
      }
      legSrc.setData({ type: 'FeatureCollection', features: legs })
    }
    const appr = map.getSource('approach') as maplibregl.GeoJSONSource | undefined
    if (appr) {
      const coords = approachLineCoords(ownPos, wps, Math.min(navIndexRef.current, Math.max(0, wps.length - 1)))
      appr.setData({ type: 'FeatureCollection', features: coords ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} }] : [] })
    }
    // Mittelpunkt-Griffe der angrenzenden Schenkel mitfuehren
    if (editRouteModeRef.current) {
      midMarkersRef.current.forEach((m) => {
        const i = Number(m.getElement().dataset.leg ?? '-1')
        if (i >= 0 && wps[i] && wps[i + 1]) {
          const mid = legMidpoint(wps[i], wps[i + 1])
          m.setLngLat([mid.lon, mid.lat])
        }
      })
    }
  }

  // Wegpunkt-Pins (ziehbar) und Mittelpunkt-«+»-Griffe als MapLibre-Marker
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    if (draggingRef.current) return
    const markers = wpMarkersRef.current
    const ids = new Set(waypoints.map((w) => w.id))
    for (const [id, m] of markers) {
      if (!ids.has(id)) {
        m.remove()
        markers.delete(id)
      }
    }
    waypoints.forEach((w, idx) => {
      let m = markers.get(w.id)
      if (!m) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'marine-wp-marker'
        el.dataset.wpId = w.id
        el.innerHTML = '<span class="marine-wp-pin"></span>'
        m = new maplibregl.Marker({ element: el, draggable: true, anchor: 'center' }).setLngLat([w.lon, w.lat]).addTo(map)
        markers.set(w.id, m)
        let moved = false
        m.on('dragstart', () => {
          draggingRef.current = true
          moved = false
          dragWpRef.current = waypointsRef.current.map((x) => ({ ...x }))
        })
        m.on('drag', () => {
          moved = true
          const ll = m!.getLngLat()
          dragWpRef.current = moveWaypoint(dragWpRef.current ?? waypointsRef.current, w.id, ll.lat, ll.lng)
          paintRouteLive(dragWpRef.current)
        })
        m.on('dragend', () => {
          const ll = m!.getLngLat()
          const before = waypointsRef.current
          draggingRef.current = false
          dragWpRef.current = null
          if (moved) {
            pushUndoRef.current(before)
            onChangeWaypoints(moveWaypoint(before, w.id, ll.lat, ll.lng))
          }
          window.setTimeout(() => { moved = false }, 0)
        })
        el.addEventListener('click', (ev) => {
          ev.stopPropagation()
          if (moved) return
          setSelectedWpId((cur) => (cur === w.id ? null : w.id))
        })
      }
      m.setLngLat([w.lon, w.lat])
      const el = m.getElement()
      const pin = el.querySelector('.marine-wp-pin') as HTMLElement | null
      if (pin) pin.textContent = String(idx + 1)
      el.dataset.testid = 'wp-marker-' + (idx + 1)
      el.setAttribute('aria-label', w.name)
      el.classList.toggle('is-target', idx === navIndex)
      el.classList.toggle('is-edit', editRouteMode)
      el.classList.toggle('is-selected', selectedWpId === w.id)
    })

    // Mittelpunkt-Griffe nur im Bearbeiten-Modus
    for (const m of midMarkersRef.current) m.remove()
    midMarkersRef.current = []
    if (editRouteMode && waypoints.length >= 2) {
      for (let i = 0; i < waypoints.length - 1; i++) {
        const mid = legMidpoint(waypoints[i], waypoints[i + 1])
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'marine-mid-marker'
        el.dataset.leg = String(i)
        el.dataset.testid = 'mid-handle-' + (i + 1)
        el.setAttribute('aria-label', lang === 'de' ? 'Wegpunkt einfuegen' : 'Insert waypoint')
        el.textContent = '+'
        const m = new maplibregl.Marker({ element: el, draggable: true, anchor: 'center' }).setLngLat([mid.lon, mid.lat]).addTo(map)
        midMarkersRef.current.push(m)
        let moved = false
        let insertedId: string | null = null
        let base: Waypoint[] = []
        m.on('dragstart', () => {
          draggingRef.current = true
          moved = false
          base = waypointsRef.current.map((x) => ({ ...x }))
          const ll = m.getLngLat()
          const ins = insertWaypointAt(base, i + 1, ll.lat, ll.lng)
          insertedId = ins[i + 1].id
          dragWpRef.current = ins
        })
        m.on('drag', () => {
          moved = true
          if (!insertedId) return
          const ll = m.getLngLat()
          dragWpRef.current = moveWaypoint(dragWpRef.current ?? base, insertedId, ll.lat, ll.lng)
          paintRouteLive(dragWpRef.current)
        })
        m.on('dragend', () => {
          draggingRef.current = false
          const result = dragWpRef.current
          dragWpRef.current = null
          if (moved && result) {
            pushUndoRef.current(base)
            onChangeWaypoints(result)
            setNavIndex((a) => activeIndexAfterInsert(a, i + 1))
          }
        })
        el.addEventListener('click', (ev) => {
          ev.stopPropagation()
          if (moved) return
          const cur = waypointsRef.current
          if (!cur[i] || !cur[i + 1]) return
          const mp = legMidpoint(cur[i], cur[i + 1])
          pushUndoRef.current(cur)
          onChangeWaypoints(insertWaypointAt(cur, i + 1, mp.lat, mp.lon))
          setNavIndex((a) => activeIndexAfterInsert(a, i + 1))
        })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, waypoints, editRouteMode, navIndex, selectedWpId, lang])

  useEffect(() => {
    const markers = wpMarkersRef.current
    return () => {
      for (const m of markers.values()) m.remove()
      markers.clear()
      for (const m of midMarkersRef.current) m.remove()
      midMarkersRef.current = []
    }
  }, [])

  const selectedWpIndex = selectedWpId ? waypoints.findIndex((w) => w.id === selectedWpId) : -1
  const selectedWp = selectedWpIndex >= 0 ? waypoints[selectedWpIndex] : null
  useEffect(() => {
    if (selectedWp) setWpNameDraft(selectedWp.name)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWpId])

  // Single compact bottom-left status pill (never overlapping pills!)
  const statusPill = (() => {
    if (anchor.watching) {
      const warn = anchor.status === 'warn' || anchor.status === 'breach'
      return {
        label: `Anker · ${Math.round(anchor.distanceM)}/${anchor.radiusM} m`,
        icon: <Anchor className={`size-3.5 ${warn ? 'text-bad' : 'text-good'}`} />,
        onClick: () => setPanel('anchor'),
      }
    }
    if (trip.recording) {
      return {
        label: `Track · ${formatDistance(trip.summary.distanceM, revier)}`,
        icon: <span className="size-2 rounded-full bg-bad" />,
        onClick: () => setPanel('nav'),
      }
    }
    if (revier === 'sea' && aisOn && vessels.length > 0) {
      return {
        label: `AIS: ${vessels.length}`,
        icon: <Ship className="size-3.5 text-accent" />,
        onClick: () => setPanel('layers'),
      }
    }
    if (layers.wind && centerWind) {
      return {
        label: `Wind ${Math.round(centerWind.speedKn)} kn · +${wxHour}h`,
        icon: <Wind className="size-3.5 text-teal" />,
        onClick: () => setPanel('layers'),
      }
    }
    if (layers.radar && radarFrames.length > 0) {
      return {
        label: `Radar ${new Date(radarFrames[radarIdx].time * 1000).toTimeString().slice(0, 5)}`,
        icon: <Waves className="size-3.5 text-accent" />,
        onClick: () => setPanel('layers'),
      }
    }
    return {
      label: formatLatLon(ownPos?.lat ?? center.lat, ownPos?.lon ?? center.lon, coordFmt),
      icon: <Navigation className="size-3.5 text-accent" />,
      onClick: () => setPanel('nav'),
    }
  })()

  // Live-Nav-HUD: sichtbar, sobald GPS aktiv ist (auch während «GPS sucht…»)
  const navHudVisible = gpsEnabled || fix != null
  const dockVisible = navHudVisible || waypoints.length >= 1 || revier === 'lago'
  const activeTargetIndex = Math.min(navIndex, Math.max(0, waypoints.length - 1))
  const targetLeg = legToWaypoint(ownPos, waypoints, activeTargetIndex)
  const cogDeg = fix?.heading != null && Number.isFinite(fix.heading) ? ((fix.heading % 360) + 360) % 360 : null
  const steer = (() => {
    if (cogDeg == null || !targetLeg || !waypoints.length) return null
    if (fix?.speedKn != null && fix.speedKn < 0.4) return null
    const delta = courseDeviationDeg(cogDeg, targetLeg.bearingDeg)
    return { delta, side: steeringSide(delta) }
  })()
  const hudWaiting = gpsEnabled && !fix
  const hudPrimary =
    revier === 'lago'
      ? { value: fix?.speedKmh != null ? fix.speedKmh.toFixed(1) : '–', unit: 'km/h' }
      : { value: fix?.speedKn != null ? fix.speedKn.toFixed(1) : '–', unit: 'kn' }
  const hudSecondary =
    revier === 'lago'
      ? fix?.speedKn != null ? `${fix.speedKn.toFixed(1)} kn` : '– kn'
      : fix?.speedKmh != null ? `${fix.speedKmh.toFixed(1)} km/h` : '– km/h'
  const gpsProblem =
    geoStatus === 'denied'
      ? lang === 'de'
        ? 'GPS-Zugriff verweigert. Erlaube den Standortzugriff für marine.mb73.ch in den Browser-/Handy-Einstellungen.'
        : 'Location access denied. Allow location for marine.mb73.ch in your browser/phone settings.'
      : geoStatus === 'timeout' || geoStatus === 'error'
        ? lang === 'de'
          ? 'GPS-Signal nicht gefunden. Bitte im Freien erneut versuchen oder Position manuell mit «Hier» setzen.'
          : 'No GPS signal. Try again outdoors or set the position manually with «Here».'
        : geoStatus === 'unsupported' && secureCtx
          ? lang === 'de'
            ? 'Dieses Gerät unterstützt keine GPS-Ortung.'
            : 'This device does not support GPS.'
          : null

  if (mapError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-app p-6 text-center text-sm text-ink" data-testid="chart-webgl-fallback">
        <div className="max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-md">
          <p className="font-semibold text-ink">
            {lang === 'de' ? 'Karte momentan nicht verfügbar' : 'Chart currently unavailable'}
          </p>
          <p className="mt-1.5 text-xs text-muted">{mapError}</p>
          <p className="mt-2 text-xs text-muted">
            {lang === 'de'
              ? 'Alle anderen Ansichten (Liste, Briefing, Logbuch) bleiben funktionsfähig.'
              : 'All other views (list, briefing, logbook) remain functional.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMapError(null)
                setMapRetryKey((k) => k + 1)
              }}
              className="rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg"
            >
              {lang === 'de' ? 'Karte neu laden' : 'Reload chart'}
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs font-semibold text-ink"
            >
              {lang === 'de' ? 'Zurück zum Start' : 'Back to start'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`relative h-full w-full overflow-hidden bg-app ${navHudVisible ? 'chart-nav-hud' : ''}${chartStyle === 'satellite' ? ' chart-satellite' : ''}`}>
            <div
        ref={mapContainerRef}
        className="h-full w-full"
        data-testid="map-container"
        data-revier={revier}
        data-center-lat={mapRef.current ? mapRef.current.getCenter().lat.toFixed(5) : undefined}
        data-center-lon={mapRef.current ? mapRef.current.getCenter().lng.toFixed(5) : undefined}
        data-zoom={mapRef.current ? mapRef.current.getZoom().toFixed(2) : undefined}
      />
      {/* Quellenangabe der Basiskarte (OSM-Nutzungsbedingungen verlangen sichtbare Attribution) */}
      {(chartStyle === 'land' || chartStyle === 'satellite') && (
        <div
          data-testid="basemap-attribution"
          className={'pointer-events-none absolute left-0 z-[4] rounded-tr-md bg-white/80 px-1.5 py-0.5 text-[9px] leading-none text-slate-700 ' + (dockVisible ? 'bottom-[4.6rem]' : 'bottom-0')}
        >
          {chartStyle === 'land' ? '© OpenStreetMap-Mitwirkende' : 'Esri, Maxar, EOX · Sentinel-2'}
        </div>
      )}
      <canvas ref={precipCanvasRef} className="pointer-events-none absolute inset-0 z-[2] h-full w-full" />
      <canvas ref={windCanvasRef} className="pointer-events-none absolute inset-0 z-[3] h-full w-full" />
      <canvas ref={currentCanvasRef} className="pointer-events-none absolute inset-0 z-[3] h-full w-full" />
      {revier === 'dive' && layers.currents && chartFlowZoomOk && (
        <MvChartFlowOverlay
          map={mapReady ? mapRef.current : null}
          field={chartFlow?.field ?? null}
          lines={chartFlow?.lines ?? []}
          active={visible && !!chartFlow}
          originLat={chartFlow?.lat ?? 0}
          originLon={chartFlow?.lon ?? 0}
        />
      )}

      {/* Center crosshair when Drop-Waypoint mode or Route panel is open */}
      {(dropWaypointMode || panel === 'route') && (
        <div className="pointer-events-none absolute inset-0 z-[6] grid place-items-center">
          <div className="size-8 rounded-full border-2 border-[var(--accent)] shadow-[0_0_0_2px_rgba(0,0,0,0.45)]" />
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

      {/* Top Floating Bar: Single Clean Row (← Home + Sleek Search Pill) */}
      <div className="pointer-events-none absolute top-[max(0.75rem,env(safe-area-inset-top,0px))] left-3 right-3 z-20 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              aria-label={lang === 'de' ? 'Zur Startseite' : 'Home'}
              className="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface/94 text-ink shadow-md backdrop-blur-xl transition-transform active:scale-95"
            >
              <ArrowLeft className="size-5" />
            </button>
          )}

          {/* Messen: kompakte Mess-Leiste ersetzt die Suche */}
          {measureMode ? (
            <div className="pointer-events-auto flex min-w-0 flex-1 flex-col gap-1 rounded-3xl border border-[#c026d3] bg-surface/96 py-1 pr-1 pl-3 shadow-md backdrop-blur-xl" data-testid="measure-bar">
            <div className="flex min-h-10 items-center gap-1">
              
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-xs font-bold text-ink">
                  {lang === 'de' ? 'Messen' : 'Measure'}
                  {measureSummary && <span className="font-mono-num"> · {formatBearingLabel(measureSummary.courseDeg)}</span>}
                  {measurePts.length < 2 && (
                    <span className="font-medium text-muted"> · {lang === 'de' ? 'Tippen für Punkte' : 'Tap for points'}</span>
                  )}
                </div>
                <div className="truncate font-mono-num text-[10.5px] text-muted" data-testid="measure-readout">
                  {measureSummary ? (
                    <>
                      <span className="font-bold text-ink">{formatMeasureTotal(measureSummary.totalM, lang)}</span>
                    </>
                  ) : (
                    <>
                      {measurePts.length}{' '}
                      {lang === 'de' ? (measurePts.length === 1 ? 'Punkt' : 'Punkte') : measurePts.length === 1 ? 'point' : 'points'}
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMeasurePts((prev) => prev.slice(0, -1))}
                disabled={!measurePts.length}
                aria-label={lang === 'de' ? 'Rückgängig' : 'Undo'}
                data-testid="measure-undo"
                className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-ink disabled:opacity-35"
              >
                <Undo2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setMeasurePts([])}
                disabled={!measurePts.length}
                aria-label={lang === 'de' ? 'Neu' : 'New'}
                data-testid="measure-reset"
                className="grid size-10 shrink-0 place-items-center rounded-full text-ink disabled:opacity-35"
              >
                <Trash2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={finishMeasure}
                data-testid="measure-done"
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-accent px-2 text-xs font-bold"
              >
                <Check className="size-3.5" /> <span className="hidden min-[380px]:inline">{lang === 'de' ? 'Fertig' : 'Done'}</span>
              </button>
            </div>
              {measurePts.length >= 2 && (
                <button
                  type="button"
                  onClick={measureToRoute}
                  data-testid="measure-to-route"
                  aria-label={lang === 'de' ? 'Als Route übernehmen' : 'Use as route'}
                  title={lang === 'de' ? 'Als Route übernehmen' : 'Use as route'}
                  className="mr-0.5 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-[#c026d3] px-3 text-xs font-bold text-white"
                >
                  <RouteIcon className="size-4" />
                  {lang === 'de' ? 'Als Route übernehmen' : 'Use as route'}
                </button>
              )}
            </div>
          ) : editRouteMode ? (
            <div className="pointer-events-auto flex min-h-11 flex-1 items-center gap-1.5 min-w-0 rounded-full border border-[var(--accent)] bg-surface/96 py-1 pr-1 pl-3 shadow-md backdrop-blur-xl" data-testid="route-edit-bar">
              <Pencil className="size-4 shrink-0 text-accent" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-xs font-bold text-ink">{lang === 'de' ? 'Törn bearbeiten' : 'Edit route'}</div>
                <div className="truncate font-mono-num text-[11px] text-muted">
                  {waypoints.length} WP · {formatLegDistance(routeDistanceNm(waypoints), revier === 'lago')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!waypoints.length) return
                  pushUndo(waypoints)
                  onChangeWaypoints(reverseWaypoints(waypoints))
                  setNavIndex((a) => activeIndexAfterReverse(a, waypoints.length))
                }}
                disabled={!waypoints.length}
                aria-label={lang === 'de' ? 'Route umkehren' : 'Reverse route'}
                className="grid size-9 shrink-0 place-items-center rounded-full text-ink disabled:opacity-35"
              >
                <ArrowLeftRight className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!waypoints.length) return
                  pushUndo(waypoints)
                  onChangeWaypoints([])
                  setNavIndex(0)
                  setSelectedWpId(null)
                }}
                disabled={!waypoints.length}
                aria-label={lang === 'de' ? 'Route leeren' : 'Clear route'}
                className="grid size-9 shrink-0 place-items-center rounded-full text-ink disabled:opacity-35"
              >
                <Trash2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={undoEdit}
                disabled={!undoStack.length}
                aria-label={lang === 'de' ? 'Rückgängig' : 'Undo'}
                data-testid="route-undo"
                className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-ink disabled:opacity-35"
              >
                <Undo2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={finishEditRoute}
                data-testid="route-edit-done"
                aria-label={lang === 'de' ? 'Fertig' : 'Done'}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 text-xs font-bold"
              >
                <Check className="size-3.5" /> <span className="hidden min-[380px]:inline">{lang === 'de' ? 'Fertig' : 'Done'}</span>
              </button>
            </div>
          ) : (
          <form
            onSubmit={handleSearch}
            className="pointer-events-auto flex min-h-11 flex-1 items-center gap-2 rounded-full border border-line bg-surface/94 px-3.5 shadow-md backdrop-blur-xl"
          >
            <Search className="size-4 shrink-0 text-muted" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                if (!searchOpen) setSearchOpen(true)
              }}
              placeholder={lang === 'de' ? 'Ort oder Koordinaten…' : 'Place or coordinates…'}
              aria-label={t.searchPlace}
              className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            {(searchQuery || searchOpen) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setSearchResults([])
                  setSearchErr(null)
                  setSearchOpen(false)
                }}
                aria-label={t.close}
                className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            )}
          </form>
          )}
        </div>

        {/* Search Dropdown Overlay (closes immediately on result selection!) */}
        {searchOpen && (searchResults.length > 0 || searchErr) && (
          <div className="pointer-events-auto max-h-64 overflow-y-auto rounded-2xl border border-line bg-surface/98 p-2 shadow-xl backdrop-blur-xl">
            {searchErr && <div className="px-2.5 py-2 text-xs text-bad">{searchErr}</div>}
            <div className="space-y-1">
              {searchResults.map((r) => (
                <div
                  key={r.name + r.lat}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-surface-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      mapRef.current?.flyTo({ center: [r.lon, r.lat], zoom: 12.5 })
                      userMovedMapRef.current = true
      if (revierRef.current === 'lago') lagoUserMovedRef.current = true
                      setFollow(false)
                      setSearchOpen(false)
                      setSearchResults([])
                      setSearchQuery(r.name.split(',')[0].trim())
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-sm font-medium text-ink">{r.name}</div>
                    <div className="font-mono-num text-[11px] text-muted">
                      {r.lat.toFixed(4)}, {r.lon.toFixed(4)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      addWaypointAt(r.name, r.lat, r.lon)
                      mapRef.current?.flyTo({ center: [r.lon, r.lat], zoom: 12 })
                      setSearchOpen(false)
                      setSearchResults([])
                    }}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-accent px-2.5 text-xs font-semibold"
                  >
                    <Plus className="size-3.5" /> WP
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* HTTPS-Hinweis: Browser erlauben GPS nur über HTTPS */}
        {!secureCtx && !gpsMsgDismissed && (
          <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-[var(--warn)] bg-surface/96 px-3.5 py-2 text-xs shadow-lg backdrop-blur-xl">
            <a href="https://marine.mb73.ch/" className="min-w-0 flex-1 font-semibold text-ink underline decoration-[var(--warn)] underline-offset-2">
              {lang === 'de'
                ? 'GPS braucht HTTPS — hier zu https://marine.mb73.ch wechseln'
                : 'GPS requires HTTPS — switch to https://marine.mb73.ch'}
            </a>
            <button type="button" onClick={() => setGpsMsgDismissed(true)} aria-label={t.close} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* GPS-Fehler (verweigert / Timeout) */}
        {secureCtx && gpsEnabled && gpsProblem && !gpsMsgDismissed && (
          <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-[var(--bad)] bg-surface/96 px-3.5 py-2 text-xs shadow-lg backdrop-blur-xl">
            <span className="min-w-0 flex-1 font-semibold text-ink">{gpsProblem}</span>
            <button
              type="button"
              onClick={() => {
                onToggleGps()
                window.setTimeout(() => onToggleGps(), 150)
              }}
              className="min-h-8 shrink-0 rounded-xl bg-accent px-2.5 font-bold"
            >
              {lang === 'de' ? 'Erneut' : 'Retry'}
            </button>
            <button type="button" onClick={() => setGpsMsgDismissed(true)} aria-label={t.close} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* Schnelle InDive-Filter-Chips im Tauchen-Modus */}
        {revier === 'dive' && !panel && !editRouteMode && !measureMode && (
          <div className="pointer-events-auto space-y-1" data-testid="dive-map-filters">
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  ['all', lang === 'de' ? 'Alle' : 'All'],
                  ['thila', 'Thila'],
                  ['channel', 'Kandu'],
                  ['wreck', lang === 'de' ? 'Wrack' : 'Wreck'],
                  ['wall', lang === 'de' ? 'Steilwand' : 'Wall'],
                  ['reef', lang === 'de' ? 'Riff' : 'Reef'],
                ] as const
              ).map(([id, label]) => {
                const on = diveTypeFilter === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDiveTypeFilter(id)}
                    data-testid={`map-filter-type-${id}`}
                    className={
                      'min-h-7 shrink-0 rounded-full border px-2.5 text-[11px] font-bold shadow-sm backdrop-blur-md transition-colors ' +
                      (on
                        ? 'border-teal bg-teal text-white'
                        : 'border-line bg-surface/90 text-ink')
                    }
                  >
                    {label}
                  </button>
                )
              })}
              <span className="mx-0.5 my-1 w-px shrink-0 bg-line/70" aria-hidden="true" />
              {(
                [
                  ['all', lang === 'de' ? 'Alle Level' : 'All levels'],
                  ['beginner', lang === 'de' ? 'Anfänger' : 'Beginner'],
                  ['intermediate', lang === 'de' ? 'Mittel' : 'Interm.'],
                  ['advanced', lang === 'de' ? 'Fortgeschritten' : 'Adv.'],
                ] as const
              ).map(([id, label]) => {
                const on = diveDiffFilter === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDiveDiffFilter(id)}
                    data-testid={`map-filter-diff-${id}`}
                    className={
                      'min-h-7 shrink-0 rounded-full border px-2.5 text-[11px] font-semibold shadow-sm backdrop-blur-md transition-colors ' +
                      (on
                        ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]'
                        : 'border-line bg-surface/88 text-muted')
                    }
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Kompakte Stroemungs-Badge auf der Meer-Karte (wie Screenshot 2) */}
        {isMarine && layers.currents && currentGrid && !(currentGrid.hours && currentGrid.hours.length > 1 && !panel && !layers.wind && !layers.clouds && !layers.radar) && (
          <div className="flex justify-end">
            {(() => {
              const summary = getGridSummaryForHour(currentGrid, currentHourIdx)
              const st = classifyCurrentStrength(summary.maxKn)
              const sm = strengthMeta(st, lang)
              return (
                <button
                  type="button"
                  onClick={() => setPanel('layers')}
                  data-testid="current-strength-pill"
                  style={{ backgroundColor: sm.pillBg, color: sm.pillText }}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition-transform active:scale-95"
                >
                  <span className="h-3 w-1 rounded-full" style={{ backgroundColor: sm.color }} />
                  <span>{sm.label}</span>
                  <span className="font-mono-num opacity-90">· {summary.maxKn.toFixed(1)} kn</span>
                </button>
              )
            })()}
          </div>
        )}

        {/* Waypoint-Pick Mode Floating Banner */}
        {dropWaypointMode && (
          <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-[var(--accent)] bg-surface/96 px-3.5 py-2 shadow-lg backdrop-blur-xl">
            <div className="min-w-0">
              <div className="text-xs font-bold text-accent">
                {lang === 'de' ? 'Wegpunkte auf Karte tippen' : 'Tap chart to add waypoints'}
              </div>
              <div className="font-mono-num text-[11px] text-muted">
                {waypoints.length} {lang === 'de' ? 'Wegpunkte in Route' : 'waypoints in route'}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => addWaypointAt(`WP ${waypoints.length + 1}`, center.lat, center.lon)}
                className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-2 px-2.5 text-xs font-semibold text-ink"
              >
                <Plus className="size-3.5" /> Mitte
              </button>
              <button
                type="button"
                onClick={() => {
                  setDropWaypointMode(false)
                  if (onOpenRouteTab) onOpenRouteTab()
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-accent px-3 text-xs font-bold"
              >
                <Check className="size-3.5" /> Fertig
              </button>
            </div>
          </div>
        )}

        {/* Active Route Navigation Strip */}
        {navMetrics && (
          <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-[var(--accent)] bg-surface/96 px-3.5 py-2 font-mono-num text-xs shadow-lg backdrop-blur-xl">
            <div className="min-w-0">
              <div className="truncate font-bold text-accent">
                → {navMetrics.target.name} ({navIndex + 1}/{waypoints.length})
              </div>
              <div>
                {formatLegDistance(navMetrics.dNm, revier === 'lago')} · {Math.round(navMetrics.brg)}° · ETA {navMetrics.etaWp.toTimeString().slice(0, 5)}
              </div>
            </div>
            <div className="shrink-0 text-right text-[11px] text-muted">
              XTE {formatLegDistance(Math.abs(navMetrics.xte), revier === 'lago')}
            </div>
          </div>
        )}
      </div>

      {/* Desktop-Only Subtle Zoom Controls (hidden on mobile where pinch-to-zoom is native) */}
      <div className="pointer-events-auto absolute top-20 right-3 z-10 hidden flex-col gap-1.5 lg:flex">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Hineinzoomen"
          className="grid size-10 place-items-center rounded-xl border border-line bg-surface/94 font-bold text-ink shadow-md backdrop-blur-md"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Herauszoomen"
          className="grid size-10 place-items-center rounded-xl border border-line bg-surface/94 font-bold text-ink shadow-md backdrop-blur-md"
        >
          −
        </button>
      </div>

      {/* Compact On-Map 72h Wind/Weather Timeline OR RainViewer Radar Timeline */}
      {!panel && (layers.wind || layers.clouds) && wxGrid && (
        <div className={'absolute ' + (dockVisible ? (editRouteMode ? 'bottom-[5.1rem]' : 'bottom-[5.1rem]') : 'bottom-2') + ' left-2 right-[4.5rem] z-10 max-w-md rounded-2xl border border-line bg-surface/95 px-2.5 py-1.5 shadow-lg backdrop-blur-xl'} data-testid="wx-timeline">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-ink">
            {layers.wind ? <Wind className="size-3.5 text-accent" /> : <Waves className="size-3.5 text-accent" />}
            <span>{layers.wind ? (lang === 'de' ? 'Wind-Simulation' : 'Wind Simulation') : lang === 'de' ? 'Wolken & Regen' : 'Clouds & Rain'}</span>
            <span className="ml-auto font-mono-num text-[11px] font-semibold text-muted">
              +{wxHour}h ({wxGrid.times[wxHour]?.slice(11, 16) ?? ''})
            </span>
          </div>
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
            <button
              type="button"
              onClick={() => {
                setWxPlaying(false)
                setLayers((prev) => ({ ...prev, wind: false, clouds: false }))
              }}
              aria-label={lang === 'de' ? 'Windfeld / Wetter ausblenden' : 'Hide wind / weather'}
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-line text-muted"
            >
              <X className="size-4" />
            </button>
          </div>
          {layers.wind && (
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-mono-num text-muted">
              <span>kn:</span>
              <div className="flex flex-1 items-center gap-1">
                {[
                  ['<5', '#38bdf8'],
                  ['10', '#2dd4bf'],
                  ['16', '#22c55e'],
                  ['22', '#facc15'],
                  ['30', '#f97316'],
                  ['30+', '#ef4444'],
                ].map(([lbl, col]) => (
                  <span key={lbl} className="flex flex-1 items-center gap-0.5">
                    <span className="h-1.5 flex-1 rounded-full" style={{ background: col }} />
                    <span>{lbl}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!panel && isMarine && layers.currents && currentGrid && (currentGrid.hours?.length ?? 0) > 1 && !layers.wind && !layers.clouds && !layers.radar && (() => {
        const hours = currentGrid.hours ?? []
        const maxH = Math.max(0, hours.length - 1)
        const hIdx = Math.min(currentHourIdx, maxH)
        const summary = getGridSummaryForHour(currentGrid, hIdx)
        const isNightMode = mode === 'night'
        const isDarkBase = mode === 'dusk' || chartStyle === 'satellite'
        const legend = currentLegendStops(isDarkBase, isNightMode)
        const timeStr = summary.timeIso ?? ''
        const hhmm = timeStr.length >= 16 ? timeStr.slice(11, 16) : ''
        let timeLabel = lang === 'de' ? 'Jetzt' : 'Now'
        if (hIdx === 0) {
          timeLabel = (lang === 'de' ? 'Jetzt' : 'Now') + (hhmm ? ' · ' + hhmm : '')
        } else if (timeStr.length >= 16) {
          const d = new Date(timeStr)
          if (!Number.isNaN(d.getTime())) {
            const wd = d.toLocaleDateString(lang === 'de' ? 'de-CH' : 'en-GB', { weekday: 'short' }).replace('.', '')
            timeLabel = wd + ' ' + hhmm
          } else {
            timeLabel = '+' + hIdx + 'h'
          }
        }
        const dirCard = cardinalDirection(summary.centerDirDeg, lang)
        return (
          <div
            className={'absolute ' + (dockVisible ? 'bottom-[5.1rem]' : 'bottom-2') + ' left-2 right-[4.5rem] z-10 max-w-md rounded-2xl border border-line bg-surface/92 px-2.5 py-1.5 shadow-lg backdrop-blur-xl'}
            data-testid="current-timeline-scrubber"
          >
            {/* Kompakte Einzelzeile (immer sichtbar, ~44 px): Play · Zeit · Speed/Richtung · 48h-Toggle */}
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCurrentPlaying((p) => !p)}
                data-testid="current-play-toggle"
                className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent text-[var(--accent-fg)] shadow-xs transition-transform active:scale-95"
                aria-label={currentPlaying ? (lang === 'de' ? 'Strömung pausieren' : 'Pause currents') : (lang === 'de' ? '48h-Strömung abspielen' : 'Play 48h currents')}
              >
                {currentPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              </button>
              <span className="shrink-0 whitespace-nowrap font-mono-num font-bold text-ink" data-testid="current-scrubber-time">
                {timeLabel}
              </span>
              <span className="truncate font-mono-num text-[10.5px] font-semibold text-muted">
                · {summary.centerSpeedKn.toFixed(1)} kn {dirCard}
                
              </span>
              <button
                type="button"
                onClick={() => setScrubberExpanded((e) => !e)}
                data-testid="current-scrubber-toggle"
                aria-expanded={scrubberExpanded}
                className="ml-auto inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono-num text-[10px] font-bold text-ink transition-colors active:scale-95"
              >
                <span>48h</span>
                <span>{scrubberExpanded ? '▴' : '▾'}</span>
              </button>
            </div>

            {/* Ausklappbarer 48h-Slider + Jetzt-Reset + aquatische Farblegende */}
            {scrubberExpanded && (
              <div className="mt-1.5 border-t border-line/60 pt-1.5" data-testid="current-scrubber-expanded">
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={maxH}
                    value={hIdx}
                    onChange={(e) => {
                      setCurrentPlaying(false)
                      setCurrentHourIdx(Number(e.target.value))
                    }}
                    aria-label={lang === 'de' ? '48-Stunden-Strömungsvorschau' : '48-hour current timeline'}
                    data-testid="current-scrubber-range"
                    className="h-3.5 flex-1 cursor-pointer accent-[var(--accent)]"
                  />
                  {hIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentPlaying(false)
                        setCurrentHourIdx(0)
                      }}
                      className="shrink-0 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-accent"
                    >
                      {lang === 'de' ? 'Jetzt' : 'Now'}
                    </button>
                  )}
                </div>
                <div className="-mt-0.5 flex justify-between font-mono-num text-[9px] text-muted">
                  <span>{lang === 'de' ? 'Jetzt' : 'Now'}</span>
                  <span>+12h</span>
                  <span>+24h</span>
                  <span>+36h</span>
                  <span>+48h</span>
                </div>
                {summary.waveM != null && (
                  <div className="mb-1 font-mono-num text-[10px] font-semibold text-muted" data-testid="current-wave-readout">
                    {lang === 'de' ? 'Welle' : 'Wave'} {summary.waveM.toFixed(1)} m
                  </div>
                )}
                <div className="mt-1.5 flex items-center gap-1.5 font-mono-num text-[9.5px] text-muted" data-testid="current-color-legend">
                  {legend.map((stop) => (
                    <span key={stop.label} className="flex flex-1 items-center gap-1">
                      <span className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: stop.color }} />
                      <span className="shrink-0">{stop.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {!panel && layers.radar && radarFrames.length > 0 && !layers.wind && !layers.clouds && (
        <div className={'absolute ' + (dockVisible ? (editRouteMode ? 'bottom-[5.1rem]' : 'bottom-[5.1rem]') : 'bottom-2') + ' left-2 right-[4.5rem] z-10 max-w-md rounded-2xl border border-line bg-surface/95 px-2.5 py-1.5 shadow-lg backdrop-blur-xl'} data-testid="radar-timeline">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-ink">
            <CloudRain className="size-3.5 text-accent" />
            <span>Regenradar</span>
            <span className="ml-auto font-mono-num text-[11px] font-semibold text-muted">
              {new Date(radarFrames[radarIdx].time * 1000).toTimeString().slice(0, 5)}
            </span>
          </div>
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
            <button
              type="button"
              onClick={() => {
                setRadarPlaying(false)
                setLayers((prev) => ({ ...prev, radar: false }))
              }}
              aria-label={lang === 'de' ? 'Regenradar ausblenden' : 'Hide rain radar'}
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-line text-muted"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}

      {/* Docked Navigationsleiste: Fahrt (SOG) · Kurs (COG) · Zielkurs (BRG) · Ziel/Distanz + Steuerhilfe */}
      {dockVisible && (
        <div
          className="absolute inset-x-0 bottom-0 z-20 flex h-[4.6rem] flex-col border-t border-line bg-surface/95 text-ink backdrop-blur-xl"
          role="group"
          aria-label={lang === 'de' ? 'Navigationsinstrumente' : 'Navigation instruments'}
          data-testid="instrument-bar"
        >
          <div className="flex h-[0.95rem] items-center justify-center" data-testid="steering-cue">
            {revier === 'lago' && waypoints.length === 0 && (anchor.watching || trip.recording) && (
              <button
                type="button"
                onClick={statusPill.onClick}
                data-testid="hud-status-pill"
                className="mr-2 inline-flex items-center gap-1 text-[10px] font-semibold leading-none text-ink"
              >
                {statusPill.icon}
                <span>{statusPill.label}</span>
              </button>
            )}
            {steer ? (
              steer.side === 'on' ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold leading-none text-good">✓ {lang === 'de' ? 'Auf Kurs' : 'On course'}</span>
              ) : steer.side === 'stb' ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold leading-none text-good">
                  → +{Math.round(steer.delta)}° {lang === 'de' ? 'Stb' : 'stbd'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold leading-none text-bad">
                  ← {Math.round(Math.abs(steer.delta))}° {lang === 'de' ? 'Bb' : 'port'}
                </span>
              )
            ) : (
              <span className="text-[10px] font-semibold leading-none text-muted">
                {waypoints.length
                  ? cogDeg == null
                    ? lang === 'de' ? 'Steuerhilfe ab Fahrt' : 'Steering cue once moving'
                    : ''
                  : lang === 'de' ? 'Route planen: «Route» unten rechts' : 'Plan a route: «Route» bottom right'}
              </span>
            )}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-4 divide-x divide-[var(--line)] pb-1">
            <button type="button" onClick={() => setPanel('nav')} className="flex min-w-0 flex-col items-center justify-center px-1 text-center" data-testid="hud-sog">
              <span className="text-[9px] font-bold uppercase tracking-wider text-muted">{lang === 'de' ? 'Fahrt' : 'SOG'}</span>
              <span className="flex items-baseline gap-0.5 font-mono-num leading-none">
                <span className="text-xl font-bold tabular-nums">{hudWaiting ? '–' : hudPrimary.value}</span>
                <span className="text-[10px] font-semibold text-muted">{hudPrimary.unit}</span>
              </span>
              <span className="font-mono-num text-[9px] leading-tight text-muted">{hudWaiting ? '' : hudSecondary}</span>
            </button>
            <button type="button" onClick={() => setPanel('nav')} className="flex min-w-0 flex-col items-center justify-center px-1 text-center" data-testid="hud-cog">
              <span className="text-[9px] font-bold uppercase tracking-wider text-muted">{lang === 'de' ? 'Kurs' : 'COG'}</span>
              <span className="font-mono-num text-xl font-bold leading-none tabular-nums">
                {cogDeg != null ? formatBearing(cogDeg) : '–°'}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num text-[9px] leading-tight text-muted">
                <span
                  className={'size-1.5 rounded-full ' + (
                    fix ? 'bg-good' : geoStatus === 'denied' || geoStatus === 'error' || geoStatus === 'timeout' ? 'bg-bad' : 'bg-warn animate-pulse'
                  )}
                />
                {fix
                  ? '±' + fix.accuracy + ' m'
                  : geoStatus === 'denied'
                    ? lang === 'de' ? 'verweigert' : 'denied'
                    : geoStatus === 'timeout' || geoStatus === 'error' || geoStatus === 'unsupported'
                      ? lang === 'de' ? 'kein GPS' : 'no GPS'
                      : lang === 'de' ? 'GPS sucht…' : 'GPS…'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => (waypoints.length ? setPanel('route') : startEditRoute())}
              className="flex min-w-0 flex-col items-center justify-center px-1 text-center"
              data-testid="hud-brg"
            >
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-sky-600" style={{ color: 'var(--brg-accent, #0284c7)' }}>
                {lang === 'de' ? 'Zielkurs' : 'BRG'}
              </span>
              <span className="font-mono-num text-xl font-extrabold leading-none tabular-nums" style={{ color: 'var(--brg-accent, #0284c7)' }}>
                {targetLeg && waypoints.length ? formatBearing(targetLeg.bearingDeg) : '–°'}
              </span>
              <span className="font-mono-num text-[9px] leading-tight text-muted">
                {waypoints.length ? (targetLeg ? 'BRG' : lang === 'de' ? 'keine Position' : 'no position') : '–'}
              </span>
            </button>
            {waypoints.length >= 1 ? (
              <button
                type="button"
                onClick={() => setNavIndex((i) => (waypoints.length > 1 ? (i + 1) % waypoints.length : 0))}
                className="flex min-w-0 flex-col items-center justify-center px-1 text-center"
                data-testid="hud-target"
                aria-label={lang === 'de' ? 'Ziel-Wegpunkt wechseln' : 'Cycle target waypoint'}
              >
                <span className="max-w-full truncate text-[9px] font-bold uppercase tracking-wider text-muted">
                  {lang === 'de' ? 'Ziel' : 'To'} WP {Math.min(navIndex, waypoints.length - 1) + 1}
                  {waypoints.length > 1 ? ' ▸' : ''}
                </span>
                <span className="flex items-baseline gap-0.5 font-mono-num leading-none">
                  <span className="text-xl font-bold tabular-nums">{targetLeg ? formatLegDistance(targetLeg.distanceNm, revier === 'lago').replace(/ (nm|km)$/, '') : '–'}</span>
                  <span className="text-[10px] font-semibold text-muted">{revier === 'lago' ? 'km' : 'nm'}</span>
                </span>
                <span className="font-mono-num text-[9px] leading-tight text-muted">{lang === 'de' ? 'Distanz' : 'Distance'}</span>
              </button>
            ) : (
              <button type="button" onClick={startEditRoute} className="flex min-w-0 flex-col items-center justify-center px-1 text-center" data-testid="hud-route-add">
                <span className="text-[9px] font-bold uppercase tracking-wider text-muted">{lang === 'de' ? 'Ziel' : 'Target'}</span>
                <span className="inline-flex items-center gap-1 text-sm font-bold text-accent">
                  <Plus className="size-4" /> Route
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Kurs oben / Nord oben Kompass-Knopf + Wake-Lock Status (kompakt links unter Massstab) */}
      {!panel && !measureMode && !editRouteMode && (
        <div className="pointer-events-none absolute left-3 top-[max(6.4rem,calc(env(safe-area-inset-top,0px)+5.65rem))] z-10 flex items-center gap-1.5">
          <button
            type="button"
            data-testid="course-up-toggle"
            aria-pressed={courseUp}
            onClick={() => {
              setCourseUp((cur) => {
                const next = !cur
                const map = mapRef.current
                if (map) {
                  if (!next) {
                    map.easeTo({ bearing: 0, duration: 350 })
                  } else if (fix?.heading != null && Number.isFinite(fix.heading)) {
                    map.easeTo({ bearing: fix.heading, duration: 350 })
                  }
                }
                return next
              })
            }}
            aria-label={courseUp ? (lang === 'de' ? 'Nord oben aktivieren' : 'Switch to North-Up') : (lang === 'de' ? 'Kurs oben aktivieren' : 'Switch to Course-Up')}
            className={
              'pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-bold shadow-md backdrop-blur-xl transition-colors ' +
              (courseUp
                ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]'
                : 'border-line bg-surface/94 text-ink')
            }
          >
            <Compass className="size-3.5 shrink-0" />
            <span className="font-mono-num">
              {courseUp
                ? fix?.heading != null && Number.isFinite(fix.heading)
                  ? `${lang === 'de' ? 'Kurs' : 'COG'} · ${String(Math.round(fix.heading) % 360).padStart(3, '0')}°`
                  : lang === 'de'
                    ? 'Kurs oben'
                    : 'Course-Up'
                : 'N'}
            </span>
          </button>
          {wakeActive && (
            <button
              type="button"
              onClick={() => setPanel('navsettings')}
              aria-label={lang === 'de' ? 'Navigations-Einstellungen' : 'Navigation settings'}
              data-testid="wake-lock-badge"
              title={lang === 'de' ? 'Display bleibt aktiv' : 'Screen stays awake'}
              className="pointer-events-auto inline-flex min-h-10 items-center gap-1 rounded-full border border-emerald-500/40 bg-surface/94 px-2.5 text-[11px] font-bold text-emerald-700 shadow-md backdrop-blur-xl"
            >
              <Sun className="size-3" />
              {lang === 'de' ? 'Wach' : 'Awake'}
            </button>
          )}
          <button
            type="button"
            data-testid="nav-settings-pill"
            onClick={() => setPanel('navsettings')}
            aria-label={lang === 'de' ? 'Navigations-Einstellungen' : 'Navigation settings'}
            title={lang === 'de' ? 'Navigations-Einstellungen' : 'Navigation settings'}
            className="pointer-events-auto grid size-10 place-items-center rounded-full border border-line bg-surface/94 text-ink shadow-md backdrop-blur-xl"
          >
            <SlidersHorizontal className="size-4" />
          </button>
          {isMarine && layers.diveSites && (
            <a
              href="https://indive.io"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="world-indive-map-attribution"
              className="pointer-events-auto inline-block max-w-[15rem] rounded-xl bg-surface/88 px-2 py-1 text-[10px] leading-tight font-semibold text-muted backdrop-blur-md"
            >
              Daten: InDive, CC BY-NC-SA
            </a>
          )}
        </div>
      )}

      {/* 1-Tipp Fahrt starten / beenden (Lago See-Karte) */}
      {revier === 'lago' && !panel && !measureMode && !selectedWp && (
        <div className={'pointer-events-none absolute left-3 right-[4.5rem] z-20 flex justify-center ' + (dockVisible ? 'bottom-[5.25rem]' : 'bottom-4')} data-testid="lago-quick-trip-bar">
          {!trip.recording ? (
            <button type="button" onClick={handleStartQuickTrip} data-testid="lago-start-trip-btn" className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-bold text-[var(--accent-fg)] shadow-lg transition-transform active:scale-95">
              <Play className="size-3.5 fill-current" />
              {lang === 'de' ? 'Fahrt starten' : 'Start trip'}
            </button>
          ) : (
            <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-line bg-surface/96 py-1.5 pl-3.5 pr-1.5 shadow-xl backdrop-blur-xl">
              <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
              <span className="font-mono-num text-xs font-bold text-ink">
                {lang === 'de' ? 'Fahrt' : 'Trip'} · {formatElapsed(trip.elapsedSec)}
                {trip.summary.distanceKm >= 0.05 ? ' · ' + trip.summary.distanceKm.toFixed(1).replace('.', ',') + ' km' : ''}
              </span>
              <button type="button" onClick={handleFinishQuickTrip} data-testid="lago-stop-trip-btn" className="min-h-8 rounded-full bg-red-600 px-3 text-xs font-bold text-white shadow-xs transition-transform active:scale-95">
                {lang === 'de' ? 'Beenden' : 'Finish'}
              </button>
            </div>
          )}
        </div>
      )}
      {/* Auto-Weiter Ankunfts-Toast (4 s, nicht blockierend) */}
      {autoToast && (
        <div
          role="status"
          data-testid="auto-advance-toast"
          className="pointer-events-none absolute left-1/2 top-[max(4.4rem,calc(env(safe-area-inset-top,0px)+3.8rem))] z-30 -translate-x-1/2 whitespace-nowrap rounded-full border border-emerald-500/50 bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg"
        >
          {autoToast}
        </div>
      )}

      {/* Hinweis im Mess-Modus */}
      {measureMode && !panel && (
        <div
          className="pointer-events-none absolute left-2 right-2 top-[max(6.6rem,calc(env(safe-area-inset-top,0px)+5.85rem))] z-10 flex flex-col items-center gap-1.5"
          data-testid="measure-hint"
        >
          <div className="rounded-full border border-line bg-surface/95 px-3 py-1 text-center text-[11px] font-semibold text-ink shadow-md backdrop-blur-xl">
            {lang === 'de' ? 'Tippen = Messpunkt · Ziehen = verschieben' : 'Tap = measure point · Drag = move'}
            {measureSummary?.routed ? (lang === 'de' ? ' · Distanz entlang Wasserweg' : ' · distance along water route') : ''}
          </div>
          <div className="pointer-events-auto flex gap-1.5">
            {ownPos && (
              <button
                type="button"
                onClick={() => setMeasurePts((prev) => (prev.length ? prev : [ownPos]))}
                disabled={measurePts.length > 0}
                className="min-h-10 rounded-full border border-line bg-surface/95 px-3.5 text-xs font-semibold text-ink shadow-md backdrop-blur-xl disabled:opacity-40"
              >
                {t.measureFromOwn}
              </button>
            )}
            {revier === 'lago' && (
              <button
                type="button"
                onClick={() => setUseWaterRoute((v) => !v)}
                aria-pressed={useWaterRoute}
                data-testid="measure-water-route"
                className={'min-h-10 rounded-full border px-3.5 text-xs font-semibold shadow-md backdrop-blur-xl ' + (useWaterRoute ? 'border-[#c026d3] bg-[#c026d3] text-white' : 'border-line bg-surface/95 text-ink')}
              >
                {t.waterRouting}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hinweis im Bearbeiten-Modus */}
      {editRouteMode && !panel && (
        <div
          className="pointer-events-none absolute left-2 right-2 top-[max(6.6rem,calc(env(safe-area-inset-top,0px)+5.85rem))] z-10 flex justify-center"
          data-testid="route-edit-hint"
        >
          <div className="rounded-full border border-line bg-surface/95 px-3 py-1 text-center text-[11px] font-semibold text-ink shadow-md backdrop-blur-xl">
            {lang === 'de' ? 'Tippen = neuer WP · Ziehen = verschieben · + = einfügen' : 'Tap = new WP · Drag = move · + = insert'}
          </div>
        </div>
      )}

      {/* Wegpunkt-Aktionen */}
      {selectedWp && !panel && (
        <div
          className={'absolute left-2 right-[4.5rem] z-30 max-w-md rounded-2xl border border-line bg-surface/97 p-2.5 shadow-xl backdrop-blur-xl ' + (dockVisible ? 'bottom-[5.1rem]' : 'bottom-3')}
          data-testid="wp-actions"
        >
          <div className="flex items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#ff5a1f] text-xs font-bold text-white">{selectedWpIndex + 1}</span>
            <input
              value={wpNameDraft}
              onChange={(e) => setWpNameDraft(e.target.value)}
              onBlur={() => {
                if (wpNameDraft.trim() && wpNameDraft.trim() !== selectedWp.name) {
                  pushUndo(waypoints)
                  onChangeWaypoints(renameWaypoint(waypoints, selectedWpIndex, wpNameDraft))
                }
              }}
              aria-label={lang === 'de' ? 'Name des Wegpunkts' : 'Waypoint name'}
              className="min-h-9 min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-2.5 text-sm font-semibold text-ink focus:outline-none"
            />
            <button type="button" onClick={() => setSelectedWpId(null)} aria-label={t.close} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-1 font-mono-num text-[11px] text-muted">
            {formatLatLon(selectedWp.lat, selectedWp.lon, coordFmt)}
            {selectedWpIndex > 0 && waypoints[selectedWpIndex - 1]
              ? ' · ' + formatLegDistance(legInfo(waypoints[selectedWpIndex - 1], selectedWp).distanceNm, revier === 'lago') + ' · ' + formatBearing(legInfo(waypoints[selectedWpIndex - 1], selectedWp).bearingDeg)
              : ownPos
                ? ' · ' + formatLegDistance(legInfo(ownPos, selectedWp).distanceNm, revier === 'lago') + ' · ' + formatBearing(legInfo(ownPos, selectedWp).bearingDeg)
                : ''}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setNavIndex(selectedWpIndex)
                setSelectedWpId(null)
              }}
              className={'min-h-10 rounded-xl text-xs font-bold ' + (selectedWpIndex === navIndex ? 'border border-line bg-surface-2 text-muted' : 'bg-accent')}
            >
              {selectedWpIndex === navIndex ? (lang === 'de' ? '✓ Aktives Ziel' : '✓ Active target') : lang === 'de' ? 'Als Ziel setzen' : 'Set as target'}
            </button>
            <button
              type="button"
              onClick={() => {
                pushUndo(waypoints)
                onChangeWaypoints(removeWaypoint(waypoints, selectedWpIndex))
                setNavIndex((a) => activeIndexAfterRemove(a, selectedWpIndex, waypoints.length - 1))
                setSelectedWpId(null)
              }}
              className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-[var(--bad)] text-xs font-bold text-bad"
            >
              <Trash2 className="size-3.5" /> {lang === 'de' ? 'Löschen' : 'Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Bottom-Right Thumb Cluster: Ankerwache + GPS/Position + Route + Ebenen */}
      <div className={'absolute right-3 z-20 flex flex-col gap-2.5 ' + (dockVisible ? 'bottom-[5.1rem]' : 'bottom-4')}>
        <button
          type="button"
          onClick={() => setPanel((p) => (p === 'anchor' ? null : 'anchor'))}
          aria-label={t.anchorWatch}
          title={t.anchorWatch}
          aria-pressed={panel === 'anchor'}
          data-testid="anchor-watch-button"
          data-watching={anchor.watching ? 'true' : 'false'}
          className={'relative grid size-12 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-transform active:scale-95 ' + (
            anchor.watching
              ? anchor.status === 'warn' || anchor.status === 'breach'
                ? 'border-[var(--bad)] bg-surface/94 text-bad ring-2 ring-[var(--bad)]'
                : 'border-[var(--good,#16a34a)] bg-surface/94 text-good ring-2 ring-emerald-500'
              : panel === 'anchor'
                ? 'border-[var(--accent)] bg-accent'
                : 'border-line bg-surface/94 text-ink'
          )}
        >
          <Anchor className="size-5" />
          {anchor.watching && (
            <span className={'absolute top-1.5 right-1.5 size-2.5 rounded-full ring-2 ring-[var(--surface)] ' + (anchor.status === 'warn' || anchor.status === 'breach' ? 'bg-bad' : 'bg-good')} />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!gpsEnabled) onToggleGps()
            setGpsMsgDismissed(false)
            if (fix) {
              // Follow-Me (wieder) aktivieren und auf die Position zentrieren
              if (revierRef.current === 'lago') lagoUserMovedRef.current = true
              setFollow(true)
              mapRef.current?.flyTo({ center: [fix.lon, fix.lat], zoom: Math.max(mapRef.current.getZoom(), 13), duration: 700 })
            } else if (gpsEnabled && follow) {
              // Bereits aktiv, aber noch kein Fix → Positions-/Track-Details öffnen
              setPanel((p) => (p === 'nav' ? null : 'nav'))
            } else {
              setFollow(true)
              if (!gpsEnabled) setPanel(null)
            }
          }}
          aria-label={lang === 'de' ? 'GPS & Position' : 'GPS & Position'}
          aria-pressed={follow}
          className={`relative grid size-12 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-transform active:scale-95 ${
            follow && gpsEnabled
              ? 'border-[var(--accent)] bg-accent'
              : panel === 'nav'
                ? 'border-[var(--accent)] bg-surface/94 text-accent'
                : 'border-line bg-surface/94 text-ink'
          }`}
        >
          {follow && gpsEnabled && fix && (
            <span className="pointer-events-none absolute inset-0 animate-ping rounded-full bg-[var(--accent)] opacity-30" />
          )}
          <Crosshair className={`relative size-5 ${gpsEnabled && !fix && geoStatus === 'watching' ? 'animate-pulse' : ''}`} />
          {(gpsEnabled || manualFix) && (
            <span className="absolute top-2 right-2 size-2 rounded-full bg-good ring-2 ring-[var(--surface)]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => (editRouteMode ? finishEditRoute() : startEditRoute())}
            aria-label={lang === 'de' ? 'Route bearbeiten' : 'Edit route'}
            aria-pressed={editRouteMode}
            data-testid="route-edit-toggle"
            className={'relative grid size-12 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-transform active:scale-95 ' + (
              editRouteMode ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface/94 text-ink'
            )}
          >
            <RouteIcon className="size-5" />
            {waypoints.length > 0 && !editRouteMode && (
              <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 font-mono-num text-[10px] font-bold leading-5">
                {waypoints.length}
              </span>
            )}
        </button>
        <button
          type="button"
          onClick={() => setPanel((p) => (p === 'layers' ? null : 'layers'))}
          aria-label={t.layers}
          className={`grid size-12 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-transform active:scale-95 ${
            panel === 'layers'
              ? 'border-[var(--accent)] bg-accent'
              : 'border-line bg-surface/94 text-ink'
          }`}
        >
          <Layers className="size-5" />
        </button>
      </div>

      {/* Native Mobile BottomSheet for Layers & Chart Tools */}
      <BottomSheet open={panel !== null} onClose={() => setPanel(null)} title={panelTitle}>
        {panel === 'layers' && (
          <div className="space-y-4 text-sm">
            {/* Seekarten-Stil: 1-Tap-Chips */}
            <div>
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                {lang === 'de' ? 'Basiskarte' : 'Basemap'}
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-line bg-surface-2 p-1.5" role="radiogroup" aria-label={lang === 'de' ? 'Basiskarte' : 'Basemap'} data-testid="chart-style-chips">
                {(
                  [
                    ['ocean', lang === 'de' ? 'Seekarte' : 'Chart', 'Seascape', Waves],
                    ['vector', 'Vektor', 'Open Waters', Layers],
                    ['satellite', lang === 'de' ? 'Satellitenbild' : 'Satellite', 'Esri · Sentinel-2', Globe],
                    ['land', lang === 'de' ? 'Landkarte' : 'Standard map', 'OpenStreetMap', MapIcon],
                  ] as [ChartStyle, string, string, typeof Waves][]
                ).map(([id, title, sub, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={chartStyle === id}
                    data-testid={'chart-style-' + id}
                    onClick={() => setChartStyle(id)}
                    className={'flex min-h-12 items-center gap-2.5 rounded-xl px-3 text-left ' + (chartStyle === id ? 'bg-accent shadow-xs' : 'text-ink hover:bg-surface')}
                  >
                    <Icon className="size-5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-bold leading-tight">{title}</span>
                      <span className={'block truncate text-[11px] leading-tight ' + (chartStyle === id ? 'opacity-80' : 'text-muted')}>{sub}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-muted" data-testid="chart-style-attribution">
                {chartStyle === 'ocean'
                  ? '© Open Waters Seascape · OpenStreetMap · OpenSeaMap'
                  : chartStyle === 'satellite'
                    ? 'Esri World Imagery · Sentinel-2 cloudless (EOX) · Esri'
                    : chartStyle === 'land'
                      ? '© OpenStreetMap-Mitwirkende'
                      : '© Open Waters · OpenStreetMap · OpenSeaMap'}
                {(chartStyle === 'satellite' || chartStyle === 'land') && layers.seamarks ? ' · OpenSeaMap' : ''}
              </p>
            </div>

            {chartStyle === 'ocean' && (
              <div data-testid="safety-depth-chips">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                  {lang === 'de' ? 'Sicherheitstiefe (Untiefen-Warnung)' : 'Safety depth (shallow warning)'}
                </div>
                <div className="grid grid-cols-5 gap-1 rounded-2xl border border-line bg-surface-2 p-1" role="radiogroup" aria-label={lang === 'de' ? 'Sicherheitstiefe' : 'Safety depth'}>
                  {SAFETY_DEPTHS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={safetyDepth === m}
                      onClick={() => setSafetyDepth(m)}
                      className={'min-h-10 rounded-xl text-xs font-bold ' + (safetyDepth === m ? 'bg-accent shadow-xs' : 'text-ink hover:bg-surface')}
                    >
                      {m} m
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[10px] text-muted">
                  {lang === 'de' ? 'Tiefen ohne Seekartennull – nicht für amtliche Navigation.' : 'Depths not referenced to chart datum – not for official navigation.'}
                </p>
              </div>
            )}

            {/* 1-Tap Layer Toggle Chips */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['wind', 'Windfeld (72h)', Wind],
                  ['radar', 'Regenradar', CloudRain],
                  ['clouds', 'Wolken & Regen', Waves],
                  ['depths', 'Tiefen & Konturen', Compass],
                  ['seamarks', 'Seezeichen', Navigation],
                  ...(revier === 'lago'
                    ? [
                        ['pois', 'Tank, Steg & POIs', MapPin],
                        ['zones', '300-m-Uferzone', Anchor],
                      ]
                    : [
                        ['currents', lang === 'de' ? 'Strömungen' : 'Currents', Waves],
                        ['diveSites', lang === 'de' ? 'Tauchplätze' : 'Dive sites', Compass],
                        ['seaPois', lang === 'de' ? 'Buchten & Häfen' : 'Bays & Harbours', Anchor],
                      ]),
                ] as [keyof typeof layers, string, typeof Wind][]
              ).map(([key, label, Icon]) => {
                const on = layers[key]
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key], ...(key === 'currents' && !prev.currents ? { diveSites: true } : {}) }))}
                    className={`flex min-h-12 items-center gap-2.5 rounded-2xl border px-3.5 text-left text-xs font-semibold transition-colors ${
                      on
                        ? 'border-[var(--accent)] bg-accent shadow-xs'
                        : 'border-line bg-surface-2 text-ink'
                    }`}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                )
              })}

            </div>

            {/* Live-AIS (Open Waters, Europa) – standardmaessig aus */}
            {revier === 'sea' && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onToggleAis}
                  aria-pressed={aisOn}
                  className={`flex min-h-12 w-full items-center gap-2.5 rounded-2xl border px-3.5 text-left text-xs font-semibold transition-colors ${aisOn ? 'border-[var(--accent)] bg-surface-2 text-ink' : 'border-line bg-surface-2 text-muted'}`}
                >
                  <Radio className="size-4 shrink-0 text-accent" />
                  <span className="flex-1 truncate">
                    {lang === 'de' ? 'Live-AIS (Open Waters · Europa)' : 'Live AIS (Open Waters · Europe)'}
                    {vessels.length > 0 ? ` · ${vessels.length}` : ''}
                  </span>
                  <span className={`${aisOn ? 'bg-accent' : 'bg-surface text-muted'} rounded-full px-2 py-0.5 text-[10px] font-bold`}>
                    {aisOn ? 'EIN' : 'AUS'}
                  </span>
                </button>
              </div>
            )}

            {/* Lago POI Filter & Rules */}
            {revier === 'lago' && layers.pois && (
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">POI-Filter</div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPoiFilter('all')}
                    className={`min-h-9 rounded-xl px-3 text-xs font-semibold ${poiFilter === 'all' ? 'bg-accent' : 'bg-surface-2 text-ink'}`}
                  >
                    Alle ({CURATED_POIS.length})
                  </button>
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setPoiFilter(c.key)}
                      className={`min-h-9 rounded-xl px-3 text-xs font-semibold ${poiFilter === c.key ? 'bg-accent' : 'bg-surface-2 text-ink'}`}
                    >
                      {c.emoji} {c.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {revier === 'lago' && layers.zones && (
              <div className="space-y-1 rounded-2xl border border-line bg-surface-2 p-3 text-xs text-muted">
                {LAKE_RULES.map((r) => (
                  <div key={r}>• {r}</div>
                ))}
              </div>
            )}

            {/* Quick Chart Tools Row */}
            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                {lang === 'de' ? 'Karten-Werkzeuge' : 'Chart Tools'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={startMeasure}
                  data-testid="measure-start"
                  className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3.5 text-xs font-semibold text-ink"
                >
                  <Ruler className="size-4 text-accent" />
                  {t.measure}
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('route')}
                  className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3.5 text-xs font-semibold text-ink"
                >
                  <RouteIcon className="size-4 text-accent" />
                  Route ({waypoints.length})
                </button>
                {revier === 'sea' && (
                  <button
                    type="button"
                    onClick={() => setPanel('tides')}
                    className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3.5 text-xs font-semibold text-ink"
                  >
                    <Waves className="size-4 text-accent" />
                    {t.tides}
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearOfflineTileCache}
                  className="flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3.5 text-xs font-semibold text-ink"
                >
                  <Trash2 className="size-4 text-muted" />
                  Offline-Cache
                </button>
              </div>
              {tileCacheNote && <div className="mt-2 text-xs font-semibold text-good">{tileCacheNote}</div>}
            </div>
            {revier === 'lago' && layers.zones && (
              <div className="rounded-2xl bg-surface-2 p-3 text-xs">
                <div className="font-bold text-ink">{lang === 'de' ? LAGO_SHORE_RULE.titleDe : LAGO_SHORE_RULE.titleEn}</div>
                <p className="mt-0.5 text-muted">{lang === 'de' ? LAGO_SHORE_RULE.bodyDe : LAGO_SHORE_RULE.bodyEn}</p>
              </div>
            )}
            <div className="border-t border-line pt-3">
              <OfflinePackCard revier={revier} lang={lang} center={center} waypoints={waypoints} compact />
            </div>
          </div>
        )}

        {panel === 'tides' && <TideChart tides={tides} loading={tidesLoading} onRefresh={loadChartTides} compact />}

        {panel === 'nav' && (
          <div className="space-y-4 text-sm">
            <div className="rounded-2xl bg-surface-2 p-3 font-mono-num text-xs">
              <div className="font-semibold text-ink">
                {formatLatLon(ownPos?.lat ?? center.lat, ownPos?.lon ?? center.lon, coordFmt)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                <UtcClock /> · GPS: {geoStatus}
                {fix ? ` · ±${fix.accuracy}m · SOG ${fix.speedKn != null ? formatSpeed(fix.speedKn, revier) : '0.0'}` : manualFix ? ` · ${t.manualPos}` : ''}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onToggleGps}
                className={`min-h-11 flex-1 rounded-2xl px-4 font-semibold ${gpsEnabled ? 'bg-accent' : 'border border-line bg-surface-2 text-ink'}`}
              >
                {gpsEnabled ? 'GPS aktiv' : 'GPS starten'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualFix(center)
                  if (revierRef.current === 'lago') lagoUserMovedRef.current = true
                  setPanel(null)
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-line bg-surface-2 px-4 font-semibold text-ink"
              >
                <MapPin className="size-4 text-accent" /> {t.setHere}
              </button>
              {manualFix && (
                <button
                  type="button"
                  onClick={() => setManualFix(null)}
                  className="min-h-11 rounded-2xl border border-line px-3.5 text-xs text-muted"
                >
                  Manuell löschen
                </button>
              )}
            </div>

            <div className="space-y-2.5 rounded-2xl border border-line bg-surface-2 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold">GPX-Track-Aufzeichnung</span>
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
                  className={`min-h-10 rounded-xl px-4 text-xs font-semibold ${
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
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-semibold"
                    >
                      <Download className="size-3.5" /> GPX
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyTrackToLogbook}
                      className="min-h-10 rounded-xl border border-[var(--teal)] px-3 text-xs font-semibold text-teal"
                    >
                      {t.saveToLogbook}
                    </button>
                    <button
                      type="button"
                      onClick={trip.clear}
                      className="min-h-10 rounded-xl border border-line px-3 text-xs text-muted"
                    >
                      {t.clear}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {panel === 'route' && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-muted">
              Setze Wegpunkte per Fadenkreuz oder aktiviere «Auf Karte tippen».
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => addWaypointAt(`WP ${waypoints.length + 1}`, center.lat, center.lon)}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-accent px-3 text-xs font-semibold"
              >
                <Plus className="size-4" /> Mitte als WP
              </button>
              <button
                type="button"
                onClick={() => {
                  setDropWaypointMode((d) => !d)
                  setPanel(null)
                }}
                className={`min-h-12 rounded-2xl border px-3 text-xs font-semibold ${
                  dropWaypointMode ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2 text-ink'
                }`}
              >
                {dropWaypointMode ? 'Tippen: AN' : 'Auf Karte tippen'}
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
                className={`min-h-11 rounded-2xl px-4 text-xs font-semibold disabled:opacity-40 ${
                  navActive ? 'bg-red-600 text-white' : 'border border-line bg-surface-2 text-ink'
                }`}
              >
                {navActive ? t.routeNavStop : t.routeNavStart}
              </button>
              {navActive && waypoints.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setNavIndex((i) => Math.max(0, i - 1))}
                    className="min-h-11 rounded-2xl border border-line px-3.5 text-xs font-semibold"
                  >
                    ◀ WP
                  </button>
                  <button
                    type="button"
                    onClick={() => setNavIndex((i) => Math.min(waypoints.length - 1, i + 1))}
                    className="min-h-11 rounded-2xl border border-line px-3.5 text-xs font-semibold"
                  >
                    WP ▶
                  </button>
                </>
              )}
              {onOpenRouteTab && (
                <button
                  type="button"
                  onClick={() => {
                    setPanel(null)
                    onOpenRouteTab()
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-line bg-surface-2 px-4 text-xs font-semibold"
                >
                  <Compass className="size-4" /> Törn öffnen
                </button>
              )}
            </div>
          </div>
        )}

        {panel === 'navsettings' && (
          <div className="space-y-2.5 text-sm" data-testid="nav-settings-sheet">
            <button
              type="button"
              onClick={() => {
                setCourseUp((cur) => {
                  const next = !cur
                  const map = mapRef.current
                  if (map) {
                    if (!next) map.easeTo({ bearing: 0, duration: 350 })
                    else if (fix?.heading != null && Number.isFinite(fix.heading)) map.easeTo({ bearing: fix.heading, duration: 350 })
                  }
                  return next
                })
              }}
              aria-pressed={courseUp}
              data-testid="nav-settings-course-up"
              className={`flex min-h-12 w-full items-center gap-2.5 rounded-2xl border px-3.5 text-left text-xs font-semibold ${courseUp ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface-2 text-ink'}`}
            >
              <Compass className="size-4 shrink-0" />
              <span className="flex-1">{lang === 'de' ? 'Kurs oben' : 'Course-up'}</span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-ink">{courseUp ? 'EIN' : 'AUS'}</span>
            </button>
            <button
              type="button"
              onClick={toggleAutoAdvance}
              aria-pressed={autoAdvance}
              data-testid="auto-advance-toggle"
              className={`flex min-h-12 w-full items-center gap-2.5 rounded-2xl border px-3.5 text-left text-xs font-semibold ${autoAdvance ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface-2 text-ink'}`}
            >
              <Navigation className="size-4 shrink-0" />
              <span className="flex-1">{lang === 'de' ? 'Auto-Weiter am Wegpunkt (100 m)' : 'Auto-advance at waypoint (100 m)'}</span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-ink">{autoAdvance ? 'EIN' : 'AUS'}</span>
            </button>
            <button
              type="button"
              onClick={toggleKeepAwake}
              aria-pressed={keepAwake}
              data-testid="wake-lock-toggle"
              className={`flex min-h-12 w-full items-center gap-2.5 rounded-2xl border px-3.5 text-left text-xs font-semibold ${keepAwake ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface-2 text-ink'}`}
            >
              <Sun className="size-4 shrink-0" />
              <span className="flex-1">{lang === 'de' ? 'Display aktiv (Wake Lock)' : 'Keep screen awake (wake lock)'}</span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-ink">{keepAwake ? 'EIN' : 'AUS'}</span>
            </button>
            {onModeChange && (
              <div className="pt-1" data-testid="nav-settings-theme">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                  {lang === 'de' ? 'Darstellung' : 'Appearance'}
                </div>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={lang === 'de' ? 'Darstellung' : 'Appearance'}>
                  {(
                    [
                      ['day', lang === 'de' ? 'Hell' : 'Day', Sun],
                      ['dusk', lang === 'de' ? 'Dämmerung' : 'Dusk', Sunrise],
                      ['night', lang === 'de' ? 'Nacht' : 'Night', Moon],
                    ] as [DisplayMode, string, typeof Sun][]
                  ).map(([m, label, Icon]) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={mode === m}
                      data-testid={'nav-settings-theme-' + m}
                      onClick={() => onModeChange(m)}
                      className={'flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl border text-xs font-bold ' + (mode === m ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface-2 text-ink')}
                    >
                      <Icon className="size-4" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="pt-1" data-testid="nav-settings-tools">
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                {lang === 'de' ? 'Bord-Werkzeuge' : 'On-board tools'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPanel('anchor')}
                  data-testid="nav-settings-anchor"
                  className="flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink"
                >
                  <Anchor className="size-4 shrink-0 text-accent" />
                  <span className="truncate">{t.anchorWatch}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('nav')}
                  data-testid="nav-settings-gps-track"
                  className="flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink"
                >
                  <Navigation className="size-4 shrink-0 text-accent" />
                  <span className="truncate">GPS &amp; GPX-Track</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {panel === 'anchor' && (
          <div className="space-y-3.5 text-sm">
            <div className="flex items-center justify-between rounded-2xl bg-surface-2 p-3.5 font-mono-num text-xs">
              <div>
                <div className="text-muted">Status</div>
                <div className="text-sm font-bold uppercase">{anchor.status}</div>
                {anchor.watching && (
                  <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-600/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700" data-testid="anchor-wake-badge">
                    <Sun className="size-3" /> {wakeLocked ? (lang === 'de' ? 'Display aktiv' : 'Screen awake') : (lang === 'de' ? 'Wachhalter an' : 'Wake lock on')}
                  </div>
                )}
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
                className="mt-1.5 w-full accent-[var(--accent)]"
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
                    setPanel(null)
                  }}
                  className="min-h-12 flex-1 rounded-2xl bg-accent font-bold"
                >
                  {t.dropAnchor}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={anchor.lift}
                  className="min-h-12 flex-1 rounded-2xl bg-red-600 font-bold text-white"
                >
                  {t.liftAnchor}
                </button>
              )}
            </div>
            <p className="text-[11px] text-muted">
              Alarm ab 3 Fixes ausserhalb des Radius (Vorwarnung ab 80%). Bildschirm bleibt wach (Wake Lock). Ohne Gewähr.
            </p>
            <p className="text-[11px] font-semibold text-muted" data-testid="anchor-browser-note">
              {lang === 'de'
                ? 'Hinweis: Im Browser bleibt der Alarm nur bei eingeschaltetem Display aktiv (Wake Lock).'
                : 'Note: In the browser, the alarm only stays active while the display is on (wake lock).'}
            </p>
          </div>
        )}
      </BottomSheet>

      {/* Skipper-POI BottomSheet */}
      <BottomSheet
        open={selectedSkipperPoi != null}
        onClose={() => setSelectedSkipperPoi(null)}
        title={selectedSkipperPoi?.name ?? ''}
        subtitle={selectedSkipperPoi ? [
          selectedSkipperPoi.category === 'fuel' ? (lang === 'de' ? 'Bootstankstelle' : 'Boat fuel dock')
            : selectedSkipperPoi.category === 'gast' ? (lang === 'de' ? 'Steg-Restaurant & Gästeplätze' : 'Lakeside restaurant & guest berth')
            : selectedSkipperPoi.category === 'anchorage' ? (lang === 'de' ? 'Ankerbucht' : 'Anchorage')
            : (lang === 'de' ? 'Hafen / Marina' : 'Harbour / Marina'),
          formatPoiDistance(ownPos ?? (revier === 'lago' ? { lat: 46.156, lon: 8.773 } : center), selectedSkipperPoi, lang === 'de')
        ].join(' · ') : undefined}
      >
        {selectedSkipperPoi && (
          <div className="space-y-3.5 text-sm">
            <p className="text-muted">{lang === 'de' ? selectedSkipperPoi.noteDe : selectedSkipperPoi.noteEn}</p>
            {(() => {
              const windHere = wxGrid ? sampleGridAt(wxGrid, selectedSkipperPoi.lat, selectedSkipperPoi.lon, wxHour) : null
              const windDeg = windHere ? (Math.atan2(-windHere.u, -windHere.v) * 180 / Math.PI + 360) % 360 : (tripWindSnap?.directionDeg ?? null)
              const hint = windShelterHint(selectedSkipperPoi, windDeg, lang === 'de')
              return hint ? (
                <div className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3.5 py-2.5 text-xs font-semibold text-ink">
                  <Wind className="size-4 shrink-0 text-accent" /><span>{hint}</span>
                </div>
              ) : null
            })()}
            <button type="button" onClick={() => { onChangeWaypoints(appendWaypoint(waypoints, selectedSkipperPoi.lat, selectedSkipperPoi.lon, selectedSkipperPoi.name)); setSelectedSkipperPoi(null) }} data-testid="skipper-poi-as-target" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-sm font-bold text-[var(--accent-fg)] shadow-xs transition-transform active:scale-[0.98]">
              <Navigation className="size-4" />
              {lang === 'de' ? 'Als Ziel zur Route hinzufügen' : 'Add as route destination'}
            </button>
          </div>
        )}
      </BottomSheet>
      {/* Tauchbedingungen-Sheet (Unterwasserstroemungen, Gezeitenkurve, 5-Tage-Vorschau) */}
      <DiveConditionsSheet
        site={selectedDiveSite}
        onClose={() => setSelectedDiveSite(null)}
        onAddToRoute={(site) => {
          onChangeWaypoints(appendWaypoint(waypoints, site.lat, site.lon, site.name))
          setSelectedDiveSite(null)
        }}
        onSelectSite={(next) => {
          setSelectedDiveSite(next)
          mapRef.current?.flyTo({ center: [next.lon, next.lat], zoom: Math.max(mapRef.current.getZoom(), 12.2), duration: 450 })
        }}
        allSites={globalDiveSites}
        userPos={fix}
        lang={lang}
      />

      {/* Detail Popups for POI / AIS Vessel / Seamark */}
      {(selectedPoi || selectedVessel || selectedSeamark) && (
        <div className="absolute top-20 right-3 left-3 z-20 mx-auto max-w-sm rounded-2xl border border-line bg-surface/98 p-4 text-xs shadow-2xl backdrop-blur-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="font-display text-base font-bold text-ink">
              {selectedPoi?.name || selectedVessel?.name || selectedSeamark?.name || 'Seezeichen'}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedPoi(null)
                setSelectedVessel(null)
                setSelectedSeamark(null)
              }}
              aria-label={t.close}
              className="grid size-8 place-items-center rounded-full bg-surface-2 text-muted"
            >
              <X className="size-4" />
            </button>
          </div>

          {selectedPoi && (
            <div className="mt-2 space-y-2">
              {selectedPoi.detail && <p className="text-muted">{selectedPoi.detail}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {selectedPoi.website && (
                  <a
                    href={selectedPoi.website}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-9 inline-flex items-center rounded-xl bg-accent px-3 font-semibold"
                  >
                    Website
                  </a>
                )}
                {selectedPoi.phone && (
                  <a href={`tel:${selectedPoi.phone}`} className="min-h-9 inline-flex items-center rounded-xl border border-line px-3">
                    {selectedPoi.phone}
                  </a>
                )}
              </div>
            </div>
          )}

          {selectedVessel && (
            <dl className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1.5 font-mono-num">
              <dt className="text-muted">MMSI</dt><dd>{selectedVessel.mmsi}</dd>
              <dt className="text-muted">SOG / COG</dt>
              <dd>{selectedVessel.sog?.toFixed(1) ?? '–'} kn / {selectedVessel.cog != null ? `${Math.round(selectedVessel.cog)}°` : '–'}</dd>
              <dt className="text-muted">Kurs (HDG)</dt>
              <dd>{selectedVessel.heading != null ? `${Math.round(selectedVessel.heading)}°` : '–'}</dd>
              <dt className="text-muted">Typ / Flagge</dt><dd>{selectedVessel.shipType} {selectedVessel.flag ?? ''}</dd>
              {selectedVessel.dest && (
                <>
                  <dt className="text-muted">Ziel</dt><dd className="truncate">{selectedVessel.dest}</dd>
                </>
              )}
              {selectedVessel.length != null && (
                <>
                  <dt className="text-muted">Länge</dt><dd>{selectedVessel.length} m</dd>
                </>
              )}
            </dl>
          )}

          {selectedSeamark && (
            <dl className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1 font-mono-num">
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
