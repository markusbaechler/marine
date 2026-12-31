import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import {
  Anchor,
  BookOpen,
  CloudSun,
  Compass,
  Map as MapIcon,
  Route as RouteIcon,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react'
import { useEntries } from './hooks/useEntries'
import { useGeoPosition } from './hooks/useGeoPosition'
import { useMaintenanceLog } from './hooks/useMaintenanceLog'
import { useThemeMode } from './hooks/useThemeMode'
import type { AisStatus, AisVessel } from './lib/ais'
import { tankRange } from './lib/boat'
import { totalStats } from './lib/calc'
import type { CoordFmt, LatLon } from './lib/geo'
import type { Waypoint } from './lib/gpx'
import type { Lang } from './lib/i18n'
import type { SeaWeatherModel } from './lib/liveData'
import { DiveConditionsSheet } from './components/DiveConditionsSheet'
import { getCachedGlobalDiveSites, type DiveSite } from './lib/diveSites'
import { appendWaypoint } from './lib/routeEdit'
import { BordbuchScreen } from './screens/BordbuchScreen'
import { DiveSpotsScreen } from './screens/DiveSpotsScreen'
import { ChartScreen } from './screens/ChartScreen'
import { HomeLauncher } from './screens/HomeLauncher'
import { LogbuchScreen, type LogbookPrefill } from './screens/LogbuchScreen'
import { RouteScreen } from './screens/RouteScreen'
import { ShipsScreen } from './screens/ShipsScreen'
import { WeatherScreen } from './screens/WeatherScreen'
import { MvDivePilotScreen } from './screens/MvDivePilotScreen'
import { isMvPilotEnabled, setMvPilotEnabled } from './lib/mv/catalog'

type AppWorld = 'home' | 'meer' | 'lago' | 'dive'
type MeerTab = 'karte' | 'briefing' | 'toern' | 'ais'
type LagoTab = 'abfahrt' | 'seekarte' | 'logbuch' | 'boot'
type DiveTab = 'karte' | 'spots' | 'briefing' | 'tools'

const ROUTE_STORAGE_KEY = 'marine:route-v1'

function readStr<T extends string>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return (v as T) || fallback
  } catch {
    return fallback
  }
}

function loadSavedWaypoints(): Waypoint[] {
  try {
    const raw = localStorage.getItem(ROUTE_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Waypoint[]) : []
  } catch {
    return []
  }
}



