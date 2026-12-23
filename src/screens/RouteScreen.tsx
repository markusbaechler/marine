import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  Compass,
  Bookmark,
  Check,
  Download,
  MapPin,
  Pencil,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Wind,
} from 'lucide-react'
import {
  bearingDeg,
  cardinal16,
  distNm,
  parseCoords,
  relativeWind,
  type LatLon,
} from '../lib/geo'
import {
  exportRouteGpx,
  exportRouteJson,
  parseRouteImport,
  triggerDownload,
  type Waypoint,
} from '../lib/gpx'
import { I18N, type Lang } from '../lib/i18n'
import {
  geocodeSearch,
  type GeocodeResult,
  type SeaWeatherModel,
} from '../lib/liveData'
import {
  defaultRouteName,
  deleteSavedRoute,
  filterRoutesByWorld,
  inferRouteWorld,
  routeWorld,
  type RouteWorld,
  loadSavedRoutes,
  routeTotalNm,
  saveSavedRoutes,
  upsertSavedRoute,
  type SavedRoute,
} from '../lib/savedRoutes'
import {
  fetchPassageWeather,
  type PassageWeatherPoint,
  type PassageWeatherSummary,
} from '../lib/routeWeather'

interface RouteScreenProps {
  lang: Lang
  seaModel: SeaWeatherModel
  waypoints: Waypoint[]
  onChangeWaypoints: (next: Waypoint[]) => void
  plannedKn: number
  onChangePlannedKn: (kn: number) => void
  navActive: boolean
  onToggleNav: () => void
  onJumpToMap: (pt?: LatLon) => void
  onPickOnMap?: () => void
  onEditOnMap?: () => void
  onGoHome?: () => void
}

