import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Layers } from 'lucide-react'
import type { Lang } from '../lib/i18n'
import type { SeaWeatherModel } from '../lib/liveData'
import {
  computeModelComparison,
  metricValues,
  type CompareMetric,
  type MultiModelData,
} from '../lib/seaBriefing'

interface ModelCompareCardProps {
  data: MultiModelData | null
  loading: boolean
  error: string | null
  activeModel: SeaWeatherModel
  onSelectModel: (m: SeaWeatherModel) => void
  onRetry?: () => void
  lang: Lang
  embedded?: boolean
}

const PAD = { l: 34, r: 10, t: 10, b: 22 }
const H = 165

const WK_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const WK_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function weekdayShort(dateKey: string, lang: Lang): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1))
  return (lang === 'de' ? WK_DE : WK_EN)[dt.getUTCDay()] ?? ''
}

function fmtNum(v: number, digits: number, lang: Lang): string {
  const s = v.toFixed(digits)
  return lang === 'de' ? s.replace('.', ',') : s
}

function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [w, setW] = useState(340)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(250, Math.round(el.clientWidth))))
    ro.observe(el)
    setW(Math.max(250, Math.round(el.clientWidth)))
    return () => ro.disconnect()
  }, [])
  return { ref, w }
}

export function ModelCompareCard({
  data,
  loading,
  error,
  activeModel,
  onSelectModel,
  onRetry,
  lang,
  embedded = false,
}: ModelCompareCardProps) {
  const de = lang === 'de'
  const [metric, setMetric] = useState<CompareMetric>('wind')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const { ref, w } = useContainerWidth<HTMLDivElement>()

  const cmp = useMemo(() => (data ? computeModelComparison(data, metric) : null), [data, metric])

  const geom = useMemo(() => {
    if (!data || !cmp || data.times.length < 2) return null
    const n = data.times.length
    const maxVals = cmp.bands.map((b) => b.max).filter((v): v is number => v != null)
    const rawMax = maxVals.length ? Math.max(...maxVals) : 10
    const vTop =
      metric === 'precip'
        ? Math.max(2, Math.ceil(rawMax))
        : Math.max(15, Math.ceil((rawMax + 2) / 5) * 5)
    const x = (i: number) => PAD.l + (i / (n - 1)) * (w - PAD.l - PAD.r)
    const y = (v: number) => PAD.t + (1 - v / vTop) * (H - PAD.t - PAD.b)
    return { n, vTop, x, y }
  }, [data, cmp, metric, w])

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (!geom) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * w
    const ratio = (px - PAD.l) / Math.max(1, w - PAD.l - PAD.r)
    setHoverIdx(Math.max(0, Math.min(geom.n - 1, Math.round(ratio * (geom.n - 1)))))
  }

  // Unsicherheits-Band (min..max Polygon)
  const bandPath = useMemo(() => {
    if (!cmp || !geom) return ''
    const top: string[] = []
    const bot: string[] = []
    cmp.bands.forEach((b, i) => {
      if (b.min == null || b.max == null) return
      top.push(`${top.length ? 'L' : 'M'}${geom.x(i).toFixed(1)},${geom.y(b.max).toFixed(1)}`)
      bot.push(`L${geom.x(i).toFixed(1)},${geom.y(b.min).toFixed(1)}`)
    })
    if (top.length < 2) return ''
    return `${top.join(' ')} ${bot.reverse().join(' ')} Z`
  }, [cmp, geom])

  const consensusBadge = useMemo(() => {
    if (!cmp) return null
    const half = Math.max(1, Math.round(cmp.avgSpread48Kn / 2))
    if (cmp.consensus === 'high') {
      return {
        cls: 'bg-emerald-600/15 text-emerald-700 border-emerald-500/40',
        text: de ? `Hohe Einigkeit (±${half} kn)` : `High agreement (±${half} kn)`,
      }
    }
    if (cmp.consensus === 'medium') {
      return {
        cls: 'bg-amber-500/15 text-amber-800 border-amber-500/40',
        text: de ? `Mittlere Streuung (±${half} kn)` : `Moderate spread (±${half} kn)`,
      }
    }
    return {
      cls: 'bg-red-500/15 text-red-700 border-red-500/40',
      text: de ? `Modelle uneinig (±${half} kn)` : `Models disagree (±${half} kn)`,
    }
  }, [cmp, de])

  const unit = metric === 'precip' ? 'mm' : 'kn'
  const inspectIdx = hoverIdx ?? 0
  const inspectBand = cmp?.bands[inspectIdx]
  const inspectTime = data?.times[inspectIdx]

  return (
    <section className={embedded ? "space-y-1" : "rounded-3xl border border-line bg-surface p-4 shadow-xs"} data-testid="model-compare-card">
      {/* Kopfzeile + Konsens-Badge */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {!embedded && (
          <div className="flex items-center gap-2">
            <Layers className="size-4 shrink-0 text-accent" />
            <div>
              <h2 className="font-display text-base font-bold leading-tight text-ink">
                {de ? '6 Wettermodelle im Vergleich' : '6 Weather Models Compared'}
              </h2>
              <p className="text-[11px] text-muted">
                {de ? 'Aktives Briefing-Modell: ' : 'Active briefing model: '}
                <span className="font-semibold text-ink">
                  {activeModel === 'best_match'
                    ? 'Auto (Best Match)'
                    : data?.models.find((m) => m.id === activeModel)?.label ?? activeModel}
                </span>
              </p>
            </div>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          {activeModel !== 'best_match' && (
            <button
              type="button"
              onClick={() => onSelectModel('best_match')}
              className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10px] font-bold text-ink"
            >
              Auto
            </button>
          )}
          {consensusBadge && (
            <span
              className={`inline-block rounded-full border px-2.5 py-1 font-mono-num text-[11px] font-bold ${consensusBadge.cls}`}
              data-testid="model-consensus-badge"
            >
              {consensusBadge.text}
            </span>
          )}
        </div>
      </div>

      {/* Metrik-Auswahl */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-full border border-line bg-surface-2 p-0.5" role="tablist">
          {(
            [
              ['wind', de ? 'Wind (kn)' : 'Wind (kn)'],
              ['gusts', de ? 'Böen (kn)' : 'Gusts (kn)'],
              ['precip', de ? 'Regen (mm)' : 'Rain (mm)'],
            ] as [CompareMetric, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={metric === id}
              data-testid={`model-metric-${id}`}
              onClick={() => setMetric(id)}
              className={
                'min-h-10 rounded-full px-3 text-xs font-bold transition-colors ' +
                (metric === id ? 'bg-accent text-[var(--accent-fg)] shadow-xs' : 'text-muted')
              }
            >
              {label}
            </button>
          ))}
        </div>
        {cmp && (
          <span className="font-mono-num text-[10px] text-muted">
            {cmp.availableCount}/6 {de ? 'Modelle' : 'models'}
          </span>
        )}
      </div>

      {/* Spaghetti-Overlay-Diagramm */}
      <div ref={ref} className="mt-2.5 w-full">
        {data && cmp && geom ? (
          <>
            {/* Scrub-Zeile */}
            {inspectTime && inspectBand && inspectBand.min != null && inspectBand.max != null && (
              <div
                className="mb-1.5 flex flex-wrap items-center justify-between gap-1 rounded-xl bg-surface-2 px-2.5 py-1.5 font-mono-num text-[11px]"
                data-testid="model-scrub-readout"
              >
                <span className="font-bold text-ink">
                  {weekdayShort(inspectTime.slice(0, 10), lang)} {inspectTime.slice(11, 16)}
                </span>
                <span className="text-ink">
                  {metric === 'precip'
                    ? `${fmtNum(inspectBand.min, 1, lang)}–${fmtNum(inspectBand.max, 1, lang)} ${unit}`
                    : `${Math.round(inspectBand.min)}–${Math.round(inspectBand.max)} ${unit}`}{' '}
                  <span className="text-muted">
                    ({de ? 'Schnitt' : 'avg'} {metric === 'precip' ? fmtNum(inspectBand.mean ?? 0, 1, lang) : Math.round(inspectBand.mean ?? 0)} {unit})
                  </span>
                </span>
              </div>
            )}

            <svg
              viewBox={`0 0 ${w} ${H}`}
              width="100%"
              height={H}
              className="block touch-none select-none"
              onPointerDown={onPointer}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' || e.buttons > 0) onPointer(e)
              }}
              onPointerLeave={() => setHoverIdx(null)}
              role="img"
              aria-label={de ? 'Vergleichskurve der 6 Wettermodelle' : 'Comparison chart of 6 weather models'}
            >
              {[0, geom.vTop / 2, geom.vTop].map((v) => (
                <g key={v}>
                  <line x1={PAD.l} x2={w - PAD.r} y1={geom.y(v)} y2={geom.y(v)} stroke="var(--line)" strokeWidth="1" />
                  <text x={PAD.l - 5} y={geom.y(v) + 3.5} textAnchor="end" fontSize="9.5" fill="var(--muted)" className="font-mono-num">
                    {metric === 'precip' ? fmtNum(v, 1, lang) : Math.round(v)}
                  </text>
                </g>
              ))}

              {/* Tagesgrenzen */}
              {data.times.map((tm, i) => {
                const hh = tm.slice(11, 13)
                if (i === 0 || hh === '00' || i === data.times.length - 1) {
                  return (
                    <g key={tm}>
                      {i > 0 && hh === '00' && (
                        <line x1={geom.x(i)} x2={geom.x(i)} y1={PAD.t} y2={H - PAD.b} stroke="var(--line)" strokeDasharray="3 3" />
                      )}
                      {(i === 0 || hh === '00') && (
                        <text
                          x={geom.x(i)}
                          y={H - 5}
                          textAnchor={i === 0 ? 'start' : 'middle'}
                          fontSize="9.5"
                          fill="var(--muted)"
                        >
                          {weekdayShort(tm.slice(0, 10), lang)} {hh}h
                        </text>
                      )}
                    </g>
                  )
                }
                return null
              })}

              {/* Min-Max Unsicherheitsband */}
              {bandPath && <path d={bandPath} fill="var(--accent)" opacity="0.11" />}

              {/* 6 Modell-Linien */}
              {data.models.map((m) => {
                if (!m.available) return null
                const vals = metricValues(m, metric)
                let d = ''
                let open = false
                vals.forEach((v, i) => {
                  if (v == null) {
                    open = false
                    return
                  }
                  d += `${open ? 'L' : 'M'}${geom.x(i).toFixed(1)},${geom.y(v).toFixed(1)} `
                  open = true
                })
                if (!d) return null
                const isAct = activeModel === m.id
                return (
                  <path
                    key={m.id}
                    d={d}
                    fill="none"
                    stroke={m.color}
                    strokeWidth={isAct ? 2.8 : 1.65}
                    strokeOpacity={isAct ? 1 : 0.85}
                    strokeLinejoin="round"
                  />
                )
              })}

              {/* Fadenkreuz */}
              {hoverIdx != null && (
                <g>
                  <line
                    x1={geom.x(hoverIdx)}
                    x2={geom.x(hoverIdx)}
                    y1={PAD.t}
                    y2={H - PAD.b}
                    stroke="var(--ink)"
                    strokeOpacity="0.5"
                    strokeDasharray="2.5 2.5"
                  />
                  {data.models.map((m) => {
                    const v = metricValues(m, metric)[hoverIdx]
                    if (v == null) return null
                    return <circle key={m.id} cx={geom.x(hoverIdx)} cy={geom.y(v)} r="3.2" fill={m.color} stroke="var(--surface)" strokeWidth="1.2" />
                  })}
                </g>
              )}
            </svg>

            {/* Werte der einzelnen Modelle beim getippten Zeitpunkt */}
            {hoverIdx != null && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono-num text-[10px]">
                {data.models.map((m) => {
                  const v = metricValues(m, metric)[hoverIdx]
                  return (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-ink"
                    >
                      <span className="size-2 rounded-full" style={{ backgroundColor: m.color }} />
                      {m.short}: {v == null ? (de ? 'k. A.' : 'n/a') : metric === 'precip' ? fmtNum(v, 1, lang) : Math.round(v)}
                    </span>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          <div className="grid h-[165px] place-items-center rounded-2xl bg-surface-2 px-4 text-center text-xs text-muted">
            {error ? (
              <div>
                {error}
                {onRetry && (
                  <button type="button" onClick={onRetry} className="ml-2 underline">
                    {de ? 'Erneut' : 'Retry'}
                  </button>
                )}
              </div>
            ) : loading ? (
              de ? 'Lade alle 6 Wettermodelle …' : 'Loading all 6 weather models …'
            ) : (
              de ? 'Keine Modelldaten' : 'No model data'
            )}
          </div>
        )}
      </div>

      {/* Direkte Vergleichstabelle (alle 6 Modelle nebeneinander) */}
      {cmp && (
        <div className="mt-3" data-testid="model-compare-table">
          {/* Mobile (< sm): gestapelte Modell-Karten, kein horizontales Scrollen */}
          <div className="space-y-1.5 sm:hidden" data-testid="model-compare-mobile">
            <div className="grid grid-cols-4 gap-1 px-3 text-[11px] font-bold uppercase tracking-wider text-muted">
              <span>{de ? 'Jetzt' : 'Now'}</span>
              <span>24 h</span>
              <span>72 h</span>
              <span className="text-right">{de ? 'Regen' : 'Rain'}</span>
            </div>
            {cmp.rows.map((r) => {
              const isAct = activeModel === r.id
              const devText =
                r.deviationKn == null
                  ? '\u2013'
                  : `${r.deviationKn > 0 ? '+' : r.deviationKn < 0 ? '\u2212' : '\u00b1'}${fmtNum(Math.abs(r.deviationKn), 1, lang)}`
              const v24 = metric === 'gusts' ? r.max24GustKn : r.max24WindKn
              const v72 = metric === 'gusts' ? r.max72GustKn : r.max72WindKn
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => r.available && onSelectModel(r.id)}
                  disabled={!r.available}
                  aria-pressed={isAct}
                  data-testid={`model-card-${r.id}`}
                  className={
                    'block min-h-11 w-full rounded-2xl border px-3 py-2 text-left transition-colors ' +
                    (isAct ? 'border-[var(--accent)] bg-surface-2' : 'border-line bg-surface') +
                    (r.available ? '' : ' opacity-55')
                  }
                >
                  <div className="flex items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                    <span className={'min-w-0 truncate text-sm text-ink ' + (isAct ? 'font-bold' : 'font-semibold')}>{r.short}</span>
                    {isAct && (
                      <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-[var(--accent-fg)]">
                        {de ? 'Aktiv' : 'Active'}
                      </span>
                    )}
                    {r.available && (
                      <span
                        className={
                          'ml-auto shrink-0 rounded-full border px-2 py-0.5 font-mono-num text-[11px] font-semibold ' +
                          (r.isOutlier
                            ? 'border-amber-500/50 bg-amber-500/10 text-amber-600'
                            : 'border-line text-muted')
                        }
                        title={de ? 'Abweichung zum Schnitt (48 h)' : 'Deviation from average (48 h)'}
                      >
                        {de ? 'Abw.' : 'Diff'} {devText}
                      </span>
                    )}
                  </div>
                  {r.available ? (
                    <div className="mt-1.5 grid grid-cols-4 gap-1 font-mono-num text-sm text-ink">
                      <span>{r.nowWindKn ?? '\u2013'}</span>
                      <span>{v24 ?? '\u2013'}</span>
                      <span>{v72 ?? '\u2013'}</span>
                      <span className="text-right text-muted">{r.precip72Mm != null ? fmtNum(r.precip72Mm, 1, lang) : '\u2013'}</span>
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-muted">{de ? 'nicht abgedeckt (k. A.)' : 'no coverage (n/a)'}</div>
                  )}
                </button>
              )
            })}
          </div>

          {/* Tablet/Desktop (sm+): kompakte Vergleichstabelle */}
          <div className="hidden overflow-x-auto sm:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[10px] font-bold uppercase tracking-wider text-muted">
                <th className="py-1.5 pr-2">{de ? 'Modell' : 'Model'}</th>
                <th className="px-1.5 py-1.5 text-right">{de ? 'Jetzt' : 'Now'}</th>
                <th className="px-1.5 py-1.5 text-right">24 h</th>
                <th className="px-1.5 py-1.5 text-right">72 h</th>
                <th className="px-1.5 py-1.5 text-right">{de ? 'Regen' : 'Rain'}</th>
                <th className="py-1.5 pl-1.5 text-right">{de ? 'Abw.' : 'Diff'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60 font-mono-num">
              {cmp.rows.map((r) => {
                const isAct = activeModel === r.id
                const devText =
                  r.deviationKn == null
                    ? '–'
                    : `${r.deviationKn > 0 ? '+' : r.deviationKn < 0 ? '−' : '±'}${fmtNum(Math.abs(r.deviationKn), 1, lang)}`
                return (
                  <tr
                    key={r.id}
                    onClick={() => r.available && onSelectModel(r.id)}
                    className={
                      (r.available ? 'cursor-pointer transition-colors hover:bg-surface-2/80 ' : 'opacity-55 ') +
                      (isAct ? 'bg-surface-2 font-bold' : '')
                    }
                    data-testid={`model-row-${r.id}`}
                  >
                    <td className="py-2 pr-2 font-sans">
                      <div className="flex items-center gap-1.5">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                        <span className="truncate font-semibold text-ink">{r.short}</span>
                        {isAct && (
                          <span className="rounded bg-accent px-1 py-0.5 text-[9px] font-bold text-[var(--accent-fg)]">
                            {de ? 'Aktiv' : 'Active'}
                          </span>
                        )}
                      </div>
                    </td>
                    {r.available ? (
                      <>
                        <td className="px-1.5 py-2 text-right text-ink">{r.nowWindKn ?? '–'}</td>
                        <td className="px-1.5 py-2 text-right text-ink">
                          {metric === 'gusts' ? r.max24GustKn : r.max24WindKn}
                        </td>
                        <td className="px-1.5 py-2 text-right text-ink">
                          {metric === 'gusts' ? r.max72GustKn : r.max72WindKn}
                        </td>
                        <td className="px-1.5 py-2 text-right text-muted">
                          {r.precip72Mm != null ? fmtNum(r.precip72Mm, 1, lang) : '–'}
                        </td>
                        <td
                          className={
                            'py-2 pl-1.5 text-right font-semibold ' +
                            (r.isOutlier
                              ? 'text-amber-600'
                              : 'text-muted')
                          }
                        >
                          {devText}
                        </td>
                      </>
                    ) : (
                      <td colSpan={5} className="px-1.5 py-2 text-right font-sans text-[11px] text-muted">
                        {de ? 'nicht abgedeckt (k. A.)' : 'no coverage (n/a)'}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-muted">
            {de
              ? 'Wind/Böen in kn · Regen = Summe 72 h (mm) · Abw. = mittlere Wind-Differenz zum Schnitt (48 h). Zeile tippen wählt das Modell.'
              : 'Wind/gusts in kn · Rain = 72 h total (mm) · Diff = mean 48 h wind deviation from ensemble average. Tap a row to activate.'}
          </p>
        </div>
      )}
    </section>
  )
}
