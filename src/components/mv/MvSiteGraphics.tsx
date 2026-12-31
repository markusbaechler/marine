// v53 · Kompakte, animierte Grafiken unter dem Zeitregler: Gezeitenkurve, Wind, Welle, Strömungsstärke.
// Nur kurze Beschriftungen und Zahlen, synchron mit der gewählten Reglerstunde.
import { useMemo } from 'react'
import type { MvConditionsBundle, MvHourlyPoint } from '../../lib/mv/conditions'
import { sliderHours } from '../../lib/mv/currentFlow'
import type { Lang } from '../../lib/i18n'

interface Props {
  cond: MvConditionsBundle | null
  loading: boolean
  hourOffset: number
  lang: Lang
  reducedMotion?: boolean
}

function windOf(p: MvHourlyPoint | null): { kn: number | null; fromDeg: number | null } {
  if (!p) return { kn: null, fromDeg: null }
  if (p.windEcmwfKn !== null) return { kn: p.windEcmwfKn, fromDeg: p.windDirEcmwfDeg }
  return { kn: p.windGfsKn, fromDeg: p.windDirGfsDeg }
}

const fmt = (v: number | null, d = 1) => (v === null || !Number.isFinite(v) ? '–' : v.toFixed(d))

export function MvSiteGraphics({ cond, loading, hourOffset, lang, reducedMotion = false }: Props) {
  const de = lang === 'de'
  const hours = useMemo(() => (cond ? sliderHours(cond.points) : []), [cond])
  const idx = Math.max(0, Math.min(hours.length - 1, Math.round(hourOffset)))
  const cur = hours[idx] ?? null
  const wind = windOf(cur)
  const trans = reducedMotion ? '' : 'transition-transform duration-500 ease-out'

  // Gezeitenkurve
  const tide = hours.map((h) => h.seaLevelMslM)
  const tideVals = tide.filter((v): v is number => v !== null)
  const tMin = tideVals.length ? Math.min(...tideVals) : 0
  const tMax = tideVals.length ? Math.max(...tideVals) : 1
  const tSpan = Math.max(0.05, tMax - tMin)
  const W = 160
  const H = 54
  const tx = (i: number) => (hours.length > 1 ? 6 + (i / (hours.length - 1)) * (W - 12) : W / 2)
  const ty = (v: number) => 6 + (1 - (v - tMin) / tSpan) * (H - 14)
  const tidePath = tide
    .map((v, i) => (v === null ? null : tx(i).toFixed(1) + ',' + ty(v).toFixed(1)))
    .filter((s): s is string => s !== null)
    .join(' ')
  const curTide = cur?.seaLevelMslM ?? null
  const nextTide = hours[idx + 1]?.seaLevelMslM ?? null
  const prevTide = hours[idx - 1]?.seaLevelMslM ?? null
  const rising = curTide !== null && nextTide !== null ? nextTide > curTide + 0.005 : curTide !== null && prevTide !== null ? curTide > prevTide + 0.005 : null
  const falling = curTide !== null && nextTide !== null ? nextTide < curTide - 0.005 : curTide !== null && prevTide !== null ? curTide < prevTide - 0.005 : null

  // Strömung
  const kn = cur?.currentKn ?? null
  const dirTo = cur?.currentDirToDeg ?? null
  const gaugeMax = 2.5
  const frac = kn === null ? 0 : Math.max(0, Math.min(1, kn / gaugeMax))

  // Welle
  const wave = cur?.waveHeightM ?? null
  const waveMax = Math.max(1, ...hours.map((h) => h.waveHeightM ?? 0))
  const waveFrac = wave === null ? 0 : Math.max(0.08, Math.min(1, wave / waveMax))

  const windTo = wind.fromDeg === null ? null : (wind.fromDeg + 180) % 360
  const noData = !cond || cond.points.length === 0

  return (
    <div className="grid shrink-0 grid-cols-4 gap-1.5" data-testid="mv-site-graphics" aria-busy={loading && !cond}>
      {/* Gezeiten */}
      <figure className="flex flex-col items-center rounded-xl border border-line bg-surface px-1 py-1" data-testid="mv-gfx-tide">
        <svg viewBox={'0 0 ' + W + ' ' + H} className="h-[40px] w-full" role="img" aria-label={de ? 'Gezeitenkurve' : 'Tide curve'}>
          {tideVals.length > 1 && <polyline points={tidePath} fill="none" stroke="var(--accent, #0e7490)" strokeWidth="2.5" strokeLinejoin="round" />}
          {tideVals.length > 1 && (
            <polygon points={tx(0) + ',' + (H - 4) + ' ' + tidePath + ' ' + tx(hours.length - 1) + ',' + (H - 4)} fill="var(--accent, #0e7490)" opacity="0.12" />
          )}
          {curTide !== null && (
            <g className={trans} style={{ transform: 'translate(' + tx(idx).toFixed(1) + 'px,' + ty(curTide).toFixed(1) + 'px)' }}>
              <circle r="4.5" fill="#f59e0b" stroke="#fff" strokeWidth="1.5" />
            </g>
          )}
          {rising && <path d="M146 40 L152 30 L158 40" fill="none" stroke="#0d9488" strokeWidth="2.5" strokeLinecap="round" />}
          {falling && <path d="M146 30 L152 40 L158 30" fill="none" stroke="#d97706" strokeWidth="2.5" strokeLinecap="round" />}
        </svg>
        <figcaption className="text-[10px] font-semibold text-muted">
          {de ? 'Gezeiten' : 'Tide'} {rising ? '↑' : falling ? '↓' : ''}
        </figcaption>
      </figure>

      {/* Wind */}
      <figure className="flex flex-col items-center rounded-xl border border-line bg-surface px-1 py-1" data-testid="mv-gfx-wind">
        <svg viewBox="0 0 60 54" className="h-[40px] w-full" role="img" aria-label={de ? 'Wind' : 'Wind'}>
          <circle cx="30" cy="27" r="22" fill="none" stroke="var(--line, #cbd5e1)" strokeWidth="1.5" />
          {windTo !== null && wind.kn !== null && (
            <g className={trans} style={{ transform: 'rotate(' + Math.round(windTo) + 'deg)', transformOrigin: '30px 27px' }}>
              <path d="M30 9 L38 30 L32.5 30 L32.5 44 L27.5 44 L27.5 30 L22 30 Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="1" />
            </g>
          )}
          {!reducedMotion && wind.kn !== null && wind.kn > 1 && (
            <g opacity="0.55">
              <path d="M6 50 Q14 46 22 50 T38 50 T54 50" fill="none" stroke="#38bdf8" strokeWidth="1.5">
                <animate attributeName="d" dur={Math.max(0.8, 4 - wind.kn / 6).toFixed(2) + 's'} repeatCount="indefinite" values="M6 50 Q14 46 22 50 T38 50 T54 50;M6 50 Q14 54 22 50 T38 50 T54 50;M6 50 Q14 46 22 50 T38 50 T54 50" />
              </path>
            </g>
          )}
        </svg>
        <figcaption className="text-[10px] font-semibold text-ink">
          <span className="text-muted">{de ? 'Wind' : 'Wind'}</span> {fmt(wind.kn, 0)} kn
        </figcaption>
      </figure>

      {/* Welle */}
      <figure className="flex flex-col items-center rounded-xl border border-line bg-surface px-1 py-1" data-testid="mv-gfx-wave">
        <svg viewBox="0 0 60 54" className="h-[40px] w-full" role="img" aria-label={de ? 'Welle' : 'Waves'}>
          <line x1="4" y1="46" x2="56" y2="46" stroke="var(--line, #cbd5e1)" strokeWidth="1" />
          {wave !== null && (
            <path
              className={trans}
              d={'M4 46 Q 11 ' + (46 - 26 * waveFrac) + ' 18 46 T 32 46 T 46 46 T 60 46'}
              fill="none"
              stroke="#0ea5e9"
              strokeWidth="2.5"
              strokeLinecap="round"
            >
              {!reducedMotion && (
                <animateTransform attributeName="transform" type="translate" values="0 0;-14 0" dur="2.4s" repeatCount="indefinite" />
              )}
            </path>
          )}
        </svg>
        <figcaption className="text-[10px] font-semibold text-ink">
          <span className="text-muted">{de ? 'Welle' : 'Waves'}</span> {fmt(wave)} m
        </figcaption>
      </figure>

      {/* Strömungsstärke */}
      <figure className="flex flex-col items-center rounded-xl border border-line bg-surface px-1 py-1" data-testid="mv-gfx-current">
        <svg viewBox="0 0 60 54" className="h-[40px] w-full" role="img" aria-label={de ? 'Strömung' : 'Current'}>
          <path d="M9 44 A22 22 0 0 1 51 44" fill="none" stroke="var(--line, #cbd5e1)" strokeWidth="5" strokeLinecap="round" />
          <path
            d="M9 44 A22 22 0 0 1 51 44"
            fill="none"
            stroke="#14b8a6"
            strokeWidth="5"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={frac * 100 + ' 100'}
            className={reducedMotion ? '' : 'transition-all duration-500'}
          />
          {dirTo !== null && kn !== null && kn > 0.05 && (
            <g className={trans} style={{ transform: 'rotate(' + Math.round(dirTo) + 'deg)', transformOrigin: '30px 40px' }}>
              <path d="M30 24 L36 38 L32 38 L32 46 L28 46 L28 38 L24 38 Z" fill="#0f766e" />
            </g>
          )}
        </svg>
        <figcaption className="text-[10px] font-semibold text-ink">
          <span className="text-muted">{de ? 'Strömung' : 'Current'}</span> {fmt(kn)} kn
        </figcaption>
      </figure>
      {noData && !loading && <span className="sr-only">{de ? 'Keine Daten' : 'No data'}</span>}
    </div>
  )
}
