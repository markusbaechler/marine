import { Compass, RefreshCw } from 'lucide-react'
import type { TideData } from '../lib/liveData'

interface TideChartProps {
  tides: TideData | null
  loading?: boolean
  onRefresh?: () => void
  compact?: boolean
  embedded?: boolean
}

function fmtTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16)
  return d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })
}

export function TideChart({ tides, loading = false, onRefresh, compact = false, embedded = false }: TideChartProps) {
  if (loading && !tides) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
        Lade Gezeiten …
      </div>
    )
  }

  if (!tides) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Compass className="size-4 text-teal" /> Gezeiten (24 h)
          </div>
          {onRefresh && (
            <button type="button" onClick={onRefresh} className="rounded-lg border border-line p-1.5 text-muted">
              <RefreshCw className="size-3.5" />
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">
          Für diese Position stehen aktuell keine Gezeiten- oder Pegeldaten zur Verfügung (z. B. Binnenland).
        </p>
      </div>
    )
  }

  const pts = tides.timeline
  const W = 520
  const H = compact ? 120 : 150
  const padL = 36
  const padR = 12
  const padT = 14
  const padB = 22

  let minL = Infinity
  let maxL = -Infinity
  for (const p of pts) {
    if (p.level < minL) minL = p.level
    if (p.level > maxL) maxL = p.level
  }
  if (!Number.isFinite(minL) || !Number.isFinite(maxL)) {
    minL = 0
    maxL = 1
  }
  const span = Math.max(0.2, maxL - minL)
  const t0 = pts[0] ? new Date(pts[0].time).getTime() : Date.now()
  const t1 = pts[pts.length - 1] ? new Date(pts[pts.length - 1].time).getTime() : t0 + 24 * 3600 * 1000
  const tSpan = Math.max(1, t1 - t0)

  const xOf = (ms: number) => padL + ((ms - t0) / tSpan) * (W - padL - padR)
  const yOf = (lvl: number) => padT + (1 - (lvl - minL) / span) * (H - padT - padB)

  const polyPts = pts.map((p) => `${xOf(new Date(p.time).getTime()).toFixed(1)},${yOf(p.level).toFixed(1)}`).join(' ')
  const areaPts = pts.length
    ? `${xOf(t0).toFixed(1)},${(H - padB).toFixed(1)} ${polyPts} ${xOf(t1).toFixed(1)},${(H - padB).toFixed(1)}`
    : ''

  const nowMs = Date.now()
  const nowX = Math.max(padL, Math.min(W - padR, xOf(nowMs)))
  let nowLevel: number | null = null
  if (pts.length) {
    let best = pts[0]
    let bestD = Infinity
    for (const p of pts) {
      const d = Math.abs(new Date(p.time).getTime() - nowMs)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    nowLevel = best.level
  }

  return (
    <div className={embedded ? "space-y-3" : "rounded-2xl border border-line bg-surface p-4 space-y-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Compass className="size-4 text-teal" /> Gezeiten (24 h)
          </div>
          <div className="mt-0.5 text-sm font-semibold">
            {tides.stationName}
            {tides.distanceKm != null && (
              <span className="ml-1.5 font-mono-num text-xs font-normal text-muted">
                ({tides.distanceKm.toFixed(1)} km · {tides.datum})
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {nowLevel != null && (
            <span className="rounded-lg bg-surface-2 px-2.5 py-1 font-mono-num text-xs font-bold text-teal">
              Jetzt: {nowLevel.toFixed(2)} m
            </span>
          )}
          {onRefresh && (
            <button type="button" onClick={onRefresh} className="rounded-lg border border-line p-1.5 text-muted">
              <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Responsive 24h SVG Tide Curve */}
      {pts.length >= 2 && (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible">
          <defs>
            <linearGradient id="tideFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--teal)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--teal)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {/* Y-axis labels */}
          <text x={padL - 5} y={padT + 4} textAnchor="end" fontSize="10" fill="var(--muted)" className="font-mono-num">
            {maxL.toFixed(1)}m
          </text>
          <text x={padL - 5} y={H - padB} textAnchor="end" fontSize="10" fill="var(--muted)" className="font-mono-num">
            {minL.toFixed(1)}m
          </text>
          <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="var(--line)" strokeWidth="1" />

          {/* Area & curve */}
          <polygon points={areaPts} fill="url(#tideFill)" />
          <polyline points={polyPts} fill="none" stroke="var(--teal)" strokeWidth="2.5" strokeLinejoin="round" />

          {/* Extremes dots */}
          {tides.extremes.map((ex) => {
            const exMs = new Date(ex.time).getTime()
            if (exMs < t0 || exMs > t1) return null
            const cx = xOf(exMs)
            const cy = yOf(ex.level)
            return (
              <g key={ex.time + ex.type}>
                <circle cx={cx} cy={cy} r="3.5" fill={ex.type === 'high' ? 'var(--accent)' : 'var(--teal)'} />
              </g>
            )
          })}

          {/* Current time marker */}
          <line x1={nowX} y1={padT - 4} x2={nowX} y2={H - padB} stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="3 2" />
          {nowLevel != null && <circle cx={nowX} cy={yOf(nowLevel)} r="4.5" fill="var(--accent)" />}

          {/* X-axis ticks (0h, +6h, +12h, +18h, +24h) */}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const ms = t0 + f * tSpan
            const x = xOf(ms)
            return (
              <text key={f} x={x} y={H - 5} textAnchor="middle" fontSize="10" fill="var(--muted)" className="font-mono-num">
                {fmtTime(new Date(ms).toISOString())}
              </text>
            )
          })}
        </svg>
      )}

      {/* Next High / Low Water cards */}
      {tides.extremes.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tides.extremes.slice(0, 4).map((ex) => (
            <div key={ex.time + ex.type} className="rounded-xl border border-line bg-surface-2 p-2.5 font-mono-num">
              <div className="text-[11px] font-semibold uppercase text-teal">
                {ex.type === 'high' ? '▲ Hochwasser (HW)' : '▼ Niedrigwasser (NW)'}
              </div>
              <div className="mt-0.5 text-base font-bold">{ex.level.toFixed(2)} m</div>
              <div className="text-xs text-muted">{fmtTime(ex.time)}</div>
            </div>
          ))}
        </div>
      )}

      {tides.source === 'open-meteo-marine' && (
        <p className="text-[11px] text-muted">
          Hinweis: Keine Pegelstation in der Nähe — modellierter Wasserstand relativ zum mittleren Meeresspiegel (Open-Meteo Marine).
        </p>
      )}
    </div>
  )
}
