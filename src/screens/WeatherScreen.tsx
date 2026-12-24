import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CloudRain,
  Compass,
  ExternalLink,
  Gauge,
  MapPin,
  RefreshCw,
  Route as RouteIcon,
  Thermometer,
  Waves,
  Wind,
  Wrench,
} from 'lucide-react'
import { BottomSheet } from '../components/BottomSheet'
import { TideChart } from '../components/TideChart'
import { LakeHistoryCard } from '../components/LakeHistoryCard'
import { LagoHourlyStripCard, LagoSevenDayCard, WindArrow } from '../components/LagoBriefingCards'
import { WindHistoryCard } from '../components/WindHistoryCard'
import {
  buildHeroVerdict,
  fetchLagoBriefing,
  formatWindBenchmark,
  hourLabel,
  hourWindowBand,
  next24Hours,
  pegelStatusBadge,
  pickHeroSky,
  summarizeRainToday,
  todayHours,
  weatherLabel,
  type LagoBriefingData,
} from '../lib/lagoBriefing'
import { compareYoy, loadWaterTempHistory, pickComparisonYears, toYoySeries } from '../lib/lakeHistory'
import { computeRefStats, fetchLagoWindHistory, sliceWindow, type WindHistoryResult } from '../lib/windHistory'
import { fetchLagoStormStatus, METEOSWISS_WARNING_URL, type LagoStormStatus } from '../lib/lagoWarning'
import { SeaMeteogram } from '../components/SeaMeteogram'
import { ModelCompareCard } from '../components/ModelCompareCard'
import { SeaHourlyStripCard, SeaSevenDayCard } from '../components/SeaBriefingCards'
import {
  buildSeaHeroVerdict,
  computeModelComparison,
  computePressureTrend,
  fetchMultiModelForecast,
  findBestWeatherWindow,
  formatModelBenchmark,
  seaHourWindowBand,
  seaPressureBadge,
  summarizeSeaRain,
  type MultiModelData,
} from '../lib/seaBriefing'
import {
  LOCARNO,
  SEA_WEATHER_MODELS,
  beaufort,
  cardinal,
  fetchLake,
  fetchRainViewerFrames,
  fetchSeaWeather,
  fetchTides,
  fetchWind,
  weatherEmoji,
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

type LagoSheet = 'wind' | 'water' | 'pegel' | null
type SeaSheet = 'models' | 'waves' | 'ocean' | 'spot' | null

const SEA_SPOT_PRESETS: { label: string; lat: number; lon: number }[] = [
  { label: 'Kieler Förde', lat: 54.3667, lon: 10.15 },
  { label: 'Palma de Mallorca', lat: 39.55, lon: 2.6333 },
  { label: 'Split · Adria', lat: 43.5, lon: 16.4333 },
  { label: 'Elba · Toskana', lat: 42.8167, lon: 10.3167 },
  { label: 'Zadar · Kornaten', lat: 44.1167, lon: 15.2167 },
]

interface WeatherScreenProps {
  revier: Revier
  lang: Lang
  seaSpot: LatLon
  onChangeSeaSpot?: (spot: LatLon) => void
  gpsFix?: { lat: number; lon: number } | null
  seaModel: SeaWeatherModel
  onSeaModelChange: (m: SeaWeatherModel) => void
  onGoHome?: () => void
  onOpenChartLayer?: (layer: 'wind' | 'radar') => void
  onOpenRoute?: () => void
  tankSummary?: {
    hasCurrent: boolean
    currentPct: number | null
    currentLiters: number | null
    currentHours: number | null
  } | null
  onNewTrip?: () => void
  onOpenBoot?: () => void
}

export function WeatherScreen({
  revier,
  lang,
  seaSpot,
  onChangeSeaSpot,
  gpsFix,
  seaModel,
  onSeaModelChange,
  onGoHome,
  onOpenChartLayer,
  onOpenRoute,
  tankSummary,
  onOpenBoot,
}: WeatherScreenProps) {
  const t = I18N[lang]

  // Lago Maggiore state
  const [lagoWind, setLagoWind] = useState<WindNow | null>(null)
  const [lake, setLake] = useState<LakeNow | null>(null)
  const [waterTemp, setWaterTemp] = useState<{ value: number; source: 'alplakes-live' | 'alplakes' } | null>(null)
  const [wtDelta, setWtDelta] = useState<number | null>(null)
  const [windHist, setWindHist] = useState<WindHistoryResult | null>(null)
  const [lagoLoading, setLagoLoading] = useState(false)
  const [stormStatus, setStormStatus] = useState<LagoStormStatus | null>(null)
  const [briefing, setBriefing] = useState<LagoBriefingData | null>(null)
  const [lagoError, setLagoError] = useState<string | null>(null)
  const [lagoSheet, setLagoSheet] = useState<LagoSheet>(null)

  // Sea state
  const [seaWx, setSeaWx] = useState<SeaWeatherData | null>(null)
  const [tides, setTides] = useState<TideData | null>(null)
  const [radarFrames, setRadarFrames] = useState<RadarFrame[]>([])
  const [seaLoading, setSeaLoading] = useState(false)
  const [seaError, setSeaError] = useState<string | null>(null)
  const [multiModel, setMultiModel] = useState<MultiModelData | null>(null)
  const [multiLoading, setMultiLoading] = useState(false)
  const [multiError, setMultiError] = useState<string | null>(null)
  const [seaSheet, setSeaSheet] = useState<SeaSheet>(null)
  const [spotLatInput, setSpotLatInput] = useState(() => seaSpot.lat.toFixed(4))
  const [spotLonInput, setSpotLonInput] = useState(() => seaSpot.lon.toFixed(4))

  useEffect(() => {
    setSpotLatInput(seaSpot.lat.toFixed(4))
    setSpotLonInput(seaSpot.lon.toFixed(4))
  }, [seaSpot.lat, seaSpot.lon])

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
      const [w, l, wt, br, wh, wth] = await Promise.allSettled([
        fetchWind(LOCARNO),
        fetchLake(LOCARNO),
        getWaterTemp(),
        fetchLagoBriefing(),
        fetchLagoWindHistory(),
        loadWaterTempHistory(),
      ])
      if (br.status === 'fulfilled') setBriefing(br.value)
      if (w.status === 'fulfilled') setLagoWind(w.value)
      if (l.status === 'fulfilled') setLake(l.value)
      if (wt.status === 'fulfilled') setWaterTemp(wt.value)
      if (wh.status === 'fulfilled') setWindHist(wh.value)
      if (wth.status === 'fulfilled') {
        const yrs = pickComparisonYears(wth.value.data.years)
        if (yrs) {
          const cur = toYoySeries(yrs.current, wth.value.data.years[String(yrs.current)] ?? [])
          const prev = toYoySeries(yrs.previous, wth.value.data.years[String(yrs.previous)] ?? [])
          const cmp = compareYoy(cur, prev)
          setWtDelta(cmp?.delta ?? null)
        }
      }
      if (w.status === 'rejected' && br.status === 'rejected') {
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
  const modelComp = useMemo(
    () => (multiModel ? computeModelComparison(multiModel, 'wind') : null),
    [multiModel]
  )

  if (revier === 'lago') {
    const deLago = lang === 'de'
    const hours24 = briefing ? next24Hours(briefing.hourly, briefing.nowLocal) : []
    const nowTempC = briefing?.current.tempC ?? (hours24[0]?.tempC != null ? Math.round(hours24[0].tempC) : null)
    const nowCode = briefing?.current.weatherCode ?? hours24[0]?.weatherCode ?? null
    const condText = nowCode != null ? weatherLabel(nowCode, deLago) : null
    const nowWindKn = lagoWind?.windKn ?? (briefing?.current.windKn != null ? Math.round(briefing.current.windKn) : null)
    const nowGustKn = lagoWind?.gustKn ?? (briefing?.current.gustKn != null ? Math.round(briefing.current.gustKn) : null)
    const nowDirDeg = lagoWind?.directionDeg ?? briefing?.current.windDir ?? hours24[0]?.windDir ?? null
    const nowDirCard = nowDirDeg != null ? cardinal(nowDirDeg) : lagoWind?.cardinal ?? null

    const heroSky = pickHeroSky(nowCode, briefing?.nowLocal ?? '2026-12-24T12:00')
    const heroVerdict = buildHeroVerdict({
      hours24,
      nowWindKn,
      nowGustKn,
      stationGustKn: stormStatus?.peakGustKn ?? null,
      thunderNow: Boolean(lagoWind?.thunder),
      de: deLago,
    })

    // 24h Fahrfenster-Ticks (Index 0 = Jetzt, dann +6, +12, +18, +23)
    const tickIndices = hours24.length >= 24 ? [0, 6, 12, 18, 23] : hours24.length ? [0, hours24.length - 1] : []

    // Kachel 1: Wind-Einordnung aus 7-Tage-Referenz (Magadino)
    const magSeries = windHist?.stations.MAG ?? windHist?.stations.OTL ?? null
    const avg7d = magSeries ? computeRefStats(sliceWindow(magSeries.hourly, '7d')).avgMean : null
    const max72h = magSeries ? computeRefStats(sliceWindow(magSeries.hourly, '72h')).maxGust : null
    const windBench = formatWindBenchmark(nowWindKn, avg7d, max72h, deLago)

    // Kachel 2: Regen & Gewitter heute
    const todayHrs = briefing ? todayHours(briefing.hourly, briefing.nowLocal) : []
    const rainSum = todayHrs.length && briefing ? summarizeRainToday(todayHrs, briefing.nowLocal, deLago) : null
    const rainTitle = !rainSum
      ? '–'
      : rainSum.level === 'thunder'
        ? deLago ? 'Gewitter' : 'Storms'
        : rainSum.firstRainTime
          ? rainSum.firstRainTime === hourLabel(rainSum.hours[0]?.time ?? '')
            ? deLago ? 'Aktuell Regen' : 'Raining now'
            : deLago ? `Ab ${rainSum.firstRainTime}` : `From ${rainSum.firstRainTime}`
          : deLago ? 'Trocken' : 'Dry'
    const rainSub = !rainSum
      ? deLago ? 'Wird geladen…' : 'Loading…'
      : rainSum.thunderWindow
        ? deLago ? `Gewitter ${rainSum.thunderWindow}` : `Storm ${rainSum.thunderWindow}`
        : deLago ? 'Kein Gewitterrisiko' : 'No storm risk'

    // Kachel 3: Wassertemperatur + YoY-Delta
    const fmtDec = (v: number, digits = 1) => (deLago ? v.toFixed(digits).replace('.', ',') : v.toFixed(digits))
    const wtDeltaTxt =
      wtDelta != null
        ? `${wtDelta > 0 ? '+' : wtDelta < 0 ? '−' : '±'}${fmtDec(Math.abs(wtDelta), 1)} °C ${deLago ? 'vs. Vorjahr' : 'vs. last yr'}`
        : deLago ? '1 m Tiefe · Verlauf' : '1 m depth · history'

    // Kachel 4: Seepegel + Status-Badge
    const pegelBadge = pegelStatusBadge(lake?.levelMasl ?? null, deLago)

    return (
      <div className="mx-auto max-w-2xl space-y-3.5 px-4 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-4xl">
        {/* Kompakte Kopfzeile: Zurueck | Lago Maggiore / Ascona · Regal 2750 | Refresh */}
        <header className="flex items-center justify-between gap-2 py-0.5">
          {onGoHome ? (
            <button
              type="button"
              onClick={onGoHome}
              aria-label={deLago ? 'Zur Startseite' : 'Home'}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-xs"
            >
              <ArrowLeft className="size-4.5" />
            </button>
          ) : (
            <span className="size-10 shrink-0" />
          )}
          <div className="min-w-0 text-center">
            <h1 className="truncate text-base font-bold tracking-tight text-ink leading-tight" data-testid="lago-briefing-title">
              Lago Maggiore
            </h1>
            <p className="truncate text-[11px] font-medium text-muted leading-tight">
              Ascona · Regal 2750
            </p>
          </div>
          <button
            type="button"
            onClick={loadLago}
            disabled={lagoLoading}
            aria-label={t.refresh}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-xs"
          >
            <RefreshCw className={`size-4 ${lagoLoading ? 'animate-spin' : ''}`} />
          </button>
        </header>

        {lagoError && (
          <div className="tone-bad rounded-2xl border p-3 text-sm font-semibold">{lagoError}</div>
        )}

        {/* Kompakter atmosphaerischer Hero (~225-240px): 2-Spalten-Top + 1 Klartext-Fazit + 24h-Fahrfenster */}
        <section
          className="lago-hero overflow-hidden rounded-3xl px-4 pb-3.5 pt-4 shadow-sm"
          data-testid="lago-now-card"
          data-sky={heroSky}
          data-tone={heroVerdict.severity === 'storm' ? 'bad' : heroVerdict.severity === 'strong' ? 'warn' : 'good'}
        >
          {/* Ausgewogene 2-Spalten-Spitze: links Wetter + Temp, rechts Wind-Kompass + Live-Wind */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="text-[2.1rem] leading-none" aria-hidden="true">
                {nowCode != null ? weatherEmoji(nowCode) : '☀️'}
              </span>
              <div className="min-w-0">
                <div className="font-mono-num text-[2.6rem] font-semibold tabular-nums tracking-tight leading-none" data-testid="lago-now-weather">
                  {nowTempC != null ? `${nowTempC}°` : '–'}
                </div>
                <p className="mt-1 truncate text-xs font-medium lago-hero-soft">
                  {condText ?? (lagoLoading ? t.loading : '–')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end">
              <div className="flex items-center gap-2">
                <div
                  className="grid size-8 place-items-center rounded-full border border-white/20 bg-white/10"
                  aria-hidden="true"
                >
                  <WindArrow deg={nowDirDeg} className="size-4" />
                </div>
                <div className="flex items-baseline gap-1 font-mono-num leading-none">
                  <span className="text-[1.9rem] font-semibold tabular-nums tracking-tight">
                    {nowWindKn != null ? nowWindKn : '–'}
                  </span>
                  <span className="text-xs font-medium lago-hero-soft">kn</span>
                </div>
              </div>
              <p className="mt-1 text-xs font-medium lago-hero-soft">
                {nowGustKn != null ? `${deLago ? 'Böen' : 'Gusts'} ${nowGustKn} kn` : '–'}
                {nowDirCard ? ` · ${nowDirCard}` : ''}
              </p>
            </div>
          </div>

          {/* 1 Klartext-Fazit (nie doppelt, kein Modell-Jargon) + MeteoSwiss-Link nur bei Sturmsignal */}
          <div className="mt-3.5 flex items-center justify-between gap-2 border-t lago-hero-status pt-2.5">
            <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug" data-testid="lago-skipper-window">
              {heroVerdict.verdict}
            </p>
            {heroVerdict.hasStormSignal && (
              <a
                href={stormStatus?.officialUrl ?? METEOSWISS_WARNING_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="lago-meteoswiss-pill"
                className="lago-hero-link inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold"
              >
                MeteoSwiss
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>

          {/* Visuelle 24h-Fahrfenster-Leiste direkt im Hero */}
          {hours24.length > 0 && (
            <div className="mt-2.5" data-testid="lago-window-bar">
              <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${hours24.length}, minmax(0, 1fr))` }}>
                {hours24.map((h) => {
                  const band = hourWindowBand(h.windKn, h.gustKn)
                  return (
                    <span
                      key={h.time}
                      title={`${h.time.slice(11, 16)}: ${Math.round(h.windKn ?? 0)} kn`}
                      className={`h-2 rounded-full lago-window-${band}`}
                    />
                  )
                })}
              </div>
              <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] font-medium lago-hero-faint">
                {tickIndices.map((idx) => (
                  <span key={idx}>
                    {idx === 0 ? (deLago ? 'Jetzt' : 'Now') : hours24[idx]?.time.slice(11, 13)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Stündlicher Verlauf (Horizontal-Swipe-Streifen — direkt above the fold) */}
        <LagoHourlyStripCard hours24={hours24} nowWindKn={nowWindKn} nowDirDeg={nowDirDeg} lang={lang} />

        {/* 2×2 Live-See-Kacheln: Jetzt + direkte Einordnung, Tipp oeffnet Detail-Sheet oder Radar */}
        <div className="grid grid-cols-2 gap-3" data-testid="lago-live-tiles">
          {/* Kachel 1: Wind & Einordnung -> Wind-Rueckblick Sheet */}
          <button
            type="button"
            onClick={() => setLagoSheet('wind')}
            data-testid="lago-tile-wind"
            className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-1 text-muted">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Wind className="size-3.5 text-accent" />
                {deLago ? 'Wind' : 'Wind'}
              </span>
              <ChevronRight className="size-3.5 opacity-60" />
            </div>
            <div className="my-1 flex items-baseline gap-1 font-mono-num leading-none text-ink">
              <span className="text-2xl font-bold tabular-nums">{nowWindKn != null ? nowWindKn : '–'}</span>
              <span className="text-xs font-medium text-muted">kn</span>
              {nowGustKn != null && (
                <span className="ml-1 text-[11px] font-medium text-muted">
                  ({deLago ? 'Böen' : 'G'} {nowGustKn})
                </span>
              )}
            </div>
            <p className="line-clamp-1 text-[11px] font-medium text-muted">
              {windBench ?? (deLago ? 'Rückblick 72 h · 7 T · 30 T' : 'History 72 h · 7 d · 30 d')}
            </p>
          </button>

          {/* Kachel 2: Regen & Gewitter -> direkt zum Regenradar auf See-Karte */}
          <button
            type="button"
            onClick={() => onOpenChartLayer?.('radar')}
            data-testid="lago-tile-rain"
            className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-1 text-muted">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <CloudRain className="size-3.5 text-accent" />
                {deLago ? 'Regen' : 'Rain'}
              </span>
              <ChevronRight className="size-3.5 opacity-60" />
            </div>
            <div className="my-1 truncate text-xl font-bold leading-tight text-ink">
              {rainTitle}
            </div>
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="truncate font-medium text-muted">{rainSub}</span>
              <span className="shrink-0 font-semibold text-accent">{deLago ? 'Radar' : 'Radar'}</span>
            </div>
          </button>

          {/* Kachel 3: Wassertemperatur -> Alplakes YoY Sheet */}
          <button
            type="button"
            onClick={() => setLagoSheet('water')}
            data-testid="lago-tile-water"
            className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-1 text-muted">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Thermometer className="size-3.5 text-teal" />
                {deLago ? 'Wasser' : 'Water'}
              </span>
              <ChevronRight className="size-3.5 opacity-60" />
            </div>
            <div className="my-1 flex items-baseline gap-0.5 font-mono-num leading-none text-ink">
              <span className="text-2xl font-bold tabular-nums">
                {waterTemp ? fmtDec(waterTemp.value, 1) : '–'}
              </span>
              <span className="text-xs font-medium text-muted">°C</span>
            </div>
            <p className="line-clamp-1 text-[11px] font-medium text-muted">{wtDeltaTxt}</p>
          </button>

          {/* Kachel 4: Seepegel -> BAFU 30/90/360 T Sheet */}
          <button
            type="button"
            onClick={() => setLagoSheet('pegel')}
            data-testid="lago-tile-pegel"
            className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-1 text-muted">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Waves className="size-3.5 text-accent" />
                {deLago ? 'Seepegel' : 'Lake level'}
              </span>
              <ChevronRight className="size-3.5 opacity-60" />
            </div>
            <div className="my-1 flex items-baseline gap-0.5 font-mono-num leading-none text-ink">
              <span className="text-2xl font-bold tabular-nums">
                {lake?.levelMasl != null ? fmtDec(lake.levelMasl, 2) : '–'}
              </span>
              <span className="text-xs font-medium text-muted">m</span>
            </div>
            <div className="flex items-center gap-1.5">
              {pegelBadge ? (
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold pegel-badge-${pegelBadge.tone}`}>
                  {pegelBadge.label}
                </span>
              ) : (
                <span className="text-[11px] text-muted">BAFU 2022</span>
              )}
            </div>
          </button>
        </div>

        {/* 7-Tage-Vorschau (Apple-Weather-Stil, einheitliche Heute-Boee) */}
        {briefing && (
          <LagoSevenDayCard
            data={briefing}
            unifiedTodayGustKn={heroVerdict.peakGustKn}
            lang={lang}
          />
        )}

        {/* Kompakte 1-Zeilen-Boot-Fusszeile -> Boot-Tab */}
        {onOpenBoot && (
          <button
            type="button"
            onClick={onOpenBoot}
            data-testid="lago-boot-footer"
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-left shadow-xs transition-transform active:scale-[0.99]"
          >
            <span className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-ink">
              <Wrench className="size-4 shrink-0 text-accent" />
              <span className="truncate">
                Regal 2750 ·{' '}
                {tankSummary?.hasCurrent && tankSummary.currentPct != null
                  ? `Tank ${Math.round(tankSummary.currentPct)} % & Service`
                  : deLago ? 'Tank & Service' : 'Fuel & Service'}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted" />
          </button>
        )}

        {/* Slide-up Detail-Sheets fuer Rueckblick & Verlauf */}
        <BottomSheet
          open={lagoSheet === 'wind'}
          onClose={() => setLagoSheet(null)}
          title={deLago ? 'Wind-Rückblick' : 'Wind history'}
          subtitle={deLago ? 'Gemessener Wind · MeteoSwiss SMN' : 'Measured wind · MeteoSwiss SMN'}
        >
          <WindHistoryCard lang={lang} embedded initialData={windHist} />
        </BottomSheet>

        <BottomSheet
          open={lagoSheet === 'water'}
          onClose={() => setLagoSheet(null)}
          title={deLago ? 'Wassertemperatur' : 'Water temperature'}
          subtitle={deLago ? 'Jahresvergleich · Eawag Alplakes (1 m Tiefe)' : 'Year-over-year · Eawag Alplakes (1 m)'}
        >
          <LakeHistoryCard lang={lang} initialTab="temp" singleTab embedded />
        </BottomSheet>

        <BottomSheet
          open={lagoSheet === 'pegel'}
          onClose={() => setLagoSheet(null)}
          title={deLago ? 'Seepegel' : 'Lake level'}
          subtitle={deLago ? 'Verlauf 30 / 90 / 360 T · BAFU Station 2022 Locarno' : '30 / 90 / 360 d · FOEN Station 2022 Locarno'}
        >
          <LakeHistoryCard lang={lang} initialTab="pegel" singleTab embedded />
        </BottomSheet>
      </div>
    )
  }

  // MEER-MODUS: Einzige vertikale Ansicht im einheitlichen Skipper-Briefing-Stil (ohne Sub-Tabs)
  const de = lang === 'de'
  const fmtSeaDec = (v: number, digits = 1) => (de ? v.toFixed(digits).replace('.', ',') : v.toFixed(digits))
  const curWindKn = seaWx?.current.windKn ?? null
  const curGustKn = seaWx?.current.gustKn ?? null
  const curDir = seaWx?.current.windDir ?? 0
  const curWaveM = seaWx?.current.waveHeightM ?? null
  const curWaveS = seaWx?.current.wavePeriodS ?? null
  const curWaveDir = seaWx?.current.waveDir ?? null
  const curSwellM = seaWx?.current.swellHeightM ?? null
  const curSwellS = seaWx?.current.swellPeriodS ?? null
  const curSwellDir = seaWx?.current.swellDir ?? null
  const curSeaTempC = seaWx?.current.seaTempC ?? null
  const curTempC = seaWx?.current.tempC ?? null
  const curCode = seaWx?.current.weatherCode ?? seaWx?.hourly[0]?.weatherCode ?? null
  const seaNowLocal = seaWx?.nowLocal ?? seaWx?.hourly[0]?.time ?? ''
  const seaTodayDate = seaNowLocal.slice(0, 10)
  const seaHours24 = (seaWx?.hourly ?? []).slice(0, 24)

  const seaSky = pickHeroSky(curCode, seaNowLocal)
  const seaVerdict = buildSeaHeroVerdict({
    currentWindKn: curWindKn,
    currentGustKn: curGustKn,
    currentWaveM: curWaveM,
    fastPressureDrop: pressureTrend.fastDrop,
    hours24: seaHours24,
    de,
  })
  const modelBench = formatModelBenchmark(modelComp, de)
  const seaRain = summarizeSeaRain(seaHours24, de)
  const pressBadge = seaPressureBadge(pressureTrend, de)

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
  const matchedPreset = SEA_SPOT_PRESETS.find(
    (p) => Math.abs(p.lat - seaSpot.lat) < 0.05 && Math.abs(p.lon - seaSpot.lon) < 0.05
  )
  const spotCoordsText = `${Math.abs(seaSpot.lat).toFixed(2)}°${seaSpot.lat >= 0 ? 'N' : 'S'} · ${Math.abs(seaSpot.lon).toFixed(2)}°${seaSpot.lon >= 0 ? 'E' : 'W'}`

  const applyManualSpot = () => {
    if (!onChangeSeaSpot) return
    const lat = Number(spotLatInput.replace(',', '.'))
    const lon = Number(spotLonInput.replace(',', '.'))
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -85 && lat <= 85 && lon >= -180 && lon <= 180) {
      onChangeSeaSpot({ lat, lon })
      setSeaSheet(null)
    }
  }

  return (
    <div
      className="mx-auto max-w-2xl space-y-3.5 px-4 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-3xl"
      data-testid="sea-briefing-view"
    >
      {/* 1. Kompakte, zentrierte Kopfzeile mit Positions-Wahl */}
      <header className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2 py-0.5">
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            aria-label={de ? 'Zur Startseite' : 'Home'}
            className="grid size-10 place-items-center rounded-full bg-surface text-ink shadow-xs transition-transform active:scale-95"
          >
            <ArrowLeft className="size-[18px]" />
          </button>
        ) : (
          <div />
        )}
        <div className="min-w-0 text-center">
          <h1 className="truncate font-display text-[17px] font-bold leading-tight tracking-tight text-ink">
            {matchedPreset ? matchedPreset.label : de ? 'Meer' : 'Sea'}
          </h1>
          {onChangeSeaSpot ? (
            <button
              type="button"
              onClick={() => setSeaSheet('spot')}
              data-testid="sea-spot-btn"
              className="mx-auto inline-flex items-center gap-0.5 truncate font-mono-num text-[11px] font-medium leading-tight text-muted transition-colors hover:text-ink"
            >
              <span>{spotCoordsText}</span>
              <ChevronDown className="size-3 opacity-70" />
            </button>
          ) : (
            <p className="truncate font-mono-num text-[11px] font-medium leading-tight text-muted">
              {spotCoordsText}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            loadSea()
            loadMultiModel()
          }}
          disabled={seaLoading}
          aria-label={t.refresh}
          className="grid size-10 place-items-center rounded-full bg-surface text-ink shadow-xs transition-transform active:scale-95"
        >
          <RefreshCw className={`size-4 ${seaLoading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {seaError && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-bad">{seaError}</div>
      )}

      {/* 2. Kompakter, ausbalancierter Atmospheric Hero */}
      <section
        className="lago-hero rounded-3xl px-4 py-3.5 text-white shadow-sm"
        data-sky={seaSky}
        data-testid="skipper-hero"
      >
        <div className="flex items-center justify-between gap-3">
          {/* Links: Wetter-Icon + grosse Temperatur + Zustand */}
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-[2.35rem] leading-none" aria-hidden="true">
              {curCode != null ? weatherEmoji(curCode) : '🌊'}
            </span>
            <div className="min-w-0">
              <div className="font-mono-num text-[2.4rem] font-bold leading-none tracking-tight tabular-nums">
                {curTempC != null ? `${curTempC}°` : '–'}
              </div>
              <div className="mt-0.5 truncate text-xs font-medium text-white/80">
                {weatherLabel(curCode, de)}
              </div>
            </div>
          </div>

          {/* Rechts: Kompakter Wind-Kompass + Live-Wind + Boeen/Richtung */}
          <div className="flex shrink-0 items-center gap-2.5 text-right">
            <div>
              <div className="flex items-baseline justify-end gap-1 font-mono-num leading-none">
                <span className="text-[1.75rem] font-bold tabular-nums">
                  {curWindKn != null ? curWindKn : '–'}
                </span>
                <span className="text-xs font-semibold text-white/80">kn</span>
              </div>
              <div className="mt-1 whitespace-nowrap font-mono-num text-[11px] font-medium text-white/75">
                {curGustKn != null ? `${de ? 'Böen' : 'Gusts'} ${curGustKn} kn` : ''}
                {curWindKn != null ? ` · ${cardinal(curDir)}` : ''}
              </div>
            </div>
            <div
              className="grid size-11 shrink-0 place-items-center rounded-full border border-white/25 bg-white/10"
              aria-hidden="true"
            >
              <WindArrow deg={curWindKn != null ? curDir : null} className="size-5 text-white" />
            </div>
          </div>
        </div>

        {/* Ein einzelnes, einheitliches Klartext-Urteil */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/15 pt-2.5">
          <p className="min-w-0 text-[13px] font-semibold leading-snug text-white" data-testid="sea-hero-verdict">
            {seaVerdict.text}
          </p>
        </div>

        {/* 24h Fahrfenster-Leiste */}
        {seaHours24.length > 0 && (
          <div className="mt-2.5" data-testid="sea-hero-window-bar">
            <div className="flex h-2 gap-[2px] overflow-hidden rounded-full">
              {seaHours24.map((h) => {
                const band = seaHourWindowBand(h.windKn, h.gustKn, h.waveHeightM)
                return (
                  <span
                    key={h.time}
                    title={`${h.time.slice(11, 16)}: ${h.windKn} kn (Böen ${h.gustKn})`}
                    className={`flex-1 first:rounded-l-full last:rounded-r-full lago-window-${band}`}
                  />
                )
              })}
            </div>
            <div className="mt-1 flex justify-between font-mono-num text-[10px] font-medium text-white/70">
              <span>{de ? 'Jetzt' : 'Now'}</span>
              {seaHours24[6] && <span>{seaHours24[6].time.slice(11, 13)}</span>}
              {seaHours24[12] && <span>{seaHours24[12].time.slice(11, 13)}</span>}
              {seaHours24[18] && <span>{seaHours24[18].time.slice(11, 13)}</span>}
              {seaHours24[23] && <span>{seaHours24[23].time.slice(11, 13)}</span>}
            </div>
          </div>
        )}
      </section>

      {/* 3. Stündlicher Verlauf (Horizontal-Swipe direkt above the fold + 72h-Kurve) */}
      {seaWx && seaWx.hourly.length > 0 && (
        <SeaHourlyStripCard
          hourly={seaWx.hourly}
          days={seaAnalysis.days}
          nowWindKn={curWindKn}
          nowDirDeg={curDir}
          lang={lang}
        />
      )}

      {/* 4. 2x2 Live-Meer-Kacheln (Jetzt + direkte Einordnung -> Bottom Sheet / Radar) */}
      <section className="grid grid-cols-2 gap-3" data-testid="sea-live-tiles">
        {/* Kachel 1: Wind & 6-Modell-Einordnung */}
        <button
          type="button"
          onClick={() => setSeaSheet('models')}
          data-testid="sea-tile-models"
          className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1 text-muted">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Wind className="size-3.5 text-accent" />
              {de ? 'Wind & Modelle' : 'Wind & Models'}
            </span>
            <ChevronRight className="size-3.5 opacity-60" />
          </div>
          <div className="my-1 flex items-baseline gap-1 font-mono-num leading-none text-ink">
            <span className="text-2xl font-bold tabular-nums">{curWindKn ?? '–'}</span>
            <span className="text-xs font-medium text-muted">kn</span>
            {curGustKn != null && (
              <span className="ml-1 text-[11px] font-medium text-muted">
                ({de ? 'Böen' : 'G'} {curGustKn})
              </span>
            )}
          </div>
          <p className="line-clamp-1 text-[11px] font-medium text-muted">
            {modelBench ?? (multiLoading ? (de ? 'Lade 6 Modelle …' : 'Loading 6 models…') : activeModelLabel)}
          </p>
        </button>

        {/* Kachel 2: Welle & Dünung */}
        <button
          type="button"
          onClick={() => setSeaSheet('waves')}
          data-testid="sea-tile-waves"
          className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1 text-muted">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Waves className="size-3.5 text-teal" />
              {de ? 'Welle' : 'Waves'}
            </span>
            <ChevronRight className="size-3.5 opacity-60" />
          </div>
          <div className="my-1 flex items-baseline gap-1 font-mono-num leading-none text-ink">
            <span className="text-2xl font-bold tabular-nums">
              {curWaveM != null ? fmtSeaDec(curWaveM, 1) : '–'}
            </span>
            <span className="text-xs font-medium text-muted">m</span>
          </div>
          <p className="line-clamp-1 font-mono-num text-[11px] font-medium text-muted">
            {curWaveS != null
              ? `${fmtSeaDec(curWaveS, 1)} s${curWaveDir != null ? ` · ${cardinal(curWaveDir)}` : ''}`
              : de
                ? '72-h-Verlauf & Fenster'
                : '72 h chart & window'}
          </p>
        </button>

        {/* Kachel 3: Regen & Gewitter -> direkt zum Regenradar auf Karte */}
        <button
          type="button"
          onClick={() => onOpenChartLayer?.('radar')}
          data-testid="sea-tile-rain"
          className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1 text-muted">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <CloudRain className="size-3.5 text-accent" />
              {de ? 'Regen' : 'Rain'}
            </span>
            <ChevronRight className="size-3.5 opacity-60" />
          </div>
          <div className="my-1 truncate text-xl font-bold leading-tight text-ink">
            {seaRain.title}
          </div>
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="truncate font-medium text-muted">{seaRain.sub}</span>
            <span className="shrink-0 font-semibold text-accent">
              Radar{radarFrames.length > 0 ? ` (${radarFrames.length})` : ''}
            </span>
          </div>
        </button>

        {/* Kachel 4: Meer, Druck & Gezeiten */}
        <button
          type="button"
          onClick={() => setSeaSheet('ocean')}
          data-testid="sea-tile-ocean"
          className="flex min-h-[7.25rem] flex-col justify-between rounded-3xl bg-surface p-3.5 text-left shadow-xs transition-transform active:scale-[0.98]"
        >
          <div className="flex items-center justify-between gap-1 text-muted">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Gauge className="size-3.5 text-accent" />
              {de ? 'Meer & Druck' : 'Sea & Press.'}
            </span>
            <ChevronRight className="size-3.5 opacity-60" />
          </div>
          <div className="my-1 flex items-baseline gap-1 font-mono-num leading-none text-ink">
            <span className="text-2xl font-bold tabular-nums">
              {pressureTrend.currentHpa != null ? Math.round(pressureTrend.currentHpa) : '–'}
            </span>
            <span className="text-xs font-medium text-muted">hPa</span>
            <span className="ml-0.5 text-xs font-semibold text-muted">{pressureTrend.arrow}</span>
          </div>
          <div className="flex items-center justify-between gap-1.5">
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold pegel-badge-${pressBadge.tone}`}>
              {pressBadge.label}
            </span>
            {curSeaTempC != null && (
              <span className="font-mono-num text-[11px] font-medium text-muted">
                {fmtSeaDec(curSeaTempC, 1)} °C
              </span>
            )}
          </div>
        </button>
      </section>

      {/* 5. 7-Tage-Vorschau (identischer Apple-Weather-/MeteoSwiss-Stil) */}
      {seaWx?.daily && seaWx.daily.length > 0 && (
        <SeaSevenDayCard
          daily={seaWx.daily}
          todayDate={seaTodayDate}
          unifiedTodayGustKn={seaVerdict.peakGustKn}
          lang={lang}
        />
      )}

      {/* 6. Kompakte Schnellzugriff-Fusszeile (Windfeld auf Karte & Törn planen) */}
      {(onOpenChartLayer || onOpenRoute) && (
        <div className="grid grid-cols-2 gap-2.5" data-testid="sea-footer-actions">
          {onOpenChartLayer && (
            <button
              type="button"
              onClick={() => onOpenChartLayer('wind')}
              className="flex min-h-12 items-center justify-between gap-2 rounded-3xl bg-surface px-4 py-3 text-left shadow-xs transition-transform active:scale-[0.99]"
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                <Wind className="size-4 text-teal" />
                {de ? 'Windfeld' : 'Wind field'}
              </span>
              <ChevronRight className="size-4 text-muted" />
            </button>
          )}
          {onOpenRoute && (
            <button
              type="button"
              onClick={onOpenRoute}
              className="flex min-h-12 items-center justify-between gap-2 rounded-3xl bg-surface px-4 py-3 text-left shadow-xs transition-transform active:scale-[0.99]"
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                <RouteIcon className="size-4 text-accent" />
                {de ? 'Törn planen' : 'Plan route'}
              </span>
              <ChevronRight className="size-4 text-muted" />
            </button>
          )}
        </div>
      )}

      {/* Bottom Sheet: 6-Modell-Vergleich */}
      <BottomSheet
        open={seaSheet === 'models'}
        onClose={() => setSeaSheet(null)}
        title={de ? '6 Wettermodelle im Vergleich' : '6 Weather Models Compared'}
        subtitle={de ? `Aktives Modell: ${activeModelLabel}` : `Active model: ${activeModelLabel}`}
      >
        <ModelCompareCard
          data={multiModel}
          loading={multiLoading}
          error={multiError}
          activeModel={seaModel}
          onSelectModel={onSeaModelChange}
          onRetry={loadMultiModel}
          lang={lang}
          embedded
        />
      </BottomSheet>

      {/* Bottom Sheet: Welle, Dünung & Bestes Wetterfenster (72 h) */}
      <BottomSheet
        open={seaSheet === 'waves'}
        onClose={() => setSeaSheet(null)}
        title={de ? 'Welle, Dünung & Fenster' : 'Waves, Swell & Window'}
        subtitle={de ? '72-Stunden-Übersicht für die Position' : '72-hour marine overview'}
      >
        <div className="space-y-3.5">
          {/* Aktuelle Welle & Dünung */}
          <div className="grid grid-cols-2 gap-2.5 font-mono-num">
            <div className="rounded-2xl bg-surface-2 p-3">
              <div className="text-[11px] font-semibold text-muted">{de ? 'Gesamtwelle' : 'Total wave'}</div>
              <div className="mt-1 text-xl font-bold text-ink">
                {curWaveM != null ? `${fmtSeaDec(curWaveM, 1)} m` : '–'}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                {curWaveS != null ? `${fmtSeaDec(curWaveS, 1)} s` : '–'}
                {curWaveDir != null ? ` · ${cardinal(curWaveDir)} (${Math.round(curWaveDir)}°)` : ''}
              </div>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <div className="text-[11px] font-semibold text-muted">{de ? 'Dünung (Swell)' : 'Swell'}</div>
              <div className="mt-1 text-xl font-bold text-ink">
                {curSwellM != null ? `${fmtSeaDec(curSwellM, 1)} m` : '–'}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                {curSwellS != null ? `${fmtSeaDec(curSwellS, 1)} s` : '–'}
                {curSwellDir != null ? ` · ${cardinal(curSwellDir)}` : ''}
              </div>
            </div>
          </div>

          {/* Bestes Wetterfenster & 72h-Spitze */}
          {seaWx && seaWx.hourly.length > 0 && (
            <div className="space-y-2 rounded-2xl bg-surface-2 p-3 text-xs" data-testid="best-window-box">
              {seaAnalysis.bestWindow ? (
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      {de ? 'Bestes Wetterfenster (72 h)' : 'Best Weather Window (72 h)'}
                    </div>
                    <div className="font-mono-num font-bold text-ink">
                      {fmtDayTime(seaAnalysis.bestWindow.startTime)}–{seaAnalysis.bestWindow.endTime.slice(11, 16)} ·{' '}
                      {seaAnalysis.bestWindow.windMinKn === seaAnalysis.bestWindow.windMaxKn
                        ? seaAnalysis.bestWindow.windMinKn
                        : `${seaAnalysis.bestWindow.windMinKn}–${seaAnalysis.bestWindow.windMaxKn}`}{' '}
                      kn
                      {seaAnalysis.bestWindow.waveMaxM != null
                        ? ` · ${de ? 'Welle' : 'Wave'} ${fmtSeaDec(seaAnalysis.bestWindow.waveMaxM, 1)} m`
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
                <div className="flex items-center gap-2 border-t border-line/60 pt-2 font-mono-num text-[11px]">
                  <AlertTriangle
                    className={'size-3.5 shrink-0 ' + (seaAnalysis.peakSquall.isAlert ? 'text-amber-500' : 'text-muted')}
                  />
                  <span className="shrink-0 text-muted">{de ? 'Spitze 72 h:' : '72 h peak:'}</span>
                  <span className="font-bold text-ink">
                    {fmtDayTime(seaAnalysis.peakSquall.time)} · {de ? 'Böen' : 'Gusts'} {seaAnalysis.peakSquall.gustKn} kn{' '}
                    {cardinal(seaAnalysis.peakSquall.windDir)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* 72h Meteogramm */}
          {seaWx && seaWx.hourly.length > 0 && (
            <SeaMeteogram hourly={seaWx.hourly} days={seaAnalysis.days} lang={lang} embedded />
          )}
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Meer, Luftdruck & Gezeiten */}
      <BottomSheet
        open={seaSheet === 'ocean'}
        onClose={() => setSeaSheet(null)}
        title={de ? 'Meer, Druck & Gezeiten' : 'Sea, Pressure & Tides'}
        subtitle={spotCoordsText}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 font-mono-num">
            <div className="rounded-2xl bg-surface-2 p-3">
              <div className="text-[11px] font-semibold text-muted">{de ? 'Luftdruck' : 'Pressure'}</div>
              <div className="mt-1 text-lg font-bold text-ink">
                {pressureTrend.currentHpa != null ? Math.round(pressureTrend.currentHpa) : '–'}
                <span className="ml-0.5 text-[10px] font-normal text-muted">hPa</span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                {pressureTrend.arrow}{' '}
                {pressureTrend.delta3h != null
                  ? `${pressureTrend.delta3h > 0 ? '+' : ''}${fmtSeaDec(pressureTrend.delta3h, 1)}`
                  : '3 h'}
              </div>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <div className="text-[11px] font-semibold text-muted">{de ? 'Wasser' : 'Sea temp'}</div>
              <div className="mt-1 text-lg font-bold text-ink">
                {curSeaTempC != null ? fmtSeaDec(curSeaTempC, 1) : '–'}
                <span className="ml-0.5 text-[10px] font-normal text-muted">°C</span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted">{de ? 'Oberfläche' : 'Surface'}</div>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <div className="text-[11px] font-semibold text-muted">{de ? 'Wind' : 'Wind'}</div>
              <div className="mt-1 text-lg font-bold text-ink">
                {curWindKn != null ? `${beaufort(curWindKn)} Bft` : '–'}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                {curWindKn != null ? `${cardinal(curDir)} · ${Math.round(curDir)}°` : '–'}
              </div>
            </div>
          </div>

          <TideChart tides={tides} loading={seaLoading} onRefresh={loadSea} embedded />
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Position wechseln (GPS «Hier» / Revier-Presets / Koordinaten) */}
      <BottomSheet
        open={seaSheet === 'spot'}
        onClose={() => setSeaSheet(null)}
        title={de ? 'Briefing-Position' : 'Briefing Position'}
        subtitle={de ? 'Revier wählen oder eigene Koordinaten eingeben' : 'Pick a spot or enter coordinates'}
      >
        <div className="space-y-4">
          {gpsFix && onChangeSeaSpot && (
            <button
              type="button"
              onClick={() => {
                onChangeSeaSpot({ lat: gpsFix.lat, lon: gpsFix.lon })
                setSeaSheet(null)
              }}
              className="flex w-full items-center justify-between rounded-2xl bg-accent/12 px-4 py-3 text-left text-sm font-semibold text-accent"
            >
              <span className="inline-flex items-center gap-2">
                <Compass className="size-4" />
                {de ? 'Aktuelle GPS-Position («Hier»)' : 'Use current GPS («Here»)'}
              </span>
              <span className="font-mono-num text-xs">
                {gpsFix.lat.toFixed(2)}°N {gpsFix.lon.toFixed(2)}°E
              </span>
            </button>
          )}

          <div>
            <div className="mb-2 text-xs font-semibold text-muted">{de ? 'Schnellwahl' : 'Quick spots'}</div>
            <div className="grid grid-cols-1 gap-1.5">
              {SEA_SPOT_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    onChangeSeaSpot?.({ lat: p.lat, lon: p.lon })
                    setSeaSheet(null)
                  }}
                  className="flex items-center justify-between rounded-2xl bg-surface-2 px-3.5 py-2.5 text-left text-sm font-medium text-ink transition-colors active:scale-[0.99]"
                >
                  <span className="inline-flex items-center gap-2">
                    <MapPin className="size-3.5 text-accent" />
                    {p.label}
                  </span>
                  <span className="font-mono-num text-xs text-muted">
                    {p.lat.toFixed(2)}°N · {p.lon.toFixed(2)}°E
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-line pt-3">
            <div className="mb-2 text-xs font-semibold text-muted">{de ? 'Manuelle Koordinaten' : 'Manual coordinates'}</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-muted">
                Lat (°N)
                <input
                  type="text"
                  inputMode="decimal"
                  value={spotLatInput}
                  onChange={(e) => setSpotLatInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono-num text-sm text-ink"
                />
              </label>
              <label className="text-[11px] text-muted">
                Lon (°E)
                <input
                  type="text"
                  inputMode="decimal"
                  value={spotLonInput}
                  onChange={(e) => setSpotLonInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono-num text-sm text-ink"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={applyManualSpot}
              className="mt-2.5 w-full rounded-2xl bg-accent py-2.5 text-sm font-bold text-[var(--accent-fg)]"
            >
              {de ? 'Position übernehmen' : 'Apply position'}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  )
}