export function RouteScreen({
  lang,
  seaModel,
  waypoints,
  onChangeWaypoints,
  plannedKn,
  onChangePlannedKn,
  navActive,
  onToggleNav,
  onJumpToMap,
  onPickOnMap,
  onEditOnMap,
  onGoHome,
}: RouteScreenProps) {
  const t = I18N[lang]
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GeocodeResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchErr, setSearchErr] = useState<string | null>(null)
  const toLocalInput = (ms: number) => {
    const d = new Date(ms)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  const [departTime, setDepartTime] = useState(() => toLocalInput(Date.now()))
  const [passagePoints, setPassagePoints] = useState<PassageWeatherPoint[]>([])
  const [passageSummary, setPassageSummary] = useState<PassageWeatherSummary | null>(null)
  const [windLoading, setWindLoading] = useState(false)
  const [windErr, setWindErr] = useState<string | null>(null)
  const [importErr, setImportErr] = useState<string | null>(null)
  const [gpxOpen, setGpxOpen] = useState(false)
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>(() => loadSavedRoutes())
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null)
  const [routeNameInput, setRouteNameInput] = useState('')
  const currentWorld: RouteWorld = 'sea'
  const [routeFilter, setRouteFilter] = useState<RouteWorld | 'all'>('sea')
  const visibleSavedRoutes = filterRoutesByWorld(savedRoutes, routeFilter)
  const handleSaveRoute = () => {
    if (!waypoints.length) return
    const { routes, saved } = upsertSavedRoute(savedRoutes, {
      id: activeSavedId,
      name: routeNameInput || defaultRouteName(waypoints),
      waypoints,
      world: waypoints.length ? inferRouteWorld(waypoints) : currentWorld,
    })
    setSavedRoutes(routes)
    saveSavedRoutes(routes)
    setActiveSavedId(saved.id)
    setRouteNameInput(saved.name)
  }
  const handleLoadSaved = (rt: SavedRoute) => {
    onChangeWaypoints(rt.waypoints.map((w) => ({ ...w })))
    setActiveSavedId(rt.id)
    setRouteNameInput(rt.name)
  }
  const handleDeleteSaved = (id: string) => {
    const next = deleteSavedRoute(savedRoutes, id)
    setSavedRoutes(next)
    saveSavedRoutes(next)
    if (activeSavedId === id) setActiveSavedId(null)
  }
  const fileRef = useRef<HTMLInputElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const stats = useMemo(() => {
    let totalNm = 0
    const legs: { distNm: number; courseDeg: number }[] = []
    for (let i = 1; i < waypoints.length; i++) {
      const d = distNm(waypoints[i - 1], waypoints[i])
      const c = bearingDeg(waypoints[i - 1].lat, waypoints[i - 1].lon, waypoints[i].lat, waypoints[i].lon)
      totalNm += d
      legs.push({ distNm: d, courseDeg: c })
    }
    const hours = plannedKn > 0 ? totalNm / plannedKn : 0
    const startMs = Date.parse(departTime) || Date.now()
    const eta = new Date(startMs + hours * 3600 * 1000)
    const maxWindKn = passageSummary?.maxWindKn ?? null
    return { totalNm, hours, eta, legs, startMs, maxWindKn }
  }, [waypoints, plannedKn, departTime, passageSummary])

  const addWp = (name: string, lat: number, lon: number) => {
    onChangeWaypoints([
      ...waypoints,
      { id: `wp-${Date.now()}-${waypoints.length}`, name: name.split(',')[0].trim() || `WP ${waypoints.length + 1}`, lat, lon },
    ])
  }

  const moveWp = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= waypoints.length) return
    const copy = [...waypoints]
    const [item] = copy.splice(idx, 1)
    copy.splice(target, 0, item)
    onChangeWaypoints(copy)
  }

  const renameWp = (id: string, name: string) => {
    onChangeWaypoints(waypoints.map((w) => (w.id === id ? { ...w, name } : w)))
  }

  const removeWp = (id: string) => {
    onChangeWaypoints(waypoints.filter((w) => w.id !== id))
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    setSearchErr(null)
    const coords = parseCoords(q)
    if (coords) {
      setResults([{ name: `Koordinate ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`, lat: coords.lat, lon: coords.lon }])
      return
    }
    setSearching(true)
    try {
      const res = await geocodeSearch(q)
      setResults(res)
      if (!res.length) setSearchErr('Keine Orte gefunden.')
    } catch {
      setSearchErr('Ortssuche fehlgeschlagen.')
    } finally {
      setSearching(false)
    }
  }

  const handleLoadRouteWind = useCallback(async () => {
    if (waypoints.length < 2) {
      setPassagePoints([])
      setPassageSummary(null)
      return
    }
    setWindLoading(true)
    setWindErr(null)
    try {
      const startMs = Date.parse(departTime) || Date.now()
      const res = await fetchPassageWeather(waypoints, startMs, plannedKn, seaModel)
      setPassagePoints(res.points)
      setPassageSummary(res.summary)
    } catch {
      setWindErr(lang === 'de' ? 'Routenwetter konnte nicht geladen werden.' : 'Route weather could not be loaded.')
    } finally {
      setWindLoading(false)
    }
  }, [waypoints, departTime, plannedKn, seaModel, lang])

  // Routenwetter automatisch laden/aktualisieren sobald >= 2 Wegpunkte vorhanden
  const wpSig = waypoints.map((w) => `${w.lat.toFixed(3)},${w.lon.toFixed(3)}`).join('|')
  useEffect(() => {
    if (waypoints.length < 2) {
      setPassagePoints([])
      setPassageSummary(null)
      return
    }
    const timer = window.setTimeout(() => {
      handleLoadRouteWind()
    }, 250)
    return () => window.clearTimeout(timer)
  }, [wpSig, departTime, plannedKn, seaModel, waypoints.length, handleLoadRouteWind])

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    setImportErr(null)
    try {
      const parsed = parseRouteImport(await file.text())
      onChangeWaypoints(parsed)
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : 'Import fehlgeschlagen')
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-4xl">
      {/* Clean Native Top Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              aria-label={lang === 'de' ? 'Zur Startseite' : 'Home'}
              className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink shadow-xs"
            >
              <ArrowLeft className="size-5" />
            </button>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-accent">
              {lang === 'de' ? 'Routenplanung' : 'Passage Planning'}
            </p>
            <h1 className="truncate font-display text-2xl font-bold leading-tight">
              {lang === 'de' ? 'Törn' : 'Passage'} ({waypoints.length} WP)
            </h1>
          </div>
        </div>

        <button
          type="button"
          disabled={!waypoints.length}
          onClick={() => {
            onToggleNav()
            if (!navActive && waypoints[0]) onJumpToMap(waypoints[0])
          }}
          className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold shadow-xs disabled:opacity-40 ${
            navActive ? 'bg-red-600 text-white' : 'bg-accent'
          }`}
        >
          <Navigation className="size-4" />
          {navActive ? t.routeNavStop : t.routeNavStart}
        </button>
      </div>

      {/* Top KPI Strip: Distanz, Kurs, Fahrzeit, Max. Wind */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="route-kpis">
        <div className="min-w-0 rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Distanz</div>
          <div className="mt-1 font-mono-num text-xl font-bold">{stats.totalNm.toFixed(1)} sm</div>
        </div>
        <div className="min-w-0 rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Kurs</div>
          <div className="mt-1 font-mono-num text-xl font-bold">
            {stats.legs[0] ? `${Math.round(stats.legs[0].courseDeg)}°` : '–'}
          </div>
        </div>
        <div className="min-w-0 rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Zeit</div>
          <div className="mt-1 font-mono-num text-xl font-bold">
            {stats.hours > 0 ? `${Math.floor(stats.hours)}h${Math.round((stats.hours % 1) * 60)}m` : '–'}
          </div>
        </div>
        <div className="min-w-0 rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Max Wind</div>
          <div className="mt-1 font-mono-num text-xl font-bold">
            {stats.maxWindKn != null ? `${stats.maxWindKn} kn` : '–'}
          </div>
        </div>
      </div>

      {onEditOnMap && (
        <button
          type="button"
          onClick={onEditOnMap}
          data-testid="toern-edit-on-map"
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-[var(--accent)] bg-surface px-3 text-sm font-bold text-accent shadow-xs"
        >
          <Pencil className="size-4" />
          {lang === 'de' ? 'Auf Karte bearbeiten' : 'Edit on chart'}
        </button>
      )}

      {/* Primary Thumb-Friendly Actions: + Wegpunkt suchen & Auf Karte tippen */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => searchInputRef.current?.focus()}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-sm font-bold shadow-xs"
        >
          <Plus className="size-4" />
          Wegpunkt suchen
        </button>
        <button
          type="button"
          onClick={() => (onPickOnMap ? onPickOnMap() : onJumpToMap(waypoints[0]))}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-3 text-sm font-bold text-ink shadow-xs"
        >
          <Compass className="size-4 text-accent" />
          Auf Karte tippen
        </button>
      </div>

      {/* Ort & Koordinaten Suche */}
      <div className="space-y-3 rounded-3xl border border-line bg-surface p-4 shadow-xs">
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-muted" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Hafen, Bucht oder 54.37, 10.15…"
              className="min-h-11 w-full rounded-2xl border border-line bg-surface-2 pl-10 pr-3 text-sm"
            />
          </div>
          <button type="submit" disabled={searching} className="min-h-11 rounded-2xl bg-accent px-4 text-sm font-semibold">
            {searching ? '…' : t.searchBtn}
          </button>
        </form>
        {searchErr && <div className="text-xs text-bad">{searchErr}</div>}

        {results.length > 0 && (
          <div className="space-y-2">
            {results.map((r) => (
              <div
                key={r.name + r.lat}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.name}</div>
                  <div className="font-mono-num text-[11px] text-muted">
                    {r.lat.toFixed(4)}° N, {r.lon.toFixed(4)}° E
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      addWp(r.name, r.lat, r.lon)
                      setResults([])
                      setQuery('')
                    }}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-accent px-3 text-xs font-semibold"
                  >
                    <Plus className="size-4" /> WP
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToMap({ lat: r.lat, lon: r.lon })}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 text-xs"
                  >
                    <MapPin className="size-3.5" /> Karte
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fahrtparameter */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-xs">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-muted">
            {t.plannedSpeed}
            <input
              type="number"
              min={1}
              max={45}
              step={0.5}
              value={plannedKn}
              onChange={(e) => onChangePlannedKn(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-line bg-surface-2 px-3 font-mono-num text-sm font-semibold"
            />
          </label>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-xs">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-muted">
            {lang === 'de' ? 'Abfahrt' : 'Departure'}
            <input
              type="datetime-local"
              value={departTime}
              onChange={(e) => setDepartTime(e.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-line bg-surface-2 px-2.5 font-mono-num text-xs font-semibold"
            />
          </label>
        </div>
      </div>

      {/* Wegpunkt-Liste */}
      <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Wegpunkte &amp; Etappen</h2>
          <div className="flex gap-1.5">
            {waypoints.length > 1 && (
              <button
                type="button"
                onClick={() => onChangeWaypoints([...waypoints].reverse())}
                className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line px-2.5 text-xs font-semibold"
              >
                <RotateCcw className="size-3.5" /> {t.reverseRoute}
              </button>
            )}
            {waypoints.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeWaypoints([])}
                className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line px-2.5 text-xs text-bad"
              >
                <Trash2 className="size-3.5" /> {t.clear}
              </button>
            )}
          </div>
        </div>

        {waypoints.length === 0 ? (
          <p className="rounded-2xl bg-surface-2 p-4 text-center text-sm text-muted">
            Noch keine Wegpunkte. Suche oben einen Hafen oder tippe auf «Auf Karte tippen».
          </p>
        ) : (
          <div className="space-y-2">
            {waypoints.map((w, i) => {
              const leg = i > 0 ? stats.legs[i - 1] : null
              return (
                <div key={w.id} className="space-y-1">
                  {leg && (
                    <div className="pl-9 font-mono-num text-[11px] text-muted">
                      ↓ {leg.distNm.toFixed(2)} sm · Kurs {Math.round(leg.courseDeg)}° ({cardinal16(leg.courseDeg)})
                    </div>
                  )}
                  <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface-2 p-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent font-mono-num text-xs font-bold">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={w.name}
                        onChange={(e) => renameWp(w.id, e.target.value)}
                        aria-label={`Wegpunkt ${i + 1}`}
                        className="w-full bg-transparent text-sm font-semibold focus:outline-none"
                      />
                      <div className="font-mono-num text-[11px] text-muted">
                        {w.lat.toFixed(4)}°, {w.lon.toFixed(4)}°
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveWp(i, -1)}
                        disabled={i === 0}
                        aria-label="Nach oben"
                        className="grid size-9 place-items-center rounded-xl hover:bg-surface disabled:opacity-30"
                      >
                        <ArrowUp className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveWp(i, 1)}
                        disabled={i === waypoints.length - 1}
                        aria-label="Nach unten"
                        className="grid size-9 place-items-center rounded-xl hover:bg-surface disabled:opacity-30"
                      >
                        <ArrowDown className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeWp(w.id)}
                        aria-label="Löschen"
                        className="grid size-9 place-items-center rounded-xl text-bad hover:bg-surface"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Wetter entlang der Route (Abfahrtszeit + Schnitt -> genaue ETA-Prognose) */}
      <div className="space-y-3 rounded-3xl border border-line bg-surface p-4 shadow-xs" data-testid="route-weather-card">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
              {lang === 'de' ? 'Wetter entlang der Route' : 'Weather along route'}
            </h2>
            <p className="text-[11px] text-muted">
              {lang === 'de' ? 'Zeitgenaue ETA-Prognose · Modell ' : 'Time-accurate ETA forecast · Model '}
              {seaModel.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            disabled={waypoints.length < 2 || windLoading}
            onClick={handleLoadRouteWind}
            data-testid="route-weather-reload"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-bold disabled:opacity-40"
          >
            <Wind className="size-3.5" />
            {windLoading ? t.loading : lang === 'de' ? 'Aktualisieren' : 'Refresh'}
          </button>
        </div>

        {/* Abfahrtszeit Quick-Chips + Schnitt Quick-Chips */}
        <div className="space-y-2 rounded-2xl bg-surface-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
              {lang === 'de' ? 'Abfahrt' : 'Departure'}
            </span>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setDepartTime(toLocalInput(Date.now()))}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink"
              >
                {lang === 'de' ? 'Jetzt' : 'Now'}
              </button>
              <button
                type="button"
                onClick={() => setDepartTime(toLocalInput(Date.now() + 3 * 3600 * 1000))}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink"
              >
                +3 h
              </button>
              <button
                type="button"
                onClick={() => {
                  const tom = new Date()
                  tom.setDate(tom.getDate() + 1)
                  tom.setHours(8, 0, 0, 0)
                  setDepartTime(toLocalInput(tom.getTime()))
                }}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink"
              >
                {lang === 'de' ? 'Morgen 08:00' : 'Tomorrow 08:00'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
              {lang === 'de' ? 'Schnitt (kn)' : 'Avg speed (kn)'}
            </span>
            <div className="flex flex-wrap gap-1">
              {[4, 5, 6, 7, 8].map((kn) => (
                <button
                  key={kn}
                  type="button"
                  onClick={() => onChangePlannedKn(kn)}
                  className={
                    'min-w-8 rounded-full border px-2 py-1 font-mono-num text-[11px] font-bold ' +
                    (plannedKn === kn
                      ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]'
                      : 'border-line bg-surface text-ink')
                  }
                >
                  {kn}
                </button>
              ))}
            </div>
          </div>
        </div>

        {windErr && <p className="text-xs text-bad">{windErr}</p>}

        {/* Zusammenfassungs-Pill + Gesamturteil */}
        {passageSummary && passagePoints.length > 0 && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-2.5 text-xs"
            data-testid="route-weather-summary"
          >
            <div className="font-mono-num text-[11px] leading-snug text-ink">
              <span className="font-bold">
                {passageSummary.totalNm.toFixed(1)} nm · {Math.floor(passageSummary.durationHours)}h{' '}
                {Math.round((passageSummary.durationHours % 1) * 60)}m
              </span>
              {passageSummary.maxWindKn != null && (
                <>
                  {' · '}Max Wind {passageSummary.maxWindKn} kn
                </>
              )}
              {passageSummary.maxGustKn != null && (
                <>
                  {' · '}Böen {passageSummary.maxGustKn} kn
                </>
              )}
              {passageSummary.maxWaveM != null && (
                <>
                  {' · '}Welle {passageSummary.maxWaveM.toFixed(1)} m
                </>
              )}
            </div>
            <span
              className={
                'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ' +
                (passageSummary.verdict === 'good'
                  ? 'bg-emerald-600 text-white'
                  : passageSummary.verdict === 'moderate'
                    ? 'bg-amber-500 text-black'
                    : 'bg-red-600 text-white')
              }
            >
              {passageSummary.verdict === 'good'
                ? lang === 'de'
                  ? 'Gut'
                  : 'Good'
                : passageSummary.verdict === 'moderate'
                  ? lang === 'de'
                    ? 'Mässig'
                    : 'Moderate'
                  : lang === 'de'
                    ? 'Vorsicht'
                    : 'Caution'}
            </span>
          </div>
        )}

        {/* Wegpunkt-Wetter-Timeline */}
        {passagePoints.length > 0 ? (
          <div className="space-y-2" data-testid="route-weather-timeline">
            {passagePoints.map((rw) => {
              const rel = rw.windDir != null ? relativeWind(rw.windDir, rw.courseDeg) : null
              const etaTime = rw.eta.toLocaleTimeString(lang === 'de' ? 'de-CH' : 'en-GB', {
                hour: '2-digit',
                minute: '2-digit',
              })
              const etaDay = rw.eta.toLocaleDateString(lang === 'de' ? 'de-CH' : 'en-GB', {
                weekday: 'short',
              })
              return (
                <div
                  key={rw.id + rw.index}
                  className={
                    'flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-xs ' +
                    (rw.flagged
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-line bg-surface-2')
                  }
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-ink">
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent font-mono-num text-[10px] font-bold text-[var(--accent-fg)]">
                        {rw.index + 1}
                      </span>
                      <span className="truncate">{rw.name}</span>
                      {rw.flagged && <AlertTriangle className="size-3.5 shrink-0 text-amber-500" />}
                    </div>
                    <div className="mt-0.5 font-mono-num text-[11px] text-muted">
                      ETA {etaDay} {etaTime} · {rw.cumNm.toFixed(1)} nm · {Math.round(rw.courseDeg)}°
                    </div>
                  </div>
                  {rw.beyond72h ? (
                    <span className="rounded-full border border-line bg-surface px-2.5 py-1 font-mono-num text-[11px] font-semibold text-muted">
                      &gt; 72 h
                    </span>
                  ) : (
                    <div className="text-right font-mono-num">
                      <div className="font-bold text-ink">
                        {rw.windKn ?? '–'} kn{' '}
                        {rw.windDir != null ? cardinal16(rw.windDir) : ''}{' '}
                        <span className="font-normal text-muted">
                          ({lang === 'de' ? 'Böen' : 'Gusts'} {rw.gustKn ?? '–'})
                        </span>
                      </div>
                      <div className="text-[11px] text-muted">
                        {rw.waveHeightM != null && (
                          <span className="text-teal font-semibold">
                            {lang === 'de' ? 'Welle' : 'Wave'} {rw.waveHeightM.toFixed(1)} m ·{' '}
                          </span>
                        )}
                        {rw.precipMm != null ? `${rw.precipMm.toFixed(1)} mm` : ''}
                        {rel ? ` · ${t[rel.pointKey]}` : ''}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : waypoints.length < 2 ? (
          <p className="rounded-2xl bg-surface-2 p-3 text-center text-xs text-muted">
            {lang === 'de'
              ? 'Mindestens 2 Wegpunkte setzen für die zeitgenaue Routenprognose.'
              : 'Add at least 2 waypoints for the time-accurate route forecast.'}
          </p>
        ) : null}
      </div>

      {/* Gespeicherte Törns (Routen-Bibliothek) */}
      <div className="space-y-3 rounded-3xl border border-line bg-surface p-4 shadow-xs" data-testid="saved-routes-card">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Bookmark className="size-4 text-accent" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
              {lang === 'de' ? 'Gespeicherte Törns' : 'Saved routes'}
            </h2>
          </div>
          <div className="inline-flex rounded-full border border-line bg-surface-2 p-0.5" role="tablist" aria-label={lang === 'de' ? 'Revier-Filter' : 'Area filter'} data-testid="saved-routes-filter">
            {([currentWorld, 'all'] as (RouteWorld | 'all')[]).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={routeFilter === f}
                data-testid={'saved-routes-filter-' + f}
                onClick={() => setRouteFilter(f)}
                className={
                  'min-h-10 rounded-full px-3.5 text-xs font-bold transition-colors ' +
                  (routeFilter === f ? 'bg-accent text-[var(--accent-fg)] shadow-xs' : 'text-muted')
                }
              >
                {f === 'all' ? (lang === 'de' ? 'Alle' : 'All') : lang === 'de' ? 'Dieses Revier' : 'This area'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={routeNameInput}
            onChange={(e) => setRouteNameInput(e.target.value)}
            placeholder={
              waypoints.length
                ? defaultRouteName(waypoints)
                : lang === 'de'
                  ? 'Törn-Name…'
                  : 'Route name…'
            }
            data-testid="saved-route-name"
            className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 text-sm text-ink placeholder:text-muted"
          />
          <button
            type="button"
            disabled={waypoints.length === 0}
            onClick={handleSaveRoute}
            data-testid="saved-route-save"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-bold text-[var(--accent-fg)] disabled:opacity-40"
          >
            <Check className="size-3.5" />
            {lang === 'de' ? 'Speichern' : 'Save'}
          </button>
        </div>

        {visibleSavedRoutes.length > 0 ? (
          <div className="space-y-1.5" data-testid="saved-routes-list">
            {visibleSavedRoutes.map((rt) => {
              const isActive = rt.id === activeSavedId
              return (
                <div
                  key={rt.id}
                  className={
                    'flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 ' +
                    (isActive ? 'border-[var(--accent)] bg-accent/10' : 'border-line bg-surface-2')
                  }
                >
                  <button
                    type="button"
                    onClick={() => handleLoadSaved(rt)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink">
                      <span className="truncate">{rt.name}</span>
                      {isActive && (
                        <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--accent-fg)]">
                          {lang === 'de' ? 'Aktiv' : 'Active'}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-num text-[11px] text-muted">
                      {rt.waypoints.length} WP · {routeTotalNm(rt.waypoints).toFixed(1)} nm
                      {routeFilter === 'all' && (
                        <span className="ml-1.5 rounded-full border border-line bg-surface px-1.5 py-px font-sans text-[9px] font-bold uppercase text-muted">
                          {routeWorld(rt) === 'lake' ? 'Lago' : 'Meer'}
                        </span>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSaved(rt.id)}
                    aria-label={lang === 'de' ? 'Törn löschen' : 'Delete route'}
                    className="grid size-8 shrink-0 place-items-center rounded-xl text-muted hover:text-bad"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="rounded-2xl bg-surface-2 p-2.5 text-center text-xs text-muted">
            {savedRoutes.length > 0
              ? lang === 'de'
                ? 'Keine gespeicherten Törns in diesem Revier. «Alle» zeigt auch Lago-Törns.'
                : 'No saved routes in this area. "All" also shows lake routes.'
              : lang === 'de'
                ? 'Aktuelle Route benennen und für schnellen Wechsel speichern.'
                : 'Name your current route and save it for 1-tap switching.'}
          </p>
        )}
      </div>

      {/* Collapsible GPX / JSON Import & Export */}
      <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-xs">
        <button
          type="button"
          onClick={() => setGpxOpen((o) => !o)}
          aria-expanded={gpxOpen}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <Download className="size-4 text-accent" />
            <span className="text-sm font-bold text-ink">GPX / JSON Import &amp; Export</span>
          </div>
          <ChevronDown className={`size-5 text-muted transition-transform ${gpxOpen ? 'rotate-180' : ''}`} />
        </button>

        {gpxOpen && (
          <div className="border-t border-line p-4 space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!waypoints.length}
                onClick={() => triggerDownload('marine-route.gpx', exportRouteGpx(waypoints), 'application/gpx+xml')}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3.5 text-xs font-semibold disabled:opacity-40"
              >
                <Download className="size-4" /> GPX Export
              </button>
              <button
                type="button"
                disabled={!waypoints.length}
                onClick={() => triggerDownload('marine-route.json', exportRouteJson(waypoints), 'application/json')}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3.5 text-xs font-semibold disabled:opacity-40"
              >
                <Download className="size-4" /> JSON Export
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold"
              >
                <Upload className="size-4" /> GPX / JSON Import
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".gpx,.json,application/gpx+xml,application/json,text/xml"
                className="hidden"
                onChange={(e) => handleImport(e.target.files?.[0])}
              />
            </div>
            {importErr && <div className="text-xs text-bad">{importErr}</div>}
          </div>
        )}
      </div>
    </div>
  )
}
