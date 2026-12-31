import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Compass, Download, Fuel, Moon, Satellite, Sun, Sunrise, Thermometer, Waves, X } from 'lucide-react'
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
  onEnterDive: () => void
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
const PWA_DISMISS_KEY = 'marine:pwa-dismissed-v1'

const SEA_SPOT_NAMES: { label: string; lat: number; lon: number }[] = [
  { label: 'Elba · Mittelmeer', lat: 42.814, lon: 10.331 },
  { label: 'Malediven · South Ari Atoll', lat: 3.56, lon: 72.93 },
  { label: 'Palma · Balearen', lat: 39.55, lon: 2.63 },
  { label: 'Korsika · Bonifacio', lat: 41.387, lon: 9.159 },
  { label: 'Split · Adria', lat: 43.508, lon: 16.44 },
  { label: 'Zadar · Kornaten', lat: 44.1167, lon: 15.2167 },
  { label: 'Kieler Förde', lat: 54.3667, lon: 10.15 },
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
  onEnterDive,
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

      {/* Drei klare Welten: Navigation See · Navigation Meer · Tauchen */}
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-2.5 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
        {/* Karte 1: Navigation See · Regal 2750 · Lago Maggiore */}
        <button
          type="button"
          onClick={onEnterLago}
          data-testid="home-card-lago"
          className="home-card home-card-photo group relative flex min-h-[11rem] w-full flex-1 flex-col justify-between overflow-hidden rounded-[24px] p-4 text-left transition-transform active:scale-[0.985]"
        >
          <img
            src={import.meta.env.BASE_URL + 'images/card-lago.webp'}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="home-photo home-photo-lago absolute inset-0 h-full w-full object-cover object-center"
          />
          <span className="home-scrim pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="relative flex items-start justify-between gap-3">
            <span className="home-eyebrow text-[11px] font-semibold uppercase tracking-[0.18em]">
              {de ? 'Eigenes Boot · Ascona' : 'Own Boat · Ascona'}
            </span>
            <span className="home-chev grid size-9 shrink-0 place-items-center rounded-full" aria-hidden="true">
              <ChevronRight className="size-[18px]" />
            </span>
          </div>

          <div className="relative mt-auto pt-3">
            <h2 className="font-display text-[1.75rem] font-bold leading-[1.05] tracking-tight">{de ? 'Navigation See' : 'Lake Navigation'}</h2>
            <p className="home-sub mt-1 text-[13.5px] font-medium leading-tight">Regal 2750 · Lago Maggiore</p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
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

        {/* Karte 2: Navigation Meer · Segeln & Motoryacht */}
        <button
          type="button"
          onClick={onEnterMeer}
          data-testid="home-card-meer"
          className="home-card home-card-photo group relative flex min-h-[11rem] w-full flex-1 flex-col justify-between overflow-hidden rounded-[24px] p-4 text-left transition-transform active:scale-[0.985]"
        >
          <img
            src={import.meta.env.BASE_URL + 'images/card-meer.webp'}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="home-photo absolute inset-0 h-full w-full object-cover object-[62%_40%]"
          />
          <span className="home-scrim pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="relative flex items-start justify-between gap-3">
            <span className="home-eyebrow text-[11px] font-semibold uppercase tracking-[0.18em]">
              {de ? 'Navigation & Törn' : 'Navigation & Passage'}
            </span>
            <span className="home-chev grid size-9 shrink-0 place-items-center rounded-full" aria-hidden="true">
              <ChevronRight className="size-[18px]" />
            </span>
          </div>

          <div className="relative mt-auto pt-3">
            <h2 className="font-display text-[1.75rem] font-bold leading-[1.05] tracking-tight">{de ? 'Navigation Meer' : 'Sea Navigation'}</h2>
            <p className="home-sub mt-1 text-[13.5px] font-medium leading-tight">
              {de ? 'Segeln & Motoryacht · GPS' : 'Sailing & Motor Yacht · GPS'}
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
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

        {/* Karte 3: Tauchen · Weltweite Tauchplätze & Strömungen */}
        <button
          type="button"
          onClick={onEnterDive}
          data-testid="home-card-dive"
          className="home-card home-card-photo group relative flex min-h-[11rem] w-full flex-1 flex-col justify-between overflow-hidden rounded-[24px] bg-gradient-to-br from-[#022c3a] via-[#045d63] to-[#0b8a8e] p-4 text-left transition-transform active:scale-[0.985]"
        >
          {/* Ikonische Unterwasser-Lichtstrahlen & Riff-Silhouette */}
          <svg
            aria-hidden="true"
            viewBox="0 0 400 220"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
          >
            <defs>
              <linearGradient id="diveRay" x1="0.2" y1="0" x2="0.6" y2="1">
                <stop offset="0%" stopColor="#7ef9ff" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#022c3a" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="diveGlow" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#042f2e" stopOpacity="0.65" />
              </linearGradient>
            </defs>
            <rect width="400" height="220" fill="url(#diveGlow)" />
            <polygon points="75,0 135,0 90,220 20,220" fill="url(#diveRay)" />
            <polygon points="185,0 255,0 225,220 140,220" fill="url(#diveRay)" />
            <polygon points="295,0 355,0 340,220 265,220" fill="url(#diveRay)" />
            <path d="M0,188 Q65,165 130,178 T265,172 T400,184 L400,220 L0,220 Z" fill="#021f29" fillOpacity="0.55" />
            <path d="M0,202 Q90,184 185,196 T400,194 L400,220 L0,220 Z" fill="#01151d" fillOpacity="0.72" />
          </svg>
          <span className="home-scrim pointer-events-none absolute inset-0" aria-hidden="true" />

          <div className="relative flex items-start justify-between gap-3">
            <span className="home-eyebrow text-[11px] font-semibold uppercase tracking-[0.18em]">
              {de ? 'Tauchplätze & Strömung' : 'Dive Sites & Currents'}
            </span>
            <span className="home-chev grid size-9 shrink-0 place-items-center rounded-full" aria-hidden="true">
              <ChevronRight className="size-[18px]" />
            </span>
          </div>

          <div className="relative mt-auto pt-3">
            <h2 className="font-display text-[1.75rem] font-bold leading-[1.05] tracking-tight">{de ? 'Tauchen' : 'Diving'}</h2>
            <p className="home-sub mt-1 text-[13.5px] font-medium leading-tight">
              {de ? 'Weltweite Tauchplätze · Strömungen' : 'Global Dive Sites · Currents'}
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="home-pill">
                <Compass className="size-3.5 shrink-0 opacity-85" />
                {de ? 'Malediven-Pilot' : 'Maldives Pilot'}
              </span>
              <span className="home-pill">
                <Satellite className="size-3.5 shrink-0 opacity-85" />
                {de ? 'Satellit' : 'Satellite'}
              </span>
              <span className="home-pill">
                <Waves className="size-3.5 shrink-0 opacity-85" />
                {de ? 'Strömung 48h' : 'Currents 48h'}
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
