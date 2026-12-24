import type { ReactNode } from 'react'
import { CloudRain, Wind } from 'lucide-react'
import {
  currentHourIndex,
  dayLabel,
  hourLabel,
  summarizeRainToday,
  summarizeWindToday,
  todayHours,
  weatherLabel,
  type LagoBriefingData,
} from '../lib/lagoBriefing'
import { cardinal, weatherEmoji } from '../lib/liveData'
import type { Lang } from '../lib/i18n'

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{children}</h2>
}

const dotTone: Record<string, string> = {
  calm: 'status-dot-good',
  fresh: 'status-dot-warn',
  strong: 'status-dot-warn',
  storm: 'status-dot-bad',
  dry: 'status-dot-good',
  rain: 'status-dot-info',
  thunder: 'status-dot-bad',
}

/** Kernaussage: farbiger Statuspunkt + klarer Text, ohne pastellfarbenen Kasten */
function Takeaway({ level, children, testId }: { level: string; children: ReactNode; testId: string }) {
  return (
    <p className="mt-2 flex items-start gap-2.5 text-[0.95rem] font-bold leading-snug text-ink" data-testid={testId} data-level={level}>
      <span className={'status-dot mt-[0.4rem] ' + (dotTone[level] ?? 'status-dot-info')} aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  )
}

/** 2. Windentwicklung heute */
export function LagoWindTodayCard({ data, lang }: { data: LagoBriefingData; lang: Lang }) {
  const de = lang === 'de'
  const hours = todayHours(data.hourly, data.nowLocal)
  if (!hours.length) return null
  const sum = summarizeWindToday(hours, data.nowLocal, de)
  const nowIdx = currentHourIndex(hours, data.nowLocal)
  const rawMax = Math.max(10, ...hours.map((h) => h.gustKn ?? 0), ...hours.map((h) => h.windKn ?? 0))
  const step = rawMax <= 20 ? 5 : rawMax <= 50 ? 10 : 20
  const maxScale = Math.ceil(rawMax / step) * step
  const W = 360
  const H = 118
  const left = 30
  const top = 8
  const bottom = 96
  const n = hours.length
  const slot = (W - left) / n
  const y = (v: number) => bottom - (v / maxScale) * (bottom - top)
  const warnY = y(16)
  const ticks: number[] = []
  for (let v = 0; v <= maxScale; v += step) ticks.push(v)

  return (
    <section className="rounded-3xl bg-surface p-4 shadow-xs" data-testid="lago-wind-today">
      <SectionTitle>{de ? 'Windentwicklung heute' : 'Wind development today'}</SectionTitle>
      <Takeaway level={sum.level} testId="lago-wind-headline">
        {sum.headline}
      </Takeaway>
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="mt-3 block h-auto w-full" role="img" aria-label={de ? 'Mittelwind und Böen heute' : 'Mean wind and gusts today'}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={0.8} opacity={v === 0 ? 1 : 0.7} />
            <text x={left - 7} y={y(v) + 3} fontSize={8.5} textAnchor="end" fill="var(--muted)">
              {v}
            </text>
          </g>
        ))}
        {warnY > top && 16 < maxScale && (
          <line x1={left} x2={W} y1={warnY} y2={warnY} stroke="var(--warn)" strokeWidth={1} strokeDasharray="4 3" />
        )}
        {hours.map((h, i) => {
          const x = left + i * slot
          const past = i < nowIdx
          const gust = h.gustKn ?? 0
          const wind = h.windKn ?? 0
          return (
            <g key={h.time} opacity={past ? 0.4 : 1}>
              {i === nowIdx && <rect x={x} y={top - 4} width={slot} height={bottom - top + 4} rx={2} fill="var(--accent)" opacity={0.1} />}
              <rect x={x + slot * 0.18} y={y(gust)} width={slot * 0.64} height={Math.max(0, bottom - y(gust))} rx={2} fill="var(--teal)" opacity={0.32} />
              <rect x={x + slot * 0.32} y={y(wind)} width={slot * 0.36} height={Math.max(0, bottom - y(wind))} rx={1.6} fill="var(--accent)" />
              {i === nowIdx && <rect x={x + slot / 2 - 3} y={bottom + 2} width={6} height={2.5} rx={1.25} fill="var(--accent)" />}
            </g>
          )
        })}
        {hours.map((h, i) =>
          i % 3 === 0 ? (
            <g key={'l' + h.time}>
              <text x={left + i * slot + slot / 2} y={bottom + 12} fontSize={8.5} textAnchor="middle" fill="var(--muted)">
                {h.time.slice(11, 13)}
              </text>
              {h.windDir != null && (
                <text x={left + i * slot + slot / 2} y={bottom + 22} fontSize={7.5} fontWeight={600} textAnchor="middle" fill="var(--ink)">
                  {cardinal(h.windDir)}
                </text>
              )}
            </g>
          ) : null,
        )}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2 rounded-xs bg-accent" /> {de ? 'Mittelwind (kn)' : 'Mean wind (kn)'}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-teal opacity-40" /> {de ? 'Böen (kn)' : 'Gusts (kn)'}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block w-3 border-t border-dashed border-warn" /> {de ? 'Schwelle 16 kn' : 'Threshold 16 kn'}
        </span>
        <span className="ml-auto">{de ? 'Richtung alle 3 h · ICON-CH2' : 'Direction every 3 h · ICON-CH2'}</span>
      </div>
    </section>
  )
}