export default function App() {
  const { mode, setMode, cycleMode } = useThemeMode()
  // Always open on the clean native Start-Screen / App-Launcher
  const [mvPilotEnabled, setMvPilotState] = useState<boolean>(() => new URLSearchParams(window.location.search).has('mvSite') || isMvPilotEnabled())
  const [world, setWorld] = useState<AppWorld>(() => {
    try {
      const p = new URLSearchParams(window.location.search)
      if (p.has('mvSite')) return 'dive'
    } catch {}
    return 'home'
  })
  const [chartEverOpened, setChartEverOpened] = useState(false)
  const [meerTab, setMeerTab] = useState<MeerTab>('karte')
  const [lagoTab, setLagoTab] = useState<LagoTab>('abfahrt')
  const [diveTab, setDiveTab] = useState<DiveTab>('karte')
  const [diveSpot, setDiveSpot] = useState<LatLon>({ lat: 3.56, lon: 72.9 })
  const [spotDetailSite, setSpotDetailSite] = useState<DiveSite | null>(null)
  const [worldOpenedMvSiteId, setWorldOpenedMvSiteId] = useState<string | null>(null)
  const openMvSiteFromWorld = useCallback((siteId: string) => {
    setSpotDetailSite(null)
    setWorldOpenedMvSiteId(siteId)
    setMvPilotEnabled(true)
    setMvPilotState(true)
  }, [])

  const [lang, setLang] = useState<Lang>(() => readStr<Lang>('marine:lang', 'de'))
  const [coordFmt, setCoordFmt] = useState<CoordFmt>(() => readStr<CoordFmt>('marine:coordFmt', 'dm'))
  const [seaModel, setSeaModel] = useState<SeaWeatherModel>(() => readStr<SeaWeatherModel>('marine:seaModel', 'best_match'))
  const [seaSpot, setSeaSpot] = useState<LatLon>({ lat: 42.814, lon: 10.331 })

  const chartViewRef = useRef<{ lat: number; lon: number; zoom: number }>({ lat: 42.814, lon: 10.331, zoom: 10.2 })

  const [gpsEnabled, setGpsEnabled] = useState(false)
  // Auto-GPS: Beim Betreten von «Meer» GPS automatisch starten (nur HTTPS/Secure Context).
  // Hat der Nutzer GPS bewusst ausgeschaltet, wird es in dieser Sitzung nicht erneut automatisch gestartet.
  const gpsUserDisabledRef = useRef(false)
  const toggleGps = useCallback(() => {
    setGpsEnabled((g) => {
      if (g) gpsUserDisabledRef.current = true
      else gpsUserDisabledRef.current = false
      return !g
    })
  }, [])
  useEffect(() => {
    // v48: GPS auch in Navigation See automatisch starten, damit die Karte auf die Position ausgerichtet wird.
    if (world === 'home' || gpsEnabled || gpsUserDisabledRef.current) return
    if (typeof window === 'undefined' || !window.isSecureContext || !('geolocation' in navigator)) return
    setGpsEnabled(true)
  }, [world, gpsEnabled])
  const [keepAlive, setKeepAlive] = useState(false)
  const { fix, status: geoStatus } = useGeoPosition(gpsEnabled, keepAlive)

  // Shared Route state (Meer Karte <-> Törn)
  const [waypoints, setWaypoints] = useState<Waypoint[]>(loadSavedWaypoints)
  const [plannedKn, setPlannedKn] = useState(12)
  const [navActive, setNavActive] = useState(false)

  // Shared Live-AIS state (ON by default in Meer)
  const [aisOn, setAisOn] = useState(false)
  const [aisStatus, setAisStatus] = useState<AisStatus>('connecting')
  const [vessels, setVessels] = useState<AisVessel[]>([])
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lon: number; zoom?: number; vesselMmsi?: string; nonce: number } | null>(null)

  // Cross-tab triggers for ChartScreen & LogbuchScreen
  const [dropWaypointRequest, setDropWaypointRequest] = useState(0)
  const [editRouteRequest, setEditRouteRequest] = useState(0)
  const [layerPresetRequest, setLayerPresetRequest] = useState<{ layer: 'wind' | 'radar'; nonce: number } | null>(null)
  const [openToolRequest, setOpenToolRequest] = useState<{ panel: 'anchor' | 'nav'; nonce: number } | null>(null)
  const [openLogFormNonce, setOpenLogFormNonce] = useState(0)

  // Bordbuch Google Sheet & Maintenance
  const { entries, loading, error, configured, reload, createEntry, updateEntry, deleteEntry } = useEntries()
  const { log: maintenanceLog, setDoneDate: setMaintenanceDate } = useMaintenanceLog()
  const [logbookPrefill, setLogbookPrefill] = useState<LogbookPrefill | null>(null)

  const totals = useMemo(() => totalStats(entries), [entries])
  const tankSummary = useMemo(() => tankRange(entries, totals.avgConsumptionLh), [entries, totals.avgConsumptionLh])

  useEffect(() => {
    try {
      localStorage.setItem('marine:lang', lang)
      localStorage.setItem('marine:coordFmt', coordFmt)
      localStorage.setItem('marine:seaModel', seaModel)
    } catch {
      /* ignore */
    }
  }, [lang, coordFmt, seaModel])

  useEffect(() => {
    try {
      localStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(waypoints))
    } catch {
      /* ignore */
    }
  }, [waypoints])

  const activeRevier = world === 'lago' ? 'lago' : world === 'dive' ? 'dive' : 'sea'
  const chartVisible =
    (world === 'meer' && meerTab === 'karte') ||
    (world === 'lago' && lagoTab === 'seekarte') ||
    (world === 'dive' && diveTab === 'karte')

  const handleChartCenter = useCallback(
    (c: LatLon) => {
      if (world === 'meer') setSeaSpot(c)
      else if (world === 'dive') setDiveSpot(c)
    },
    [world]
  )

  const handleChartViewChange = useCallback((view: { lat: number; lon: number; zoom: number }) => {
    chartViewRef.current = view
  }, [])

  const handleCopyTrackToLogbook = useCallback((prefill: LogbookPrefill) => {
    setLogbookPrefill(prefill)
    setWorld('lago')
    setLagoTab('logbuch')
  }, [])

  const handleSelectVesselOnMap = useCallback((v: AisVessel) => {
    setFlyTarget({ lat: v.lat, lon: v.lon, zoom: 13, vesselMmsi: v.mmsi, nonce: Date.now() })
    setWorld('meer')
    setMeerTab('karte')
  }, [])

  const handleJumpToMap = useCallback((pt?: LatLon) => {
    if (pt) setFlyTarget({ lat: pt.lat, lon: pt.lon, zoom: 11.5, nonce: Date.now() })
    setWorld('meer')
    setMeerTab('karte')
  }, [])

  const handleEditRouteOnMap = useCallback(() => {
    setEditRouteRequest((n) => n + 1)
    setWorld('meer')
    setMeerTab('karte')
  }, [])

  const handlePickWaypointOnMap = useCallback(() => {
    setDropWaypointRequest((n) => n + 1)
    setWorld('meer')
    setMeerTab('karte')
  }, [])

  const handleOpenChartLayer = useCallback(
    (layer: 'wind' | 'radar') => {
      setLayerPresetRequest({ layer, nonce: Date.now() })
      if (world === 'lago') setLagoTab('seekarte')
      else if (world === 'dive') setDiveTab('karte')
      else setMeerTab('karte')
    },
    [world]
  )

  const handleOpenChartTool = useCallback(
    (panel: 'anchor' | 'nav') => {
      setOpenToolRequest({ panel, nonce: Date.now() })
      if (world === 'dive') {
        setDiveTab('karte')
      } else {
        setWorld('meer')
        setMeerTab('karte')
      }
    },
    [world]
  )

  const handleJumpToDiveSite = useCallback((site: DiveSite) => {
    setFlyTarget({ lat: site.lat, lon: site.lon, zoom: 12.6, nonce: Date.now() })
    setWorld('dive')
    setDiveTab('karte')
  }, [])

  const handleNewTripFromAbfahrt = useCallback(() => {
    setOpenLogFormNonce((n) => n + 1)
    setLagoTab('logbuch')
  }, [])

  const goHome = useCallback(() => setWorld('home'), [])

  // Start-Screen / App-Launcher
  useEffect(() => {
    if (chartVisible && !(world === 'dive' && mvPilotEnabled)) {
      setChartEverOpened(true)
    }
  }, [chartVisible, world, mvPilotEnabled])

  if (world === 'home') {
    return (
      <AppErrorBoundary scope="screen" lang={lang} resetKey="home">
        <HomeLauncher
        lang={lang}
        onLangChange={setLang}
        mode={mode}
        onCycleMode={cycleMode}
        seaSpot={seaSpot}
        seaModel={seaModel}
        entries={entries}
        onEnterMeer={() => {
          setWorld('meer')
          setMeerTab('karte')
        }}
        onEnterLago={() => {
          setWorld('lago')
          setLagoTab('abfahrt')
        }}
        onEnterDive={() => {
          setWorld('dive')
          setDiveTab('karte')
        }}
      />
      </AppErrorBoundary>
    )
  }

  if (world === 'dive' && mvPilotEnabled) {
    return (
      <div className="mv-pilot flex h-dvh w-full flex-col overflow-hidden bg-app text-ink">
        <AppErrorBoundary scope="screen" lang={lang} onGoHome={goHome} resetKey="mv-pilot">
          <MvDivePilotScreen
          lang={lang}
          userPos={fix ? { lat: fix.lat, lon: fix.lon } : null}
          onGoHome={goHome}
          initialSiteId={worldOpenedMvSiteId}
          onBackFromInitialSite={worldOpenedMvSiteId ? () => {
            setWorldOpenedMvSiteId(null)
            setMvPilotEnabled(false)
            setMvPilotState(false)
          } : undefined}
          onDisablePilot={() => {
            const url=new URL(window.location.href)
            url.searchParams.delete('mvSite')
            history.replaceState(null,'',url)
            setWorldOpenedMvSiteId(null)
            setDiveTab('karte')
            setMvPilotEnabled(false)
            setMvPilotState(false)
          }}
        />
        </AppErrorBoundary>
      </div>
    )
  }

  const meerNav: { id: MeerTab; label: string; icon: typeof MapIcon; badge?: number }[] = [
    { id: 'karte', label: lang === 'de' ? 'Karte' : 'Chart', icon: MapIcon },
    { id: 'briefing', label: 'Briefing', icon: CloudSun },
    { id: 'toern', label: lang === 'de' ? 'Törn' : 'Route', icon: RouteIcon, badge: waypoints.length || undefined },
    { id: 'ais', label: 'Tools', icon: SlidersHorizontal, badge: vessels.length || undefined },
  ]

  const diveNav: { id: DiveTab; label: string; icon: typeof MapIcon; badge?: number }[] = [
    { id: 'karte', label: lang === 'de' ? 'Karte' : 'Map', icon: MapIcon },
    { id: 'spots', label: 'Spots', icon: Compass },
    { id: 'briefing', label: 'Briefing', icon: CloudSun },
    { id: 'tools', label: 'Tools', icon: SlidersHorizontal },
  ]

  const lagoNav: { id: LagoTab; label: string; icon: typeof Anchor; badge?: number }[] = [
    { id: 'abfahrt', label: 'Briefing', icon: CloudSun },
    { id: 'seekarte', label: lang === 'de' ? 'See-Karte' : 'Chart', icon: MapIcon },
    { id: 'logbuch', label: lang === 'de' ? 'Logbuch' : 'Logbook', icon: BookOpen, badge: entries.length || undefined },
    { id: 'boot', label: lang === 'de' ? 'Boot' : 'Boat', icon: Wrench },
  ]

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-app text-ink">
      {world==='dive' && (
        <button type="button" data-testid="open-mv-pilot"
          className="shrink-0 border-b border-line bg-surface py-2 text-xs font-semibold text-ink"
          onClick={()=>{setSpotDetailSite(null);setMvPilotEnabled(true);setMvPilotState(true)}}>
          {lang==='de'?'Malediven-Pilot öffnen':'Open Maldives pilot'}
        </button>
      )}
      {/* Main Content Area (100% height above the native bottom tab bar) */}
      <main className={`relative min-h-0 flex-1 ${chartVisible ? 'overflow-hidden' : 'overflow-y-auto'}`}>
        {/* Lazy Full-Bleed ChartScreen (erst laden wenn gebraucht, WebGL-Fehler abgefangen) */}
        <div className={chartVisible ? 'h-full w-full' : 'hidden'}>
          {(chartVisible || chartEverOpened) && (
            <AppErrorBoundary scope="map" lang={lang} onGoHome={goHome} resetKey={activeRevier}>
              <ChartScreen
            revier={activeRevier}
            visible={chartVisible}
            lang={lang}
            coordFmt={coordFmt}
            seaModel={seaModel}
            gpsEnabled={gpsEnabled}
            onToggleGps={toggleGps}
            fix={fix}
            geoStatus={geoStatus}
            onKeepAliveChange={setKeepAlive}
            onChartCenterChange={handleChartCenter}
            onChartViewChange={handleChartViewChange}
            onCopyToLogbook={handleCopyTrackToLogbook}
            waypoints={waypoints}
            onChangeWaypoints={setWaypoints}
            plannedKn={plannedKn}
            navActive={navActive}
            onToggleNav={() => setNavActive((a) => !a)}
            onOpenRouteTab={world === 'meer' ? () => setMeerTab('toern') : undefined}
            aisOn={aisOn}
            onToggleAis={() => setAisOn((a) => !a)}
            aisStatus={aisStatus}
            onAisStatusChange={setAisStatus}
            vessels={vessels}
            onVesselsChange={setVessels}
            flyTarget={flyTarget}
            onGoHome={goHome}
            dropWaypointRequest={dropWaypointRequest}
            editRouteRequest={editRouteRequest}
            layerPresetRequest={layerPresetRequest}
            openToolRequest={openToolRequest}
            mode={mode}
            onModeChange={setMode}
            onOpenMvPilotSite={openMvSiteFromWorld}
          />
            </AppErrorBoundary>
          )}
        </div>

        <AppErrorBoundary scope="screen" lang={lang} onGoHome={goHome} resetKey={world + ':' + meerTab + ':' + diveTab + ':' + lagoTab}>
        {/* WELT «MEER» SCREENS */}
        {world === 'meer' && meerTab === 'briefing' && (
          <WeatherScreen
            revier="sea"
            lang={lang}
            seaSpot={seaSpot}
            onChangeSeaSpot={setSeaSpot}
            gpsFix={fix}
            seaModel={seaModel}
            onSeaModelChange={setSeaModel}
            onGoHome={goHome}
            onOpenChartLayer={handleOpenChartLayer}
            onOpenRoute={() => setMeerTab('toern')}
          />
        )}

        {world === 'meer' && meerTab === 'toern' && (
          <RouteScreen
            lang={lang}
            seaModel={seaModel}
            waypoints={waypoints}
            onChangeWaypoints={setWaypoints}
            plannedKn={plannedKn}
            onChangePlannedKn={setPlannedKn}
            navActive={navActive}
            onToggleNav={() => setNavActive((a) => !a)}
            onJumpToMap={handleJumpToMap}
            onPickOnMap={handlePickWaypointOnMap}
            onEditOnMap={handleEditRouteOnMap}
            onGoHome={goHome}
          />
        )}

        {world === 'meer' && meerTab === 'ais' && (
          <ShipsScreen
            vessels={vessels}
            aisStatus={aisStatus}
            aisOn={aisOn}
            onToggleAis={() => setAisOn((a) => !a)}
            refPoint={fix ? { lat: fix.lat, lon: fix.lon } : seaSpot}
            onSelectOnMap={handleSelectVesselOnMap}
            onGoHome={goHome}
            lang={lang}
            onLangChange={setLang}
            mode={mode}
            onModeChange={setMode}
            coordFmt={coordFmt}
            onCoordFmtChange={setCoordFmt}
            gpsEnabled={gpsEnabled}
            onToggleGps={toggleGps}
            onOpenChartTool={handleOpenChartTool}
          />
        )}

        {/* WELT «TAUCHEN» SCREENS */}
        {world === 'dive' && diveTab === 'spots' && (
          <DiveSpotsScreen
            lang={lang}
            referencePos={fix ? { lat: fix.lat, lon: fix.lon } : diveSpot}
            onSelectSite={(site) => {
              if (site.mvPilotId) openMvSiteFromWorld(site.mvPilotId)
              else setSpotDetailSite(site)
            }}
            onJumpToSite={handleJumpToDiveSite}
            onGoHome={goHome}
          />
        )}

        {world === 'dive' && diveTab === 'briefing' && (
          <WeatherScreen
            revier="sea"
            lang={lang}
            seaSpot={fix ? { lat: fix.lat, lon: fix.lon } : diveSpot}
            seaModel={seaModel}
            onSeaModelChange={setSeaModel}
            onGoHome={goHome}
            onOpenChartLayer={handleOpenChartLayer}
          />
        )}

        {world === 'dive' && diveTab === 'tools' && (
          <ShipsScreen
            vessels={vessels}
            aisStatus={aisStatus}
            aisOn={aisOn}
            onToggleAis={() => setAisOn((a) => !a)}
            refPoint={fix ? { lat: fix.lat, lon: fix.lon } : diveSpot}
            onSelectOnMap={handleSelectVesselOnMap}
            onGoHome={goHome}
            lang={lang}
            onLangChange={setLang}
            mode={mode}
            onModeChange={setMode}
            coordFmt={coordFmt}
            onCoordFmtChange={setCoordFmt}
            gpsEnabled={gpsEnabled}
            onToggleGps={toggleGps}
            onOpenChartTool={handleOpenChartTool}
          />
        )}

        {/* Detail-Sheet für Spots aus der Tauchen-Liste */}
        <DiveConditionsSheet
          site={spotDetailSite}
          onClose={() => setSpotDetailSite(null)}
          onAddToRoute={(site) => {
            setWaypoints((prev) => appendWaypoint(prev, site.lat, site.lon, site.name))
            setSpotDetailSite(null)
          }}
          onSelectSite={(next) => setSpotDetailSite(next)}
          allSites={getCachedGlobalDiveSites()}
          userPos={fix}
          lang={lang}
        />

        {/* WELT «LAGO MAGGIORE · REGAL 2750» SCREENS */}
        {world === 'lago' && lagoTab === 'abfahrt' && (
          <WeatherScreen
            revier="lago"
            lang={lang}
            seaSpot={seaSpot}
            seaModel={seaModel}
            onSeaModelChange={setSeaModel}
            onGoHome={goHome}
            onOpenChartLayer={handleOpenChartLayer}
            tankSummary={tankSummary}
            onNewTrip={handleNewTripFromAbfahrt}
            onOpenBoot={() => setLagoTab('boot')}
          />
        )}

        {world === 'lago' && lagoTab === 'logbuch' && (
          <LogbuchScreen
            entries={entries}
            loading={loading}
            error={error}
            configured={configured}
            lang={lang}
            prefill={logbookPrefill}
            onClearPrefill={() => setLogbookPrefill(null)}
            onReload={reload}
            onCreate={createEntry}
            onUpdate={updateEntry}
            onDelete={deleteEntry}
            onGoHome={goHome}
            openFormNonce={openLogFormNonce}
          />
        )}

        {world === 'lago' && lagoTab === 'boot' && (
          <BordbuchScreen
            entries={entries}
            lang={lang}
            onLangChange={setLang}
            mode={mode}
            onModeChange={setMode}
            maintenanceLog={maintenanceLog}
            onSetMaintenanceDate={setMaintenanceDate}
            configured={configured}
            onGoHome={goHome}
          />
        )}
        </AppErrorBoundary>
      </main>

      {/* Native Frosted Bottom Tab Bar (Thumb Zone, 4 Calm Tabs) */}
      <nav
        aria-label={world === 'meer' ? 'Meer Navigation' : world === 'dive' ? 'Tauchen Navigation' : 'Lago Maggiore Navigation'}
        className="z-30 shrink-0 border-t border-line bg-surface/94 pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur-xl"
      >
        <div className="mx-auto grid h-16 max-w-xl grid-cols-4 items-center px-2">
          {world === 'dive'
            ? diveNav.map(({ id, label, icon: Icon, badge }) => {
                const active = diveTab === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDiveTab(id)}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`dive-tab-${id}`}
                    className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors ${
                      active ? 'text-accent' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <span
                      className={`grid h-7 w-11 place-items-center rounded-full transition-colors ${
                        active ? 'bg-accent shadow-xs' : ''
                      }`}
                    >
                      <Icon className="size-4.5" />
                    </span>
                    <span className={`text-[11px] leading-none ${active ? 'font-bold text-ink' : 'font-medium'}`}>
                      {label}
                    </span>
                    {badge != null && (
                      <span className="absolute top-0.5 right-3 rounded-full bg-surface-2 px-1.5 font-mono-num text-[9px] font-bold text-ink ring-1 ring-line">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </button>
                )
              })
            : world === 'meer'
            ? meerNav.map(({ id, label, icon: Icon, badge }) => {
                const active = meerTab === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMeerTab(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors ${
                      active ? 'text-accent' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <span
                      className={`grid h-7 w-11 place-items-center rounded-full transition-colors ${
                        active ? 'bg-accent shadow-xs' : ''
                      }`}
                    >
                      <Icon className="size-4.5" />
                    </span>
                    <span className={`text-[11px] leading-none ${active ? 'font-bold text-ink' : 'font-medium'}`}>
                      {label}
                    </span>
                    {badge != null && (
                      <span className="absolute top-0.5 right-3 rounded-full bg-surface-2 px-1.5 font-mono-num text-[9px] font-bold text-ink ring-1 ring-line">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </button>
                )
              })
            : lagoNav.map(({ id, label, icon: Icon, badge }) => {
                const active = lagoTab === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setLagoTab(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors ${
                      active ? 'text-accent' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <span
                      className={`grid h-7 w-11 place-items-center rounded-full transition-colors ${
                        active ? 'bg-accent shadow-xs' : ''
                      }`}
                    >
                      <Icon className="size-4.5" />
                    </span>
                    <span className={`text-[11px] leading-none ${active ? 'font-bold text-ink' : 'font-medium'}`}>
                      {label}
                    </span>
                    {badge != null && (
                      <span className="absolute top-0.5 right-3 rounded-full bg-surface-2 px-1.5 font-mono-num text-[9px] font-bold text-ink ring-1 ring-line">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </button>
                )
              })}
        </div>
      </nav>
    </div>
  )
}
