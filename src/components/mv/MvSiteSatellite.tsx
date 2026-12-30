// v49 · Satelliten-Nahaufnahme des Riffs im Tauchplatz-Detail
// Esri World Imagery (hochaufgelöst, bis Zoom 17 in den Malediven) über EOxCloudless 2024 (lückenloser Untergrund).
// Beide ohne API-Key, mit sichtbarer Attribution. Tippen öffnet die grosse Karte.
// v50 · Animierte Modellströmung über dem Bild, Zeitregler und Wiedergabe für die nächsten 24 h.
import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import { Pause, Play } from 'lucide-react'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Lang } from '../../lib/i18n'
import { formatMaldivesDateTime, type MvConditionsBundle } from '../../lib/mv/conditions'
import {
  buildFlowField,
  clampSliderIndex,
  fetchFlowGrid,
  legendChipText,
  nextPlaybackIndex,
  sliderHours,
  spatialVariation,
  speedOf,
  dirToOf,
  type FlowGrid,
} from '../../lib/mv/currentFlow'
import { dayPrefix, shortTime } from '../../lib/mv/siteCurrent'
import { MvReefFlowOverlay } from './MvReefFlowOverlay'
import { computeReefFlow, domainCoversView, domainForView, streamlineCount, traceStreamlines, type FlowDomain, type ReefFlowField, type ViewExtentM } from '../../lib/mv/reefFlow'
import { loadReefTilesForBounds, obstaclesFromTiles, metresPerDegLon, type GeoBounds } from '../../lib/mv/reefTiles'
import { combineObstacles, loadReefShapes, metresBetween, shiftObstacles, type ReefShapes } from '../../lib/mv/reefShapes'
import { ESRI_CLEAR_TILES, registerEsriClearProtocol } from '../../lib/esriClearProtocol'
import { loadObstacles, type ObstacleSet } from '../../lib/mv/flowObstacles'

const EOX_TILES =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg'
// v51: über «esriclear», damit schwarze Esri-Platzhalter den EOx-Untergrund nicht verdecken.
const ESRI_TILES = ESRI_CLEAR_TILES

// v53: etwas weiter herausgezoomt, damit Riffumriss und Aufteilung der Strömung im Bild liegen.
export const SITE_CLOSEUP_ZOOM = 14.1
const PLAY_STEP_MS = 900

interface Props {
  lat: number
  lon: number
  siteId: string
  name: string
  positionText: string
  precisionNote: string | null
  onOpenMap?: () => void
  lang: Lang
  cond: MvConditionsBundle | null
  condLoading: boolean
  /** Gewählte Reglerstunde (0 = jetzt), geteilt mit dem 24-h-Balkendiagramm. */
  hourOffset: number
  onHourOffset: (n: number) => void
}

