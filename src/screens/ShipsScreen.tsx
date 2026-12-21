import { useMemo, useState } from 'react'
import { MapPin, Radio, Search, Ship } from 'lucide-react'
import { isStaleVessel, VESSEL_COLORS, type AisStatus, type AisVessel, type VesselCategory } from '../lib/ais'
import { distNm, type LatLon } from '../lib/geo'

interface ShipsScreenProps {
  vessels: AisVessel[]
  aisStatus: AisStatus
  aisOn: boolean
  onToggleAis: () => void
  refPoint: LatLon
  onSelectOnMap: (v: AisVessel) => void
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
}: ShipsScreenProps) {
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<VesselCategory | 'all'>('all')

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

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24 lg:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Open Waters Live-AIS</p>
          <h2 className="font-display text-2xl font-bold">Schiffe im Ausschnitt ({filtered.length})</h2>
        </div>
        <button
          type="button"
          onClick={onToggleAis}
          className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ${
            aisOn ? 'bg-accent' : 'border border-line bg-surface'
          }`}
        >
          <Radio className="size-4" />
          {aisOn ? `AIS aktiv (${aisStatus})` : 'AIS einschalten'}
        </button>
      </div>

      {aisStatus === 'wide' && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
          Weiter reinzoomen für AIS: Kartenausschnitt ist zu gross (unter Zoom 8 oder über 10°). Zoome auf der Karte näher heran.
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Schiffsname, MMSI, Ziel oder Flagge suchen …"
          className="min-h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CAT_LABELS.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setCat(c.key)}
            className={`min-h-9 rounded-xl px-3 text-xs font-semibold ${
              cat === c.key ? 'bg-accent' : 'border border-line bg-surface text-muted'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {filtered.slice(0, 100).map(({ v, dist }) => {
          const stale = isStaleVessel(v)
          const ageMin = Math.max(0, Math.round((Date.now() - v.seenAt) / 60000))
          return (
            <button
              key={v.mmsi}
              type="button"
              onClick={() => onSelectOnMap(v)}
              className={`flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left hover:border-[var(--accent)] ${
                stale ? 'opacity-60' : ''
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-black"
                  style={{ background: stale ? '#94a3b8' : VESSEL_COLORS[v.category] }}
                >
                  <Ship className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-semibold">
                    {v.name} {v.flag && <span className="ml-1 text-xs text-muted">[{v.flag}]</span>}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {v.shipType} · MMSI {v.mmsi} {v.dest ? `· → ${v.dest}` : ''}
                  </div>
                </div>
              </div>
              <div className="shrink-0 text-right font-mono-num text-xs">
                <div className="font-bold">
                  {v.sog != null ? `${v.sog.toFixed(1)} kn` : '–'} · {v.cog != null ? `${Math.round(v.cog)}°` : '–'}
                </div>
                <div className="inline-flex items-center gap-1 text-muted">
                  <MapPin className="size-3" /> {dist.toFixed(1)} sm · vor {ageMin}m
                </div>
              </div>
            </button>
          )
        })}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-muted">
            {aisOn
              ? 'Keine Schiffe für diese Auswahl im Kartenausschnitt. Öffne die Karte (z. B. Kieler Förde oder Adria), um Live-AIS zu laden.'
              : 'AIS ist ausgeschaltet. Aktiviere es oben, um Live-Schiffe zu sehen.'}
          </div>
        )}
      </div>
    </div>
  )
}
