// Sturmwarnungs-Indikator Lago Maggiore
// Echte offizielle Messdaten von MeteoSchweiz OGD SMN (Locarno-Monti OTL & Magadino MAG)
// ueber data.geo.admin.ch (Browser-CORS erlaubt) + MeteoSwiss ICON-CH2 Boeenprognose.
// Direkter Link zur offiziellen MeteoSchweiz Gefahren-/Sturmwarnkarte (Blinklichter 40/90 pro Min).

export const METEOSWISS_WARNING_URL =
  'https://www.meteoschweiz.admin.ch/service-und-publikationen/applikationen/gefahren.html'

export const SMN_LOCARNO_URL =
  'https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/otl/ogd-smn_otl_t_now.csv'
export const SMN_MAGADINO_URL =
  'https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/mag/ogd-smn_mag_t_now.csv'

export type StormLevel = 'none' | 'strong_wind' | 'storm'

export interface SmnWindReading {
  station: string
  label: string
  timestamp: string
  windKn: number | null
  gustKn: number | null
}

export interface LagoStormStatus {
  level: StormLevel
  peakGustKn: number | null
  peakStation: string | null
  measuredAt: string | null
  forecastGustKn: number | null
  sourceLabel: string
  officialUrl: string
}

const KMH_TO_KN = 1 / 1.852

/** Parst die juengste Messzeile einer MeteoSchweiz OGD SMN CSV-Datei (Trennzeichen ';') */
export function parseSmnLatestRow(csv: string, label: string): SmnWindReading | null {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length < 2) return null
  const header = lines[0].split(';')
  const idxStation = header.indexOf('station_abbr')
  const idxTime = header.indexOf('reference_timestamp')
  const idxWind = header.indexOf('fu3010z0') // 10-Min-Mittelwind km/h
  const idxGust = header.indexOf('fu3010z1') // 10-Min-Boeenspitze km/h
  if (idxTime < 0 || (idxWind < 0 && idxGust < 0)) return null

  for (let i = lines.length - 1; i >= 1; i--) {
    const cols = lines[i].split(';')
    if (cols.length < header.length) continue
    const wRaw = idxWind >= 0 ? Number(cols[idxWind]) : NaN
    const gRaw = idxGust >= 0 ? Number(cols[idxGust]) : NaN
    if (!Number.isFinite(wRaw) && !Number.isFinite(gRaw)) continue
    return {
      station: idxStation >= 0 ? cols[idxStation] : label,
      label,
      timestamp: cols[idxTime],
      windKn: Number.isFinite(wRaw) ? Math.round(wRaw * KMH_TO_KN * 10) / 10 : null,
      gustKn: Number.isFinite(gRaw) ? Math.round(gRaw * KMH_TO_KN * 10) / 10 : null,
    }
  }
  return null
}

/**
 * Bewertet den lokalen Wind-/Sturm-Indikator fuer den Lago Maggiore nach den
 * MeteoSchweiz-Schwellen (Starkwind >= 25 kn / 40 Blitze/min, Sturm >= 33 kn / 90 Blitze/min).
 * Ehrlich als lokaler Indikator aus MeteoSchweiz SMN + ICON-CH2 gekennzeichnet.
 */
export function evaluateLagoStormStatus(input: {
  smnStations: SmnWindReading[]
  forecastGustKn: number | null
}): LagoStormStatus {
  let peakGust: number | null = null
  let peakStation: string | null = null
  let measuredAt: string | null = null

  for (const s of input.smnStations) {
    const g = s.gustKn ?? s.windKn
    if (g != null && (peakGust == null || g > peakGust)) {
      peakGust = g
      peakStation = s.label
      measuredAt = s.timestamp
    }
  }

  const effectiveKn = Math.max(peakGust ?? 0, input.forecastGustKn ?? 0)
  const level: StormLevel =
    effectiveKn >= 33 ? 'storm' : effectiveKn >= 25 ? 'strong_wind' : 'none'

  return {
    level,
    peakGustKn: peakGust != null ? Math.round(peakGust) : null,
    peakStation,
    measuredAt,
    forecastGustKn: input.forecastGustKn != null ? Math.round(input.forecastGustKn) : null,
    sourceLabel: input.smnStations.length
      ? 'Lokal · MeteoSwiss SMN (OTL/MAG) + ICON-CH2'
      : 'Lokal · MeteoSwiss ICON-CH2',
    officialUrl: METEOSWISS_WARNING_URL,
  }
}

export async function fetchLagoStormStatus(forecastGustKn: number | null, signal?: AbortSignal): Promise<LagoStormStatus> {
  const stations: SmnWindReading[] = []
  const targets: [string, string][] = [
    [SMN_LOCARNO_URL, 'Locarno-Monti'],
    [SMN_MAGADINO_URL, 'Magadino'],
  ]
  await Promise.all(
    targets.map(async ([url, label]) => {
      try {
        const res = await fetch(url, { signal, cache: 'no-cache' })
        if (!res.ok) return
        const row = parseSmnLatestRow(await res.text(), label)
        if (row) stations.push(row)
      } catch {
        // fallback cleanly to ICON-CH2
      }
    }),
  )
  return evaluateLagoStormStatus({ smnStations: stations, forecastGustKn })
}
