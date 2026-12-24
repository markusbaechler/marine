import { useEffect, useMemo, useState } from 'react'
import {
  Anchor,
  ArrowLeft,

  MapPin,
  Moon,
  Navigation,
  Radio,
  Search,
  Settings,
  Ship,
  Sun,
  Sunrise,
  Trash2,
} from 'lucide-react'
import { OfflinePackCard } from '../components/OfflinePackCard'
import type { DisplayMode } from '../hooks/useThemeMode'
import { isStaleVessel, VESSEL_COLORS, type AisStatus, type AisVessel, type VesselCategory } from '../lib/ais'
import { distNm, type CoordFmt, type LatLon } from '../lib/geo'
import type { Lang } from '../lib/i18n'
import { notifyNavPrefs, readKeepAwakePref, saveKeepAwakePref } from '../lib/wakeLock'
import { readAutoAdvancePref, saveAutoAdvancePref } from '../lib/autoAdvance'

interface ShipsScreenProps {
  vessels: AisVessel[]
  aisStatus: AisStatus
  aisOn: boolean
  onToggleAis: () => void
  refPoint: LatLon
  onSelectOnMap: (v: AisVessel) => void
  onGoHome?: () => void
  // Meer-Tools props
  lang: Lang
  onLangChange: (l: Lang) => void
  mode: DisplayMode
  onModeChange: (m: DisplayMode) => void
  coordFmt: CoordFmt
  onCoordFmtChange: (f: CoordFmt) => void
  gpsEnabled: boolean
  onToggleGps: () => void
  onOpenChartTool?: (panel: 'anchor' | 'nav') => void
}

const CAT_LABELS: { key: VesselCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'Alle' },
  { key: 'cargo', label: 'Frachter' },
  { key: 'tanker', label: 'Tanker' },
  { key: 'passenger', label: 'Passagier' },
  { key: 'pleasure', label: 'Yacht/Segel' },
  { key: 'sar', label: 'SAR/Dienst' },
]