function webGlOk(): boolean {
  try {
    const c = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch {
    return false
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  )
  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

export function MvSiteSatellite({
  lat,
  lon,
  siteId,
  name,
  onOpenMap,
  lang,
  cond,
  condLoading,
  hourOffset,
  onHourOffset,
}: Props) {
  const de = lang === 'de'
  const ref = useRef<HTMLDivElement | null>(null)
  const [map, setMap] = useState<maplibregl.Map | null>(null)
  const [failed, setFailed] = useState(() => !webGlOk())
  const [retryKey, setRetryKey] = useState(0)
  const [, setTileIssue] = useState(false)
  const openRef = useRef(onOpenMap)
  openRef.current = onOpenMap
  const reducedMotion = usePrefersReducedMotion()
  // v50b: kartierte Inseln/Riffe (OSM) um den Platz, lazy geladen.
  const [obstacles, setObstacles] = useState<ObstacleSet | null>(null)
  const [obstaclesLoaded, setObstaclesLoaded] = useState(false)
  // v53: Riffkörper aus dem Allen Coral Atlas und optionaler Anzeige-Pin auf der Riffkante.
  const [reefs, setReefs] = useState<ReefShapes | null>(null)
  const [reefsLoaded, setReefsLoaded] = useState(false)
  const markerRef = useRef<maplibregl.Marker | null>(null)
  const [playing, setPlaying] = useState(false)
  const [grid, setGrid] = useState<FlowGrid | null>(null)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  useEffect(() => {
    if (failed || !ref.current) return
    let m: maplibregl.Map | null = null
    let marker: maplibregl.Marker | null = null
    try {
      registerEsriClearProtocol()
      m = new maplibregl.Map({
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
            { id: 'eox', type: 'raster', source: 'eox', paint: { 'raster-brightness-max': 0.55, 'raster-saturation': -0.35 } },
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
      m.touchZoomRotate.disableRotation()
      const el = document.createElement('div')
      el.setAttribute('data-testid', 'mv-site-pin')
      el.style.cssText =
        'width:18px;height:18px;border-radius:9999px;background:#f59e0b;border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.45)'
      marker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(m)
      markerRef.current = marker
      m.on('click', () => openRef.current?.())
      m.on('error', (e) => {
        const src = (e as unknown as { sourceId?: string }).sourceId
        if (src === 'esri' || src === 'eox') setTileIssue(true)
      })
      const canvas = m.getCanvas()
      const onContextLost = (e: Event) => {
        e.preventDefault()
        setFailed(true)
      }
      const onContextRestored = () => {
        setFailed(false)
      }
      canvas.addEventListener('webglcontextlost', onContextLost, false)
      canvas.addEventListener('webglcontextrestored', onContextRestored, false)
      setMap(m)
      return () => {
        canvas.removeEventListener('webglcontextlost', onContextLost, false)
        canvas.removeEventListener('webglcontextrestored', onContextRestored, false)
        setMap(null)
        marker?.remove()
        m?.remove()
      }
    } catch {
      setFailed(true)
    }
    return () => {
      setMap(null)
      marker?.remove()
      m?.remove()
    }
  }, [lat, lon, failed, retryKey])

  // Umgebungsraster (ein gebündelter Abruf, gecacht) für den grossräumigen Modellgradienten.
  useEffect(() => {
    const controller = new AbortController()
    setGrid(null)
    fetchFlowGrid(siteId, lat, lon, { signal: controller.signal })
      .then((g) => {
        if (!controller.signal.aborted) setGrid(g)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [siteId, lat, lon])

  useEffect(() => {
    let alive = true
    setReefs(null)
    setReefsLoaded(false)
    loadReefShapes(siteId)
      .then((r) => {
        if (!alive) return
        setReefs(r)
        setReefsLoaded(true)
      })
      .catch(() => {
        if (alive) setReefsLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [siteId])

  useEffect(() => {
    let alive = true
    setObstacles(null)
    setObstaclesLoaded(false)
    loadObstacles(siteId)
      .then((o) => {
        if (!alive) return
        setObstacles(o)
        setObstaclesLoaded(true)
      })
      .catch(() => {
        if (alive) setObstaclesLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [siteId])

  const hours = useMemo(() => (cond ? sliderHours(cond.points) : []), [cond])
  const idx = clampSliderIndex(hourOffset, hours.length)
  const hour = hours[idx] ?? null
  const variation = useMemo(() => spatialVariation(grid, hours.map((h) => h.utcMs)), [grid, hours])
  const field = useMemo(
    () => buildFlowField(cond, grid, hour?.utcMs ?? Date.now(), lat, lon, variation.varies),
    [cond, grid, hour?.utcMs, lat, lon, variation.varies]
  )

  // Umlenkung nur neu rechnen, wenn sich die Anströmrichtung merklich ändert (auf 3° gerundet).
  const siteVec = field.site
  // v53: Anzeige-Pin. Nur wenn die Riffdatei für diesen Platz eine Verschiebung auf die Riffkante enthält.
  const snap = reefs?.snap ?? null
  const dispLat = snap ? snap.lat : lat
  const dispLon = snap ? snap.lon : lon
  const shift = useMemo(() => (snap ? metresBetween(lat, lon, snap.lat, snap.lon) : { dx: 0, dy: 0 }), [snap, lat, lon])
  useEffect(() => {
    markerRef.current?.setLngLat([dispLon, dispLat])
    if (map && snap) map.setCenter([dispLon, dispLat])
  }, [map, dispLat, dispLon, snap])

  const shiftedLagoons = useMemo<[number, number][][]>(
    () => (reefs?.lagoons ?? []).map((ring) => ring.map(([x, y]) => [x - shift.dx, y - shift.dy] as [number, number])),
    [reefs, shift.dx, shift.dy]
  )

  // v54: sichtbarer Ausschnitt bestimmt das Rechengebiet. Nach Schieben/Zoomen neu, entprellt.
  const [view, setView] = useState<{ ext: ViewExtentM; geo: GeoBounds } | null>(null)
  useEffect(() => {
    if (!map) return
    let timer = 0
    const read = () => {
      const b = map.getBounds()
      const kx = metresPerDegLon(dispLat)
      const ext: ViewExtentM = {
        west: (b.getWest() - dispLon) * kx,
        east: (b.getEast() - dispLon) * kx,
        south: (b.getSouth() - dispLat) * 110540,
        north: (b.getNorth() - dispLat) * 110540,
      }
      const padLon = ((ext.east - ext.west) * 0.25) / kx
      const padLat = ((ext.north - ext.south) * 0.25) / 110540
      setView({ ext, geo: { west: b.getWest() - padLon, east: b.getEast() + padLon, south: b.getSouth() - padLat, north: b.getNorth() + padLat } })
    }
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(read, 260)
    }
    read()
    map.on('moveend', later)
    map.on('resize', later)
    return () => {
      window.clearTimeout(timer)
      map.off('moveend', later)
      map.off('resize', later)
    }
  }, [map, dispLat, dispLon])

  const [domain, setDomain] = useState<FlowDomain | null>(null)
  useEffect(() => {
    if (!view) return
    setDomain((prev) => {
      if (prev && domainCoversView(prev, view.ext)) {
        const want = domainForView(view.ext)
        if (prev.halfM <= want.halfM * 1.6) return prev
      }
      return domainForView(view.ext)
    })
  }, [view])

  // v54: alle Riff- und Landflächen der Region im Ausschnitt (Kacheln), lazy.
  const [tileData, setTileData] = useState<{ set: ObstacleSet; lagoons: [number, number][][] } | null>(null)
  const [tilesTried, setTilesTried] = useState(false)
  const geoKey = view ? [view.geo.west, view.geo.south, view.geo.east, view.geo.north].map((x) => x.toFixed(3)).join(',') : ''
  useEffect(() => {
    if (!view) return
    let alive = true
    loadReefTilesForBounds(view.geo)
      .then((tiles) => {
        if (!alive) return
        if (tiles) setTileData(obstaclesFromTiles(siteId, tiles, dispLat, dispLon, view.geo))
        setTilesTried(true)
      })
      .catch(() => {
        if (alive) setTilesTried(true)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoKey, siteId, dispLat, dispLon])

  const obstaclesForFlow = useMemo(() => {
    if (!obstaclesLoaded || !reefsLoaded) return null
    const combined = combineObstacles(siteId, obstacles, reefs)
    return shiftObstacles(combined, shift.dx, shift.dy)
  }, [obstacles, reefs, obstaclesLoaded, reefsLoaded, siteId, shift.dx, shift.dy])

  // Stromfunktion nur neu rechnen, wenn sich die Anströmrichtung merklich ändert (auf 5° gerundet).
  const flowBucket = siteVec && Math.hypot(siteVec.u, siteVec.v) > 1e-9 ? Math.round(((Math.atan2(siteVec.u, siteVec.v) * 180) / Math.PI) / 5) : null
  // v54: Kacheln, sobald geladen; sonst die bisherigen Platzdaten (offline ohne Kacheln).
  const flowObstacles = tileData ? tileData.set : obstaclesForFlow
  const flowLagoons = tileData ? tileData.lagoons : shiftedLagoons
  const reefFlow = useMemo<ReefFlowField | null>(() => {
    if (!flowObstacles || flowBucket === null || field.mode === 'none') return null
    const a = (flowBucket * 5 * Math.PI) / 180
    const d = domain ?? { cx: 0, cy: 0, halfM: 1300 }
    const n = d.halfM > 6000 ? 160 : 128
    return computeReefFlow(flowObstacles, Math.sin(a), Math.cos(a), { halfM: d.halfM, originX: d.cx, originY: d.cy, n }, flowLagoons)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowObstacles, flowBucket, field.mode === 'none', flowLagoons, domain])
  const streamlines = useMemo(() => (reefFlow ? traceStreamlines(reefFlow, streamlineCount(reefFlow.halfM)) : []), [reefFlow])
  // v54: «Riff nicht kartiert» nur, wenn im sichtbaren Ausschnitt wirklich kein kartiertes Riff liegt.
  const reefMapped = Boolean(reefFlow && (reefFlow.reefInDomain || reefFlow.reefNearSite))
  const obstaclesReady = tilesTried && (tileData !== null || (reefsLoaded && obstaclesLoaded))

  // Wiedergabe
  const idxRef = useRef(idx)
  idxRef.current = idx
  const lenRef = useRef(hours.length)
  lenRef.current = hours.length
  const onHourRef = useRef(onHourOffset)
  onHourRef.current = onHourOffset
  useEffect(() => {
    if (!playing) return
    const t = window.setInterval(() => {
      const n = nextPlaybackIndex(idxRef.current, lenRef.current)
      onHourRef.current(n.index)
      if (n.stop) setPlaying(false)
    }, PLAY_STEP_MS)
    return () => window.clearInterval(t)
  }, [playing])
  useEffect(() => {
    setPlaying(false)
  }, [siteId])

  const stored = Boolean(cond && cond.points.length > 0 && (cond.fromCache && !online || cond.errorNote))
  const fetched = cond ? formatMaldivesDateTime(cond.fetchedAtUtcMs, lang) : null
  const siteKn = field.site ? speedOf(field.site) : null
  const siteDir = field.site ? dirToOf(field.site) ?? (hour?.currentDirToDeg ?? null) : null
  const legend = legendChipText(siteKn, siteDir, lang)
  const hourPrefix = hour && idx !== 0 ? dayPrefix(hour.utcMs, hours[0].utcMs, lang).trim() : ''
  const hourLabel = hour
    ? idx === 0
      ? de
        ? 'jetzt'
        : 'now'
      : `${hourPrefix ? hourPrefix + ' ' : ''}${shortTime(hour.utcMs, lang)}`
    : ''

  let noDataReason: string | null = null
  if (!cond && condLoading) noDataReason = de ? 'Strömung wird geladen…' : 'Loading current…'
  else if (!cond || cond.points.length === 0)
    noDataReason = de
      ? 'Keine Strömungsanimation: keine Strömungsdaten (kein Netz und kein gespeicherter Stand).'
      : 'No current animation: no current data (no network and no saved data).'
  else if (hours.length === 0 || field.mode === 'none')
    noDataReason = de ? 'Keine Strömungsanimation: keine Strömungsdaten für diese Stunde.' : 'No current animation: no current data for this hour.'

  return (
    <section className="flex w-full min-w-0 min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface" data-testid="mv-site-satellite">
      <div className="relative min-h-[320px] w-full flex-1 overflow-hidden bg-[#0b3a4a]" data-testid="mv-site-closeup">
        {failed ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-xs text-white/90">
            <span>{de ? 'Satellitenbild nicht verfügbar (WebGL fehlt oder unterbrochen).' : 'Satellite image unavailable (WebGL missing or interrupted).'}</span>
            <button
              type="button"
              onClick={() => {
                if (webGlOk()) {
                  setFailed(false)
                  setRetryKey((k) => k + 1)
                }
              }}
              className="rounded-lg border border-white/40 bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              {de ? 'Neu laden' : 'Reload'}
            </button>
          </div>
        ) : (
          <div
            ref={ref}
            className="h-full w-full"
            role="img"
            aria-label={de ? `Satelliten-Nahaufnahme ${name}` : `Satellite close-up ${name}`}
          />
        )}
        {!failed && <MvReefFlowOverlay map={map} field={reefFlow} lines={streamlines} siteKn={field.site ? speedOf(field.site) : null} active={field.mode !== 'none'} reducedMotion={reducedMotion} siteLat={dispLat} siteLon={dispLon} lang={lang} />}
        {!failed && legend && field.mode !== 'none' && (
          <div
            className="pointer-events-none absolute left-2 top-2 z-10 rounded-lg border border-white/40 bg-black/55 px-2 py-1 text-[11px] font-bold text-white backdrop-blur"
            data-testid="mv-flow-legend"
          >
            {legend}
            <span className="ml-1 font-semibold text-white/80">· {hourLabel}</span>
          </div>
        )}
        {!failed && (
          <div
            className="pointer-events-none absolute bottom-1.5 left-2 right-2 z-10 flex flex-wrap items-center gap-1"
            data-testid="mv-flow-note"
          >
            {noDataReason ? (
              <span className="rounded bg-black/60 px-1.5 py-0.5 text-[10px] leading-snug text-white" data-testid="mv-flow-nodata">
                {noDataReason}
              </span>
            ) : (
              <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold leading-snug text-white/90" data-testid="mv-flow-simulation">
                Simulation
              </span>
            )}
            {!noDataReason && obstaclesReady && reefFlow && !reefMapped && (
              <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold leading-snug text-white/90" data-testid="mv-reef-unmapped">
                {de ? 'Riff nicht kartiert' : 'Reef not mapped'}
              </span>
            )}
            {snap && (
              <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold leading-snug text-white/90" data-testid="mv-pin-snapped">
                {de ? 'verschoben auf Riffkante' : 'moved to reef edge'}
              </span>
            )}
            {stored && fetched && field.mode !== 'none' && (
              <span className="rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-semibold leading-snug text-amber-950" data-testid="mv-flow-stored">
                {de ? 'Gespeicherter Stand' : 'Saved data'}
              </span>
            )}
          </div>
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

      {/* v51: Regler schon während des Ladens als Platzhalter zeigen, damit das Layout nicht springt. */}
      {(hours.length > 1 || (!cond && condLoading)) && (
        <div className="flex items-center gap-2 border-b border-line px-3 py-2" data-testid="mv-flow-controls">
          <button
            type="button"
            onClick={() => {
              if (!playing && idx >= hours.length - 1) onHourOffset(0)
              setPlaying((p) => !p)
            }}
            disabled={hours.length <= 1 || (field.mode === 'none' && !playing)}
            aria-label={playing ? (de ? 'Wiedergabe anhalten' : 'Pause playback') : de ? 'Nächste 24 Stunden abspielen' : 'Play next 24 hours'}
            className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-page text-accent disabled:opacity-40"
            data-testid="mv-flow-play"
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(0, hours.length - 1)}
            disabled={hours.length <= 1}
            step={1}
            value={idx}
            onChange={(e) => {
              setPlaying(false)
              onHourOffset(Number(e.target.value))
            }}
            aria-label={de ? 'Stunde der Strömung' : 'Current hour'}
            aria-valuetext={hourLabel}
            className="min-w-0 flex-1 accent-[var(--accent,#0e7490)]"
            data-testid="mv-flow-slider"
          />
          <span className="w-[64px] shrink-0 whitespace-nowrap text-right text-[11px] font-semibold leading-tight text-ink" data-testid="mv-flow-hour">
            {hourPrefix && <span className="block text-[10px] font-normal text-muted">{hourPrefix}</span>}
            {hour ? (idx === 0 ? hourLabel : shortTime(hour.utcMs, lang)) : ''}
          </span>
        </div>
      )}

    </section>
  )
}
