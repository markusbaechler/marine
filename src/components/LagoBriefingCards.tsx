import { useState } from 'react'
import {
  dayLabel,
  hourWindowBand,
  type BriefingHour,
  type LagoBriefingData,
} from '../lib/lagoBriefing'
import { weatherEmoji } from '../lib/liveData'
import type { Lang } from '../lib/i18n'

/** Kompakter Windpfeil: zeigt in Richtung, in die der Wind weht (deg + 180) */
export function WindArrow({ deg, className = 'size-3' }: { deg: number | null; className?: string }) {
  if (deg == null) return null
  const rot = (deg + 180) % 360
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      style={{ transform: `rotate(${rot}deg)` }}
      aria-hidden="true"
    >
      <path d="M8 2.2 12.2 12.6 8 10.3 3.8 12.6 Z" fill="currentColor" />
    </svg>
  )
}

/** Stündlicher Verlauf (Horizontal-Swipe-Streifen + optionaler Umschalter auf Windkurve) */
export function LagoHourlyStripCard({ hours24, nowWindKn = null, nowDirDeg = null, lang }: { hours24: BriefingHour[]; nowWindKn?: number | null; nowDirDeg?: number | null; lang: Lang }) {
  const de = lang === 'de'
  const [view, setView] = useState<'strip' | 'curve'>('strip')
  if (!hours24.length) return null

  // SVG-Kurvendaten fuer optionalen Kurven-Modus
  const rawMax = Math.max(12, ...hours24.map((h) => h.gustKn ?? 0), ...hours24.map((h) => h.windKn ?? 0))
  const step = rawMax <= 20 ? 5 : rawMax <= 50 ? 10 : 20
  const maxScale = Math.ceil(rawMax / step) * step
  const W = 360
  const H = 112
  const left = 28
  const top = 8
  const bottom = 92
  const slot = (W - left) / hours24.length
  const y = (v: number) => bottom - (v / maxScale) * (bottom - top)
  const ticks: number[] = []
  for (let v = 0; v <= maxScale; v += step) ticks.push(v)

  return (
    <section className="rounded-3xl bg-surface px-4 py-3.5 shadow-xs" data-testid="lago-hourly-card">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold tracking-tight text-ink">{de ? 'Stündlich' : 'Hourly'}</h2>
        <button
          type="button"
          onClick={() => setView((v) => (v === 'strip' ? 'curve' : 'strip'))}
          data-testid="lago-hourly-toggle"
          className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted transition-colors active:scale-95"
        >
          {view === 'strip' ? (de ? 'Kurve' : 'Chart') : de ? 'Liste' : 'Strip'}
        </button>
      </div>

      {view === 'strip' ? (
        <div
          className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-1 overflow-x-auto px-1 pb-0.5"
          data-testid="lago-hourly-strip"
        >
          {hours24.map((h, i) => {
            const band = hourWindowBand(h.windKn, h.gustKn)
            const windVal = i === 0 && nowWindKn != null ? Math.round(nowWindKn) : h.windKn != null ? Math.round(h.windKn) : null
            const prob = h.precipProb != null ? Math.round(h.precipProb) : 0
            const windColor =
              band === 'strong'
                ? 'lago-wind-strong'
                : band === 'fresh'
                  ? 'lago-wind-fresh'
                  : 'text-muted'

            return (
              <div
                key={h.time}
                className={
                  'flex w-[3.4rem] shrink-0 snap-start flex-col items-center rounded-2xl py-2 ' +
                  (i === 0 ? 'bg-surface-2/90' : '')
                }
              >
                <span className={'text-[11px] leading-none ' + (i === 0 ? 'font-bold text-ink' : 'font-medium text-muted')}>
                  {i === 0 ? (de ? 'Jetzt' : 'Now') : h.time.slice(11, 13)}
                </span>
                <span className="my-1.5 text-lg leading-none" aria-hidden="true">
                  {h.weatherCode != null ? weatherEmoji(h.weatherCode) : '·'}
                </span>
                <span className="font-mono-num text-sm font-bold tabular-nums leading-none text-ink">
                  {h.tempC != null ? `${Math.round(h.tempC)}°` : '–'}
                </span>
                <div className={'mt-1.5 flex items-center gap-0.5 font-mono-num text-[11px] font-semibold tabular-nums leading-none ' + windColor}>
                  <WindArrow deg={i === 0 && nowDirDeg != null ? nowDirDeg : h.windDir} className="size-2.5 shrink-0" />
                  <span>{windVal != null ? `${windVal}` : '–'}</span>
                  <span className="text-[9px] font-medium opacity-80">kn</span>
                </div>
                {prob > 0 ? (
                  <span className="lago-rain-prob mt-1 font-mono-num text-[10px] font-semibold tabular-nums leading-none">
                    {prob}%
                  </span>
                ) : (
                  <span className="mt-1 h-[10px]" aria-hidden="true" />
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div data-testid="lago-hourly-curve">
          <svg
            viewBox={`0 0 ${W} ${H + 10}`}
            className="block h-auto w-full"
            role="img"
            aria-label={de ? 'Wind und Böen der nächsten 24 Stunden' : 'Wind and gusts over the next 24 hours'}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={0.8} opacity={v === 0 ? 1 : 0.6} />
                <text x={left - 6} y={y(v) + 3} fontSize={8.5} textAnchor="end" fill="var(--muted)">
                  {v}
                </text>
              </g>
            ))}
            {hours24.map((h, i) => {
              const x = left + i * slot
              const gust = h.gustKn ?? 0
              const wind = h.windKn ?? 0
              const band = hourWindowBand(wind, gust)
              const barFill = band === 'strong' ? 'var(--bad)' : band === 'fresh' ? 'var(--warn)' : 'var(--accent)'
              return (
                <g key={h.time}>
                  <rect x={x + slot * 0.18} y={y(gust)} width={slot * 0.64} height={Math.max(0, bottom - y(gust))} rx={2} fill={barFill} opacity={0.28} />
                  <rect x={x + slot * 0.32} y={y(wind)} width={slot * 0.36} height={Math.max(0, bottom - y(wind))} rx={1.6} fill={barFill} />
                </g>
              )
            })}
            {hours24.map((h, i) =>
              i % 4 === 0 ? (
                <text key={'t' + h.time} x={left + i * slot + slot / 2} y={bottom + 13} fontSize={8.5} textAnchor="middle" fill="var(--muted)">
                  {i === 0 ? (de ? 'Jetzt' : 'Now') : h.time.slice(11, 13)}
                </text>
              ) : null,
            )}
          </svg>
          <div className="mt-1.5 flex items-center gap-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-accent" /> {de ? 'Wind (kn)' : 'Wind (kn)'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-accent opacity-30" /> {de ? 'Böen (kn)' : 'Gusts (kn)'}
            </span>
          </div>
        </div>
      )}
    </section>
  )
}

/** 7-Tage-Vorschau im Apple-Weather-/MeteoSwiss-Stil: ohne Tabellen-Header, mit Temperatur-Range-Balken & Wind-Pille */
export function LagoSevenDayCard({
  data,
  unifiedTodayGustKn,
  lang,
}: {
  data: LagoBriefingData
  unifiedTodayGustKn: number | null
  lang: Lang
}) {
  const de = lang === 'de'
  const today = data.nowLocal.slice(0, 10)
  if (!data.daily.length) return null

  const mins = data.daily.map((d) => d.tMin).filter((v): v is number => v != null)
  const maxs = data.daily.map((d) => d.tMax).filter((v): v is number => v != null)
  const weekMin = mins.length ? Math.min(...mins) : 0
  const weekMax = maxs.length ? Math.max(...maxs) : 20
  const span = Math.max(1, weekMax - weekMin)

  return (
    <section className="rounded-3xl bg-surface px-4 py-3.5 shadow-xs" data-testid="lago-daily-forecast">
      <h2 className="mb-1.5 text-sm font-bold tracking-tight text-ink">
        {de ? '7-Tage-Vorschau' : '7-day forecast'}
      </h2>
      <ul className="divide-y divide-line/50">
        {data.daily.map((d) => {
          const isToday = d.date === today
          const gust = isToday && unifiedTodayGustKn != null
            ? Math.max(d.gustMaxKn ?? 0, unifiedTodayGustKn)
            : d.gustMaxKn
          const showRain = (d.precipProb ?? 0) > 10 || (d.precipMm ?? 0) > 0.1
          const leftPct = d.tMin != null ? ((d.tMin - weekMin) / span) * 100 : 0
          const widthPct =
            d.tMin != null && d.tMax != null
              ? Math.max(14, ((d.tMax - d.tMin) / span) * 100)
              : 30
          const clampedLeft = Math.min(100 - widthPct, Math.max(0, leftPct))
          const windPillCls =
            gust != null && gust >= 25
              ? 'wind-pill-bad'
              : gust != null && gust >= 16
                ? 'wind-pill-warn'
                : 'wind-pill-calm'

          return (
            <li
              key={d.date}
              className="flex min-h-[3.2rem] items-center gap-2.5 py-2"
              data-testid="lago-daily-row"
            >
              {/* Tag + Datum */}
              <div className="w-[3.4rem] shrink-0">
                <div className="text-[13px] font-semibold leading-tight text-ink">
                  {dayLabel(d.date, today, de)}
                </div>
                <div className="text-[10px] leading-tight text-muted">
                  {d.date.slice(8, 10)}.{d.date.slice(5, 7)}.
                </div>
              </div>

              {/* Wetter-Icon + Regen % nur wenn relevant */}
              <div className="flex w-9 shrink-0 flex-col items-center justify-center">
                <span className="text-lg leading-none" aria-hidden="true">
                  {d.weatherCode != null ? weatherEmoji(d.weatherCode) : ''}
                </span>
                {showRain && d.precipProb != null && (
                  <span className="lago-rain-prob mt-0.5 font-mono-num text-[10px] font-semibold tabular-nums leading-none">
                    {Math.round(d.precipProb)}%
                  </span>
                )}
              </div>

              {/* Min - Temperatur-Balken - Max */}
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="w-7 shrink-0 text-right font-mono-num text-xs tabular-nums text-muted">
                  {d.tMin != null ? `${d.tMin}°` : '–'}
                </span>
                <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="lago-temp-bar absolute inset-y-0 rounded-full"
                    style={{ left: `${clampedLeft}%`, width: `${widthPct}%` }}
                  />
                </div>
                <span className="w-7 shrink-0 font-mono-num text-xs font-semibold tabular-nums text-ink">
                  {d.tMax != null ? `${d.tMax}°` : '–'}
                </span>
              </div>

              {/* Kompakte farbcodierte Wind-Pille (Spitzenboee) */}
              <div className="flex w-[3.65rem] shrink-0 justify-end">
                <span
                  className={
                    'inline-flex items-center justify-center rounded-full px-2 py-0.5 font-mono-num text-[11px] font-bold tabular-nums ' +
                    windPillCls
                  }
                  data-testid={isToday ? 'lago-daily-today-wind' : undefined}
                >
                  {gust != null ? `${gust} kn` : '–'}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
