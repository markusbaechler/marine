import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Lang } from '../lib/i18n'
import { cardinal, weatherEmoji, type SeaWeatherHour } from '../lib/liveData'
import type { DaySummary } from '../lib/seaBriefing'

interface SeaMeteogramProps {
  hourly: SeaWeatherHour[]
  days: DaySummary[]
  lang: Lang
  embedded?: boolean
}

type FilterMode = 'all' | 0 | 1 | 2

const PAD = { l: 34, r: 10, t: 22, b: 18 }
const H_WIND = 122
const H_WAVE = 78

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

export function SeaMeteogram({ hourly, days, lang, embedded = false }: SeaMeteogramProps) {
  const de = lang === 'de'
  const [filter, setFilter] = useState<FilterMode>('all')
  const [activeIdx, setActiveIdx] = useState<number>(0)
  const { ref, w } = useContainerWidth<HTMLDivElement>()

  const slice = useMemo(() => {
    if (filter === 'all') return hourly
    const d = days[filter]
    if (!d) return hourly
    return hourly.slice(d.startIdx, d.endIdx + 1)
  }, [hourly, days, filter])

  useEffect(() => {
    setActiveIdx(0)
  }, [filter, hourly.length])

  const safeIdx = Math.min(activeIdx, Math.max(0, slice.length - 1))
  const cur = slice[safeIdx] ?? slice[0]

  const geom = useMemo(() => {
    if (slice.length < 2) return null
    const n = slice.length
    const x = (i: number) => PAD.l + (i / (n - 1)) * (w - PAD.l - PAD.r)

    // Wind + Boeen Skala
    const maxW = Math.max(18, ...slice.map((h) => Math.max(h.windKn, h.gustKn)))
    const wTop = Math.ceil(maxW / 5) * 5
    const yW = (kn: number) => PAD.t + (1 - kn / wTop) * (H_WIND - PAD.t - 6)

    // Welle + Regen Skala
    const waves = slice.map((h) => h.waveHeightM).filter((v): v is number => v != null)
    const hasWave = waves.length > 0
    const waveTop = hasWave ? Math.max(1.5, Math.ceil((Math.max(...waves) + 0.2) * 2) / 2) : 2
    const yWave = (m: number) => 12 + (1 - m / waveTop) * (H_WAVE - 12 - PAD.b)

    const maxRain = Math.max(2, ...slice.map((h) => h.precipMm))
    const hRain = (mm: number) => (mm / maxRain) * (H_WAVE - 14 - PAD.b)

    return { n, x, wTop, yW, hasWave, waveTop, yWave, maxRain, hRain }
  }, [slice, w])

  if (!slice.length || !geom || !cur) return null

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * w
    const ratio = (px - PAD.l) / Math.max(1, w - PAD.l - PAD.r)
    const idx = Math.round(ratio * (geom.n - 1))
    setActiveIdx(Math.max(0, Math.min(geom.n - 1, idx)))
  }

  const windLine = slice.map((h, i) => `${i ? 'L' : 'M'}${geom.x(i).toFixed(1)},${geom.yW(h.windKn).toFixed(1)}`).join(' ')
  const windBase = H_WIND - 6
  const windArea = `${windLine} L${geom.x(geom.n - 1).toFixed(1)},${windBase} L${geom.x(0).toFixed(1)},${windBase} Z`
  const gustLine = slice.map((h, i) => `${i ? 'L' : 'M'}${geom.x(i).toFixed(1)},${geom.yW(h.gustKn).toFixed(1)}`).join(' ')

  // Wellen-Linie (nur Punkte mit Messwert)
  let wavePath = ''
  let waveOpen = false
  slice.forEach((h, i) => {
    if (h.waveHeightM == null) {
      waveOpen = false
      return
    }
    wavePath += `${waveOpen ? 'L' : 'M'}${geom.x(i).toFixed(1)},${geom.yWave(h.waveHeightM).toFixed(1)} `
    waveOpen = true
  })

  const arrowStep = filter === 'all' ? 6 : 3
  const dayLabel = (idx: number, dk: string) =>
    idx === 0 ? (de ? 'Heute' : 'Today') : idx === 1 ? (de ? 'Morgen' : 'Tomorrow') : weekdayShort(dk, lang)

  const windTicks = [0, Math.round(geom.wTop / 2), geom.wTop]
  const barW = Math.max(2.5, (w - PAD.l - PAD.r) / geom.n - 1)

  // Tagesgrenzen fuer vertikale Linien & X-Achse
  const xTicks: { i: number; label: string; isDay: boolean }[] = []
  slice.forEach((h, i) => {
    const hh = h.time.slice(11, 13)
    if (filter === 'all') {
      if (i === 0 || hh === '00') {
        xTicks.push({ i, label: `${weekdayShort(h.time.slice(0, 10), lang)} ${hh}h`, isDay: hh === '00' && i > 0 })
      } else if (hh === '12' && i >= 9 && i <= slice.length - 6) {
        xTicks.push({ i, label: '12h', isDay: false })
      }
    } else if (i === 0 || Number(hh) % 6 === 0 || i === slice.length - 1) {
      xTicks.push({ i, label: `${hh}:00`, isDay: false })
    }
  })

  return (
    <section className={embedded ? "" : "rounded-3xl border border-line bg-surface p-4 shadow-xs"} data-testid="sea-meteogram">
      {/* Kopfzeile + Zeitraum-Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold text-ink">
          {de ? '72-h-Meteogramm' : '72 h Meteogram'}
        </h2>
        <div
          className="inline-flex rounded-full border border-line bg-surface-2 p-0.5"
          role="tablist"
          aria-label={de ? 'Zeitraum' : 'Time range'}
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            data-testid="meteo-tab-all"
            onClick={() => setFilter('all')}
            className={
              'min-h-10 rounded-full px-3 text-xs font-bold transition-colors ' +
              (filter === 'all' ? 'bg-accent text-[var(--accent-fg)] shadow-xs' : 'text-muted')
            }
          >
            72 h
          </button>
          {days.map((d) => (
            <button
              key={d.dateKey}
              type="button"
              role="tab"
              aria-selected={filter === d.dayIndex}
              data-testid={`meteo-tab-${d.dayIndex}`}
              onClick={() => setFilter(d.dayIndex as 0 | 1 | 2)}
              className={
                'min-h-10 rounded-full px-3 text-xs font-bold transition-colors ' +
                (filter === d.dayIndex ? 'bg-accent text-[var(--accent-fg)] shadow-xs' : 'text-muted')
              }
            >
              {dayLabel(d.dayIndex, d.dateKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Aktive Stunden-Anzeige (Scrub Readout) */}
      <div
        className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-surface-2 px-3 py-2 font-mono-num text-xs"
        data-testid="meteo-readout"
      >
        <div className="flex items-center gap-1.5 font-bold text-ink">
          <span>{weatherEmoji(cur.weatherCode)}</span>
          <span>
            {weekdayShort(cur.time.slice(0, 10), lang)} {cur.time.slice(11, 16)}
          </span>
          <span className="text-muted">·</span>
          <span>{cur.tempC}°C</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
          <span className="font-bold text-ink">
            {de ? 'Wind' : 'Wind'} {cur.windKn} kn {cardinal(cur.windDir)}
          </span>
          <span className="text-amber-600">
            {de ? 'Böen' : 'Gusts'} {cur.gustKn}
          </span>
          {cur.waveHeightM != null && (
            <span className="text-teal">
              {de ? 'Welle' : 'Wave'} {fmtNum(cur.waveHeightM, 1, lang)} m
            </span>
          )}
          <span className="text-muted">{fmtNum(cur.precipMm, 1, lang)} mm</span>
          {cur.pressureHpa != null && <span className="text-muted">{Math.round(cur.pressureHpa)} hPa</span>}
        </div>
      </div>

      {/* Legende */}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-[3px] w-3 rounded bg-[#0ea5e9]" /> {de ? 'Wind (kn)' : 'Wind (kn)'}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-0 w-3 border-t-2 border-dashed border-[#f59e0b]" /> {de ? 'Böen (kn)' : 'Gusts (kn)'}
        </span>
        {geom.hasWave && (
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-[3px] w-3 rounded bg-teal" /> {de ? 'Welle (m)' : 'Wave (m)'}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-2 rounded-xs bg-[#3b82f6]/75" /> {de ? 'Regen (mm)' : 'Rain (mm)'}
        </span>
      </div>

      {/* Synchronisierte SVG-Diagramme */}
      <div ref={ref} className="mt-1 w-full">
        {/* Band 1: Wind & Boeen + Windrichtungs-Pfeile */}
        <svg
          viewBox={`0 0 ${w} ${H_WIND}`}
          width="100%"
          height={H_WIND}
          className="block touch-none select-none"
          onPointerDown={onPointer}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons > 0) onPointer(e)
          }}
          role="img"
          aria-label={de ? 'Wind und Böen Verlauf' : 'Wind and gusts forecast'}
        >
          <defs>
            <linearGradient id="meteoWindFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.03" />
            </linearGradient>
          </defs>

          {windTicks.map((kn) => (
            <g key={kn}>
              <line x1={PAD.l} x2={w - PAD.r} y1={geom.yW(kn)} y2={geom.yW(kn)} stroke="var(--line)" strokeWidth="1" />
              <text x={PAD.l - 5} y={geom.yW(kn) + 3.5} textAnchor="end" fontSize="9.5" fill="var(--muted)" className="font-mono-num">
                {kn}
              </text>
            </g>
          ))}

          {xTicks
            .filter((tk) => tk.isDay)
            .map((tk) => (
              <line
                key={tk.i}
                x1={geom.x(tk.i)}
                x2={geom.x(tk.i)}
                y1={PAD.t}
                y2={H_WIND - 4}
                stroke="var(--line)"
                strokeDasharray="3 3"
              />
            ))}

          {/* Windrichtungs-Pfeile (zeigen wohin der Wind weht: windDir + 180) */}
          {slice.map((h, i) => {
            if (i % arrowStep !== 0) return null
            const cx = geom.x(i)
            return (
              <g key={h.time} transform={`translate(${cx.toFixed(1)}, 10) rotate(${(h.windDir + 180) % 360})`}>
                <path d="M0,-5 L3.2,4 L0,2 L-3.2,4 Z" fill="var(--muted)" opacity="0.85" />
              </g>
            )
          })}

          <path d={windArea} fill="url(#meteoWindFill)" />
          <path d={gustLine} fill="none" stroke="#f59e0b" strokeWidth="1.6" strokeDasharray="4 3" strokeLinejoin="round" />
          <path d={windLine} fill="none" stroke="#0ea5e9" strokeWidth="2.2" strokeLinejoin="round" />

          {/* Scrub-Fadenkreuz */}
          <line
            x1={geom.x(safeIdx)}
            x2={geom.x(safeIdx)}
            y1={PAD.t - 2}
            y2={H_WIND}
            stroke="var(--ink)"
            strokeOpacity="0.45"
            strokeDasharray="2.5 2.5"
          />
          <circle cx={geom.x(safeIdx)} cy={geom.yW(cur.gustKn)} r="3" fill="var(--surface)" stroke="#f59e0b" strokeWidth="2" />
          <circle cx={geom.x(safeIdx)} cy={geom.yW(cur.windKn)} r="4" fill="#0ea5e9" stroke="var(--surface)" strokeWidth="2" />
        </svg>

        {/* Band 2: Welle (m) & Regen (mm/h) */}
        <svg
          viewBox={`0 0 ${w} ${H_WAVE}`}
          width="100%"
          height={H_WAVE}
          className="block touch-none select-none"
          onPointerDown={onPointer}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons > 0) onPointer(e)
          }}
          role="img"
          aria-label={de ? 'Welle und Niederschlag Verlauf' : 'Wave and precipitation forecast'}
        >
          {[0, geom.waveTop / 2, geom.waveTop].map((m) => (
            <g key={m}>
              <line x1={PAD.l} x2={w - PAD.r} y1={geom.yWave(m)} y2={geom.yWave(m)} stroke="var(--line)" strokeWidth="1" />
              {geom.hasWave && (
                <text x={PAD.l - 5} y={geom.yWave(m) + 3} textAnchor="end" fontSize="9.5" fill="var(--muted)" className="font-mono-num">
                  {fmtNum(m, 1, lang)}
                </text>
              )}
            </g>
          ))}

          {/* Regenbalken */}
          {slice.map((h, i) => {
            if (h.precipMm <= 0.01) return null
            const bh = Math.max(2, geom.hRain(h.precipMm))
            return (
              <rect
                key={h.time}
                x={geom.x(i) - barW / 2}
                y={H_WAVE - PAD.b - bh}
                width={barW}
                height={bh}
                rx="1"
                fill="#3b82f6"
                opacity="0.65"
              />
            )
          })}

          {geom.hasWave && wavePath && (
            <path d={wavePath} fill="none" stroke="var(--teal)" strokeWidth="2" strokeLinejoin="round" />
          )}

          {/* X-Achsen-Beschriftung */}
          {xTicks.map((tk) => (
            <g key={tk.i}>
              {tk.isDay && (
                <line
                  x1={geom.x(tk.i)}
                  x2={geom.x(tk.i)}
                  y1={8}
                  y2={H_WAVE - PAD.b}
                  stroke="var(--line)"
                  strokeDasharray="3 3"
                />
              )}
              <text
                x={geom.x(tk.i)}
                y={H_WAVE - 4}
                textAnchor={tk.i === 0 ? 'start' : tk.i === slice.length - 1 ? 'end' : 'middle'}
                fontSize="9.5"
                fill="var(--muted)"
              >
                {tk.label}
              </text>
            </g>
          ))}

          {/* Scrub-Fadenkreuz */}
          <line
            x1={geom.x(safeIdx)}
            x2={geom.x(safeIdx)}
            y1={0}
            y2={H_WAVE - PAD.b}
            stroke="var(--ink)"
            strokeOpacity="0.45"
            strokeDasharray="2.5 2.5"
          />
          {cur.waveHeightM != null && (
            <circle cx={geom.x(safeIdx)} cy={geom.yWave(cur.waveHeightM)} r="3.5" fill="var(--teal)" stroke="var(--surface)" strokeWidth="1.8" />
          )}
        </svg>
      </div>

      {/* 3-Tages-Kurzueberblick */}
      {days.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2" data-testid="meteo-day-cards">
          {days.map((d) => {
            const selected = filter === d.dayIndex
            return (
              <button
                key={d.dateKey}
                type="button"
                onClick={() => setFilter(selected ? 'all' : (d.dayIndex as 0 | 1 | 2))}
                className={
                  'rounded-2xl border p-2.5 text-left transition-colors ' +
                  (selected ? 'border-[var(--accent)] bg-surface-2' : 'border-line bg-surface-2/60')
                }
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-ink">
                  <span>{dayLabel(d.dayIndex, d.dateKey)}</span>
                  <span>{weatherEmoji(d.dominantCode)}</span>
                </div>
                <div className="mt-1 font-mono-num text-xs font-bold text-ink">
                  {d.windMinKn === d.windMaxKn ? d.windMinKn : `${d.windMinKn}–${d.windMaxKn}`} kn
                </div>
                <div className="mt-0.5 font-mono-num text-[10px] text-muted">
                  {de ? 'Böen' : 'Gust'} {d.gustMaxKn}
                  {d.waveMaxM != null ? ` · ${fmtNum(d.waveMaxM, 1, lang)} m` : ''}
                </div>
                <div className="font-mono-num text-[10px] text-muted">
                  {d.precipTotalMm > 0 ? `${fmtNum(d.precipTotalMm, 1, lang)} mm` : de ? 'Trocken' : 'Dry'}
                </div>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
