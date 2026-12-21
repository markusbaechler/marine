import { useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Compass,
  Download,
  MapPin,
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
  const fileRef = useRef<HTMLInputElement | null>(null)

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
    return { totalNm, hours, eta, legs, startMs }
  }, [waypoints, plannedKn, departTime])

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
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24 lg:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Fahrwasser · Routenplaner</p>
          <h2 className="font-display text-2xl font-bold">
            Route ({waypoints.length} Wegpunkte · {stats.totalNm.toFixed(1)} sm)
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!waypoints.length}
            onClick={() => {
              onToggleNav()
              if (!navActive && waypoints[0]) onJumpToMap(waypoints[0])
            }}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold disabled:opacity-40 ${
              navActive ? 'bg-red-600 text-white' : 'bg-accent'
            }`}
          >
            <Navigation className="size-4" />
            {navActive ? t.routeNavStop : t.routeNavStart}
          </button>
          <button
            type="button"
            onClick={() => onJumpToMap(waypoints[0])}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-sm font-medium"
          >
            <Compass className="size-4" /> Auf Karte
          </button>
        </div>
      </div>

      {/* Ort & Koordinaten direkt als Wegpunkt hinzufügen */}
      <div className="rounded-2xl border border-line bg-surface p-4 space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-muted">
          Hafen, Bucht, Insel oder Koordinaten suchen &amp; als Wegpunkt hinzufügen
        </div>
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="z. B. Laboe, Flensburg, Split, Hvar oder 54.37, 10.15"
              className="min-h-11 w-full rounded-xl border border-line bg-surface-2 pl-9 pr-3 text-sm"
            />
          </div>
          <button type="submit" disabled={searching} className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold">
            {searching ? '…' : t.searchBtn}
          </button>
        </form>
        {searchErr && <div className="text-xs text-bad">{searchErr}</div>}

        {results.length > 0 && (
          <div className="space-y-2">
            {results.map((r) => (
              <div
                key={r.name + r.lat}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-2.5"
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
                    onClick={() => addWp(r.name, r.lat, r.lon)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-accent px-3 text-xs font-semibold"
                  >
                    <Plus className="size-4" /> Wegpunkt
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

      {/* Fahrtparameter & Zusammenfassung */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-3.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
            {t.plannedSpeed}
            <input
              type="number"
              min={1}
              max={45}
              step={0.5}
              value={plannedKn}
              onChange={(e) => onChangePlannedKn(Math.max(1, Number(e.target.value)))}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-line bg-surface-2 px-3 font-mono-num text-base font-bold text-ink"
            />
          </label>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
            Abfahrt
            <input
              type="datetime-local"
              value={departTime}
              onChange={(e) => setDepartTime(e.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-xl border border-line bg-surface-2 px-3 font-mono-num text-xs text-ink"
            />
          </label>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3.5 font-mono-num">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">Dauer &amp; ETA</div>
          <div className="mt-1.5 text-xl font-bold">{stats.hours.toFixed(1)} h</div>
          <div className="text-xs text-muted">
            Ankunft: {stats.eta.toLocaleString('de-CH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
      </div>

      {/* Aktionen: Umkehren, Rückgängig, Wind, GPX/JSON */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={waypoints.length < 2}
          onClick={handleLoadRouteWind}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold disabled:opacity-40"
        >
          <Wind className="size-4 text-teal" /> {windLoading ? 'Lade Wind …' : t.routeWind}
        </button>
        <button
          type="button"
          disabled={waypoints.length < 2}
          onClick={() => onChangeWaypoints([...waypoints].reverse())}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-medium disabled:opacity-40"
        >
          <RotateCcw className="size-4" /> {t.reverseRoute}
        </button>
        <button
          type="button"
          disabled={!waypoints.length}
          onClick={() => onChangeWaypoints(waypoints.slice(0, -1))}
          className="min-h-11 rounded-xl border border-line bg-surface px-3 text-xs font-medium disabled:opacity-40"
        >
          {t.undo}
        </button>
        <button
          type="button"
          disabled={!waypoints.length}
          onClick={() => {
            onChangeWaypoints([])
            setRouteWind([])
          }}
          className="min-h-11 rounded-xl border border-line bg-surface px-3 text-xs text-bad disabled:opacity-40"
        >
          {t.clear}
        </button>
        <button
          type="button"
          disabled={!waypoints.length}
          onClick={() => triggerDownload('fahrwasser-route.gpx', exportRouteGpx(waypoints), 'application/gpx+xml')}
          className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-medium disabled:opacity-40"
        >
          <Download className="size-4" /> GPX
        </button>
        <button
          type="button"
          disabled={!waypoints.length}
          onClick={() => triggerDownload('fahrwasser-route.json', exportRouteJson(waypoints), 'application/json')}
          className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-medium disabled:opacity-40"
        >
          <Download className="size-4" /> JSON
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-medium"
        >
          <Upload className="size-4" /> Import
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".gpx,.json,application/gpx+xml,application/json,text/xml"
          className="hidden"
          onChange={(e) => {
            handleImport(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {importErr && <div className="text-xs text-bad">{importErr}</div>}

      {/* Wegpunkt-Liste */}
      <div className="space-y-2">
        {waypoints.map((w, idx) => {
          const leg = idx > 0 ? stats.legs[idx - 1] : null
          return (
            <div key={w.id} className="rounded-2xl border border-line bg-surface p-3">
              {leg && (
                <div className="mb-2 flex items-center gap-3 font-mono-num text-[11px] text-teal">
                  <span>Abschnitt {idx}: {leg.distNm.toFixed(2)} sm</span>
                  <span>Kurs {Math.round(leg.courseDeg)}° rw</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 font-mono-num text-xs font-bold">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={w.name}
                  onChange={(e) => renameWp(w.id, e.target.value)}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 text-sm font-semibold"
                />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveWp(idx, -1)}
                    aria-label="Nach oben"
                    className="grid size-11 place-items-center rounded-xl border border-line bg-surface-2 disabled:opacity-30"
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === waypoints.length - 1}
                    onClick={() => moveWp(idx, 1)}
                    aria-label="Nach unten"
                    className="grid size-11 place-items-center rounded-xl border border-line bg-surface-2 disabled:opacity-30"
                  >
                    <ArrowDown className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeWp(w.id)}
                    aria-label="Entfernen"
                    className="grid size-11 place-items-center rounded-xl border border-line bg-surface-2 text-bad"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
              <div className="mt-1.5 pl-10 font-mono-num text-[11px] text-muted">
                {w.lat.toFixed(4)}° N, {w.lon.toFixed(4)}° E
              </div>
            </div>
          )
        })}

        {waypoints.length === 0 && (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-muted">
            Noch keine Wegpunkte. Suche oben nach einem Hafen/Ort und tippe <strong>+ Wegpunkt</strong>, oder setze Punkte direkt auf der Seekarte.
          </div>
        )}
      </div>

      {/* Wind entlang der Route */}
      {routeWind.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{t.routeWind}</h3>
          <div className="space-y-1.5 font-mono-num text-xs">
            {routeWind.map((rw) => {
              const rel = relativeWind(rw.courseDeg, rw.windDir)
              return (
                <div key={rw.name + rw.eta.toISOString()} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2">
                  <div>
                    <strong>{rw.name}</strong> · {rw.eta.toTimeString().slice(0, 5)}
                  </div>
                  <div>
                    {rw.windKn}/{rw.gustKn} kn aus {cardinal16(rw.windDir, lang)} ·{' '}
                    <span className="text-teal font-semibold">{t[rel.pointKey]}</span> ({rel.side === 'port' ? t.port : rel.side === 'stbd' ? t.starboard : ''})
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