/** 3. Niederschlag & Gewitter heute */
export function LagoRainTodayCard({
  data,
  lang,
  onOpenRadar,
  onOpenWind,
}: {
  data: LagoBriefingData
  lang: Lang
  onOpenRadar?: () => void
  onOpenWind?: () => void
}) {
  const de = lang === 'de'
  const hours = todayHours(data.hourly, data.nowLocal)
  if (!hours.length) return null
  const sum = summarizeRainToday(hours, data.nowLocal, de)
  const maxMm = Math.max(1, ...sum.hours.map((h) => h.precipMm ?? 0))

  return (
    <section className="rounded-3xl bg-surface p-4 shadow-xs" data-testid="lago-rain-today">
      <SectionTitle>{de ? 'Niederschlag & Gewitter heute' : 'Rain & thunderstorms today'}</SectionTitle>
      <Takeaway level={sum.level} testId="lago-rain-verdict">
        {sum.verdict}
      </Takeaway>
      <div className="mt-3 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${sum.hours.length}, minmax(0, 1fr))` }} data-testid="lago-rain-strip">
        {sum.hours.map((h) => {
          const mm = h.precipMm ?? 0
          const prob = Math.round(h.precipProb ?? 0)
          return (
            <div key={h.time} className="flex min-w-0 flex-col items-center">
              <span className="h-3 text-[9px] leading-3">{h.thunder ? '⛈' : ''}</span>
              <div className="relative flex h-12 w-full items-end overflow-hidden rounded-t-[3px] bg-surface-2">
                <div
                  className={'w-full rounded-t-[3px] ' + (h.thunder ? 'bg-bad' : 'bg-accent')}
                  style={{ height: `${mm > 0 ? Math.max(8, (mm / maxMm) * 100) : 0}%`, opacity: 0.85 }}
                />
                {mm <= 0 && prob >= 30 && <div className="absolute bottom-0 w-full rounded-t-[3px] bg-accent/30" style={{ height: `${prob}%` }} />}
              </div>
              <span className={'mt-1 text-[8.5px] leading-none ' + (prob >= 50 ? 'font-bold text-ink' : 'text-muted')}>{prob}</span>
              <span className="mt-0.5 text-[8.5px] leading-none text-muted">{Number(h.time.slice(11, 13)) % 3 === 0 ? h.time.slice(11, 13) : ''}</span>
            </div>
          )
        })}
      </div>
      <p className="mt-1.5 text-[11px] text-muted">
        {de
          ? `Ab ${hourLabel(sum.hours[0].time)} Uhr · Balken: mm · Zahl: Regenwahrscheinlichkeit %`
          : `From ${hourLabel(sum.hours[0].time)} · bars: mm · number: rain probability %`}
      </p>
      {(onOpenRadar || onOpenWind) && (
        <div className="mt-3.5 grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
          {onOpenRadar && (
            <button
              type="button"
              onClick={onOpenRadar}
              data-testid="lago-open-radar"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-2 text-[12.5px] font-bold text-[var(--accent-fg)] shadow-xs transition-transform active:scale-[0.99]"
            >
              <CloudRain className="size-4 shrink-0" />
              <span className="whitespace-nowrap">{de ? 'Regenradar auf Karte' : 'Rain radar on chart'}</span>
            </button>
          )}
          {onOpenWind && (
            <button
              type="button"
              onClick={onOpenWind}
              data-testid="lago-open-wind"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2 px-2 text-[12.5px] font-bold text-ink transition-transform active:scale-[0.99]"
            >
              <Wind className="size-4 shrink-0 text-teal" />
              <span className="whitespace-nowrap">{de ? 'Windfeld auf Karte' : 'Wind field on chart'}</span>
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/** 4. Prognose naechste Tage */
export function LagoDailyForecastCard({ data, lang }: { data: LagoBriefingData; lang: Lang }) {
  const de = lang === 'de'
  const today = data.nowLocal.slice(0, 10)
  if (!data.daily.length) return null
  const usesFallback = data.daily.some((d) => d.source === 'best-match')
  const fmt = (v: number | null) => (v == null ? '–' : de ? String(Math.round(v * 10) / 10).replace('.', ',') : String(Math.round(v * 10) / 10))
  return (
    <section className="rounded-3xl bg-surface px-4 pb-3 pt-4 shadow-xs" data-testid="lago-daily-forecast">
      <SectionTitle>
        {de ? `Prognose nächste Tage (${data.daily.length} Tage)` : `Forecast next days (${data.daily.length} days)`}
      </SectionTitle>
      <div className="mt-3 grid grid-cols-[3.2rem_1fr_auto] gap-x-2 border-b border-line/60 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
        <span>{de ? 'Tag' : 'Day'}</span>
        <span>{de ? 'Wetter · Temp.' : 'Weather · temp.'}</span>
        <span className="text-right">{de ? 'Wind/Böen · Regen' : 'Wind/gusts · rain'}</span>
      </div>
      <ul className="divide-y divide-line/60">
        {data.daily.map((d) => {
          const windy = (d.windMaxKn ?? 0) >= 16 || (d.gustMaxKn ?? 0) >= 25
          const stormy = (d.gustMaxKn ?? 0) >= 33
          return (
            <li key={d.date} className="grid grid-cols-[3.2rem_1fr_auto] items-center gap-x-2 py-2.5" data-testid="lago-daily-row">
              <div className="min-w-0">
                <div className="text-sm font-bold leading-tight">{dayLabel(d.date, today, de)}</div>
                <div className="text-[10px] text-muted">
                  {d.date.slice(8, 10)}.{d.date.slice(5, 7)}.
                </div>
              </div>
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="text-xl leading-none">{d.weatherCode != null ? weatherEmoji(d.weatherCode) : ''}</span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{weatherLabel(d.weatherCode, de)}</div>
                  <div className="font-mono-num text-xs text-muted">
                    {d.tMin ?? '–'}° / <strong className="text-ink">{d.tMax ?? '–'}°</strong>
                  </div>
                  {d.thunder && (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-bad">
                      <span className="status-dot status-dot-bad !h-1.5 !w-1.5" aria-hidden="true" />
                      {de ? 'Gewitter' : 'Thunderstorm'}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right font-mono-num text-xs">
                <div className={'font-semibold ' + (stormy ? 'text-bad' : windy ? 'text-warn' : '')}>
                  {windy && <span className={'status-dot mr-1 align-middle ' + (stormy ? 'status-dot-bad' : 'status-dot-warn') + ' !h-1.5 !w-1.5'} aria-hidden="true" />}
                  {d.windMaxKn ?? '–'}/{d.gustMaxKn ?? '–'} kn
                </div>
                <div className="text-muted">
                  {d.precipProb != null ? `${Math.round(d.precipProb)} %` : '–'} · {fmt(d.precipMm)} mm
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-1 text-[10px] text-muted">
        MeteoSwiss ICON-CH2
        {usesFallback ? (de ? ' · Tag 6–7: Open-Meteo Best Match' : ' · days 6–7: Open-Meteo Best Match') : ''}
      </p>
    </section>
  )
}
