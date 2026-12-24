import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  CloudRain,
  ExternalLink,
  RefreshCw,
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
  onOpenBoot?: () => void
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
