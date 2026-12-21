import { useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  Compass,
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
  fetchRouteWeather,
  geocodeSearch,
  type GeocodeResult,
  type RouteWindPoint,
  type SeaWeatherModel,
} from '../lib/liveData'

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
  const [departTime, setDepartTime] = useState(() => new Date().toISOString().slice(0, 16))
  const [routeWind, setRouteWind] = useState<RouteWindPoint[]>([])
  const [windLoading, setWindLoading] = useState(false)
  const [importErr, setImportErr] = useState<string | null>(null)
  const [gpxOpen, setGpxOpen] = useState(false)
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
    const maxWindKn = routeWind.length ? Math.max(...routeWind.map((w) => w.windKn)) : null
    return { totalNm, hours, eta, legs, startMs, maxWindKn }
  }, [waypoints, plannedKn, departTime, routeWind])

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

  const handleLoadRouteWind = async () => {
    if (waypoints.length < 2) return
    setWindLoading(true)
    try {
      let cumNm = 0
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
          eta: new Date(stats.startMs + (cumNm / Math.max(1, plannedKn)) * 3600 * 1000),
        }
      })
      const wx = await fetchRouteWeather(pts, seaModel)
      setRouteWind(wx)
    } finally {
      setWindLoading(false)
    }
  }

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
      <div className="grid grid-cols-4 gap-2">
        <div className="rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[10px] font-bold uppercase text-muted">Distanz</div>
          <div className="mt-1 font-mono-num text-base font-bold">{stats.totalNm.toFixed(1)} sm</div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[10px] font-bold uppercase text-muted">Kurs</div>
          <div className="mt-1 font-mono-num text-base font-bold">
            {stats.legs[0] ? `${Math.round(stats.legs[0].courseDeg)}°` : '–'}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[10px] font-bold uppercase text-muted">Zeit</div>
          <div className="mt-1 font-mono-num text-base font-bold">
            {stats.hours > 0 ? `${Math.floor(stats.hours)}h${Math.round((stats.hours % 1) * 60)}m` : '–'}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3 text-center shadow-xs">
          <div className="text-[10px] font-bold uppercase text-muted">Max Wind</div>
          <div className="mt-1 font-mono-num text-base font-bold">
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

      {/* Wind entlang der Route */}
      <div className="space-y-3 rounded-3xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{lang === 'de' ? 'Wind entlang der Route' : 'Wind along route'}</h2>
            <p className="text-xs text-muted">Modell {seaModel.toUpperCase()} · relativ zum Kurs</p>
          </div>
          <button
            type="button"
            disabled={waypoints.length < 2 || windLoading}
            onClick={handleLoadRouteWind}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-bold disabled:opacity-40"
          >
            <Wind className="size-4" />
            {windLoading ? t.loading : 'Wind laden'}
          </button>
        </div>

        {routeWind.length > 0 && (
          <div className="space-y-2">
            {routeWind.map((rw) => {
              const rel = relativeWind(rw.windDir, rw.courseDeg)
              return (
                <div
                  key={rw.name + rw.eta.getTime()}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">{rw.name}</div>
                    <div className="font-mono-num text-[11px] text-muted">
                      ETA {rw.eta.toTimeString().slice(0, 5)} · Kurs {Math.round(rw.courseDeg)}°
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="font-bold">
                      {rw.windKn} kn (Böen {rw.gustKn}) · {cardinal16(rw.windDir)}
                    </div>
                    <div className="text-[11px] text-teal">{t[rel.pointKey]} ({Math.round(rel.angleDeg)}°)</div>
                  </div>
                </div>
              )
            })}
          </div>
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
