import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Thermometer, Waves } from 'lucide-react'
import type { Lang } from '../lib/i18n'
import { HW_LEVEL_MASL } from '../lib/liveData'
import {
  buildPegelReferences,
  compareYoy,
  fetchLevelHistory,
  loadPegelHistory,
  loadWaterTempHistory,
  pegelYDomain,
  previousYearDeltaCm,
  pickComparisonYears,
  seriesStats,
  pegelMaxGapMs,
  splitGaps,
  toYoySeries,
  type PegelHistoryFile,
  type PegelRange,
  type SeriesPoint,
  type WaterTempHistory,
  type YoyPoint,
} from '../lib/lakeHistory'

type Tab = 'pegel' | 'temp'

const W = 340
const H = 190
const PAD = { l: 40, r: 10, t: 10, b: 24 }

function num(v: number, digits: number, lang: Lang): string {
  const s = v.toFixed(digits)
  return lang === 'de' ? s.replace('.', ',') : s
}

function signed(v: number, digits: number, lang: Lang, unit: string): string {
  const sign = v > 0 ? '+' : v < 0 ? '−' : '±'
  return `${sign}${num(Math.abs(v), digits, lang)}${unit ? ' ' + unit : ''}`
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) return [min]
  const raw = (max - min) / count
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
  const start = Math.ceil(min / step) * step
  const out: number[] = []
  for (let v = start; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000)
  return out
}

const MONTHS_DE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [w, setW] = useState(W)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(240, Math.round(el.clientWidth))))
    ro.observe(el)
    setW(Math.max(240, Math.round(el.clientWidth)))
    return () => ro.disconnect()
  }, [])
  return { ref, w }
}

// ---------------------------------------------------------------- Seepegel

const COL_PREV = '#d97706'
const COL_HMAX = '#e11d48'
const COL_HMIN = '#0d9488'

