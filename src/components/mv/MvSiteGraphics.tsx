// v59 · Kompakte, animierte Grafiken unter dem Zeitregler: Gezeitenkurve, Wind, Welle, Strömung.
// Jede Kachel: Bezeichnung, Grafik und zwei kurze Wertzeilen, synchron mit der gewählten Reglerstunde.
// Alle Richtungspfeile zeigen, wohin sich Wind, Wellen oder Strömung bewegen.
import { useId, useMemo } from 'react'
import type { MvConditionsBundle } from '../../lib/mv/conditions'
import { sliderHours } from '../../lib/mv/currentFlow'
import { currentGraphic, finite, tideGraphic, tileTime, waveGraphic, windGraphic } from '../../lib/mv/siteGraphics'
import type { Lang } from '../../lib/i18n'

interface Props {
  cond: MvConditionsBundle | null
  loading: boolean
  hourOffset: number
  lang: Lang
  reducedMotion?: boolean
}

const tile = 'm-0 flex min-w-0 flex-col items-center rounded-xl border border-line bg-surface px-0.5 py-1 text-center'
const title = 'w-full whitespace-nowrap text-[11px] font-semibold leading-[15px] text-muted'
const main = 'w-full whitespace-nowrap text-[12px] font-bold leading-[16px] tabular-nums text-ink'
const sub = 'min-h-[15px] w-full whitespace-nowrap text-[11px] font-semibold leading-[15px] tabular-nums text-ink'

function Arrow({ deg, color, reducedMotion }: { deg: number; color: string; reducedMotion: boolean }) {
  return (
    <g
      className={reducedMotion ? '' : 'transition-transform duration-500 ease-out'}
      style={{ transform: 'rotate(' + Math.round(deg) + 'deg)', transformOrigin: '0px 0px' }}
    >
      <path d="M0 -16 L8 -2 L3 -2 L3 14 L-3 14 L-3 -2 L-8 -2 Z" fill={color} strokeLinejoin="round" />
    </g>
  )
}

