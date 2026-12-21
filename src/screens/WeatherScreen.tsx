import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  CloudRain,
  Fuel,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Thermometer,
  Waves,
  Wind,
} from 'lucide-react'
import { TideChart } from '../components/TideChart'
import { LakeHistoryCard } from '../components/LakeHistoryCard'
import {
  LOCARNO,
  SEA_WEATHER_MODELS,
  beaufort,
  cardinal,
  fetchLake,
  fetchLakeConditions,
  fetchLakeForecast,
  fetchRainViewerFrames,
  fetchSeaWeather,
  fetchTides,
  fetchWind,
  weatherEmoji,
  type LakeCondition,
  type LakeForecast,
  type LakeNow,
  type RadarFrame,
  type SeaWeatherData,
  type SeaWeatherModel,
  type TideData,
  type WindNow,
} from '../lib/liveData'
import { getWaterTemp } from '../lib/waterTemp'
import { I18N, type Lang } from '../lib/i18n'
import type { LatLon, Revier } from '../lib/geo'

interface WeatherScreenProps {
  revier: Revier
  lang: Lang
  seaSpot: LatLon
  seaModel: SeaWeatherModel
  onSeaModelChange: (m: SeaWeatherModel) => void
  onGoHome?: () => void
  onOpenChartLayer?: (layer: 'wind' | 'radar') => void
  tankSummary?: {
    hasCurrent: boolean
    currentPct: number | null
    currentLiters: number | null
    currentHours: number | null
  } | null
  onNewTrip?: () => void
}