function PegelChart({ lang }: { lang: Lang }) {
  const de = lang === 'de'
  const [range, setRange] = useState<PegelRange>(30)
  const [cache, setCache] = useState<Partial<Record<PegelRange, SeriesPoint[]>>>({})
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [hist, setHist] = useState<PegelHistoryFile | null>(null)
  const [show, setShow] = useState({ prev: true, max: true, min: true })
  const { ref, w } = useWidth<HTMLDivElement>()

  useEffect(() => {
    let alive = true
    loadPegelHistory()
      .then((d) => alive && setHist(d))
      .catch(() => alive && setHist(null))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (cache[range]) return
    const ctrl = new AbortController()
    setLoading(true)
    setError(null)
    fetchLevelHistory(range, ctrl.signal)
      .then((pts) => setCache((c) => ({ ...c, [range]: pts })))
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setError(de ? 'Pegelverlauf konnte nicht geladen werden.' : 'Level history could not be loaded.')
      })
      .finally(() => setLoading(false))
    return () => ctrl.abort()
  }, [range, cache, de])

  const pts = cache[range] ?? []
  const stats = seriesStats(pts)
  const refs = useMemo(() => buildPegelReferences(pts, hist), [pts, hist])
  const hasRefs = refs.length > 0

  const geom = useMemo(() => {
    if (pts.length < 2) return null
    const t0 = pts[0].t
    const t1 = pts[pts.length - 1].t
    const { vmin, vmax } = pegelYDomain(
      pts.map((p) => p.v),
      refs,
      show,
    )
    const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (w - PAD.l - PAD.r)
    const y = (v: number) => PAD.t + (1 - (v - vmin) / (vmax - vmin)) * (H - PAD.t - PAD.b)
    return { t0, t1, vmin, vmax, x, y }
  }, [pts, refs, show, w])

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (!geom) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * w
    let best = 0
    let bd = Infinity
    pts.forEach((p, i) => {
      const d = Math.abs(geom.x(p.t) - px)
      if (d < bd) {
        bd = d
        best = i
      }
    })
    setHover(best)
  }

  const locale = de ? 'de-CH' : 'en-GB'
  const fmtDate = (t: number, withTime: boolean) =>
    new Date(t).toLocaleString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: range > 90 || refs.length ? '2-digit' : undefined,
      ...(withTime && range <= 30 ? { hour: '2-digit', minute: '2-digit' } : {}),
      timeZone: 'Europe/Zurich',
    })

  const hp = hover != null ? pts[hover] : null
  const hr = hover != null ? refs[hover] ?? null : null

  // Linienzug einer Referenzkurve (Luecken werden nicht ueberbrueckt)
  const refPath = (get: (i: number) => number | null) => {
    const seq: SeriesPoint[] = []
    const out: string[] = []
    const flush = () => {
      if (seq.length > 1) out.push(seq.map((p, i) => (i ? 'L' : 'M') + geom!.x(p.t).toFixed(1) + ',' + geom!.y(p.v).toFixed(1)).join(' '))
      seq.length = 0
    }
    refs.forEach((r, i) => {
      const v = get(i)
      if (v == null) flush()
      else seq.push({ t: r.t, v })
    })
    flush()
    return out.join(' ')
  }

  const bandPath = useMemo(() => {
    if (!geom || !show.max || !show.min) return ''
    const parts: string[] = []
    let seg: typeof refs = []
    const flush = () => {
      if (seg.length > 1) {
        const top = seg.map((r, i) => (i ? 'L' : 'M') + geom.x(r.t).toFixed(1) + ',' + geom.y(r.env!.max).toFixed(1)).join(' ')
        const bottom = [...seg].reverse().map((r) => 'L' + geom.x(r.t).toFixed(1) + ',' + geom.y(r.env!.min).toFixed(1)).join(' ')
        parts.push(top + ' ' + bottom + ' Z')
      }
      seg = []
    }
    for (const r of refs) {
      if (r.env) seg.push(r)
      else flush()
    }
    flush()
    return parts.join(' ')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geom, refs, show.max, show.min])

  const chips: { key: 'prev' | 'max' | 'min'; label: string; color: string; dash: string }[] = [
    { key: 'prev', label: de ? 'Vorjahr' : 'Previous year', color: COL_PREV, dash: '5 3' },
    { key: 'max', label: de ? 'Hist. Max' : 'Hist. max', color: COL_HMAX, dash: '2 2.5' },
    { key: 'min', label: de ? 'Hist. Min' : 'Hist. min', color: COL_HMIN, dash: '2 2.5' },
  ]

  const histSpan = hist ? hist.histFrom + '–' + hist.histTo : ''

  return (
    <div className="space-y-2.5" data-testid="pegel-chart">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-full border border-line bg-surface-2 p-0.5" role="tablist" aria-label={de ? 'Zeitraum' : 'Period'}>
          {([30, 90, 360] as PegelRange[]).map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={range === r}
              data-testid={'pegel-range-' + r}
              onClick={() => {
                setRange(r)
                setHover(null)
              }}
              className={
                'min-h-10 whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors ' +
                (range === r ? 'bg-accent text-[var(--accent-fg)] shadow-xs' : 'text-muted')
              }
            >
              {r} {de ? 'T' : 'd'}
            </button>
          ))}
        </div>
        {stats && (
          <div className="text-right leading-tight">
            <div className="font-mono-num text-base font-bold text-ink">{num(stats.current.v, 2, lang)} m ü. M.</div>
          </div>
        )}
      </div>

      {hasRefs && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={de ? 'Vergleichslinien' : 'Comparison lines'} data-testid="pegel-ref-toggles">
          <span className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--accent)] bg-surface px-2.5 text-[11px] font-bold text-ink">
            <span className="inline-block h-[3px] w-3.5 rounded bg-[var(--accent)]" /> {de ? 'Aktuell' : 'Current'}
          </span>
          {chips.map((c) => {
            const on = show[c.key]
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={on}
                data-testid={'pegel-toggle-' + c.key}
                onClick={() => setShow((s) => ({ ...s, [c.key]: !s[c.key] }))}
                className={
                  'inline-flex min-h-10 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-colors ' +
                  (on ? 'border-line bg-surface-2 text-ink' : 'border-line bg-surface text-muted opacity-60')
                }
              >
                <svg width="14" height="4" aria-hidden="true">
                  <line x1="0" x2="14" y1="2" y2="2" stroke={c.color} strokeWidth="2" strokeDasharray={c.dash} />
                </svg>
                {c.label}
              </button>
            )
          })}
        </div>
      )}

      <div ref={ref} className="relative w-full">
        {geom ? (
          <svg
            viewBox={'0 0 ' + w + ' ' + H}
            width="100%"
            height={H}
            className="block touch-none select-none"
            onPointerDown={onPointer}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' || e.buttons > 0) onPointer(e)
            }}
            role="img"
            aria-label={de ? 'Seepegel-Verlauf' : 'Lake level history'}
          >
            <defs>
              <linearGradient id="pegelFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {niceTicks(geom.vmin, geom.vmax).map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={w - PAD.r} y1={geom.y(v)} y2={geom.y(v)} stroke="var(--line)" strokeWidth="1" />
                <text x={PAD.l - 5} y={geom.y(v) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted)" className="font-mono-num">
                  {num(v, geom.vmax - geom.vmin > 3 ? 1 : 2, lang)}
                </text>
              </g>
            ))}
            {bandPath && <path d={bandPath} fill={COL_HMAX} fillOpacity="0.06" stroke="none" data-testid="pegel-band" />}
            {splitGaps(pts, pegelMaxGapMs(range)).map((seg, si) => {
              const line = seg.map((p, i) => (i ? 'L' : 'M') + geom.x(p.t).toFixed(1) + ',' + geom.y(p.v).toFixed(1)).join(' ')
              const base = H - PAD.b
              const area = line + ' L' + geom.x(seg[seg.length - 1].t).toFixed(1) + ',' + base + ' L' + geom.x(seg[0].t).toFixed(1) + ',' + base + ' Z'
              return (
                <g key={si}>
                  <path d={area} fill="url(#pegelFill)" />
                  <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />
                </g>
              )
            })}
            {show.max && hasRefs && (
              <path d={refPath((i) => refs[i].env?.max ?? null)} fill="none" stroke={COL_HMAX} strokeWidth="1.3" strokeDasharray="2 2.5" strokeLinejoin="round" data-testid="pegel-line-max" />
            )}
            {show.min && hasRefs && (
              <path d={refPath((i) => refs[i].env?.min ?? null)} fill="none" stroke={COL_HMIN} strokeWidth="1.3" strokeDasharray="2 2.5" strokeLinejoin="round" data-testid="pegel-line-min" />
            )}
            {show.prev && hasRefs && (
              <path d={refPath((i) => refs[i].prev?.v ?? null)} fill="none" stroke={COL_PREV} strokeWidth="1.7" strokeDasharray="5 3" strokeLinejoin="round" data-testid="pegel-line-prev" />
            )}
            {HW_LEVEL_MASL <= geom.vmax && HW_LEVEL_MASL >= geom.vmin && (
              <g>
                <line x1={PAD.l} x2={w - PAD.r} y1={geom.y(HW_LEVEL_MASL)} y2={geom.y(HW_LEVEL_MASL)} stroke="#dc2626" strokeDasharray="4 3" />
                <rect
                  x={PAD.l + 3}
                  y={PAD.t}
                  width={52}
                  height={12}
                  rx="4"
                  fill="var(--surface)"
                  fillOpacity="1"
                  stroke="#dc2626"
                  strokeOpacity="0.35"
                />
                <text x={PAD.l + 7} y={PAD.t + 9} textAnchor="start" fontSize="9" fontWeight="600" fill="#dc2626" data-testid="pegel-hw-label">
                  HW {num(HW_LEVEL_MASL, 2, lang)}
                </text>
              </g>
            )}
            {/* letzter Wert */}
            <circle cx={geom.x(pts[pts.length - 1].t)} cy={geom.y(pts[pts.length - 1].v)} r="4" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const t = geom.t0 + f * (geom.t1 - geom.t0)
              return (
                <text
                  key={f}
                  x={geom.x(t)}
                  y={H - 7}
                  textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
                  fontSize="10"
                  fill="var(--muted)"
                >
                  {new Date(t).toLocaleDateString(locale, {
                    day: '2-digit',
                    month: '2-digit',
                    ...(range > 90 ? { year: '2-digit' } : {}),
                    timeZone: 'Europe/Zurich',
                  })}
                </text>
              )
            })}
            {hp && (
              <g>
                <line x1={geom.x(hp.t)} x2={geom.x(hp.t)} y1={PAD.t} y2={H - PAD.b} stroke="var(--ink)" strokeOpacity="0.5" strokeDasharray="3 3" />
                {hr?.env && show.max && <circle cx={geom.x(hp.t)} cy={geom.y(hr.env.max)} r="3" fill="var(--surface)" stroke={COL_HMAX} strokeWidth="1.8" />}
                {hr?.env && show.min && <circle cx={geom.x(hp.t)} cy={geom.y(hr.env.min)} r="3" fill="var(--surface)" stroke={COL_HMIN} strokeWidth="1.8" />}
                {hr?.prev && show.prev && <circle cx={geom.x(hp.t)} cy={geom.y(hr.prev.v)} r="3.5" fill="var(--surface)" stroke={COL_PREV} strokeWidth="2" />}
                <circle cx={geom.x(hp.t)} cy={geom.y(hp.v)} r="4.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.5" />
              </g>
            )}
          </svg>
        ) : (
          <div className="grid h-[190px] place-items-center rounded-xl bg-surface-2 text-xs text-muted">
            {error ? (
              <div className="px-4 text-center">
                {error}
                <button type="button" onClick={() => setCache((c) => ({ ...c }))} className="ml-2 underline">
                  {de ? 'Erneut' : 'Retry'}
                </button>
              </div>
            ) : loading ? (
              de ? 'Lade Pegelverlauf …' : 'Loading level history …'
            ) : (
              de ? 'Keine Daten' : 'No data'
            )}
          </div>
        )}
      </div>

      {hp && (
        <div className="rounded-xl border border-line bg-surface-2 px-2.5 py-2" data-testid="pegel-inspect">
          <div className="mb-1 text-[11px] font-bold text-ink">{fmtDate(hp.t, true)}</div>
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1 font-mono-num text-[11px]" data-testid="pegel-inspect-grid">
            <span className="inline-block h-[3px] w-3.5 rounded bg-[var(--accent)]" />
            <span className="font-sans font-semibold text-ink">{de ? 'Aktuell' : 'Current'}</span>
            <span className="text-right font-bold text-ink">{num(hp.v, 2, lang)} m</span>
            {hasRefs && (
              <>
                <svg width="14" height="4" aria-hidden="true"><line x1="0" x2="14" y1="2" y2="2" stroke={COL_PREV} strokeWidth="2" strokeDasharray="5 3" /></svg>
                <span className="font-sans font-semibold" style={{ color: COL_PREV }}>
                  {de ? 'Vorjahr' : 'Prev. year'}{hr?.prev ? ' ' + hr.prev.year : ''}
                </span>
                <span className="whitespace-nowrap text-right text-ink">
                  {hr?.prev ? num(hr.prev.v, 2, lang) + ' m' : '–'}
                  {hr?.prev && <span className="ml-1 text-muted">({signed(previousYearDeltaCm(hp.v, hr.prev.v), 0, lang, 'cm')})</span>}
                </span>
                <svg width="14" height="4" aria-hidden="true"><line x1="0" x2="14" y1="2" y2="2" stroke={COL_HMAX} strokeWidth="2" strokeDasharray="2 2.5" /></svg>
                <span className="font-sans font-semibold" style={{ color: COL_HMAX }}>{de ? 'Hist. Max' : 'Hist. max'}</span>
                <span className="whitespace-nowrap text-right text-ink">{hr?.env ? num(hr.env.max, 2, lang) + ' m (' + hr.env.maxYear + ')' : '–'}</span>
                <svg width="14" height="4" aria-hidden="true"><line x1="0" x2="14" y1="2" y2="2" stroke={COL_HMIN} strokeWidth="2" strokeDasharray="2 2.5" /></svg>
                <span className="font-sans font-semibold" style={{ color: COL_HMIN }}>{de ? 'Hist. Min' : 'Hist. min'}</span>
                <span className="whitespace-nowrap text-right text-ink">{hr?.env ? num(hr.env.min, 2, lang) + ' m (' + hr.env.minYear + ')' : '–'}</span>
              </>
            )}
          </div>
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface-2 px-2 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Min</div>
            <div className="font-mono-num text-sm font-bold text-ink">{num(stats.min.v, 2, lang)}</div>
          </div>
          <div className="rounded-xl bg-surface-2 px-2 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Max</div>
            <div className="font-mono-num text-sm font-bold text-ink">{num(stats.max.v, 2, lang)}</div>
          </div>
          <div className="rounded-xl bg-surface-2 px-2 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">{de ? 'Δ ' + range + ' T' : 'Δ ' + range + ' d'}</div>
            <div className="font-mono-num text-sm font-bold text-ink">{signed(stats.delta * 100, 0, lang, 'cm')}</div>
          </div>
        </div>
      )}
      <p className="text-[10px] leading-snug text-muted">
        {de
          ? 'Quelle: BAFU Hydrodaten, Station 2022 Locarno (aktueller Verlauf via existenz.ch Langzeitarchiv, ' +
            (range <= 30 ? 'Stundenmittel' : 'Tagesmittel') +
            ')' +
            (hist ? ' · Vorjahr und historische Höchst-/Tiefstkurve: BAFU-Tagesmittel ' + histSpan : '') +
            '. Tippen zeigt Einzelwerte.'
          : 'Source: FOEN hydrology, station 2022 Locarno (current history via existenz.ch long-term archive, ' +
            (range <= 30 ? 'hourly means' : 'daily means') +
            ')' +
            (hist ? ' · previous year and historical max/min curves: FOEN daily means ' + histSpan : '') +
            '. Tap to inspect.'}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------- Wassertemperatur

