import { useEffect, useMemo, useState } from 'react'
import {
  Anchor,
  ChevronRight,
  Compass,
  Download,
  Droplets,
  Fuel,
  Moon,
  Ship,
  Sun,
  Sunrise,
  Thermometer,
  Waves,
  X,
  Wind,
} from 'lucide-react'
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
  const [seaWind, setSeaWind] = useState<{ kn: number; dir: number; waveM: number | null } | null>(null)
  const [lagoWind, setLagoWind] = useState<WindNow | null>(null)
  const [lake, setLake] = useState<LakeNow | null>(null)
  const [waterTemp, setWaterTemp] = useState<number | null>(null)
  const [waterSrc, setWaterSrc] = useState<'alplakes-live' | 'alplakes' | null>(null)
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
        if (!cancelled && wt) {
          setWaterTemp(wt.value)
          setWaterSrc(wt.source)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [seaSpot.lat, seaSpot.lon, seaModel])

  const ModeIcon = mode === 'day' ? Sun : mode === 'dusk' ? Sunrise : Moon
  const modeLabel =
    mode === 'day'
      ? lang === 'de' ? 'Hell' : 'Day'
      : mode === 'dusk'
        ? lang === 'de' ? 'Dämmerung' : 'Dusk'
        : lang === 'de' ? 'Nacht' : 'Night'

  const lagoAmpel =
    lagoWind == null
      ? { text: 'text-muted', dot: 'bg-muted', label: 'MeteoSwiss …' }
      : lagoWind.level === 'good'
        ? { text: 'text-good', dot: 'bg-good', label: `${lagoWind.windKn} kn · ${lang === 'de' ? 'Ruhig' : 'Calm'}` }
        : lagoWind.level === 'warn'
          ? { text: 'text-warn', dot: 'bg-warn', label: `${lagoWind.windKn} kn · ${lang === 'de' ? 'Mässig' : 'Moderate'}` }
          : { text: 'text-bad', dot: 'bg-bad', label: `${lagoWind.windKn} kn · ${lang === 'de' ? 'Starkwind' : 'Strong'}` }

  const seaAmpel =
    seaWind == null
      ? { dot: 'bg-muted', label: 'Wetter …' }
      : seaWind.kn < 15
        ? { dot: 'bg-good', label: `${Math.round(seaWind.kn)} kn ${cardinal(seaWind.dir)}` }
        : seaWind.kn < 25
          ? { dot: 'bg-warn', label: `${Math.round(seaWind.kn)} kn ${cardinal(seaWind.dir)}` }
          : { dot: 'bg-bad', label: `${Math.round(seaWind.kn)} kn ${cardinal(seaWind.dir)}` }

  return (
    <div className="flex h-dvh w-full flex-col overflow-y-auto bg-app text-ink">
      {/* Subtle Top Bar */}
      <header className="mx-auto flex w-full max-w-xl shrink-0 items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-2">
        <div className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-accent shadow-xs">
            <Compass className="size-5" />
          </div>
          <div>
            <div className="font-display text-xl font-bold leading-none tracking-wide">MARINE</div>
            <div className="text-[11px] font-medium text-muted">marine.mb73.ch</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onLangChange(lang === 'de' ? 'en' : 'de')}
            aria-label="Sprache wechseln"
            className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-3 font-mono-num text-xs font-bold text-ink shadow-xs"
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={onCycleMode}
            aria-label="Darstellung wechseln"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink shadow-xs"
          >
            <ModeIcon className="size-4 text-accent" />
            <span>{modeLabel}</span>
          </button>
        </div>
      </header>

      {/* Main Launcher Content */}
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-5 px-5 py-6 pb-[max(2rem,env(safe-area-inset-bottom,0px))]">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-widest text-accent">
            {lang === 'de' ? 'Revier wählen' : 'Choose Area'}
          </p>
          <h1 className="font-display text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {lang === 'de' ? 'Wohin geht es heute?' : 'Where are we heading?'}
          </h1>
        </div>

        {/* Card 1: Meer · Navigation & Törn */}
        <button
          type="button"
          onClick={onEnterMeer}
          className="group relative flex w-full flex-col gap-4 rounded-3xl border border-line bg-surface p-5 text-left shadow-md transition-transform active:scale-[0.99] hover:border-[var(--accent)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="grid size-13 shrink-0 place-items-center rounded-2xl bg-accent shadow-sm">
                <Waves className="size-7" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold leading-tight text-ink">
                  {lang === 'de' ? 'Meer · Navigation & Törn' : 'Sea · Navigation & Passage'}
                </h2>
                <p className="mt-0.5 text-xs font-medium text-muted">
                  {lang === 'de'
                    ? 'Segeln · GPS-Position · Seekarte · Weltweit'
                    : 'Sailing · GPS Position · Sea Chart · Worldwide'}
                </p>
              </div>
            </div>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-ink transition-colors group-hover:bg-accent">
              <ChevronRight className="size-5" />
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-1.5 font-mono-num text-xs font-semibold text-ink">
              <span className={`size-2 rounded-full ${seaAmpel.dot}`} />
              <Wind className="size-3.5 text-teal" />
              {seaAmpel.label}
            </span>
            {seaWind?.waveM != null && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-1.5 font-mono-num text-xs font-semibold text-ink">
                <Waves className="size-3.5 text-accent" />
                {seaWind.waveM.toFixed(1)} m
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-1.5 font-mono-num text-xs font-semibold text-muted">
              <Ship className="size-3.5 text-accent" />
              {seaSpot.lat.toFixed(2)}°N {seaSpot.lon.toFixed(2)}°E
            </span>
          </div>
        </button>

        {/* Card 2: Lago Maggiore · Regal 2750 */}
        <button
          type="button"
          onClick={onEnterLago}
          className="group relative flex w-full flex-col gap-4 rounded-3xl border border-line bg-surface p-5 text-left shadow-md transition-transform active:scale-[0.99] hover:border-[var(--accent)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="grid size-13 shrink-0 place-items-center rounded-2xl border border-line bg-surface-2 text-teal shadow-xs">
                <Anchor className="size-7" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold leading-tight text-ink">
                  Lago Maggiore · Regal 2750
                </h2>
                <p className="mt-0.5 text-xs font-medium text-muted">
                  {lang === 'de'
                    ? 'Eigenes Boot · Briefing · See-Karte · Bordbuch'
                    : 'Own Boat · Briefing · Lake Chart · Logbook'}
                </p>
              </div>
            </div>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-ink transition-colors group-hover:bg-accent">
              <ChevronRight className="size-5" />
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-surface-2 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">Wind</div>
              <div className={`mt-0.5 inline-flex items-center gap-1.5 font-mono-num text-sm font-bold ${lagoAmpel.text}`}>
                <span className={`size-2 rounded-full ${lagoAmpel.dot}`} />
                {lagoAmpel.label}
              </div>
            </div>
            <div className="rounded-2xl bg-surface-2 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                {lang === 'de' ? 'Pegel · BAFU' : 'Level · FOEN'}
              </div>
              <div className="mt-0.5 inline-flex items-center gap-1.5 font-mono-num text-sm font-bold text-ink">
                <Droplets className="size-3.5 text-accent" />
                {lake?.levelMasl != null ? `${lake.levelMasl.toFixed(2)} m` : lakeErr ? '–' : '…'}
              </div>
            </div>
            <div className="rounded-2xl bg-surface-2 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                {lang === 'de' ? 'Wasser' : 'Water'}
                {waterSrc ? ' · Alplakes' : ''}
              </div>
              <div className="mt-0.5 inline-flex items-center gap-1.5 font-mono-num text-sm font-bold text-ink">
                <Thermometer className="size-3.5 text-teal" />
                {waterTemp != null ? `${lang === 'de' ? waterTemp.toFixed(1).replace('.', ',') : waterTemp.toFixed(1)} °C` : '–'}
              </div>
            </div>
            <div className="rounded-2xl bg-surface-2 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted">Tank</div>
              <div className="mt-0.5 inline-flex items-center gap-1.5 font-mono-num text-sm font-bold text-ink">
                <Fuel className="size-3.5 text-accent" />
                {tank.hasCurrent && tank.currentPct != null && tank.currentLiters != null
                  ? `${Math.round(tank.currentPct)}% (${Math.round(tank.currentLiters)} L)`
                  : '–'}
              </div>
            </div>
          </div>
        </button>

        {!pwaDismissed && (
          <div
            data-testid="pwa-install-banner"
            className="flex items-center justify-between gap-2.5 rounded-2xl border border-line bg-surface px-3.5 py-2.5 shadow-xs"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <Download className="size-3.5 shrink-0 text-accent" />
                {lang === 'de' ? 'Als App installieren' : 'Install as App'}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">
                {installPrompt
                  ? lang === 'de'
                    ? 'Vollbild ohne Adressleiste & Offline-Karten.'
                    : 'Full-screen without address bar & offline charts.'
                  : lang === 'de'
                    ? 'Im Browser teilen → «Zum Home-Bildschirm» für Vollbild ohne Adressleiste.'
                    : 'Tap Share → "Add to Home Screen" for full-screen mode.'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {installPrompt && (
                <button
                  type="button"
                  onClick={triggerInstall}
                  className="min-h-8 rounded-xl bg-accent px-3 text-xs font-bold text-[var(--accent-fg)]"
                >
                  {lang === 'de' ? 'Installieren' : 'Install'}
                </button>
              )}
              <button
                type="button"
                onClick={dismissPwa}
                aria-label={lang === 'de' ? 'Schliessen' : 'Dismiss'}
                className="grid size-8 place-items-center rounded-xl text-muted hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        )}

        <p className="pt-1 text-center text-xs font-medium text-muted">
          {lang === 'de'
            ? 'Open Waters · MeteoSwiss · BAFU · OpenSeaMap · Bordbuch'
            : 'Open Waters · MeteoSwiss · FOEN · OpenSeaMap · Logbook'}
        </p>
      </main>
    </div>
  )
}
