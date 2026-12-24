import { useEffect, useMemo, useState } from 'react'
import { History } from 'lucide-react'
import {
  computeRefStats,
  fetchLagoWindHistory,
  formatLocal,
  sliceWindow,
  type WindHistoryResult,
  type WindRange,
  type WindStation,
} from '../lib/windHistory'
import { cardinal } from '../lib/liveData'
import type { Lang } from '../lib/i18n'

const RANGES: [WindRange, string][] = [
  ['72h', '72 h'],
  ['7d', '7 T'],
  ['30d', '30 T'],
]
const STATIONS: [WindStation, string, string][] = [
  ['MAG', 'Magadino (MAG)', 'Magadino (MAG)'],
  ['OTL', 'Locarno-Monti (OTL)', 'Locarno-Monti (OTL)'],
]
const THRESHOLD_KN = 16

const fmtKn = (v: number | null, de: boolean) => (v == null ? '–' : de ? v.toFixed(1).replace('.', ',') : v.toFixed(1))

export function WindHistoryCard({
  lang,
  embedded = false,
  initialData = null,
}: {
  lang: Lang
  embedded?: boolean
  initialData?: WindHistoryResult | null
}) {
  const de = lang === 'de'
  const [range, setRange] = useState<WindRange>('72h')
  const [station, setStation] = useState<WindStation>('MAG')
  const [data, setData] = useState<WindHistoryResult | null>(initialData)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(!initialData)

  useEffect(() => {
    if (initialData) {
      setData(initialData)
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    fetchLagoWindHistory(ctrl.signal)
      .then((r) => {
        setData(r)
        setError(false)
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false))
    return () => ctrl.abort()
  }, [initialData])

  const series = data?.stations[station]
  const win = useMemo(() => (series ? sliceWindow(series.hourly, range) : []), [series, range])
  const stats = useMemo(() => computeRefStats(win), [win])
  const current = series?.current ?? null

  const compare = (() => {
    if (!current || current.mean == null || stats.avgMean == null) return null
    const diff = current.mean - stats.avgMean
    const rel =
      Math.abs(diff) < 1
        ? de ? 'etwa im Schnitt' : 'about average'
        : diff > 0
          ? de ? `${fmtKn(diff, de)} kn über Schnitt` : `${fmtKn(diff, de)} kn above average`
          : de ? `${fmtKn(-diff, de)} kn unter Schnitt` : `${fmtKn(-diff, de)} kn below average`
    const share = stats.maxMean && stats.maxMean > 0 ? Math.round((current.mean / stats.maxMean) * 100) : null
    return { rel, share }
  })()

  // SVG
  const W = 360
  const H = 150
  const left = 28
  const right = 6
  const top = 8
  const bottom = 124
  const t1 = win.length ? win[win.length - 1].t : Date.now()
  const t0 = win.length ? win[0].t : t1 - 1
  const maxV = Math.max(THRESHOLD_KN + 2, current?.gust ?? 0, current?.mean ?? 0, ...win.map((o) => Math.max(o.gust ?? 0, o.mean ?? 0)))
  const scaleMax = Math.ceil(maxV / 5) * 5
  const x = (t: number) => left + ((t - t0) / Math.max(1, t1 - t0)) * (W - left - right)
  const y = (v: number) => bottom - (v / scaleMax) * (bottom - top)
  const path = (key: 'mean' | 'gust') => {
    let d = ''
    let pen = false
    for (const o of win) {
      const v = o[key]
      if (v == null) {
        pen = false
        continue
      }
      d += `${pen ? 'L' : 'M'}${x(o.t).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    }
    return d
  }
  const area = (() => {
    const pts = win.filter((o) => o.mean != null)
    if (pts.length < 2) return ''
    return `M${x(pts[0].t).toFixed(1)},${bottom} ` + pts.map((o) => `L${x(o.t).toFixed(1)},${y(o.mean as number).toFixed(1)}`).join(' ') + ` L${x(pts[pts.length - 1].t).toFixed(1)},${bottom} Z`
  })()
  const ticks = useMemo(() => {
    if (win.length < 2) return [] as { t: number; label: string }[]
    const out: { t: number; label: string }[] = []
    if (range === '72h') {
      // alle 12 h, volle lokale Stunden
      for (let t = Math.ceil(t0 / (12 * 3600000)) * 12 * 3600000; t <= t1; t += 12 * 3600000) {
        out.push({ t, label: formatLocal(t, { date: false }) === '00:00' ? formatLocal(t, { time: false }) : formatLocal(t, { date: false }) })
      }
    } else {
      const stepDays = range === '7d' ? 1 : 5
      let lastDay = ''
      for (const o of win) {
        const day = formatLocal(o.t, { time: false })
        if (day !== lastDay && formatLocal(o.t, { date: false }) === '00:00') {
          lastDay = day
          out.push({ t: o.t, label: day })
        }
      }
      return out.filter((_, i) => i % stepDays === 0)
    }
    return out
  }, [win, range, t0, t1])

  const pill = (on: boolean) =>
    'inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-full border px-3.5 text-xs font-bold transition-colors ' +
    (on ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface text-ink')

  return (
    <section className={embedded ? '' : 'rounded-3xl bg-surface p-4 shadow-xs'} data-testid="lago-wind-history">
      {!embedded && (
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
          <History className="size-4 text-accent" />
          {de ? 'Gemessener Wind (Referenz)' : 'Measured wind (reference)'}
        </h3>
      )}

      <div className={(embedded ? "" : "mt-3 ") + "flex flex-wrap items-center justify-between gap-2"}>
        <div className="flex gap-1.5" role="radiogroup" aria-label={de ? 'Zeitraum' : 'Range'} data-testid="wind-history-range">
          {RANGES.map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={range === id} data-testid={'wind-history-range-' + id} onClick={() => setRange(id)} className={pill(range === id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={de ? 'Messstation' : 'Station'} data-testid="wind-history-station">
        {STATIONS.map(([id, labelDe, labelEn]) => (
          <button key={id} type="button" role="radio" aria-checked={station === id} data-testid={'wind-history-station-' + id} onClick={() => setStation(id)} className={pill(station === id)}>
            {de ? labelDe : labelEn}
          </button>
        ))}
      </div>

      {loading && !data && <p className="mt-3 text-xs text-muted">{de ? 'Messwerte werden geladen…' : 'Loading measurements…'}</p>}
      {error && !data && (
        <p className="tone-warn mt-3 rounded-xl border px-3 py-2 text-xs font-semibold">
          {de ? 'Messwerte von MeteoSwiss konnten nicht geladen werden.' : 'MeteoSwiss measurements could not be loaded.'}
        </p>
      )}

      {data && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2" data-testid="wind-history-kpis">
            <div className="rounded-2xl bg-surface-2 p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{de ? 'Max Böen' : 'Max gust'}</div>
              <div className="mt-0.5 font-mono-num text-lg font-bold leading-tight" data-testid="wind-history-max-gust">
                {fmtKn(stats.maxGust, de)} <span className="text-[11px] font-normal text-muted">kn</span>
              </div>
              <div className="font-mono-num text-[11px] text-muted">{stats.maxGustAt != null ? formatLocal(stats.maxGustAt) : '–'}</div>
            </div>
            <div className="rounded-2xl bg-surface-2 p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{de ? 'Max Mittelwind' : 'Max mean wind'}</div>
              <div className="mt-0.5 font-mono-num text-lg font-bold leading-tight" data-testid="wind-history-max-mean">
                {fmtKn(stats.maxMean, de)} <span className="text-[11px] font-normal text-muted">kn</span>
              </div>
              <div className="font-mono-num text-[11px] text-muted">{stats.maxMeanAt != null ? formatLocal(stats.maxMeanAt) : '–'}</div>
            </div>
            <div className="rounded-2xl bg-surface-2 p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{de ? 'Schnitt' : 'Average'}</div>
              <div className="mt-0.5 font-mono-num text-lg font-bold leading-tight" data-testid="wind-history-avg">
                {fmtKn(stats.avgMean, de)} <span className="text-[11px] font-normal text-muted">kn</span>
              </div>
              <div className="text-[11px] text-muted">{de ? `Mittelwind · ${stats.count} h` : `Mean wind · ${stats.count} h`}</div>
            </div>
            <div className="rounded-2xl bg-surface-2 p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{de ? 'Aktuell vs. Referenz' : 'Now vs. reference'}</div>
              <div className="mt-0.5 font-mono-num text-lg font-bold leading-tight" data-testid="wind-history-current">
                {fmtKn(current?.mean ?? null, de)} <span className="text-[11px] font-normal text-muted">kn</span>
                {current?.dir != null && <span className="ml-1 text-[11px] font-semibold text-muted">{cardinal(current.dir)}</span>}
              </div>
              <div className="text-[11px] text-muted" data-testid="wind-history-compare">
                {compare ? compare.rel : '–'}
                {current?.gust != null ? ` · ${de ? 'Böen' : 'gusts'} ${fmtKn(current.gust, de)}` : ''}
              </div>
            </div>
          </div>

          <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block h-auto w-full" role="img" aria-label={de ? 'Gemessener Mittelwind und Böen' : 'Measured mean wind and gusts'} data-testid="wind-history-chart" data-points={win.length}>
            {[0, 0.5, 1].map((f) => {
              const v = Math.round(scaleMax * f)
              return (
                <g key={f}>
                  <line x1={left} x2={W - right} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={0.8} />
                  <text x={left - 6} y={y(v) + 3} fontSize={8.5} textAnchor="end" fill="var(--muted)">
                    {v}
                  </text>
                </g>
              )
            })}
            {area && <path d={area} fill="var(--accent)" opacity={0.14} />}
            <path d={path('gust')} fill="none" stroke="var(--teal)" strokeWidth={1.3} strokeDasharray="3 2" opacity={0.9} />
            <path d={path('mean')} fill="none" stroke="var(--accent)" strokeWidth={1.8} strokeLinejoin="round" />
            <line x1={left} x2={W - right} y1={y(THRESHOLD_KN)} y2={y(THRESHOLD_KN)} stroke="var(--warn)" strokeWidth={1} strokeDasharray="4 3" />
            <text x={W - right - 2} y={y(THRESHOLD_KN) - 3} fontSize={8} textAnchor="end" fill="var(--warn)">
              {de ? '16 kn Schwelle' : '16 kn threshold'}
            </text>
            {current?.mean != null && (
              <g>
                <line x1={left} x2={W - right} y1={y(current.mean)} y2={y(current.mean)} stroke="var(--bad)" strokeWidth={1} strokeDasharray="1.5 2.5" opacity={0.9} />
                <circle cx={x(t1)} cy={y(current.mean)} r={3.2} fill="var(--bad)" stroke="var(--surface)" strokeWidth={1} />
              </g>
            )}
            <line x1={left} x2={W - right} y1={bottom} y2={bottom} stroke="var(--line)" strokeWidth={1} />
            {ticks.map((tk) => (
              <g key={tk.t}>
                <line x1={x(tk.t)} x2={x(tk.t)} y1={bottom} y2={bottom + 3} stroke="var(--line)" />
                <text x={x(tk.t)} y={bottom + 13} fontSize={8.5} textAnchor="middle" fill="var(--muted)">
                  {tk.label}
                </text>
              </g>
            ))}
          </svg>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-[3px] w-3.5 rounded bg-accent" /> {de ? 'Mittelwind (kn)' : 'Mean wind (kn)'}
            </span>
            <span className="inline-flex items-center gap-1">
              <svg width="14" height="4" aria-hidden="true"><line x1="0" x2="14" y1="2" y2="2" stroke="var(--teal)" strokeWidth="2" strokeDasharray="3 2" /></svg>
              {de ? 'Böen (kn)' : 'Gusts (kn)'}
            </span>
            <span className="inline-flex items-center gap-1">
              <svg width="14" height="4" aria-hidden="true"><line x1="0" x2="14" y1="2" y2="2" stroke="var(--bad)" strokeWidth="2" strokeDasharray="1.5 2.5" /></svg>
              {de ? 'Aktuell' : 'Now'}
            </span>
            <span className="ml-auto font-mono-num">{win.length ? `${formatLocal(t0)} – ${formatLocal(t1)}` : ''}</span>
          </div>
        </>
      )}
      <p className="mt-2 text-[10px] text-muted">
        {de
          ? 'Messwerte: MeteoSwiss SMN · Magadino / Locarno-Monti (UTC → lokal) · Stundenwerte, heute live aus 10-Minuten-Werten'
          : 'Measurements: MeteoSwiss SMN · Magadino / Locarno-Monti (UTC → local)'}
        {data?.source === 'csv' ? (de ? ' · direkt von data.geo.admin.ch' : ' · direct from data.geo.admin.ch') : ''}
      </p>
    </section>
  )
}
