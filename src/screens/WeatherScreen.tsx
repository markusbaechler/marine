import { useCallback, useEffect, useState } from 'react'
import { CloudRain, Compass, Pause, Play, RefreshCw, Thermometer, Waves, Wind } from 'lucide-react'
import {
  HW_LEVEL_MASL,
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
}

export function WeatherScreen({ revier, lang, seaSpot, seaModel, onSeaModelChange }: WeatherScreenProps) {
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
      <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24 lg:pb-8">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t.beforeDeparture}</p>
            <h2 className="font-display text-2xl font-bold">Lago Maggiore · Locarno / Ascona</h2>
          </div>
          <button
            type="button"
            onClick={loadLago}
            disabled={lagoLoading}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-medium"
          >
            <RefreshCw className={`size-4 ${lagoLoading ? 'animate-spin' : ''}`} />
            {t.refresh}
          </button>
        </div>

        {lagoError && (
          <div className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm text-bad">{lagoError}</div>
        )}

        {/* Wind-Ampel */}
        <div className={`rounded-2xl border p-4 ${levelColor}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeColor}`}>
                {lagoWind?.headline ?? t.loading}
              </span>
              <p className="mt-1.5 text-sm text-ink">{lagoWind?.subline}</p>
              {lagoWind?.localContext && <p className="mt-1 text-xs text-muted">{lagoWind.localContext}</p>}
            </div>
            {lagoWind && (
              <div className="text-right font-mono-num">
                <div className="text-3xl font-bold">
                  {lagoWind.windKn} <span className="text-base font-normal text-muted">kn</span>
                </div>
                <div className="text-xs text-muted">
                  {t.gusts}: {lagoWind.gustKn} kn · {lagoWind.beaufort} Bft · {lagoWind.cardinal} ({Math.round(lagoWind.directionDeg)}°)
                </div>
              </div>
            )}
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Schwellen Motorboot: Mittelwind 16/22 kn · Böen 22/32 kn · Modell MeteoSwiss ICON-CH2
          </p>
        </div>

        {/* Pegel & Wassertemperatur */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Waves className="size-4 text-teal" /> {t.lakeLevel} · BAFU 2022
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold">
              {lake?.levelMasl != null ? `${lake.levelMasl.toFixed(2)} m` : '–'}
              <span className="ml-1 text-sm font-normal text-muted">ü.M.</span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {t.highWaterMark}: {HW_LEVEL_MASL.toFixed(2)} m ü.M.{' '}
              {lake?.levelMasl != null &&
                `(Abstand ${(HW_LEVEL_MASL - lake.levelMasl).toFixed(2)} m)`}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Thermometer className="size-4 text-teal" /> {t.waterTemp}
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold">
              {waterTemp ? `${waterTemp.value.toFixed(1)} °C` : '–'}
            </div>
            <p className="mt-1 text-xs text-muted">
              {waterTemp?.source === 'alplakes'
                ? 'Quelle: Alplakes / Eawag (Live via Proxy)'
                : 'Saison-Schätzung (Proxy optional über VITE_WATERTEMP_URL)'}
            </p>
          </div>
        </div>

        {/* Seeweiter Wetterbericht (6 Punkte) */}
        {lakeConds.length > 0 && (
          <div className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">{t.lakeWideWeather}</h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {lakeConds.map((c) => (
                <div key={c.name} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{c.name}</span>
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

        {/* Stündlich & 3 Tage */}
        {lakeForecast && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">{t.forecastHourly}</h3>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {lakeForecast.hourly.map((h) => (
                  <div
                    key={h.time}
                    className="flex min-w-[74px] flex-col items-center rounded-xl border border-line bg-surface-2 p-2 text-center font-mono-num text-xs"
                  >
                    <span className="text-muted">{h.time.slice(11, 16)}</span>
                    <span className="my-1 text-lg">{weatherEmoji(h.weatherCode)}</span>
                    <span className="font-bold">{h.tempC}°</span>
                    <span className="text-muted">{h.windKn}/{h.gustKn}kn</span>
                    <span className="text-[10px] text-teal">{h.precipProb}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">{t.forecastDaily}</h3>
              <div className="mt-3 space-y-2">
                {lakeForecast.daily.map((d) => (
                  <div
                    key={d.date}
                    className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span>{weatherEmoji(d.weatherCode)}</span>
                      <span className="font-medium">{d.date}</span>
                    </div>
                    <div className="font-mono-num text-xs text-muted">
                      {d.tMin}° / <strong className="text-ink">{d.tMax}°</strong> · {d.windMaxKn}/{d.gustMaxKn} kn · {d.precipMm.toFixed(1)} mm
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // MEER-MODUS
  const activeHour = seaWx?.hourly[simHour] ?? null

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24 lg:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t.beforeDeparture}</p>
          <h2 className="font-display text-2xl font-bold">
            {t.revierSea} · {seaSpot.lat.toFixed(2)}°N {seaSpot.lon.toFixed(2)}°E
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label={t.weatherModel}
            value={seaModel}
            onChange={(e) => onSeaModelChange(e.target.value as SeaWeatherModel)}
            className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
          >
            {SEA_WEATHER_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadSea}
            disabled={seaLoading}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium"
          >
            <RefreshCw className={`size-4 ${seaLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {seaError && (
        <div className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm text-bad">{seaError}</div>
      )}

      {/* Aktueller Wind / Böen / Wellen */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Wind className="size-4 text-teal" /> {t.wind} &amp; {t.gusts}
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold">
            {activeHour ? activeHour.windKn : seaWx?.current.windKn ?? '–'}
            <span className="ml-1 text-base font-normal text-muted">kn</span>
          </div>
          <p className="mt-1 font-mono-num text-xs text-muted">
            {t.gusts}: {activeHour ? activeHour.gustKn : seaWx?.current.gustKn ?? '–'} kn ·{' '}
            {beaufort(activeHour ? activeHour.windKn : seaWx?.current.windKn ?? 0)} Bft ·{' '}
            {cardinal(activeHour ? activeHour.windDir : seaWx?.current.windDir ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Waves className="size-4 text-teal" /> {t.waves}
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold">
            {(activeHour?.waveHeightM ?? seaWx?.current.waveHeightM) != null
              ? `${(activeHour?.waveHeightM ?? seaWx?.current.waveHeightM)!.toFixed(1)} m`
              : '–'}
          </div>
          <p className="mt-1 font-mono-num text-xs text-muted">
            Periode:{' '}
            {(activeHour?.wavePeriodS ?? seaWx?.current.wavePeriodS) != null
              ? `${(activeHour?.wavePeriodS ?? seaWx?.current.wavePeriodS)!.toFixed(1)} s`
              : '–'}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <CloudRain className="size-4 text-teal" /> {t.rainRadar}
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold">
            {activeHour ? `${activeHour.precipMm.toFixed(1)} mm` : '–'}
          </div>
          <p className="mt-1 text-xs text-muted">
            {radarFrames.length > 0
              ? `RainViewer: ${radarFrames.length} Bilder bereit (auf Karte animierbar)`
              : 'Wolken: ' + (activeHour ? `${activeHour.cloudCover}%` : '–')}
          </p>
        </div>
      </div>

      {/* 72h Simulation Slider + Play */}
      {seaWx && seaWx.hourly.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSimPlaying((p) => !p)}
                className="grid size-10 place-items-center rounded-xl bg-accent"
                aria-label={simPlaying ? 'Pause' : 'Play'}
              >
                {simPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
              </button>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t.simulation72h}</div>
                <div className="font-mono-num text-sm font-semibold">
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
              className="rounded-lg border border-line px-2.5 py-1 text-xs"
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
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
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
                  className={`min-w-[70px] rounded-xl border p-2 text-center font-mono-num text-xs ${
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

      {/* Gezeiten (Open Waters Tides + Open-Meteo Marine Fallback) */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Compass className="size-4 text-teal" /> {t.tides} (24 h)
          </div>
          {tides && (
            <span className="text-xs text-muted">
              {tides.stationName}
              {tides.distanceKm != null ? ` (${tides.distanceKm.toFixed(1)} km)` : ''} · {tides.datum}
            </span>
          )}
        </div>
        {!tides ? (
          <p className="mt-2 text-sm text-muted">Für diese Position sind aktuell keine Gezeitendaten verfügbar.</p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tides.extremes.slice(0, 4).map((ex) => (
              <div key={ex.time + ex.type} className="rounded-xl border border-line bg-surface-2 p-3 font-mono-num">
                <div className="text-xs font-semibold uppercase text-teal">
                  {ex.type === 'high' ? t.highTide : t.lowTide}
                </div>
                <div className="mt-1 text-lg font-bold">{ex.level.toFixed(2)} m</div>
                <div className="text-xs text-muted">{ex.time.slice(11, 16)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