export function ShipsScreen({
  vessels,
  aisStatus,
  aisOn,
  onToggleAis,
  refPoint,
  onSelectOnMap,
  onGoHome,
  lang,
  onLangChange,
  mode,
  onModeChange,
  coordFmt,
  onCoordFmtChange,
  gpsEnabled,
  onToggleGps,
  onOpenChartTool,
}: ShipsScreenProps) {
  const [section, setSection] = useState<'ships' | 'tools'>('tools')
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<VesselCategory | 'all'>('all')
  const [cacheNote, setCacheNote] = useState<string | null>(null)
  const [toolsKeepAwake, setToolsKeepAwake] = useState<boolean>(() => readKeepAwakePref())
  const [toolsAutoAdvance, setToolsAutoAdvance] = useState<boolean>(() => readAutoAdvancePref())
  useEffect(() => {
    const sync = () => {
      setToolsKeepAwake(readKeepAwakePref())
      setToolsAutoAdvance(readAutoAdvancePref())
    }
    window.addEventListener('marine:nav-prefs', sync)
    return () => window.removeEventListener('marine:nav-prefs', sync)
  }, [])
  const toggleToolsKeepAwake = () => {
    const next = !toolsKeepAwake
    saveKeepAwakePref(next)
    setToolsKeepAwake(next)
    notifyNavPrefs()
  }
  const toggleToolsAutoAdvance = () => {
    const next = !toolsAutoAdvance
    saveAutoAdvancePref(next)
    setToolsAutoAdvance(next)
    notifyNavPrefs()
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return vessels
      .map((v) => ({ v, dist: distNm(refPoint, { lat: v.lat, lon: v.lon }) }))
      .filter(({ v }) => (cat === 'all' ? true : v.category === cat))
      .filter(({ v }) =>
        !q
          ? true
          : [v.name, v.mmsi, v.dest, v.flag, v.shipType].some((s) => s.toLowerCase().includes(q))
      )
      .sort((a, b) => a.dist - b.dist)
  }, [vessels, query, cat, refPoint])


  const clearOfflineCache = () => {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage('CLEAR_TILES')
    }
    setCacheNote(lang === 'de' ? 'Offline-Karten-Cache geleert.' : 'Offline tile cache cleared.')
    window.setTimeout(() => setCacheNote(null), 2600)
  }

  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col gap-3.5 px-4 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-3xl" data-testid="tools-view">
      {/* Kompakte, zentrierte Kopfzeile */}
      <header className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2 py-0.5">
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            aria-label={lang === 'de' ? 'Zur Startseite' : 'Home'}
            className="grid size-10 place-items-center rounded-full bg-surface text-ink shadow-xs transition-transform active:scale-95"
          >
            <ArrowLeft className="size-[18px]" />
          </button>
        ) : (
          <div />
        )}
        <div className="min-w-0 text-center">
          <h1 className="truncate font-display text-[17px] font-bold leading-tight tracking-tight text-ink">
            {section === 'ships' ? 'Live-AIS' : 'Tools'}
          </h1>
          <p className="truncate text-[11px] font-medium leading-tight text-muted">
            {lang === 'de' ? 'Meer · Werkzeuge & Karten' : 'Sea · Tools & Charts'}
          </p>
        </div>
        <div />
      </header>

      {/* Segmented Control */}
      <div
        role="tablist"
        aria-label="Tools und Live-AIS"
        className="grid grid-cols-2 gap-1 rounded-3xl bg-surface p-1 text-xs font-semibold shadow-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={section === 'tools'}
          onClick={() => setSection('tools')}
          className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 ${
            section === 'tools' ? 'bg-accent shadow-xs' : 'text-ink hover:bg-surface'
          }`}
        >
          <Settings className="size-4" />
          Tools
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'ships'}
          onClick={() => setSection('ships')}
          className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 ${
            section === 'ships' ? 'bg-accent shadow-xs' : 'text-ink hover:bg-surface'
          }`}
        >
          <Ship className="size-4" />
          <span className="truncate">Live-AIS (Europa)</span>
        </button>
      </div>

      {section === 'ships' ? (
        <div className="flex flex-1 flex-col gap-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted">
                  Live-AIS · Open Waters (Europa) · {filtered.length} Schiffe
                </span>
                <button
                  type="button"
                  onClick={onToggleAis}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
                    aisOn ? 'bg-accent' : 'border border-line bg-surface'
                  }`}
                >
                  <Radio className="size-3.5" />
                  {aisOn ? `Aktiv (${aisStatus})` : 'AIS einschalten'}
                </button>
              </div>

              {aisStatus === 'wide' && (
                <div className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
                  Weiter reinzoomen für AIS: Kartenausschnitt ist zu gross (unter Zoom 8).
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Schiffsname, MMSI, Ziel oder Flagge…"
                  className="min-h-11 w-full rounded-2xl border border-line bg-surface pl-10 pr-3 text-sm"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {CAT_LABELS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCat(c.key)}
                    className={`min-h-9 shrink-0 rounded-xl px-3 text-xs font-semibold ${
                      cat === c.key ? 'bg-accent' : 'border border-line bg-surface text-ink'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                {filtered.map(({ v, dist }) => {
                  const stale = isStaleVessel(v)
                  const ageMin = Math.max(0, Math.round((Date.now() - v.seenAt) / 60000))
                  return (
                    <button
                      key={v.mmsi}
                      type="button"
                      onClick={() => onSelectOnMap(v)}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left shadow-xs hover:border-[var(--accent)] ${
                        stale ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="grid size-10 shrink-0 place-items-center rounded-xl text-white"
                          style={{ background: VESSEL_COLORS[v.category] }}
                        >
                          <Ship className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-ink">{v.name}</div>
                          <div className="truncate font-mono-num text-xs text-muted">
                            MMSI {v.mmsi} · {v.shipType} {v.flag ? `· ${v.flag}` : ''}
                          </div>
                          {v.dest && <div className="truncate text-xs text-teal">Ziel: {v.dest}</div>}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono-num text-xs">
                        <div className="font-bold">
                          {v.sog != null ? `${v.sog.toFixed(1)} kn` : '–'} · {v.cog != null ? `${Math.round(v.cog)}°` : '–'}
                        </div>
                        <div className="inline-flex items-center gap-1 text-muted">
                          <MapPin className="size-3" /> {dist.toFixed(1)} sm · {ageMin}m
                        </div>
                      </div>
                    </button>
                  )
                })}

                {filtered.length === 0 && (
                  <div className="rounded-3xl border border-line bg-surface p-6 text-center text-sm text-muted">
                    {aisOn
                      ? 'Keine Schiffe von Open Waters in diesem Ausschnitt. Open Waters deckt vor allem europäische Küsten ab.'
                      : 'AIS ist ausgeschaltet. Aktiviere es oben, um Live-Schiffe zu sehen.'}
                  </div>
                )}
              </div>
            </div>
        </div>
      ) : (
        /* TOOLS TAB: Offline-Paket, Ankerwache, GPS/Manuelle Pos, Offline-Cache, Darstellung, Sprache, Einheiten */
        <div className="space-y-3.5">
          <OfflinePackCard revier="sea" lang={lang} center={refPoint} />
          {/* Navigation & Display: Display aktiv (Wake Lock) + Auto-Weiter am Wegpunkt */}
          <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs" data-testid="tools-nav-display">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
              {lang === 'de' ? 'Navigation & Display' : 'Navigation & display'}
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={toggleToolsKeepAwake}
                aria-pressed={toolsKeepAwake}
                data-testid="tools-wake-lock-toggle"
                className={`flex min-h-12 items-center gap-3 rounded-2xl border px-4 text-left text-sm font-semibold ${toolsKeepAwake ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface-2 text-ink'}`}
              >
                <Sun className="size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div>{lang === 'de' ? 'Display aktiv (Wake Lock)' : 'Keep screen awake (wake lock)'}</div>
                  <div className="text-xs font-normal opacity-80">
                    {lang === 'de' ? 'Display bleibt beim Navigieren an' : 'Screen stays on while navigating'}
                  </div>
                </div>
                <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-ink">{toolsKeepAwake ? 'EIN' : 'AUS'}</span>
              </button>
              <button
                type="button"
                onClick={toggleToolsAutoAdvance}
                aria-pressed={toolsAutoAdvance}
                data-testid="tools-auto-advance-toggle"
                className={`flex min-h-12 items-center gap-3 rounded-2xl border px-4 text-left text-sm font-semibold ${toolsAutoAdvance ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface-2 text-ink'}`}
              >
                <Navigation className="size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div>{lang === 'de' ? 'Auto-Weiter am Wegpunkt (100 m)' : 'Auto-advance at waypoint (100 m)'}</div>
                  <div className="text-xs font-normal opacity-80">
                    {lang === 'de' ? 'Bei Ankunft automatisch zum nächsten Wegpunkt' : 'Advance to the next waypoint on arrival'}
                  </div>
                </div>
                <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-ink">{toolsAutoAdvance ? 'EIN' : 'AUS'}</span>
              </button>
            </div>
            <p className="text-[11px] text-muted">
              {lang === 'de'
                ? 'Hinweis: Im Browser bleibt der Ankerwachen-Alarm nur bei eingeschaltetem Display aktiv (Wake Lock).'
                : 'Note: In the browser, the anchor watch alarm only stays active while the display is on (wake lock).'}
            </p>
          </div>

          {/* Quick Navigation Tools */}
          <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Bord-Werkzeuge</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onOpenChartTool?.('anchor')}
                className="flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-surface-2 px-4 text-left text-sm font-semibold text-ink"
              >
                <Anchor className="size-5 text-accent" />
                <div>
                  <div>Ankerwache öffnen</div>
                  <div className="text-xs font-normal text-muted">Alarm-Radius &amp; Wake Lock auf Karte</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenChartTool?.('nav')}
                className="flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-surface-2 px-4 text-left text-sm font-semibold text-ink"
              >
                <Navigation className="size-5 text-accent" />
                <div>
                  <div>GPS &amp; Manuelle Position («Hier»)</div>
                  <div className="text-xs font-normal text-muted">
                    {gpsEnabled ? 'GPS aktiv' : 'GPS aus'} · GPX-Track aufzeichnen
                  </div>
                </div>
              </button>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onToggleGps}
                className={`min-h-10 rounded-xl px-4 text-xs font-bold ${
                  gpsEnabled ? 'bg-accent' : 'border border-line bg-surface-2 text-ink'
                }`}
              >
                {gpsEnabled ? 'GPS: EIN' : 'GPS einschalten'}
              </button>
              <button
                type="button"
                onClick={clearOfflineCache}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-ink"
              >
                <Trash2 className="size-3.5 text-muted" />
                Offline-Karten-Cache leeren
              </button>
            </div>
            {cacheNote && <div className="text-xs font-semibold text-good">{cacheNote}</div>}
          </div>

          {/* Darstellung (Hell · Dämmerung · Nacht) */}
          <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs" data-testid="tools-theme-switch">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Darstellung</h2>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['day', 'Hell', Sun],
                  ['dusk', 'Dämmerung', Sunrise],
                  ['night', 'Nacht', Moon],
                ] as [DisplayMode, string, typeof Sun][]
              ).map(([m, label, Icon]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onModeChange(m)}
                  data-testid={'tools-theme-' + m}
                  className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl border text-xs font-bold ${
                    mode === m ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2 text-ink'
                  }`}
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Sprache & Koordinatenformat */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Sprache</h2>
              <div className="grid grid-cols-2 gap-2">
                {(['de', 'en'] as Lang[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => onLangChange(l)}
                    className={`min-h-11 rounded-2xl border text-xs font-bold uppercase ${
                      lang === l ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2 text-ink'
                    }`}
                  >
                    {l === 'de' ? 'Deutsch (CH)' : 'English'}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Koordinaten</h2>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['dm', "D° M.m'"],
                    ['dd', 'Dezimal'],
                  ] as [CoordFmt, string][]
                ).map(([f, lbl]) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onCoordFmtChange(f)}
                    className={`min-h-11 rounded-2xl border font-mono-num text-xs font-bold ${
                      coordFmt === f ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2 text-ink'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