export function MvSiteGraphics({ cond, loading, hourOffset, lang, reducedMotion = false }: Props) {
  const de = lang === 'de'
  const clipId = 'mv-wave-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const hours = useMemo(() => (cond ? sliderHours(cond.points) : []), [cond])
  const idx = Math.max(0, Math.min(hours.length - 1, Math.round(hourOffset)))
  const cur = hours[idx] ?? null
  const wind = windGraphic(cur, lang)
  const wave = waveGraphic(cur, lang)
  const current = currentGraphic(cur, lang)
  const tideInfo = tideGraphic(cond?.points ?? [], cur?.utcMs ?? null, lang)

  const tideVals = hours.map((h) => h.seaLevelMslM).filter(finite)
  const tMin = tideVals.length ? Math.min(...tideVals) : 0
  const tMax = tideVals.length ? Math.max(...tideVals) : 1
  const tSpan = Math.max(0.05, tMax - tMin)
  const xp = (i: number) => (hours.length > 1 ? 5 + (i / (hours.length - 1)) * 90 : 50)
  const yp = (v: number) => 12 + (1 - (v - tMin) / tSpan) * 74
  let tidePath = ''
  let pen = false
  hours.forEach((h, i) => {
    if (!finite(h.seaLevelMslM)) {
      pen = false
      return
    }
    tidePath += (pen ? ' L' : ' M') + xp(i).toFixed(1) + ' ' + yp(h.seaLevelMslM).toFixed(1)
    pen = true
  })
  const curTide = finite(cur?.seaLevelMslM) ? cur!.seaLevelMslM! : null
  const marker = idx === 0 ? (de ? 'jetzt' : 'now') : cur ? tileTime(cur.utcMs) : ''

  const kn = current.kn
  const frac = kn === null ? 0 : Math.max(0, Math.min(1, kn / 2.5))
  const waveMax = Math.max(1, ...hours.map((h) => h.waveHeightM ?? 0))
  const waveFrac = wave.height === null ? 0 : Math.max(0.08, Math.min(1, wave.height / waveMax))
  const amp = 13 * waveFrac
  const noData = !cond || cond.points.length === 0
  const transition = reducedMotion ? '' : 'transition-all duration-500 ease-out'
  const tideNote = de
    ? 'Gezeiten aus dem Modell, ±1 h. HW Hochwasser, NW Niedrigwasser, Uhrzeit Malediven. Siehe «i» und «Simulation».'
    : 'Modelled tide, ±1 h. HW high water, LW low water, Maldives time. See «i» and «Simulation».'

  return (
    <div className="grid shrink-0 grid-cols-4 gap-1" data-testid="mv-site-graphics" aria-busy={loading && !cond}>
      {/* Gezeiten */}
      <figure className={tile} data-testid="mv-gfx-tide" title={tideNote}>
        <figcaption className={title}>{de ? 'Gezeiten' : 'Tide'}</figcaption>
        <div className="relative h-[44px] w-full">
          {curTide !== null && (
            <span
              className={'absolute top-0 whitespace-nowrap text-[10px] font-bold leading-[12px] text-ink ' + transition}
              style={{ left: xp(idx) + '%', transform: 'translateX(-' + xp(idx) + '%)' }}
              data-testid="mv-gfx-tide-marker"
            >
              {marker}
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 h-[31px]">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-full w-full overflow-visible" role="img" aria-label={de ? 'Gezeitenkurve, modelliert' : 'Tide curve, modelled'}>
              {tideVals.length > 1 && (
                <path d={tidePath} fill="none" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: 'var(--accent, #0e7490)' }} />
              )}
              {curTide !== null && (
                <line x1={xp(idx)} x2={xp(idx)} y1={0} y2={yp(curTide)} stroke="#f59e0b" strokeWidth="1" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {curTide !== null && (
              <span
                className={'absolute size-[9px] rounded-full border-[1.5px] border-white bg-[#f59e0b] shadow-sm ' + transition}
                style={{ left: xp(idx) + '%', top: yp(curTide) + '%', transform: 'translate(-50%, -50%)' }}
              />
            )}
          </div>
        </div>
        <div className={main} data-testid="mv-gfx-tide-trend">
          {tideInfo.trend === 'rising' ? '↗ ' : tideInfo.trend === 'falling' ? '↘ ' : ''}
          {tideInfo.trendLabel}
        </div>
        <div className={sub} data-testid="mv-gfx-tide-next">{tideInfo.nextLabel ?? ''}</div>
        <span className="sr-only">{tideNote}</span>
      </figure>

      {/* Wind */}
      <figure className={tile} data-testid="mv-gfx-wind" title={de ? 'Pfeil zeigt, wohin der Wind weht' : 'Arrow shows where the wind blows to'}>
        <figcaption className={title}>Wind</figcaption>
        <svg viewBox="0 0 80 44" className="h-[44px] w-full" role="img" aria-label={'Wind ' + wind.speed + (wind.direction ? ' ' + wind.direction : '')}>
          <circle cx="40" cy="23" r="19.5" fill="none" stroke="var(--line, #cbd5e1)" strokeWidth="1.5" />
          <circle cx="40" cy="6" r="5.5" fill="var(--surface, #0b1f30)" />
          <text x="40" y="9" textAnchor="middle" fontSize="8" fontWeight="700" style={{ fill: 'var(--ink)' }}>N</text>
          <path d="M20.5 23h3 M56.5 23h3 M40 39.5v3" stroke="var(--line, #cbd5e1)" strokeWidth="1.5" />
          {wind.toDeg !== null && (
            <g transform="translate(40 24) scale(0.78)">
              <Arrow deg={wind.toDeg} color="#0ea5e9" reducedMotion={reducedMotion} />
            </g>
          )}
          {!reducedMotion && wind.kn !== null && wind.kn > 1 && (
            <>
              {[14, 24, 34].map((y, i) => (
                <circle key={y} cx="4" cy={y} r="1.5" fill="#0ea5e9" opacity="0.8">
                  <animate attributeName="cx" values={wind.toDeg !== null && Math.sin((wind.toDeg * Math.PI) / 180) < -0.1 ? '16;3' : '64;77'} dur={Math.max(0.8, 3 - wind.kn! / 10).toFixed(2) + 's'} begin={-i * 0.4 + 's'} repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0;0.8;0" dur={Math.max(0.8, 3 - wind.kn! / 10).toFixed(2) + 's'} begin={-i * 0.4 + 's'} repeatCount="indefinite" />
                </circle>
              ))}
            </>
          )}
        </svg>
        <div className={main} data-testid="mv-gfx-wind-speed">{wind.speed}</div>
        <div className={sub} data-testid="mv-gfx-wind-dir">{wind.direction ?? ''}</div>
      </figure>

      {/* Welle */}
      <figure className={tile} data-testid="mv-gfx-wave" title={de ? 'Wellenhöhe und Periode. Pfeil zeigt, wohin die Wellen laufen' : 'Wave height and period. Arrow shows where the waves travel'}>
        <figcaption className={title}>{de ? 'Welle' : 'Waves'}</figcaption>
        <svg viewBox="0 0 80 44" className="h-[44px] w-full" role="img" aria-label={(de ? 'Welle ' : 'Waves ') + wave.text + (wave.direction ? ' ' + wave.direction : '')}>
          <defs>
            <clipPath id={clipId}>
              <rect x="2" y="0" width="76" height="44" />
            </clipPath>
          </defs>
          <line x1="4" y1="24" x2="76" y2="24" stroke="var(--line, #cbd5e1)" strokeWidth="1" strokeDasharray="2 3" />
          {wave.height !== null && (
            <g clipPath={'url(#' + clipId + ')'}>
              <path
                d={'M4 24 Q 11 ' + (24 - amp) + ' 18 24 T 32 24 T 46 24 T 60 24 T 74 24 T 88 24 T 102 24'}
                fill="none"
                stroke="#0ea5e9"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                {!reducedMotion && wave.height > 0 && (
                  <animateTransform
                    attributeName="transform"
                    type="translate"
                    values={wave.toDeg !== null && Math.sin((wave.toDeg * Math.PI) / 180) < -0.1 ? '0 0;-28 0' : '-28 0;0 0'}
                    dur={Math.max(1, Math.min(6, (wave.period ?? 5) / 2)).toFixed(2) + 's'}
                    repeatCount="indefinite"
                  />
                )}
              </path>
            </g>
          )}
        </svg>
        <div className={main} data-testid="mv-gfx-wave-value">{wave.text}</div>
        <div className={sub} data-testid="mv-gfx-wave-dir">{wave.direction ?? ''}</div>
      </figure>

      {/* Strömung */}
      <figure className={tile} data-testid="mv-gfx-current" title={current.full ? (de ? 'Strömung ' : 'Current ') + current.full : undefined}>
        <figcaption className={title}>{de ? 'Strömung' : 'Current'}</figcaption>
        <svg viewBox="0 0 80 44" className="h-[44px] w-full" role="img" aria-label={(de ? 'Strömung ' : 'Current ') + (current.full ?? '–')}>
          <path d="M22 38 A23 23 0 1 1 58 38" fill="none" stroke="var(--line, #cbd5e1)" strokeWidth="4" strokeLinecap="round" />
          {frac > 0 && (
            <path
              d="M22 38 A23 23 0 1 1 58 38"
              fill="none"
              stroke="#14b8a6"
              strokeWidth="4"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={frac * 100 + ' 100'}
              className={transition}
            />
          )}
          {current.toDeg !== null && (
            <g transform="translate(40 23) scale(0.8)">
              <Arrow deg={current.toDeg} color="#14b8a6" reducedMotion={reducedMotion} />
            </g>
          )}
        </svg>
        <div className={main} data-testid="mv-gfx-current-speed">{current.speed}</div>
        <div className={sub} data-testid="mv-gfx-current-dir">{current.direction ?? ''}</div>
      </figure>
      {noData && !loading && <span className="sr-only">{de ? 'Keine Daten' : 'No data'}</span>}
    </div>
  )
}
