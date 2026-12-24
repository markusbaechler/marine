import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Download, Fuel, Moon, Sun, Sunrise, Thermometer, Waves, X } from 'lucide-react'
import type { DisplayMode } from '../hooks/useThemeMode'
import { tankRange } from '../lib/boat'
import { totalStats } from '../lib/calc'
import type { LatLon } from '../lib/geo'
import type { Lang } from '../lib/i18n'
import {
  cardinal,
  fetchLake,
  fetchSeaWeather,
  fetchWind,
  type LakeNow,
  type SeaWeatherModel,
  type WindNow,
} from '../lib/liveData'
import type { Entry } from '../lib/types'
import { getWaterTemp } from '../lib/waterTemp'

interface HomeLauncherProps {
  lang: Lang
  onLangChange: (l: Lang) => void
  mode: DisplayMode
  onCycleMode: () => void
  seaSpot: LatLon
  seaModel: SeaWeatherModel
  entries: Entry[]
  onEnterMeer: () => void
  onEnterLago: () => void
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
const PWA_DISMISS_KEY = 'marine:pwa-dismissed-v1'

const SEA_SPOT_NAMES: { label: string; lat: number; lon: number }[] = [
  { label: 'Kieler Förde', lat: 54.3667, lon: 10.15 },
  { label: 'Palma de Mallorca', lat: 39.55, lon: 2.6333 },
  { label: 'Split · Adria', lat: 43.5, lon: 16.4333 },
  { label: 'Elba · Toskana', lat: 42.8167, lon: 10.3167 },
  { label: 'Zadar · Kornaten', lat: 44.1167, lon: 15.2167 },
]

function fmtCoord(v: number, pos: string, neg: string): string {
  return `${Math.abs(v).toFixed(2)}°${v >= 0 ? pos : neg}`
}

/** Kompakte Marke: nautischer Kompass-Stern */
function BrandMark() {
  return (
    <span className="home-brand-mark grid size-8 place-items-center rounded-[10px]" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-5">
        <circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
        <path d="M12 3.6 13.9 10.1 12 12 10.1 10.1Z" fill="currentColor" />
        <path d="M12 20.4 10.1 13.9 12 12 13.9 13.9Z" fill="currentColor" opacity="0.55" />
        <path d="M20.4 12 13.9 13.9 12 12 13.9 10.1Z" fill="currentColor" opacity="0.75" />
        <path d="M3.6 12 10.1 10.1 12 12 10.1 13.9Z" fill="currentColor" opacity="0.75" />
      </svg>
    </span>
  )
}

/** Lago: stilisierte alpine Bergsilhouetten über ruhigen Seekonturen */
function LagoArt() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 400 300"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="home-lago-ridge" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path
        d="M120 190 L168 118 L186 140 L226 78 L252 112 L268 96 L310 150 L332 132 L400 186 L400 300 L120 300Z"
        fill="url(#home-lago-ridge)"
        opacity="0.55"
      />
      <path
        d="M170 205 L214 150 L236 172 L268 128 L300 168 L318 156 L360 196 L400 172 L400 300 L170 300Z"
        fill="#ffffff"
        opacity="0.07"
      />
      <path
        d="M226 78 L236 92 L229 90 L222 98 L218 92Z M268 128 L276 138 L270 136 L264 142Z"
        fill="#ffffff"
        opacity="0.22"
      />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path
          key={i}
          d={`M-10 ${214 + i * 15} C 60 ${206 + i * 15}, 120 ${222 + i * 15}, 200 ${214 + i * 15} S 340 ${206 + i * 15}, 410 ${214 + i * 15}`}
          fill="none"
          stroke="#ffffff"
          strokeWidth={i === 0 ? 1.2 : 0.8}
          opacity={0.2 - i * 0.028}
        />
      ))}
    </svg>
  )
}

