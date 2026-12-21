import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  CloudSun,
  Compass,
  Gauge,
  Map as MapIcon,
  Moon,
  Route as RouteIcon,
  Settings,
  Ship,
  Sun,
  Sunrise,
} from 'lucide-react'
import { useEntries } from './hooks/useEntries'
import { useGeoPosition } from './hooks/useGeoPosition'
import { useMaintenanceLog } from './hooks/useMaintenanceLog'
import { useThemeMode } from './hooks/useThemeMode'
import type { AisStatus, AisVessel } from './lib/ais'
import type { CoordFmt, LatLon } from './lib/geo'
import type { Waypoint } from './lib/gpx'
import { I18N, type Lang } from './lib/i18n'
import type { SeaWeatherModel } from './lib/liveData'
import { BordbuchScreen } from './screens/BordbuchScreen'
import { ChartScreen } from './screens/ChartScreen'
import { LogbuchScreen, type LogbookPrefill } from './screens/LogbuchScreen'
import { RouteScreen } from './screens/RouteScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { ShipsScreen } from './screens/ShipsScreen'
import { WeatherScreen } from './screens/WeatherScreen'

type AppSpace = 'fahrwasser' | 'bordbuch'
type FahrwasserTab = 'karte' | 'route' | 'wetter' | 'schiffe' | 'mehr'
type BordbuchTab = 'abfahrt' | 'seekarte' | 'bordbuch' | 'logbuch' | 'mehr'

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
  const [space, setSpace] = useState<AppSpace>(() => readStr<AppSpace>('marine:space', 'fahrwasser'))
  const [fwTab, setFwTab] = useState<FahrwasserTab>('karte')
  const [bbTab, setBbTab] = useState<BordbuchTab>('abfahrt')

  const [lang, setLang] = useState<Lang>(() => readStr<Lang>('marine:lang', 'de'))
  const [coordFmt, setCoordFmt] = useState<CoordFmt>(() => readStr<CoordFmt>('marine:coordFmt', 'dm'))
  const [seaModel, setSeaModel] = useState<SeaWeatherModel>(() => readStr<SeaWeatherModel>('marine:seaModel', 'best_match'))
  const [seaSpot, setSeaSpot] = useState<LatLon>({ lat: 54.3667, lon: 10.15 })
  // Letzte Ansicht der Seekarte (Mitte + Zoom) für die VesselFinder-Synchronisierung
  const chartViewRef = useRef<{ lat: number; lon: number; zoom: number }>({ lat: 54.3667, lon: 10.15, zoom: 10.2 })
  const getChartView = useCallback(() => ({ ...chartViewRef.current }), [])

  const [gpsEnabled, setGpsEnabled] = useState(false)
  const [keepAlive, setKeepAlive] = useState(false)
  const { fix, status: geoStatus } = useGeoPosition(gpsEnabled, keepAlive)

  // Shared Route state (Fahrwasser Karte <-> RouteScreen)
  const [waypoints, setWaypoints] = useState<Waypoint[]>(loadSavedWaypoints)
  const [plannedKn, setPlannedKn] = useState(12)
  const [navActive, setNavActive] = useState(false)

  // Shared Live-AIS state (ON by default in Fahrwasser!)
  const [aisOn, setAisOn] = useState(true)
  const [aisStatus, setAisStatus] = useState<AisStatus>('connecting')
  const [vessels, setVessels] = useState<AisVessel[]>([])
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lon: number; zoom?: number; vesselMmsi?: string; nonce: number } | null>(null)

  // Bordbuch Google Sheet & Maintenance
  const { entries, loading, error, configured, reload, createEntry, updateEntry, deleteEntry } = useEntries()
  const { log: maintenanceLog, setDoneDate: setMaintenanceDate } = useMaintenanceLog()
  const [logbookPrefill, setLogbookPrefill] = useState<LogbookPrefill | null>(null)

  const t = I18N[lang]

  useEffect(() => {
    try {
      localStorage.setItem('marine:space', space)
      localStorage.setItem('marine:lang', lang)
      localStorage.setItem('marine:coordFmt', coordFmt)
      localStorage.setItem('marine:seaModel', seaModel)
    } catch {}
  }, [space, lang, coordFmt, seaModel])

  useEffect(() => {
    try {
      localStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(waypoints))
    } catch {}
  }, [waypoints])

  const handleCopyToLogbook = useCallback((pf: LogbookPrefill) => {
    setLogbookPrefill(pf)
    setSpace('bordbuch')
    setBbTab('logbuch')
  }, [])

  const handleJumpToMap = useCallback((pt?: LatLon) => {
    setSpace('fahrwasser')
    setFwTab('karte')
    if (pt) {
      setFlyTarget({ lat: pt.lat, lon: pt.lon, zoom: 11.8, nonce: Date.now() })
    }
  }, [])

  const handleSelectVesselOnMap = useCallback((v: AisVessel) => {
    setSpace('fahrwasser')
    setFwTab('karte')
    setFlyTarget({ lat: v.lat, lon: v.lon, zoom: 13, vesselMmsi: v.mmsi, nonce: Date.now() })
  }, [])

  const fwNavItems: { id: FahrwasserTab; label: string; Icon: typeof Compass }[] = [
    { id: 'karte', label: lang === 'de' ? 'Karte' : 'Chart', Icon: MapIcon },
    { id: 'route', label: 'Route', Icon: RouteIcon },
    { id: 'wetter', label: lang === 'de' ? 'Wetter' : 'Weather', Icon: CloudSun },
    { id: 'schiffe', label: lang === 'de' ? 'Schiffe' : 'Ships', Icon: Ship },
    { id: 'mehr', label: lang === 'de' ? 'Mehr' : 'More', Icon: Settings },
  ]

  const bbNavItems: { id: BordbuchTab; label: string; Icon: typeof Compass }[] = [
    { id: 'abfahrt', label: lang === 'de' ? 'Abfahrt' : 'Weather', Icon: CloudSun },
    { id: 'seekarte', label: lang === 'de' ? 'See-Karte' : 'Lake Map', Icon: MapIcon },
    { id: 'bordbuch', label: 'Bordbuch', Icon: Gauge },
    { id: 'logbuch', label: 'Logbuch', Icon: BookOpen },
  ]

  const ModeIcon = mode === 'day' ? Sun : mode === 'dusk' ? Sunrise : Moon
  const isChartVisible = (space === 'fahrwasser' && fwTab === 'karte') || (space === 'bordbuch' && bbTab === 'seekarte')

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-app text-ink">
      {/* Desktop Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-line bg-surface">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3.5">
          <div className="grid size-9 place-items-center rounded-xl bg-accent">
            <Compass className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-xl font-bold leading-none">
              {space === 'fahrwasser' ? 'Fahrwasser' : 'Bordbuch'}
            </div>
            <div className="truncate text-[11px] font-medium text-muted">
              {space === 'fahrwasser' ? 'Seekarte · AIS · Gezeiten' : 'MY «Seeluft» · Lago Maggiore'}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Hauptnavigation">
          {space === 'fahrwasser'
            ? fwNavItems.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFwTab(id)}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                    fwTab === id ? 'bg-accent font-semibold' : 'text-ink hover:bg-surface-2'
                  }`}
                >
                  <Icon className="size-5" />
                  <span>{label}</span>
                  {id === 'schiffe' && vessels.length > 0 && (
                    <span className="ml-auto rounded-full bg-surface-2 px-2 py-0.5 font-mono-num text-[11px] text-ink">
                      {vessels.length}
                    </span>
                  )}
                </button>
              ))
            : bbNavItems.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setBbTab(id)}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                    bbTab === id ? 'bg-accent font-semibold' : 'text-ink hover:bg-surface-2'
                  }`}
                >
                  <Icon className="size-5" />
                  <span>{label}</span>
                </button>
              ))}
        </nav>

        <div className="border-t border-line p-3 text-xs font-medium text-muted">
          <div>marine.mb73.ch</div>
          <div>{space === 'fahrwasser' ? 'Revier: Meer (kn / sm)' : 'Revier: Lago Maggiore (km/h + kn)'}</div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Two-Mode Top Header: Fahrwasser | Bordbuch */}
        <header className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2 shadow-xs">
          <div
            role="tablist"
            aria-label="App-Bereich"
            className="inline-flex rounded-xl border border-line bg-surface-2 p-0.5 text-xs font-semibold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={space === 'fahrwasser'}
              onClick={() => setSpace('fahrwasser')}
              className={`min-h-9 rounded-lg px-3.5 transition-colors ${
                space === 'fahrwasser' ? 'bg-accent shadow-xs' : 'text-ink/80 hover:text-ink'
              }`}
            >
              🌊 Fahrwasser
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={space === 'bordbuch'}
              onClick={() => setSpace('bordbuch')}
              className={`min-h-9 rounded-lg px-3.5 transition-colors ${
                space === 'bordbuch' ? 'bg-accent shadow-xs' : 'text-ink/80 hover:text-ink'
              }`}
            >
              🚤 Bordbuch
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {space === 'bordbuch' && (
              <button
                type="button"
                onClick={() => setBbTab((cur) => (cur === 'mehr' ? 'abfahrt' : 'mehr'))}
                aria-label={t.navSettings}
                className={`grid size-9 place-items-center rounded-xl border border-line ${
                  bbTab === 'mehr' ? 'bg-accent' : 'bg-surface-2'
                }`}
              >
                <Settings className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={cycleMode}
              aria-label="Darstellung wechseln"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-2.5 text-xs font-medium"
            >
              <ModeIcon className="size-4" />
              <span className="hidden sm:inline">
                {mode === 'day' ? t.modeDay : mode === 'dusk' ? t.modeDusk : t.modeNight}
              </span>
            </button>
          </div>
        </header>

        {/* Content Area */}
        <main className={`relative min-h-0 flex-1 ${isChartVisible ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {/* Keep ChartScreen mounted so MapLibre, AIS WebSocket & Wind Field stay live across tabs */}
          <div className={isChartVisible ? 'h-full w-full' : 'hidden'}>
            <ChartScreen
              revier={space === 'bordbuch' ? 'lago' : 'sea'}
              visible={isChartVisible}
              lang={lang}
              coordFmt={coordFmt}
              seaModel={seaModel}
              gpsEnabled={gpsEnabled}
              onToggleGps={() => setGpsEnabled((g) => !g)}
              fix={fix}
              geoStatus={geoStatus}
              onKeepAliveChange={setKeepAlive}
              onChartCenterChange={(c) => {
                if (space === 'fahrwasser') setSeaSpot(c)
              }}
              onChartViewChange={(v) => {
                chartViewRef.current = v
              }}
              onCopyToLogbook={handleCopyToLogbook}
              waypoints={waypoints}
              onChangeWaypoints={setWaypoints}
              plannedKn={plannedKn}
              navActive={navActive}
              onToggleNav={() => setNavActive((a) => !a)}
              onOpenRouteTab={space === 'fahrwasser' ? () => setFwTab('route') : undefined}
              aisOn={aisOn}
              onToggleAis={() => setAisOn((a) => !a)}
              aisStatus={aisStatus}
              onAisStatusChange={setAisStatus}
              vessels={vessels}
              onVesselsChange={setVessels}
              flyTarget={flyTarget}
            />
          </div>

          {/* FAHRWASSER SCREENS */}
          {space === 'fahrwasser' && fwTab === 'route' && (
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
            />
          )}

          {space === 'fahrwasser' && fwTab === 'wetter' && (
            <WeatherScreen
              revier="sea"
              lang={lang}
              seaSpot={seaSpot}
              seaModel={seaModel}
              onSeaModelChange={setSeaModel}
            />
          )}

          {space === 'fahrwasser' && fwTab === 'schiffe' && (
            <ShipsScreen
              vessels={vessels}
              aisStatus={aisStatus}
              aisOn={aisOn}
              onToggleAis={() => setAisOn((a) => !a)}
              refPoint={fix ? { lat: fix.lat, lon: fix.lon } : seaSpot}
              onSelectOnMap={handleSelectVesselOnMap}
              getChartView={getChartView}
            />
          )}

          {space === 'fahrwasser' && fwTab === 'mehr' && (
            <SettingsScreen
              lang={lang}
              onLangChange={setLang}
              mode={mode}
              onModeChange={setMode}
              coordFmt={coordFmt}
              onCoordFmtChange={setCoordFmt}
              onApiConfigSaved={reload}
            />
          )}

          {/* BORDBUCH SCREENS (MY «Seeluft» · Lago Maggiore) */}
          {space === 'bordbuch' && bbTab === 'abfahrt' && (
            <WeatherScreen
              revier="lago"
              lang={lang}
              seaSpot={seaSpot}
              seaModel={seaModel}
              onSeaModelChange={setSeaModel}
            />
          )}

          {space === 'bordbuch' && bbTab === 'bordbuch' && (
            <BordbuchScreen
              entries={entries}
              lang={lang}
              maintenanceLog={maintenanceLog}
              onSetMaintenanceDate={setMaintenanceDate}
              configured={configured}
            />
          )}

          {space === 'bordbuch' && bbTab === 'logbuch' && (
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
            />
          )}

          {space === 'bordbuch' && bbTab === 'mehr' && (
            <SettingsScreen
              lang={lang}
              onLangChange={setLang}
              mode={mode}
              onModeChange={setMode}
              coordFmt={coordFmt}
              onCoordFmtChange={setCoordFmt}
              onApiConfigSaved={reload}
            />
          )}
        </main>

        {/* Mobile Bottom Nav (< 1024px) — tailored per space */}
        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-0 left-0 right-0 z-30 flex border-t border-line bg-surface/96 px-1 pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-4px_16px_rgba(15,23,42,0.12)] backdrop-blur-md lg:hidden"
        >
          {space === 'fahrwasser'
            ? fwNavItems.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFwTab(id)}
                  className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                    fwTab === id ? 'text-accent font-semibold' : 'text-muted'
                  }`}
                >
                  <Icon className="size-5" />
                  <span>{label}</span>
                  {id === 'schiffe' && vessels.length > 0 && (
                    <span className="absolute top-1.5 right-3 rounded-full bg-accent px-1.5 font-mono-num text-[9px] font-bold">
                      {vessels.length > 99 ? '99+' : vessels.length}
                    </span>
                  )}
                </button>
              ))
            : bbNavItems.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setBbTab(id)}
                  className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                    bbTab === id ? 'text-accent font-semibold' : 'text-muted'
                  }`}
                >
                  <Icon className="size-5" />
                  <span>{label}</span>
                </button>
              ))}
        </nav>
      </div>
    </div>
  )
}