export function WeatherScreen({
  revier,
  lang,
  seaSpot,
  seaModel,
  onSeaModelChange,
  onGoHome,
  onOpenChartLayer,
  tankSummary,
  onNewTrip,
}: WeatherScreenProps) {
  const t = I18N[lang]

  // Lago Maggiore state
  const [lagoWind, setLagoWind] = useState<WindNow | null>(null)
  const [lake, setLake] = useState<LakeNow | null>(null)
  const [waterTemp, setWaterTemp] = useState<{ value: number; source: 'alplakes' | 'estimate' } | null>(null)
  const [lakeConds, setLakeConds] = useState<LakeCondition[]>([])
  const [lakeForecast, setLakeForecast] = useState<LakeForecast | null>(null)
  const [lagoLoading, setLagoLoading] = useState(false)
  const [lagoError, setLagoError] = useState<string | null>(null)

  // Sea state
  const [seaWx, setSeaWx] = useState<SeaWeatherData | null>(null)
  const [tides, setTides] = useState<TideData | null>(null)
  const [radarFrames, setRadarFrames] = useState<RadarFrame[]>([])
  const [seaLoading, setSeaLoading] = useState(false)
  const [seaError, setSeaError] = useState<string | null>(null)
  const [simHour, setSimHour] = useState(0)
  const [simPlaying, setSimPlaying] = useState(false)

  // Collapsible 6-model comparison accordion
  const [modelsOpen, setModelsOpen] = useState(false)
  const [modelCompare, setModelCompare] = useState<
    Record<string, { windKn: number; gustKn: number; windDir: number; tempC: number; loading?: boolean }>
  >({})

  const loadLago = useCallback(async () => {
    setLagoLoading(true)
    setLagoError(null)
    try {
      const [w, l, wt, conds, fc] = await Promise.allSettled([
        fetchWind(LOCARNO),
        fetchLake(LOCARNO),
        getWaterTemp(),
        fetchLakeConditions(),
        fetchLakeForecast(),
      ])
      if (w.status === 'fulfilled') setLagoWind(w.value)
      if (l.status === 'fulfilled') setLake(l.value)
      if (wt.status === 'fulfilled') setWaterTemp(wt.value)
      if (conds.status === 'fulfilled') setLakeConds(conds.value)
      if (fc.status === 'fulfilled') setLakeForecast(fc.value)
      if (w.status === 'rejected' && fc.status === 'rejected') {
        setLagoError('Wetterdaten konnten nicht geladen werden.')
      }
    } finally {
      setLagoLoading(false)
    }
  }, [])

  const loadSea = useCallback(async () => {
    setSeaLoading(true)
    setSeaError(null)
    try {
      const [wx, td, rv] = await Promise.allSettled([
        fetchSeaWeather(seaSpot.lat, seaSpot.lon, seaModel),
        fetchTides(seaSpot.lat, seaSpot.lon),
        fetchRainViewerFrames(),
      ])
      if (wx.status === 'fulfilled') setSeaWx(wx.value)
      else setSeaError('Seewetter konnte nicht geladen werden.')
      if (td.status === 'fulfilled') setTides(td.value)
      if (rv.status === 'fulfilled') setRadarFrames(rv.value.frames)
    } finally {
      setSeaLoading(false)
    }
  }, [seaSpot.lat, seaSpot.lon, seaModel])

  useEffect(() => {
    if (revier === 'lago') loadLago()
    else loadSea()
  }, [revier, loadLago, loadSea])

  // Lazy-fetch all 6 Open-Meteo models when user opens the accordion
  useEffect(() => {
    if (revier !== 'sea' || !modelsOpen) return
    let cancelled = false
    Promise.allSettled(
      SEA_WEATHER_MODELS.map(async (m) => {
        const res = await fetchSeaWeather(seaSpot.lat, seaSpot.lon, m.id)
        return { id: m.id, wx: res }
      })
    ).then((results) => {
      if (cancelled) return
      const next: typeof modelCompare = {}
      for (const r of results) {
        if (r.status === 'fulfilled') {
          const c = r.value.wx.current
          next[r.value.id] = { windKn: c.windKn, gustKn: c.gustKn, windDir: c.windDir, tempC: c.tempC }
        }
      }
      setModelCompare(next)
    })
    return () => {
      cancelled = true
    }
  }, [revier, modelsOpen, seaSpot.lat, seaSpot.lon])

  useEffect(() => {
    if (!simPlaying || !seaWx?.hourly.length) return
    const id = window.setInterval(() => {
      setSimHour((h) => (h + 1) % seaWx.hourly.length)
    }, 800)
    return () => window.clearInterval(id)
  }, [simPlaying, seaWx?.hourly.length])

  if (revier === 'lago') {
    const levelColor =
      lagoWind?.level === 'bad'
        ? 'border-red-500/60 bg-red-500/10'
        : lagoWind?.level === 'warn'
          ? 'border-amber-500/60 bg-amber-500/10'
          : 'border-emerald-500/60 bg-emerald-500/10'

    const badgeColor =
      lagoWind?.level === 'bad'
        ? 'bg-red-600 text-white'
        : lagoWind?.level === 'warn'
          ? 'bg-amber-500 text-black'
          : 'bg-emerald-600 text-white'

    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-4xl">
        {/* Clean Native Top Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {onGoHome && (
              <button
                type="button"
                onClick={onGoHome}
                aria-label={lang === 'de' ? 'Zur Startseite' : 'Home'}
                className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink shadow-xs"
              >
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-accent">MY «Seeluft» · Ascona</p>
              <h1 className="truncate font-display text-2xl font-bold leading-tight">
                {lang === 'de' ? 'Abfahrt' : 'Departure'}
              </h1>
            </div>
          </div>
          <button
            type="button"
            onClick={loadLago}
            disabled={lagoLoading}
            aria-label={t.refresh}
            className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink shadow-xs"
          >
            <RefreshCw className={`size-4 ${lagoLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {lagoError && (
          <div className="rounded-2xl border border-red-500/50 bg-red-500/10 p-3.5 text-sm text-bad">{lagoError}</div>
        )}

        {/* Hero Wind-Ampel */}
        <div className={`rounded-3xl border p-5 shadow-xs ${levelColor}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${badgeColor}`}>
                {lagoWind?.headline ?? t.loading}
              </span>
              <p className="mt-2 text-sm font-medium text-ink">{lagoWind?.subline}</p>
              {lagoWind?.localContext && <p className="mt-1 text-xs text-muted">{lagoWind.localContext}</p>}
            </div>
            {lagoWind && (
              <div className="shrink-0 text-right font-mono-num">
                <div className="text-4xl font-bold leading-none">
                  {lagoWind.windKn} <span className="text-base font-normal text-muted">kn</span>
                </div>
                <div className="mt-1 text-xs text-muted">
                  Böen {lagoWind.gustKn} kn · {lagoWind.cardinal}
                </div>
              </div>
            )}
          </div>
          <p className="mt-3 text-[11px] text-muted">
            MeteoSwiss ICON-CH2 · Schwellen Motorboot: Mittelwind 16/22 kn · Böen 22/32 kn
          </p>
        </div>

        {/* 3 Key Departure KPIs: BAFU Pegel, Alplakes Wassertemp, Tank */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-xs">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
              <Waves className="size-3.5 text-accent" /> Pegel
            </div>
            <div className="mt-1.5 font-mono-num text-xl font-bold leading-tight">
              {lake?.levelMasl != null ? lake.levelMasl.toFixed(2) : '–'}
              <span className="ml-0.5 text-[11px] font-normal text-muted">m</span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-muted">
              BAFU 2022
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-xs">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
              <Thermometer className="size-3.5 text-teal" /> Wasser
            </div>
            <div className="mt-1.5 font-mono-num text-xl font-bold leading-tight">
              {waterTemp ? `${waterTemp.value.toFixed(1)}°` : '–'}
            </div>
            <p className="mt-0.5 truncate text-[10px] text-muted">
              {waterTemp?.source === 'alplakes' ? 'Alplakes Live' : 'Schätzung'}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-xs">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
              <Fuel className="size-3.5 text-accent" /> Tank
            </div>
            <div className="mt-1.5 font-mono-num text-xl font-bold leading-tight">
              {tankSummary?.hasCurrent && tankSummary.currentPct != null
                ? `${Math.round(tankSummary.currentPct)}%`
                : '–'}
            </div>
            <p className="mt-0.5 truncate text-[10px] text-muted">
              {tankSummary?.hasCurrent && tankSummary.currentLiters != null
                ? `${Math.round(tankSummary.currentLiters)} L`
                : 'Bordbuch'}
            </p>
          </div>
        </div>

        {/* Verlauf: Seepegel (30/90/360 Tage) und Wassertemperatur (Vorjahr vs. aktuelles Jahr) */}
        <LakeHistoryCard lang={lang} />

        {/* Prominent Full-Width Thumb-Zone CTA: + Fahrt eintragen */}
        {onNewTrip && (
          <button
            type="button"
            onClick={onNewTrip}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-base font-bold shadow-md transition-transform active:scale-[0.99]"
          >
            <Plus className="size-5" />
            {lang === 'de' ? 'Fahrt eintragen' : 'Log New Trip'}
          </button>
        )}

        {/* Quick Chart Layer Shortcuts */}
        {onOpenChartLayer && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenChartLayer('wind')}
              className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-3 text-xs font-semibold text-ink shadow-xs"
            >
              <Wind className="size-4 text-teal" />
              Windfeld auf Karte
            </button>
            <button
              type="button"
              onClick={() => onOpenChartLayer('radar')}
              className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-3 text-xs font-semibold text-ink shadow-xs"
            >
              <CloudRain className="size-4 text-accent" />
              Regenradar auf Karte
            </button>
          </div>
        )}

        {/* Stündlich & 3 Tage */}
        {lakeForecast && (
          <div className="space-y-4">
            <div className="rounded-3xl border border-line bg-surface p-4 shadow-xs">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">{t.forecastHourly}</h3>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {lakeForecast.hourly.map((h) => (
                  <div
                    key={h.time}
                    className="flex min-w-[74px] flex-col items-center rounded-2xl border border-line bg-surface-2 p-2.5 text-center font-mono-num text-xs"
                  >
                    <span className="text-muted">{h.time.slice(11, 16)}</span>
                    <span className="my-1 text-lg">{weatherEmoji(h.weatherCode)}</span>
                    <span className="font-bold">{h.tempC}°</span>
                    <span className="text-muted">{h.windKn}/{h.gustKn}</span>
                    <span className="text-[10px] text-teal">{h.precipProb}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-line bg-surface p-4 shadow-xs">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">{t.forecastDaily}</h3>
              <div className="mt-3 space-y-2">
                {lakeForecast.daily.map((d) => (
                  <div
                    key={d.date}
                    className="flex items-center justify-between rounded-2xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span>{weatherEmoji(d.weatherCode)}</span>
                      <span className="font-medium">{d.date}</span>
                    </div>
                    <div className="font-mono-num text-xs text-muted">
                      {d.tMin}° / <strong className="text-ink">{d.tMax}°</strong> · {d.windMaxKn}/{d.gustMaxKn} kn
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Seeweiter Wetterbericht (6 Punkte) */}
        {lakeConds.length > 0 && (
          <div className="rounded-3xl border border-line bg-surface p-4 shadow-xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted">{t.lakeWideWeather}</h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {lakeConds.map((c) => (
                <div key={c.name} className="rounded-2xl border border-line bg-surface-2 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{c.name}</span>
                    <span>{weatherEmoji(c.weatherCode)}</span>
                  </div>
                  <div className="mt-1 font-mono-num text-lg font-bold">{c.tempC}°C</div>
                  <div className="font-mono-num text-xs text-muted">
                    {c.windKn} kn (Böen {c.gustKn}) {cardinal(c.dirDeg)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  // MEER-MODUS: Briefing («Vor dem Ablegen»)
  const activeHour = seaWx?.hourly[simHour] ?? null
  const curWindKn = activeHour ? activeHour.windKn : (seaWx?.current.windKn ?? null)
  const curGustKn = activeHour ? activeHour.gustKn : (seaWx?.current.gustKn ?? null)
  const curDir = activeHour ? activeHour.windDir : (seaWx?.current.windDir ?? 0)
  const curWaveM = activeHour?.waveHeightM ?? seaWx?.current.waveHeightM ?? null
  const curWaveS = activeHour?.wavePeriodS ?? seaWx?.current.wavePeriodS ?? null
  const curTempC = activeHour?.tempC ?? seaWx?.current.tempC ?? null

  const seaAmpel =
    curWindKn == null
      ? { box: 'border-line bg-surface', badge: 'bg-surface-2 text-muted', label: t.loading }
      : curWindKn < 15 && (curGustKn ?? 0) < 22
        ? {
            box: 'border-emerald-500/50 bg-emerald-500/10',
            badge: 'bg-emerald-600 text-white',
            label: lang === 'de' ? 'Grün · Ruhige Bedingungen' : 'Green · Calm Conditions',
          }
        : curWindKn < 24 && (curGustKn ?? 0) < 32
          ? {
              box: 'border-amber-500/50 bg-amber-500/10',
              badge: 'bg-amber-500 text-black',
              label: lang === 'de' ? 'Gelb · Frischer Wind' : 'Amber · Fresh Breeze',
            }
          : {
              box: 'border-red-500/50 bg-red-500/10',
              badge: 'bg-red-600 text-white',
              label: lang === 'de' ? 'Rot · Starkwind / Warnung' : 'Red · Strong Wind Warning',
            }

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-4xl">
      {/* Clean Native Top Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              aria-label={lang === 'de' ? 'Zur Startseite' : 'Home'}
              className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink shadow-xs"
            >
              <ArrowLeft className="size-5" />
            </button>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-accent">{t.beforeDeparture}</p>
            <h1 className="truncate font-display text-2xl font-bold leading-tight">
              Briefing · {seaSpot.lat.toFixed(2)}°N {seaSpot.lon.toFixed(2)}°E
            </h1>
          </div>
        </div>
        <button
          type="button"
          onClick={loadSea}
          disabled={seaLoading}
          aria-label={t.refresh}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink shadow-xs"
        >
          <RefreshCw className={`size-4 ${seaLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {seaError && (
        <div className="rounded-2xl border border-red-500/50 bg-red-500/10 p-3.5 text-sm text-bad">{seaError}</div>
      )}

      {/* Hero Wind-Ampel Card */}
      <div className={`rounded-3xl border p-5 shadow-xs ${seaAmpel.box}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${seaAmpel.badge}`}>
              {seaAmpel.label}
            </span>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-4xl font-bold leading-none">{curWindKn ?? '–'}</span>
              <span className="text-base text-muted">kn</span>
              <span className="text-sm font-semibold text-ink">
                {curWindKn != null ? `· ${beaufort(curWindKn)} Bft · ${cardinal(curDir)}` : ''}
              </span>
            </div>
            <p className="mt-1 font-mono-num text-xs text-muted">
              {t.gusts}: {curGustKn ?? '–'} kn · {Math.round(curDir)}°
              {curTempC != null ? ` · ${curTempC}°C` : ''}
            </p>
          </div>

          <div className="shrink-0 space-y-1.5 text-right font-mono-num">
            <div className="rounded-2xl bg-surface/80 px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-muted">{t.waves}</div>
              <div className="text-lg font-bold">{curWaveM != null ? `${curWaveM.toFixed(1)} m` : '–'}</div>
              {curWaveS != null && <div className="text-[10px] text-muted">{curWaveS.toFixed(1)} s</div>}
            </div>
          </div>
        </div>

        {/* Quick Chart Layer Shortcuts */}
        {onOpenChartLayer && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onOpenChartLayer('wind')}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface/90 px-3 text-xs font-semibold text-ink"
            >
              <Wind className="size-3.5 text-teal" />
              Windfeld (Karte)
            </button>
            <button
              type="button"
              onClick={() => onOpenChartLayer('radar')}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface/90 px-3 text-xs font-semibold text-ink"
            >
              <CloudRain className="size-3.5 text-accent" />
              Radar {radarFrames.length > 0 ? `(${radarFrames.length})` : ''}
            </button>
          </div>
        )}
      </div>

      {/* Gezeiten-Kurve (24h) */}
      <TideChart tides={tides} loading={seaLoading} onRefresh={loadSea} />

      {/* Stündliche Prognose (72h Slider + Horizontal Strip) */}
      {seaWx && seaWx.hourly.length > 0 && (
        <div className="rounded-3xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSimPlaying((p) => !p)}
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent"
                aria-label={simPlaying ? 'Pause' : 'Play'}
              >
                {simPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
              </button>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted">{t.simulation72h}</div>
                <div className="font-mono-num text-xs font-semibold">
                  +{simHour} h · {activeHour?.time.replace('T', ' ')} · {activeHour ? weatherEmoji(activeHour.weatherCode) : ''}{' '}
                  {activeHour?.tempC}°C
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSimPlaying(false)
                setSimHour(0)
              }}
              className="min-h-9 rounded-xl border border-line px-3 text-xs font-semibold"
            >
              Jetzt
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={seaWx.hourly.length - 1}
            value={simHour}
            onChange={(e) => {
              setSimPlaying(false)
              setSimHour(Number(e.target.value))
            }}
            className="mt-3 w-full accent-[var(--accent)]"
          />

          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {seaWx.hourly.filter((_, i) => i % 3 === 0).map((h, idx) => {
              const hourIndex = idx * 3
              const selected = Math.abs(simHour - hourIndex) <= 1
              return (
                <button
                  type="button"
                  key={h.time}
                  onClick={() => {
                    setSimPlaying(false)
                    setSimHour(hourIndex)
                  }}
                  className={`min-w-[72px] rounded-2xl border p-2.5 text-center font-mono-num text-xs ${
                    selected ? 'border-[var(--accent)] bg-surface-2 font-bold' : 'border-line bg-surface'
                  }`}
                >
                  <div className="text-muted">{h.time.slice(11, 16)}</div>
                  <div className="my-0.5 text-base">{weatherEmoji(h.weatherCode)}</div>
                  <div>{h.windKn} kn</div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Collapsible 6 Wetter-Modelle vergleichen */}
      <div className="rounded-3xl border border-line bg-surface shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setModelsOpen((o) => !o)}
          aria-expanded={modelsOpen}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left"        >
          <div className="flex items-center gap-2.5">
            <Layers className="size-4 text-accent" />
            <div>
              <div className="text-sm font-bold text-ink">
                {lang === 'de' ? '6 Wetter-Modelle vergleichen' : 'Compare 6 Weather Models'}
              </div>
              <div className="text-xs text-muted">
                Aktiv: {SEA_WEATHER_MODELS.find((m) => m.id === seaModel)?.label ?? seaModel}
              </div>
            </div>
          </div>
          <ChevronDown className={`size-5 text-muted transition-transform ${modelsOpen ? 'rotate-180' : ''}`} />
        </button>

        {modelsOpen && (
          <div className="border-t border-line p-4 space-y-2">
            {SEA_WEATHER_MODELS.map((m) => {
              const cmp = modelCompare[m.id]
              const active = seaModel === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSeaModelChange(m.id)}
                  className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-left text-xs transition-colors ${
                    active ? 'border-[var(--accent)] bg-accent font-bold' : 'border-line bg-surface-2 text-ink'
                  }`}
                >
                  <span>{m.label}</span>
                  <span className="font-mono-num">
                    {cmp ? `${cmp.windKn} / ${cmp.gustKn} kn · ${cardinal(cmp.windDir)} · ${cmp.tempC}°C` : '…'}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
