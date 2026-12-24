import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  CloudRain,
  Fuel,
  Plus,
  RefreshCw,
  Thermometer,
  Waves,
  Wind,
} from 'lucide-react'
import { TideChart } from '../components/TideChart'
import { LakeHistoryCard } from '../components/LakeHistoryCard'
import { LagoDailyForecastCard, LagoRainTodayCard, LagoWindTodayCard } from '../components/LagoBriefingCards'
import { WindHistoryCard } from '../components/WindHistoryCard'
import { fetchLagoBriefing, weatherLabel, type LagoBriefingData } from '../lib/lagoBriefing'
import { fetchLagoStormStatus, type LagoStormStatus } from '../lib/lagoWarning'
import { SeaMeteogram } from '../components/SeaMeteogram'
import { ModelCompareCard } from '../components/ModelCompareCard'
import {
  computePressureTrend,
  evaluateSailingStatus,
  fetchMultiModelForecast,
  findBestWeatherWindow,
  type MultiModelData,
} from '../lib/seaBriefing'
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
  const [waterTemp, setWaterTemp] = useState<{ value: number; source: 'alplakes-live' | 'alplakes' } | null>(null)
  const [lakeConds, setLakeConds] = useState<LakeCondition[]>([])
  const [lakeForecast, setLakeForecast] = useState<LakeForecast | null>(null)
  const [lagoLoading, setLagoLoading] = useState(false)
  const [stormStatus, setStormStatus] = useState<LagoStormStatus | null>(null)
  const [briefing, setBriefing] = useState<LagoBriefingData | null>(null)
  const [lagoError, setLagoError] = useState<string | null>(null)

  // Sea state
  const [seaWx, setSeaWx] = useState<SeaWeatherData | null>(null)
  const [tides, setTides] = useState<TideData | null>(null)
  const [radarFrames, setRadarFrames] = useState<RadarFrame[]>([])
  const [seaLoading, setSeaLoading] = useState(false)
  const [seaError, setSeaError] = useState<string | null>(null)
  const [multiModel, setMultiModel] = useState<MultiModelData | null>(null)
  const [multiLoading, setMultiLoading] = useState(false)
  const [multiError, setMultiError] = useState<string | null>(null)

  useEffect(() => {
    if (revier !== 'lago') return
    const ctrl = new AbortController()
    fetchLagoStormStatus(lagoWind?.gustKn ?? null, ctrl.signal)
      .then((s) => setStormStatus(s))
      .catch(() => undefined)
    return () => ctrl.abort()
  }, [revier, lagoWind?.gustKn])

  const loadLago = useCallback(async () => {
    setLagoLoading(true)
    setLagoError(null)
    try {
      const [w, l, wt, conds, fc, br] = await Promise.allSettled([
        fetchWind(LOCARNO),
        fetchLake(LOCARNO),
        getWaterTemp(),
        fetchLakeConditions(),
        fetchLakeForecast(),
        fetchLagoBriefing(),
      ])
      if (br.status === 'fulfilled') setBriefing(br.value)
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

  const loadMultiModel = useCallback(async () => {
    setMultiLoading(true)
    setMultiError(null)
    try {
      const mm = await fetchMultiModelForecast(seaSpot.lat, seaSpot.lon)
      setMultiModel(mm)
    } catch {
      setMultiError(lang === 'de' ? 'Modellvergleich konnte nicht geladen werden.' : 'Model comparison could not be loaded.')
    } finally {
      setMultiLoading(false)
    }
  }, [seaSpot.lat, seaSpot.lon, lang])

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
      else setSeaError(lang === 'de' ? 'Seewetter konnte nicht geladen werden.' : 'Marine weather could not be loaded.')
      if (td.status === 'fulfilled') setTides(td.value)
      if (rv.status === 'fulfilled') setRadarFrames(rv.value.frames)
    } finally {
      setSeaLoading(false)
    }
  }, [seaSpot.lat, seaSpot.lon, seaModel, lang])

  useEffect(() => {
    if (revier === 'lago') loadLago()
    else loadSea()
  }, [revier, loadLago, loadSea])

  // Alle 6 Open-Meteo Modelle in einem einzigen Abruf laden
  useEffect(() => {
    if (revier !== 'sea') return
    loadMultiModel()
  }, [revier, loadMultiModel])

  const seaAnalysis = useMemo(() => findBestWeatherWindow(seaWx?.hourly ?? []), [seaWx])
  const pressureTrend = useMemo(
    () => computePressureTrend(seaWx?.current.pressureHpa, seaWx?.hourly ?? []),
    [seaWx]
  )

  if (revier === 'lago') {
    const levelColor =
      lagoWind?.level === 'bad'
        ? 'border-bad/60'
        : lagoWind?.level === 'warn'
          ? 'border-warn/60'
          : 'border-line'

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
              <p className="text-[11px] font-bold uppercase tracking-wider text-accent">Regal 2750 · Ascona</p>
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
        <div className={`rounded-3xl border bg-surface p-5 shadow-xs ${levelColor}`} data-testid="lago-now-card">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                <span className="grid size-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-[var(--accent-fg)]">1</span>
                {lang === 'de' ? 'Seewetter aktuell (heute)' : 'Current lake weather (today)'}
              </p>
              <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${badgeColor}`}>
                {lagoWind?.headline ?? t.loading}
              </span>
              {briefing?.current.tempC != null && (
                <p className="mt-2 font-mono-num text-sm font-bold text-ink" data-testid="lago-now-weather">
                  <span aria-hidden="true">{briefing.current.weatherCode != null ? weatherEmoji(briefing.current.weatherCode) + ' ' : ''}</span>
                  {briefing.current.tempC} °C · {weatherLabel(briefing.current.weatherCode, lang === 'de')}
                </p>
              )}
              <p className="mt-1 text-sm font-medium text-ink">{lagoWind?.subline}</p>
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

        {/* Sturmwarnung Lago Maggiore (MeteoSwiss SMN OTL/MAG + ICON-CH2 + offizieller Link) */}
        {stormStatus && (
          <div
            data-testid="lago-storm-banner"
            className={
              'flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs shadow-xs ' +
              (stormStatus.level === 'storm'
                ? 'tone-bad'
                : stormStatus.level === 'strong_wind'
                  ? 'tone-warn'
                  : 'tone-good')
            }
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-bold">
                {stormStatus.level === 'none' ? (
                  <ShieldCheck className="size-4 shrink-0" />
                ) : (
                  <AlertTriangle className="size-4 shrink-0" />
                )}
                <span>
                  {stormStatus.level === 'storm'
                    ? lang === 'de'
                      ? 'Sturm-Indikator (90/min Schwelle)'
                      : 'Storm indicator (90/min threshold)'
                    : stormStatus.level === 'strong_wind'
                      ? lang === 'de'
                        ? 'Starkwind-Indikator (40/min Schwelle)'
                        : 'Strong-wind indicator (40/min threshold)'
                      : lang === 'de'
                        ? 'Keine Starkwind-/Sturm-Anzeichen'
                        : 'No strong-wind or storm signs'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] font-medium">
                {stormStatus.peakGustKn != null && stormStatus.peakStation
                  ? `${stormStatus.peakStation}: Böen ${stormStatus.peakGustKn} kn`
                  : ''}
                {stormStatus.peakGustKn != null && stormStatus.forecastGustKn != null ? ' · ' : ''}
                {stormStatus.forecastGustKn != null ? `ICON-CH2: ${stormStatus.forecastGustKn} kn` : ''}
                {' · '}
                {stormStatus.sourceLabel}
              </p>
            </div>
            <a
              href={stormStatus.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px] font-bold text-ink"
            >
              MeteoSwiss
              <ExternalLink className="size-3" />
            </a>
          </div>
        )}

        {/* 2. Windentwicklung heute */}
        {briefing && <LagoWindTodayCard data={briefing} lang={lang} />}

        {/* Gemessener Wind der letzten 72 h / 7 T / 30 T (MeteoSwiss SMN) als Referenz */}
        <WindHistoryCard lang={lang} />

        {/* 3. Niederschlag & Gewitter heute + Sprung zum Regenradar */}
        {briefing && (
          <LagoRainTodayCard
            data={briefing}
            lang={lang}
            onOpenRadar={onOpenChartLayer ? () => onOpenChartLayer('radar') : undefined}
          />
        )}

        {/* 4. Prognose naechste Tage */}
        {briefing && <LagoDailyForecastCard data={briefing} lang={lang} />}

        {/* 5. See & Boot: Pegel, Wasser, Tank, Verlauf, Fahrt eintragen */}
        <h2 className="flex items-center gap-2 px-1 pt-2 text-xs font-bold uppercase tracking-wider text-muted" data-testid="lago-see-boot">
          <span className="grid size-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-[var(--accent-fg)]">5</span>
          {lang === 'de' ? 'See & Boot' : 'Lake & boat'}
        </h2>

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
              {waterTemp ? `${lang === 'de' ? waterTemp.value.toFixed(1).replace('.', ',') : waterTemp.value.toFixed(1)}°` : '–'}
            </div>
            <p className="mt-0.5 truncate text-[10px] text-muted">
              {waterTemp ? (waterTemp.source === 'alplakes-live' ? 'Alplakes Live' : 'Alplakes') : '–'}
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

  // MEER-MODUS: Skipper-Briefing (Entscheidungsorientiert)
  const de = lang === 'de'
  const curWindKn = seaWx?.current.windKn ?? null
  const curGustKn = seaWx?.current.gustKn ?? null
  const curDir = seaWx?.current.windDir ?? 0
  const curWaveM = seaWx?.current.waveHeightM ?? null
  const curWaveS = seaWx?.current.wavePeriodS ?? null
  const curTempC = seaWx?.current.tempC ?? null

  const sailingLevel = evaluateSailingStatus(curWindKn, curGustKn, curWaveM, pressureTrend.fastDrop)

  const seaAmpel =
    curWindKn == null
      ? { box: 'border-line bg-surface', badge: 'bg-surface-2 text-muted', label: t.loading }
      : sailingLevel === 'good'
        ? {
            box: 'border-emerald-500/45 bg-emerald-500/8',
            badge: 'bg-emerald-600 text-white',
            label: de ? 'Gut · Ruhige Bedingungen' : 'Good · Calm Conditions',
          }
        : sailingLevel === 'moderate'
          ? {
              box: 'border-amber-500/50 bg-amber-500/10',
              badge: 'bg-amber-500 text-black',
              label: de ? 'Mässig · Frischer Wind / Welle' : 'Moderate · Fresh Wind / Wave',
            }
          : {
              box: 'border-red-500/55 bg-red-500/10',
              badge: 'bg-red-600 text-white',
              label: de ? 'Vorsicht · Starkwind / Hohe Welle' : 'Caution · Strong Wind / Rough Sea',
            }

  const fmtDayTime = (iso: string) => {
    const dk = iso.slice(0, 10)
    const todayKey = seaWx?.hourly[0]?.time.slice(0, 10)
    const tomKey = seaAnalysis.days[1]?.dateKey
    const wk = (de ? ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])[
      new Date(Date.UTC(...(dk.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))) as [number, number, number]))).getUTCDay()
    ]
    const dayPrefix = dk === todayKey ? (de ? 'Heute' : 'Today') : dk === tomKey ? (de ? 'Morgen' : 'Tomorrow') : wk
    return `${dayPrefix} ${iso.slice(11, 16)}`
  }

  const activeModelLabel = SEA_WEATHER_MODELS.find((m) => m.id === seaModel)?.label ?? seaModel
  const updatedStr = seaWx
    ? new Date(seaWx.fetchedAt).toLocaleTimeString(de ? 'de-CH' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-4xl">
      {/* Kopfzeile */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              aria-label={de ? 'Zur Startseite' : 'Home'}
              className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink shadow-xs"
            >
              <ArrowLeft className="size-5" />
            </button>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-accent">
              {t.beforeDeparture} · {activeModelLabel}
            </p>
            <h1 className="truncate font-display text-2xl font-bold leading-tight">
              Briefing · {seaSpot.lat.toFixed(2)}°N {seaSpot.lon.toFixed(2)}°E
            </h1>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            loadSea()
            loadMultiModel()
          }}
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

      {/* 1. Segel-Ampel & Bestes Wetterfenster */}
      <section className={`rounded-3xl border p-4 shadow-xs ${seaAmpel.box}`} data-testid="skipper-hero">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${seaAmpel.badge}`}>
            {seaAmpel.label}
          </span>
          <span className="font-mono-num text-[11px] text-muted">
            {curTempC != null ? `${curTempC}°C · ` : ''}
            {updatedStr ? (de ? `Stand ${updatedStr}` : `Updated ${updatedStr}`) : ''}
          </span>
        </div>

        {/* 4 kompakte Skipper-KPIs */}
        <div className="mt-3 grid grid-cols-2 gap-2 font-mono-num sm:grid-cols-4" data-testid="skipper-kpis">
          <div className="min-w-0 rounded-2xl border border-line/70 bg-surface/90 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">{de ? 'Wind' : 'Wind'}</div>
            <div className="mt-1 text-2xl font-bold leading-none text-ink">
              {curWindKn ?? '–'}
              <span className="ml-0.5 text-[11px] font-normal text-muted">kn</span>
            </div>
            <div className="mt-1 flex items-center gap-0.5 whitespace-nowrap text-[11px] text-muted">
              <span
                className="inline-block"
                style={{ transform: `rotate(${(curDir + 180) % 360}deg)` }}
                aria-hidden="true"
              >
                ↑
              </span>
              <span>{curWindKn != null ? `${cardinal(curDir)} · ${beaufort(curWindKn)} Bft` : '–'}</span>
            </div>
          </div>

          <div className="min-w-0 rounded-2xl border border-line/70 bg-surface/90 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">{t.gusts}</div>
            <div className="mt-1 text-2xl font-bold leading-none text-ink">
              {curGustKn ?? '–'}
              <span className="ml-0.5 text-[11px] font-normal text-muted">kn</span>
            </div>
            <div className="mt-1 text-[11px] text-muted">{Math.round(curDir)}°</div>
          </div>

          <div className="min-w-0 rounded-2xl border border-line/70 bg-surface/90 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">{t.waves}</div>
            <div className="mt-1 text-2xl font-bold leading-none text-ink">
              {curWaveM != null ? (de ? curWaveM.toFixed(1).replace('.', ',') : curWaveM.toFixed(1)) : '–'}
              <span className="ml-0.5 text-[11px] font-normal text-muted">m</span>
            </div>
            <div className="mt-1 text-[11px] text-muted">
              {curWaveS != null ? `${de ? curWaveS.toFixed(1).replace('.', ',') : curWaveS.toFixed(1)} s` : '–'}
            </div>
          </div>

          <div
            className={
              'min-w-0 rounded-2xl border p-3 ' +
              (pressureTrend.fastDrop
                ? 'border-red-500/60 bg-red-500/15'
                : 'border-line/70 bg-surface/90')
            }
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">{de ? 'Druck' : 'Press.'}</div>
            <div className="mt-1 text-2xl font-bold leading-none text-ink">
              {pressureTrend.currentHpa != null ? Math.round(pressureTrend.currentHpa) : '–'}
            </div>
            <div
              className={
                'mt-1 whitespace-nowrap text-[11px] font-semibold ' +
                (pressureTrend.fastDrop ? 'text-red-600' : 'text-muted')
              }
            >
              {pressureTrend.arrow}{' '}
              {pressureTrend.delta3h != null
                ? `${pressureTrend.delta3h > 0 ? '+' : ''}${de ? pressureTrend.delta3h.toFixed(1).replace('.', ',') : pressureTrend.delta3h.toFixed(1)}`
                : 'hPa'}
            </div>
          </div>
        </div>

        {/* Bestes Wetterfenster (72 h) & Boeenspitze */}
        {seaWx && seaWx.hourly.length > 0 && (
          <div className="mt-3 space-y-1.5 rounded-2xl border border-line/70 bg-surface/90 p-3 text-xs" data-testid="best-window-box">
            {seaAnalysis.bestWindow ? (
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    {de ? 'Bestes Wetterfenster (72 h)' : 'Best Weather Window (72 h)'}
                  </div>
                  <div className="font-mono-num font-bold text-ink">
                    {fmtDayTime(seaAnalysis.bestWindow.startTime)}–{seaAnalysis.bestWindow.endTime.slice(11, 16)} ·{' '}
                    {seaAnalysis.bestWindow.windMinKn === seaAnalysis.bestWindow.windMaxKn ? seaAnalysis.bestWindow.windMinKn : `${seaAnalysis.bestWindow.windMinKn}–${seaAnalysis.bestWindow.windMaxKn}`} kn
                    {seaAnalysis.bestWindow.waveMaxM != null
                      ? ` · ${de ? 'Welle' : 'Wave'} ${de ? seaAnalysis.bestWindow.waveMaxM.toFixed(1).replace('.', ',') : seaAnalysis.bestWindow.waveMaxM.toFixed(1)} m`
                      : ''}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
                <div className="font-semibold text-ink">
                  {de ? 'Kein ruhiges Wetterfenster in den nächsten 72 h.' : 'No calm weather window in the next 72 h.'}
                </div>
              </div>
            )}

            {seaAnalysis.peakSquall && (
              <div className="flex items-center gap-2 border-t border-line/60 pt-1.5 font-mono-num text-[11px]">
                <AlertTriangle
                  className={
                    'size-3.5 shrink-0 ' +
                    (seaAnalysis.peakSquall.isAlert ? 'text-amber-500' : 'text-muted')
                  }
                />
                <span className="shrink-0 whitespace-nowrap text-muted">{de ? 'Spitze 72 h:' : '72 h peak:'}</span>
                <span className="font-bold text-ink">
                  {fmtDayTime(seaAnalysis.peakSquall.time)} · {de ? 'Böen' : 'Gusts'} {seaAnalysis.peakSquall.gustKn} kn{' '}
                  {cardinal(seaAnalysis.peakSquall.windDir)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Karten-Schnellzugriff */}
        {onOpenChartLayer && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onOpenChartLayer('wind')}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface/90 px-3 text-xs font-semibold text-ink"
            >
              <Wind className="size-3.5 text-teal" />
              {de ? 'Windfeld (Karte)' : 'Wind Field (Chart)'}
            </button>
            <button
              type="button"
              onClick={() => onOpenChartLayer('radar')}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface/90 px-3 text-xs font-semibold text-ink"
            >
              <CloudRain className="size-3.5 text-accent" />
              {de ? 'Radar' : 'Radar'} {radarFrames.length > 0 ? `(${radarFrames.length})` : ''}
            </button>
          </div>
        )}
      </section>

      {/* 2. Echtes 72h-Skipper-Meteogramm */}
      {seaWx && seaWx.hourly.length > 0 && (
        <SeaMeteogram hourly={seaWx.hourly} days={seaAnalysis.days} lang={lang} />
      )}

      {/* 3. 6 Wettermodelle im Direktvergleich (Spaghetti-Plot + Vergleichstabelle) */}
      <ModelCompareCard
        data={multiModel}
        loading={multiLoading}
        error={multiError}
        activeModel={seaModel}
        onSelectModel={onSeaModelChange}
        onRetry={loadMultiModel}
        lang={lang}
      />

      {/* 4. Gezeiten (24 h) */}
      <TideChart tides={tides} loading={seaLoading} onRefresh={loadSea} />
    </div>
  )
}