/** Meer: Kompassrose, Karten-Gitternetz und Dünungsbögen */
function MeerArt() {
  const cx = 312
  const cy = 118
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 400 300"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      {/* Gitternetz */}
      {[40, 90, 140, 190, 240, 290].map((y) => (
        <line key={`h${y}`} x1="0" x2="400" y1={y} y2={y} stroke="#ffffff" strokeWidth="0.6" opacity="0.07" />
      ))}
      {[20, 80, 140, 200, 260, 320, 380].map((x) => (
        <line key={`v${x}`} x1={x} x2={x} y1="0" y2="300" stroke="#ffffff" strokeWidth="0.6" opacity="0.07" />
      ))}
      {/* Kompassrose */}
      <g stroke="#ffffff" fill="none">
        <circle cx={cx} cy={cy} r="78" strokeWidth="0.9" opacity="0.2" />
        <circle cx={cx} cy={cy} r="66" strokeWidth="0.6" opacity="0.14" />
        <circle cx={cx} cy={cy} r="30" strokeWidth="0.7" opacity="0.16" />
        {Array.from({ length: 32 }, (_, i) => {
          const a = (i * Math.PI) / 16
          const r1 = i % 4 === 0 ? 68 : i % 2 === 0 ? 71 : 74
          return (
            <line
              key={i}
              x1={cx + Math.sin(a) * r1}
              y1={cy - Math.cos(a) * r1}
              x2={cx + Math.sin(a) * 78}
              y2={cy - Math.cos(a) * 78}
              strokeWidth="0.7"
              opacity="0.22"
            />
          )
        })}
      </g>
      <g fill="#ffffff">
        <path d={`M${cx} ${cy - 60} L${cx + 7} ${cy - 7} L${cx} ${cy} L${cx - 7} ${cy - 7}Z`} opacity="0.3" />
        <path d={`M${cx} ${cy + 60} L${cx - 7} ${cy + 7} L${cx} ${cy} L${cx + 7} ${cy + 7}Z`} opacity="0.16" />
        <path d={`M${cx + 60} ${cy} L${cx + 7} ${cy + 7} L${cx} ${cy} L${cx + 7} ${cy - 7}Z`} opacity="0.22" />
        <path d={`M${cx - 60} ${cy} L${cx - 7} ${cy - 7} L${cx} ${cy} L${cx - 7} ${cy + 7}Z`} opacity="0.22" />
      </g>
      {/* Dünungsbögen */}
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M-10 ${222 + i * 16} C 50 ${212 + i * 16}, 110 ${232 + i * 16}, 170 ${222 + i * 16} S 290 ${212 + i * 16}, 410 ${222 + i * 16}`}
          fill="none"
          stroke="#ffffff"
          strokeWidth={i === 0 ? 1.2 : 0.8}
          opacity={0.2 - i * 0.032}
        />
      ))}
    </svg>
  )
}

export function HomeLauncher({
  lang,
  onLangChange,
  mode,
  onCycleMode,
  seaSpot,
  seaModel,
  entries,
  onEnterMeer,
  onEnterLago,
}: HomeLauncherProps) {
  const de = lang === 'de'
  const [seaWind, setSeaWind] = useState<{ kn: number; dir: number; waveM: number | null } | null>(null)
  const [lagoWind, setLagoWind] = useState<WindNow | null>(null)
  const [lake, setLake] = useState<LakeNow | null>(null)
  const [waterTemp, setWaterTemp] = useState<number | null>(null)
  const [lakeErr, setLakeErr] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [pwaDismissed, setPwaDismissed] = useState<boolean>(() => {
    try {
      const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
      return standalone || localStorage.getItem(PWA_DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])
  const dismissPwa = () => {
    setPwaDismissed(true)
    try { localStorage.setItem(PWA_DISMISS_KEY, '1') } catch {}
  }
  const triggerInstall = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') dismissPwa()
    setInstallPrompt(null)
  }

  const totals = useMemo(() => totalStats(entries), [entries])
  const tank = useMemo(() => tankRange(entries, totals.avgConsumptionLh), [entries, totals.avgConsumptionLh])

  useEffect(() => {
    let cancelled = false
    fetchSeaWeather(seaSpot.lat, seaSpot.lon, seaModel)
      .then((wx) => {
        if (!cancelled) {
          setSeaWind({ kn: wx.current.windKn, dir: wx.current.windDir, waveM: wx.current.waveHeightM })
        }
      })
      .catch(() => undefined)
    fetchWind()
      .then((w) => {
        if (!cancelled) setLagoWind(w)
      })
      .catch(() => undefined)
    fetchLake()
      .then((l) => {
        if (!cancelled) {
          setLake(l)
          if (l.levelMasl == null) setLakeErr(true)
        }
      })
      .catch(() => {
        if (!cancelled) setLakeErr(true)
      })
    getWaterTemp()
      .then((wt) => {
        if (!cancelled && wt) setWaterTemp(wt.value)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [seaSpot.lat, seaSpot.lon, seaModel])

  const ModeIcon = mode === 'day' ? Sun : mode === 'dusk' ? Sunrise : Moon
  const modeLabel =
    mode === 'day' ? (de ? 'Hell' : 'Day') : mode === 'dusk' ? (de ? 'Dämmerung' : 'Dusk') : de ? 'Nacht' : 'Night'

  const fmtDec = (v: number, d: number) => (de ? v.toFixed(d).replace('.', ',') : v.toFixed(d))

  const lagoDot =
    lagoWind == null
      ? 'home-dot-muted'
      : lagoWind.level === 'good'
        ? 'home-dot-good'
        : lagoWind.level === 'warn'
          ? 'home-dot-warn'
          : 'home-dot-bad'
  const lagoWindLabel =
    lagoWind == null
      ? de ? 'Wind …' : 'Wind …'
      : `${lagoWind.windKn} kn · ${
          lagoWind.level === 'good' ? (de ? 'Ruhig' : 'Calm') : lagoWind.level === 'warn' ? (de ? 'Mässig' : 'Moderate') : de ? 'Starkwind' : 'Strong'
        }`

  const seaDot =
    seaWind == null ? 'home-dot-muted' : seaWind.kn < 15 ? 'home-dot-good' : seaWind.kn < 25 ? 'home-dot-warn' : 'home-dot-bad'
  const seaWindLabel = seaWind == null ? (de ? 'Wind …' : 'Wind …') : `${Math.round(seaWind.kn)} kn ${cardinal(seaWind.dir)}`

  const spotName =
    SEA_SPOT_NAMES.find((p) => Math.abs(p.lat - seaSpot.lat) < 0.05 && Math.abs(p.lon - seaSpot.lon) < 0.05)?.label ??
    `${fmtCoord(seaSpot.lat, 'N', 'S')} ${fmtCoord(seaSpot.lon, 'E', 'W')}`

  const tankLabel =
    tank.hasCurrent && tank.currentPct != null ? `${Math.round(tank.currentPct)} %` : '–'

  return (
    <div className="home-screen flex h-dvh w-full flex-col overflow-y-auto text-ink" data-testid="home-launcher">
      {/* Minimale Top-Bar */}
      <header className="mx-auto flex w-full max-w-xl shrink-0 items-center justify-between px-5 pt-[max(0.9rem,env(safe-area-inset-top,0px))] pb-1">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="font-display text-[15px] font-bold leading-none tracking-[0.22em] text-ink">MARINE</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onLangChange(lang === 'de' ? 'en' : 'de')}
            aria-label="Sprache wechseln"
            className="home-top-btn inline-flex h-9 items-center rounded-full px-3 font-mono-num text-xs font-bold text-ink"
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={onCycleMode}
            aria-label={`Darstellung wechseln (${modeLabel})`}
            title={modeLabel}
            className="home-top-btn grid size-9 place-items-center rounded-full text-ink"
          >
            <ModeIcon className="size-[17px]" />
          </button>
        </div>
      </header>

      {/* Zwei atmosphärische Welt-Karten */}
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3.5 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom,0px))]">
        {/* Karte 1: Lago Maggiore · Regal 2750 */}
        <button
          type="button"
          onClick={onEnterLago}
          data-testid="home-card-lago"
          className="home-card home-card-lago group relative flex min-h-[15rem] w-full flex-1 flex-col justify-between overflow-hidden rounded-[28px] p-5 text-left transition-transform active:scale-[0.985]"
        >
          <LagoArt />
          <div className="relative flex items-start justify-between gap-3">
            <span className="home-eyebrow text-[11px] font-semibold uppercase tracking-[0.18em]">
              {de ? 'Eigenes Boot · Ascona' : 'Own Boat · Ascona'}
            </span>
            <span className="home-chev grid size-9 shrink-0 place-items-center rounded-full" aria-hidden="true">
              <ChevronRight className="size-[18px]" />
            </span>
          </div>

          <div className="relative mt-auto pt-6">
            <h2 className="font-display text-[2.15rem] font-bold leading-[1.02] tracking-tight">Lago Maggiore</h2>
            <p className="home-sub mt-1.5 text-[15px] font-medium leading-tight">Regal 2750</p>

            <div className="mt-4 flex flex-wrap gap-1.5">
              <span className="home-pill">
                <span className={`size-2 shrink-0 rounded-full ${lagoDot}`} />
                {lagoWindLabel}
              </span>
              <span className="home-pill">
                <Thermometer className="size-3.5 shrink-0 opacity-80" />
                {waterTemp != null ? `${fmtDec(waterTemp, 1)} °C` : '–'}
              </span>
              <span className="home-pill">
                <Waves className="size-3.5 shrink-0 opacity-80" />
                {lake?.levelMasl != null ? `${fmtDec(lake.levelMasl, 2)} m` : lakeErr ? '–' : '…'}
              </span>
              <span className="home-pill">
                <Fuel className="size-3.5 shrink-0 opacity-80" />
                {de ? 'Tank' : 'Fuel'} {tankLabel}
              </span>
            </div>
          </div>
        </button>

        {/* Karte 2: Meer · Navigation & Törn */}
        <button
          type="button"
          onClick={onEnterMeer}
          data-testid="home-card-meer"
          className="home-card home-card-meer group relative flex min-h-[15rem] w-full flex-1 flex-col justify-between overflow-hidden rounded-[28px] p-5 text-left transition-transform active:scale-[0.985]"
        >
          <MeerArt />
          <div className="relative flex items-start justify-between gap-3">
            <span className="home-eyebrow text-[11px] font-semibold uppercase tracking-[0.18em]">
              {de ? 'Navigation & Törn' : 'Navigation & Passage'}
            </span>
            <span className="home-chev grid size-9 shrink-0 place-items-center rounded-full" aria-hidden="true">
              <ChevronRight className="size-[18px]" />
            </span>
          </div>

          <div className="relative mt-auto pt-6">
            <h2 className="font-display text-[2.15rem] font-bold leading-[1.02] tracking-tight">{de ? 'Meer' : 'Sea'}</h2>
            <p className="home-sub mt-1.5 text-[15px] font-medium leading-tight">
              {de ? 'Seekarte · Segeln · Weltweit' : 'Sea Chart · Sailing · Worldwide'}
            </p>

            <div className="mt-4 flex flex-wrap gap-1.5">
              <span className="home-pill">
                <span className={`size-2 shrink-0 rounded-full ${seaDot}`} />
                {seaWindLabel}
              </span>
              {seaWind?.waveM != null && (
                <span className="home-pill">
                  <Waves className="size-3.5 shrink-0 opacity-80" />
                  {fmtDec(seaWind.waveM, 1)} m
                </span>
              )}
              <span className="home-pill">
                <span className="size-1.5 shrink-0 rounded-full bg-white/70" aria-hidden="true" />
                {spotName}
              </span>
            </div>
          </div>
        </button>

        {!pwaDismissed && (
          <div
            data-testid="pwa-install-banner"
            className="home-pwa flex h-10 shrink-0 items-center gap-2 rounded-full pl-3.5 pr-1"
          >
            <Download className="size-3.5 shrink-0 text-accent" />
            {installPrompt ? (
              <button
                type="button"
                onClick={triggerInstall}
                className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-ink"
              >
                {de ? 'Als App installieren' : 'Install as app'}
              </button>
            ) : (
              <p className="min-w-0 flex-1 truncate text-xs font-medium text-ink">
                {de ? 'Als App installieren' : 'Install as app'}
              </p>
            )}
            <button
              type="button"
              onClick={dismissPwa}
              aria-label={de ? 'Schliessen' : 'Dismiss'}
              className="grid size-8 shrink-0 place-items-center rounded-full text-muted"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
