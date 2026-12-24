import { useState } from 'react'
import { dayLabel } from '../lib/lagoBriefing'
import { seaHourWindowBand, type DaySummary } from '../lib/seaBriefing'
import { weatherEmoji, type SeaWeatherDay, type SeaWeatherHour } from '../lib/liveData'
import { WindArrow } from './LagoBriefingCards'
import { SeaMeteogram } from './SeaMeteogram'
import type { Lang } from '../lib/i18n'

/** Stündlicher Verlauf fürs Meer (Horizontal-Swipe-Streifen + Umschalter auf 72-h-Kurve) */
export function SeaHourlyStripCard({
  hourly,
  days,
  nowWindKn = null,
  nowDirDeg = null,
  lang,
}: {
  hourly: SeaWeatherHour[]
  days: DaySummary[]
  nowWindKn?: number | null
  nowDirDeg?: number | null
  lang: Lang
}) {
  const de = lang === 'de'
  const [view, setView] = useState<'strip' | 'curve'>('strip')
  const hours24 = hourly.slice(0, 24)
  if (!hours24.length) return null

  const fmtWave = (m: number) => (de ? m.toFixed(1).replace('.', ',') : m.toFixed(1))

  return (
    <section className="rounded-3xl bg-surface px-4 py-3.5 shadow-xs" data-testid="sea-hourly-card">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold tracking-tight text-ink">{de ? 'Stündlich' : 'Hourly'}</h2>
        <button
          type="button"
          onClick={() => setView((v) => (v === 'strip' ? 'curve' : 'strip'))}
          data-testid="sea-hourly-toggle"
          className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted transition-colors active:scale-95"
        >
          {view === 'strip' ? (de ? 'Kurve (72 h)' : 'Chart (72 h)') : de ? 'Liste' : 'Strip'}
        </button>
      </div>

      {view === 'strip' ? (
        <div
          className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-1 overflow-x-auto px-1 pb-0.5"
          data-testid="sea-hourly-strip"
        >
          {hours24.map((h, i) => {
            const band = seaHourWindowBand(h.windKn, h.gustKn, h.waveHeightM)
            const windVal = i === 0 && nowWindKn != null ? Math.round(nowWindKn) : Math.round(h.windKn)
            const prob = h.precipProb != null ? Math.round(h.precipProb) : h.precipMm >= 0.2 ? 60 : 0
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
                  'flex w-[3.6rem] shrink-0 snap-start flex-col items-center rounded-2xl py-2 ' +
                  (i === 0 ? 'bg-surface-2/90' : '')
                }
              >
                <span className={'text-[11px] leading-none ' + (i === 0 ? 'font-bold text-ink' : 'font-medium text-muted')}>
                  {i === 0 ? (de ? 'Jetzt' : 'Now') : h.time.slice(11, 13)}
                </span>
                <span className="my-1.5 text-lg leading-none" aria-hidden="true">
                  {weatherEmoji(h.weatherCode)}
                </span>
                <span className="font-mono-num text-sm font-bold tabular-nums leading-none text-ink">
                  {Math.round(h.tempC)}°
                </span>
                <div className={'mt-1.5 flex items-center gap-0.5 font-mono-num text-[11px] font-semibold tabular-nums leading-none ' + windColor}>
                  <WindArrow deg={i === 0 && nowDirDeg != null ? nowDirDeg : h.windDir} className="size-2.5 shrink-0" />
                  <span>{windVal}</span>
                  <span className="text-[9px] font-medium opacity-80">kn</span>
                </div>
                {h.waveHeightM != null && (
                  <span className="mt-1 font-mono-num text-[10px] font-medium tabular-nums leading-none text-muted">
                    {fmtWave(h.waveHeightM)} m
                  </span>
                )}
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
        <div data-testid="sea-hourly-curve">
          <SeaMeteogram hourly={hourly} days={days} lang={lang} embedded />
        </div>
      )}
    </section>
  )
}

/** 7-Tage-Vorschau fürs Meer im identischen Apple-Weather-/MeteoSwiss-Stil */
export function SeaSevenDayCard({
  daily,
  todayDate,
  unifiedTodayGustKn,
  lang,
}: {
  daily: SeaWeatherDay[]
  todayDate: string
  unifiedTodayGustKn: number | null
  lang: Lang
}) {
  const de = lang === 'de'
  if (!daily.length) return null

  const mins = daily.map((d) => d.tMin).filter((v): v is number => v != null)
  const maxs = daily.map((d) => d.tMax).filter((v): v is number => v != null)
  const weekMin = mins.length ? Math.min(...mins) : 0
  const weekMax = maxs.length ? Math.max(...maxs) : 20
  const span = Math.max(1, weekMax - weekMin)

  return (
    <section className="rounded-3xl bg-surface px-4 py-3.5 shadow-xs" data-testid="sea-daily-forecast">
      <h2 className="mb-1.5 text-sm font-bold tracking-tight text-ink">
        {de ? '7-Tage-Vorschau' : '7-day forecast'}
      </h2>
      <ul className="divide-y divide-line/50">
        {daily.map((d) => {
          const isToday = d.date === todayDate
          const gust =
            isToday && unifiedTodayGustKn != null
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
            gust != null && gust >= 30
              ? 'wind-pill-bad'
              : gust != null && gust >= 22
                ? 'wind-pill-warn'
                : 'wind-pill-calm'

          return (
            <li
              key={d.date}
              className="flex min-h-[3.2rem] items-center gap-2.5 py-2"
              data-testid="sea-daily-row"
            >
              {/* Tag + Datum */}
              <div className="w-[3.4rem] shrink-0">
                <div className="text-[13px] font-semibold leading-tight text-ink">
                  {dayLabel(d.date, todayDate, de)}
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
                  data-testid={isToday ? 'sea-daily-today-wind' : undefined}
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
