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
  return <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{children}</h2>
}

const verdictTone = {
  calm: 'tone-good',
  fresh: 'tone-warn',
  strong: 'tone-bad',
  dry: 'tone-good',
  rain: 'tone-info',
  thunder: 'tone-bad',
} as const

/** 2. Windentwicklung heute */
export function LagoWindTodayCard({ data, lang }: { data: LagoBriefingData; lang: Lang }) {
  const de = lang === 'de'
  const hours = todayHours(data.hourly, data.nowLocal)
  if (!hours.length) return null
  const sum = summarizeWindToday(hours, data.nowLocal, de)
  const nowIdx = currentHourIndex(hours, data.nowLocal)
  const maxScale = Math.max(10, ...hours.map((h) => h.gustKn ?? 0), ...hours.map((h) => h.windKn ?? 0))
  const W = 360
  const H = 118
  const top = 8
  const bottom = 96
  const n = hours.length
  const slot = W / n
  const y = (v: number) => bottom - (v / maxScale) * (bottom - top)
  const warnY = y(16)

  return (
    <section className="rounded-3xl bg-surface p-4 shadow-xs" data-testid="lago-wind-today">
      <SectionTitle>{de ? 'Windentwicklung heute' : 'Wind development today'}</SectionTitle>
      <p className={`mt-2.5 rounded-xl px-3 py-2 text-sm font-bold ${verdictTone[sum.level]}`} data-testid="lago-wind-headline">
        {sum.headline}
      </p>
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="mt-3 block h-auto w-full" role="img" aria-label={de ? 'Mittelwind und Böen heute' : 'Mean wind and gusts today'}>
        {[0, 0.5, 1].map((f) => {
          const v = Math.round(maxScale * f)
          return (
            <g key={f}>
              <line x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={0.8} />
              <text x={2} y={y(v) - 2} fontSize={8} fill="var(--muted)">
                {v}
              </text>
            </g>
          )
        })}
        {warnY > top && (
          <line x1={0} x2={W} y1={warnY} y2={warnY} stroke="var(--warn)" strokeWidth={1} strokeDasharray="4 3" />
        )}
        {hours.map((h, i) => {
          const x = i * slot
          const past = i < nowIdx
          const gust = h.gustKn ?? 0
          const wind = h.windKn ?? 0
          return (
            <g key={h.time} opacity={past ? 0.45 : 1}>
              <rect x={x + slot * 0.15} y={y(gust)} width={slot * 0.7} height={Math.max(0, bottom - y(gust))} rx={1.5} fill="var(--teal)" opacity={0.32} />
              <rect x={x + slot * 0.3} y={y(wind)} width={slot * 0.4} height={Math.max(0, bottom - y(wind))} rx={1.2} fill="var(--accent)" />
              {i === nowIdx && (
                <>
                  <rect x={x} y={top - 4} width={slot} height={bottom - top + 4} fill="var(--accent)" opacity={0.12} />
                  <rect x={x + slot / 2 - 2.5} y={bottom + 1.5} width={5} height={2.5} rx={1} fill="var(--accent)" />
                </>
              )}
            </g>
          )
        })}
        <line x1={0} x2={W} y1={bottom} y2={bottom} stroke="var(--line)" strokeWidth={1} />
        {hours.map((h, i) =>
          i % 3 === 0 ? (
            <g key={'l' + h.time}>
              <text x={i * slot + slot / 2} y={bottom + 11} fontSize={8.5} textAnchor="middle" fill="var(--muted)">
                {h.time.slice(11, 13)}
              </text>
              {h.windDir != null && (
                <text x={i * slot + slot / 2} y={bottom + 21} fontSize={7.5} fontWeight={600} textAnchor="middle" fill="var(--ink)">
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
        <span className="ml-auto">{de ? 'Richtung alle 3 h · MeteoSwiss ICON-CH2' : 'Direction every 3 h · MeteoSwiss ICON-CH2'}</span>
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
      <p className={`mt-2.5 rounded-xl px-3 py-2 text-sm font-bold ${verdictTone[sum.level]}`} data-testid="lago-rain-verdict">
        {sum.verdict}
      </p>
      <div className="mt-3 grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${sum.hours.length}, minmax(0, 1fr))` }} data-testid="lago-rain-strip">
        {sum.hours.map((h) => {
          const mm = h.precipMm ?? 0
          const prob = Math.round(h.precipProb ?? 0)
          return (
            <div key={h.time} className="flex min-w-0 flex-col items-center">
              <span className="h-3 text-[9px] leading-3">{h.thunder ? '⛈' : ''}</span>
              <div className="relative flex h-12 w-full items-end rounded-sm bg-surface-2">
                <div
                  className={'w-full rounded-sm ' + (h.thunder ? 'bg-bad' : 'bg-accent')}
                  style={{ height: `${mm > 0 ? Math.max(8, (mm / maxMm) * 100) : 0}%`, opacity: 0.85 }}
                />
                {mm <= 0 && prob >= 30 && <div className="absolute bottom-0 w-full rounded-sm bg-accent/30" style={{ height: `${prob}%` }} />}
              </div>
              <span className={'mt-0.5 text-[8.5px] leading-none ' + (prob >= 50 ? 'font-bold text-ink' : 'text-muted')}>{prob}</span>
              <span className="mt-0.5 text-[8.5px] leading-none text-muted">{Number(h.time.slice(11, 13)) % 3 === 0 ? h.time.slice(11, 13) : ''}</span>
            </div>
          )
        })}
      </div>
      <p className="mt-1 text-[11px] text-muted">
        {de
          ? `Ab ${hourLabel(sum.hours[0].time)} Uhr · Balken: mm · Zahl: Regenwahrscheinlichkeit % · ⛈ Gewitter`
          : `From ${hourLabel(sum.hours[0].time)} · bars: mm · number: rain probability % · ⛈ thunderstorm`}
      </p>
      {(onOpenRadar || onOpenWind) && (
        <div className="mt-3 grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
          {onOpenRadar && (
            <button
              type="button"
              onClick={onOpenRadar}
              data-testid="lago-open-radar"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-2 text-[12.5px] font-bold text-[var(--accent-fg)] shadow-xs"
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
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-2 text-[12.5px] font-bold text-ink"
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
    <section className="rounded-3xl bg-surface p-4 shadow-xs" data-testid="lago-daily-forecast">
      <SectionTitle>
        {de ? `Prognose nächste Tage (${data.daily.length} Tage)` : `Forecast next days (${data.daily.length} days)`}
      </SectionTitle>
      <div className="mt-2 grid grid-cols-[3.2rem_1fr_auto] gap-x-2 border-b border-line/60 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
        <span>{de ? 'Tag' : 'Day'}</span>
        <span>{de ? 'Wetter · Temp.' : 'Weather · temp.'}</span>
        <span className="text-right">{de ? 'Wind/Böen · Regen' : 'Wind/gusts · rain'}</span>
      </div>
      <ul className="divide-y divide-line/60">
        {data.daily.map((d) => (
          <li key={d.date} className="grid grid-cols-[3.2rem_1fr_auto] items-center gap-x-2 py-2" data-testid="lago-daily-row">
            <div className="min-w-0">
              <div className="text-sm font-bold leading-tight">{dayLabel(d.date, today, de)}</div>
              <div className="text-[10px] text-muted">
                {d.date.slice(8, 10)}.{d.date.slice(5, 7)}.
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-xl leading-none">{d.weatherCode != null ? weatherEmoji(d.weatherCode) : ''}</span>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{weatherLabel(d.weatherCode, de)}</div>
                <div className="font-mono-num text-xs text-muted">
                  {d.tMin ?? '–'}° / <strong className="text-ink">{d.tMax ?? '–'}°</strong>
                </div>
                {d.thunder && (
                  <span className="tone-bad mt-0.5 inline-block rounded-full border px-1.5 text-[10px] font-bold">{de ? '⛈ Gewitter' : '⛈ Thunderstorm'}</span>
                )}
              </div>
            </div>
            <div className="text-right font-mono-num text-xs">
              <div className="font-semibold">
                {d.windMaxKn ?? '–'}/{d.gustMaxKn ?? '–'} kn
              </div>
              <div className="text-muted">
                {d.precipProb != null ? `${Math.round(d.precipProb)} %` : '–'} · {fmt(d.precipMm)} mm
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[10px] text-muted">
        {de ? 'MeteoSwiss ICON-CH2' : 'MeteoSwiss ICON-CH2'}
        {usesFallback ? (de ? ' · spätere Tage: Open-Meteo Best Match' : ' · later days: Open-Meteo Best Match') : ''}
      </p>
    </section>
  )
}