function TempChart({ lang }: { lang: Lang }) {
  const de = lang === 'de'
  const [hist, setHist] = useState<WaterTempHistory | null>(null)
  const [error, setError] = useState(false)
  const [hoverX, setHoverX] = useState<number | null>(null)
  const { ref, w } = useWidth<HTMLDivElement>()

  useEffect(() => {
    let alive = true
    loadWaterTempHistory()
      .then((r) => alive && setHist(r.data))
      .catch(() => alive && setError(true))
    return () => {
      alive = false
    }
  }, [])

  const model = useMemo(() => {
    if (!hist) return null
    const years = pickComparisonYears(hist.years)
    if (!years) return null
    // Nur Werte bis heute (Modell liefert einige Tage Vorhersage)
    const now = new Date()
    const curYear = now.getFullYear()
    const todayX =
      years.current === curYear
        ? toYoySeries(curYear, [{ m: now.getMonth() + 1, d: now.getDate(), v: 0 }])[0].x
        : 999
    const cur = toYoySeries(years.current, hist.years[String(years.current)]).filter((p) => p.x <= todayX)
    const prev = toYoySeries(years.previous, hist.years[String(years.previous)])
    return { ...years, cur, prev, cmp: compareYoy(cur, prev) }
  }, [hist])

  const geom = useMemo(() => {
    if (!model || (!model.cur.length && !model.prev.length)) return null
    const all = [...model.cur, ...model.prev].map((p) => p.v)
    let vmin = Math.floor(Math.min(...all) - 0.5)
    let vmax = Math.ceil(Math.max(...all) + 0.5)
    if (vmax - vmin < 4) vmax = vmin + 4
    const x = (d: number) => PAD.l + ((d - 1) / 365) * (w - PAD.l - PAD.r)
    const y = (v: number) => PAD.t + (1 - (v - vmin) / (vmax - vmin)) * (H - PAD.t - PAD.b)
    return { vmin, vmax, x, y }
  }, [model, w])

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (!geom) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * w
    const d = Math.round(1 + ((px - PAD.l) / (w - PAD.l - PAD.r)) * 365)
    setHoverX(Math.max(1, Math.min(366, d)))
  }

  const path = (s: YoyPoint[]) =>
    splitGaps(
      s.map((p) => ({ t: p.x, v: p.v })),
      4,
    )
      .map((seg) => seg.map((p, i) => `${i ? 'L' : 'M'}${geom!.x(p.t).toFixed(1)},${geom!.y(p.v).toFixed(1)}`).join(' '))
      .join(' ')

  const monthStarts = [1, 32, 61, 92, 122, 153, 183, 214, 245, 275, 306, 336]
  const months = de ? MONTHS_DE : MONTHS_EN
  const cmp = model?.cmp ?? null
  const dateLabel = (p: { m: number; d: number }) => `${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')}.`

  const hoverCur = hoverX != null && model ? nearestByX(model.cur, hoverX) : null
  const hoverPrev = hoverX != null && model ? nearestByX(model.prev, hoverX) : null
  const hoverRef = hoverCur ?? hoverPrev

  return (
    <div className="space-y-2.5" data-testid="temp-chart">
      {model && cmp && (
        <div className="flex items-end justify-between gap-2">
          <div className="leading-tight">
            <div className="font-mono-num text-xl font-bold text-ink">
              {num(cmp.current.v, 1, lang)} °C
              <span className="ml-1.5 text-[11px] font-semibold text-muted">{dateLabel(cmp.current)}</span>
            </div>
            <div className="text-[11px] font-semibold text-muted">
              {cmp.delta != null
                ? `${signed(cmp.delta, 1, lang, '°C')} ${de ? 'vs. Vorjahr' : 'vs. previous year'}`
                : de
                  ? 'Kein Vorjahreswert'
                  : 'No previous-year value'}
            </div>
          </div>
          <div className="flex gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-ink">
              <span className="inline-block h-[3px] w-4 rounded bg-[var(--temp-cur)]" /> {model.current}
            </span>
            <span className="inline-flex items-center gap-1 text-muted">
              <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[var(--temp-prev)]" /> {model.previous}
            </span>
          </div>
        </div>
      )}

      <div ref={ref} className="relative w-full">
        {geom && model ? (
          <svg
            viewBox={`0 0 ${w} ${H}`}
            width="100%"
            height={H}
            className="block touch-none select-none"
            onPointerDown={onPointer}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' || e.buttons > 0) onPointer(e)
            }}
            onPointerLeave={() => setHoverX(null)}
            role="img"
            aria-label={de ? 'Wassertemperatur im Jahresvergleich' : 'Water temperature year over year'}
          >
            {niceTicks(geom.vmin, geom.vmax).map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={w - PAD.r} y1={geom.y(v)} y2={geom.y(v)} stroke="var(--line)" strokeWidth="1" />
                <text x={PAD.l - 5} y={geom.y(v) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted)" className="font-mono-num">
                  {num(v, 0, lang)}°
                </text>
              </g>
            ))}
            {monthStarts.map((d, i) =>
              i % 2 === 0 || w > 330 ? (
                <text key={d} x={geom.x(d) + 2} y={H - 7} fontSize="9.5" fill="var(--muted)">
                  {months[i]}
                </text>
              ) : null,
            )}
            {model.prev.length > 0 && (
              <path d={path(model.prev)} fill="none" stroke="var(--temp-prev)" strokeWidth="1.8" strokeDasharray="5 3" strokeLinejoin="round" />
            )}
            {model.cur.length > 0 && (
              <path d={path(model.cur)} fill="none" stroke="var(--temp-cur)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
            )}
            {cmp && (
              <circle cx={geom.x(cmp.current.x)} cy={geom.y(cmp.current.v)} r="4.5" fill="var(--temp-cur)" stroke="var(--surface)" strokeWidth="2" />
            )}
            {hoverX != null && hoverRef && (
              <g>
                <line x1={geom.x(hoverRef.x)} x2={geom.x(hoverRef.x)} y1={PAD.t} y2={H - PAD.b} stroke="var(--ink)" strokeOpacity="0.5" strokeDasharray="3 3" />
                {hoverPrev && <circle cx={geom.x(hoverPrev.x)} cy={geom.y(hoverPrev.v)} r="3.5" fill="var(--surface)" stroke="var(--temp-prev)" strokeWidth="2" />}
                {hoverCur && <circle cx={geom.x(hoverCur.x)} cy={geom.y(hoverCur.v)} r="4" fill="var(--surface)" stroke="var(--temp-cur)" strokeWidth="2.5" />}
              </g>
            )}
          </svg>
        ) : (
          <div className="grid h-[190px] place-items-center rounded-xl bg-surface-2 px-4 text-center text-xs text-muted">
            {error
              ? de
                ? 'Temperaturverlauf derzeit nicht verfügbar.'
                : 'Temperature history currently unavailable.'
              : hist
                ? de
                  ? 'Keine Daten'
                  : 'No data'
                : de
                  ? 'Lade Temperaturverlauf …'
                  : 'Loading temperature history …'}
          </div>
        )}
        {hoverX != null && hoverRef && model && (
          <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line bg-surface/95 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-ink shadow-md" data-testid="temp-inspect">
            {dateLabel(hoverRef)}{' '}
            {hoverCur ? `${model.current}: ${num(hoverCur.v, 1, lang)} °C` : `${model.current}: –`} ·{' '}
            {hoverPrev ? `${model.previous}: ${num(hoverPrev.v, 1, lang)} °C` : `${model.previous}: –`}
          </div>
        )}
      </div>

      {cmp && model && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface-2 px-2 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">{de ? `Min ${model.current}` : `Min ${model.current}`}</div>
            <div className="font-mono-num text-sm font-bold text-ink">{num(cmp.curMin.v, 1, lang)}°</div>
          </div>
          <div className="rounded-xl bg-surface-2 px-2 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Max {model.current}</div>
            <div className="font-mono-num text-sm font-bold text-ink">{num(cmp.curMax.v, 1, lang)}°</div>
          </div>
          <div className="rounded-xl bg-surface-2 px-2 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">{model.previous}</div>
            <div className="font-mono-num text-sm font-bold text-ink">
              {(() => {
                if (!model.prev.length) return '–'
                const mn = Math.min(...model.prev.map((p) => p.v))
                const mx = Math.max(...model.prev.map((p) => p.v))
                return `${num(mn, 1, lang)}–${num(mx, 1, lang)}°`
              })()}
            </div>
          </div>
        </div>
      )}
      <p className="text-[10px] leading-snug text-muted">
        {de
          ? `Quelle: Eawag Alplakes, Modell Simstrat (1D), 1 m Tiefe, Tagesmittel${hist?.generatedAt ? ' · Stand ' + new Date(hist.generatedAt).toLocaleDateString('de-CH', { timeZone: 'Europe/Zurich' }) : ''}. Tippen zeigt beide Jahre.`
          : `Source: Eawag Alplakes, Simstrat model (1D), 1 m depth, daily means${hist?.generatedAt ? ' · as of ' + new Date(hist.generatedAt).toLocaleDateString('en-GB') : ''}. Tap to compare both years.`}
      </p>
    </div>
  )
}

