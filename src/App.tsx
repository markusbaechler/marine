import { useCallback, useEffect, useState } from 'react'
import { BookOpen, CloudSun, Compass, Gauge, Map as MapIcon, Moon, Settings, Sun, Sunrise } from 'lucide-react'
import { useEntries } from './hooks/useEntries'
import { useGeoPosition } from './hooks/useGeoPosition'
import { useMaintenanceLog } from './hooks/useMaintenanceLog'
import { useThemeMode } from './hooks/useThemeMode'
import { isInLagoMaggiore, type CoordFmt, type LatLon, type Revier } from './lib/geo'
import { I18N, type Lang } from './lib/i18n'
import type { SeaWeatherModel } from './lib/liveData'
import { BordbuchScreen } from './screens/BordbuchScreen'
import { ChartScreen } from './screens/ChartScreen'
import { LogbuchScreen, type LogbookPrefill } from './screens/LogbuchScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { WeatherScreen } from './screens/WeatherScreen'

type Tab = 'weather' | 'chart' | 'bordbuch' | 'logbuch' | 'settings'

function readStr<T extends string>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return (v as T) || fallback
  } catch {
    return fallback
  }
}

export default function App() {
  const { mode, setMode, cycleMode } = useThemeMode()
  const [tab, setTab] = useState<Tab>('weather')
  const [lang, setLang] = useState<Lang>(() => readStr<Lang>('marine:lang', 'de'))
  const [coordFmt, setCoordFmt] = useState<CoordFmt>(() => readStr<CoordFmt>('marine:coordFmt', 'dm'))
  const [revier, setRevier] = useState<Revier>(() => readStr<Revier>('marine:revier', 'lago'))
  const [revierManual, setRevierManual] = useState(false)
  const [seaModel, setSeaModel] = useState<SeaWeatherModel>(() => readStr<SeaWeatherModel>('marine:seaModel', 'best_match'))
  const [seaSpot, setSeaSpot] = useState<LatLon>({ lat: 43.3867, lon: 16.2083 })

  const [gpsEnabled, setGpsEnabled] = useState(false)
  const [keepAlive, setKeepAlive] = useState(false)
  const { fix, status: geoStatus } = useGeoPosition(gpsEnabled, keepAlive)

  const { entries, loading, error, configured, reload, createEntry, updateEntry, deleteEntry } = useEntries()
  const { log: maintenanceLog, setDoneDate: setMaintenanceDate } = useMaintenanceLog()
  const [logbookPrefill, setLogbookPrefill] = useState<LogbookPrefill | null>(null)

  const t = I18N[lang]

  useEffect(() => {
    try {
      localStorage.setItem('marine:lang', lang)
      localStorage.setItem('marine:coordFmt', coordFmt)
      localStorage.setItem('marine:revier', revier)
      localStorage.setItem('marine:seaModel', seaModel)
    } catch {}
  }, [lang, coordFmt, revier, seaModel])

  // Auto-detect Lago Maggiore from GPS unless user manually toggled
  useEffect(() => {
    if (!fix || revierManual) return
    const detected: Revier = isInLagoMaggiore(fix.lat, fix.lon) ? 'lago' : 'sea'
    if (detected !== revier) setRevier(detected)
    if (detected === 'sea') setSeaSpot({ lat: fix.lat, lon: fix.lon })
  }, [fix, revierManual, revier])

  const handleManualRevier = (r: Revier) => {
    setRevierManual(true)
    setRevier(r)
  }

  const handleCopyToLogbook = useCallback((pf: LogbookPrefill) => {
    setLogbookPrefill(pf)
    setTab('logbuch')
  }, [])

  const navItems: { id: Tab; label: string; Icon: typeof Compass }[] = [
    { id: 'weather', label: t.navWeather, Icon: CloudSun },
    { id: 'chart', label: t.navChart, Icon: MapIcon },
    { id: 'bordbuch', label: t.navBordbuch, Icon: Gauge },
    { id: 'logbuch', label: t.navLogbuch, Icon: BookOpen },
    { id: 'settings', label: t.navSettings, Icon: Settings },
  ]

  const ModeIcon = mode === 'day' ? Sun : mode === 'dusk' ? Sunrise : Moon

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-app text-ink">
      {/* Desktop Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-line bg-surface">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3.5">
          <div className="grid size-9 place-items-center rounded-xl bg-accent">
            <Compass className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-xl font-bold leading-none">Marine</div>
            <div className="truncate text-[11px] text-muted">MY «Seeluft» · mb73.ch</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Hauptnavigation">
          {navItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                tab === id ? 'bg-accent font-semibold' : 'text-ink hover:bg-surface-2'
              }`}
            >
              <Icon className="size-5" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="border-t border-line p-3 text-xs text-muted">
          <div>Revier: <strong className="text-ink">{revier === 'lago' ? t.revierLago : t.revierSea}</strong></div>
          <div>Einheiten: {revier === 'lago' ? 'km/h + kn' : 'kn + sm'}</div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Topbar with prominent Revier-Umschalter */}
        <header className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
          <div className="flex items-center gap-2 lg:hidden">
            <Compass className="size-5 text-accent" />
            <span className="font-display text-xl font-bold leading-none">Marine</span>
          </div>

          {/* Prominent Revier Toggle: Meer | Lago Maggiore */}
          <div
            role="group"
            aria-label="Revier-Umschalter"
            className="inline-flex rounded-xl border border-line bg-surface-2 p-0.5 text-xs font-semibold"
          >
            <button
              type="button"
              aria-pressed={revier === 'sea'}
              onClick={() => handleManualRevier('sea')}
              className={`min-h-9 rounded-lg px-3 transition-colors ${
                revier === 'sea' ? 'bg-accent' : 'text-muted hover:text-ink'
              }`}
            >
              🌊 {t.revierSea}
            </button>
            <button
              type="button"
              aria-pressed={revier === 'lago'}
              onClick={() => handleManualRevier('lago')}
              className={`min-h-9 rounded-lg px-3 transition-colors ${
                revier === 'lago' ? 'bg-accent' : 'text-muted hover:text-ink'
              }`}
            >
              🏔️ {t.revierLago}
            </button>
          </div>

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
        </header>

        {/* Content Area */}
        <main className={`relative min-h-0 flex-1 ${tab === 'chart' ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {tab === 'weather' && (
            <WeatherScreen
              revier={revier}
              lang={lang}
              seaSpot={seaSpot}
              seaModel={seaModel}
              onSeaModelChange={setSeaModel}
            />
          )}

          {tab === 'chart' && (
            <ChartScreen
              revier={revier}
              lang={lang}
              coordFmt={coordFmt}
              seaModel={seaModel}
              gpsEnabled={gpsEnabled}
              onToggleGps={() => setGpsEnabled((g) => !g)}
              fix={fix}
              geoStatus={geoStatus}
              onKeepAliveChange={setKeepAlive}
              onChartCenterChange={(c) => {
                if (revier === 'sea') setSeaSpot(c)
              }}
              onCopyToLogbook={handleCopyToLogbook}
            />
          )}

          {tab === 'bordbuch' && (
            <BordbuchScreen
              entries={entries}
              lang={lang}
              maintenanceLog={maintenanceLog}
              onSetMaintenanceDate={setMaintenanceDate}
              configured={configured}
            />
          )}

          {tab === 'logbuch' && (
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

          {tab === 'settings' && (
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

        {/* Mobile Bottom Nav (< 1024px) */}
        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-0 left-0 right-0 z-30 flex border-t border-line bg-surface/95 px-1 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur lg:hidden"
        >
          {navItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                tab === id ? 'text-accent font-semibold' : 'text-muted'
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