function nearestByX(series: YoyPoint[], x: number): YoyPoint | null {
  let best: YoyPoint | null = null
  for (const p of series) {
    if (!best || Math.abs(p.x - x) < Math.abs(best.x - x)) best = p
  }
  return best && Math.abs(best.x - x) <= 2 ? best : null
}

export function LakeHistoryCard({
  lang,
  initialTab = 'pegel',
  singleTab = false,
  embedded = false,
}: {
  lang: Lang
  initialTab?: Tab
  singleTab?: boolean
  embedded?: boolean
}) {
  const de = lang === 'de'
  const [tab, setTab] = useState<Tab>(initialTab)
  const activeTab = singleTab ? initialTab : tab
  return (
    <section className={embedded ? '' : 'rounded-3xl bg-surface p-4 shadow-xs'} data-testid="lake-history">
      {!singleTab && (
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pegel'}
          data-testid="lake-tab-pegel"
          onClick={() => setTab('pegel')}
          className={
            'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold ' +
            (tab === 'pegel' ? 'bg-surface text-ink shadow-xs' : 'text-muted')
          }
        >
          <Waves className="size-3.5 text-accent" /> {de ? 'Seepegel' : 'Lake level'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'temp'}
          data-testid="lake-tab-temp"
          onClick={() => setTab('temp')}
          className={
            'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold ' +
            (tab === 'temp' ? 'bg-surface text-ink shadow-xs' : 'text-muted')
          }
        >
          <Thermometer className="size-3.5 text-teal" /> {de ? 'Wassertemperatur' : 'Water temperature'}
        </button>
      </div>
      )}
      {activeTab === 'pegel' ? <PegelChart lang={lang} /> : <TempChart lang={lang} />}
    </section>
  )
}
