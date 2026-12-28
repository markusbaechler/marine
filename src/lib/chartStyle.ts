/** Basiskarten der Karte (pro Revier in localStorage gespeichert) */
export type ChartStyle = 'ocean' | 'satellite' | 'land' | 'vector'

export const CHART_STYLES: readonly ChartStyle[] = ['ocean', 'vector', 'satellite', 'land']

export const CHART_STYLE_KEY = 'marine:chart-style:'

export function isChartStyle(v: unknown): v is ChartStyle {
  return typeof v === 'string' && (CHART_STYLES as readonly string[]).includes(v)
}

/** Gespeicherten Wert lesen; alte Werte (ocean/satellite/vector) bleiben gueltig */
export function normalizeChartStyle(v: unknown, revier: string): ChartStyle {
  if (isChartStyle(v)) return v
  // Tauchen startet auf Esri-Satellit, Meer auf der Ozean-Bathymetrie, Lago auf der bisherigen Vektorkarte
  if (revier === 'dive') return 'satellite'
  return revier === 'sea' ? 'ocean' : 'vector'
}

/** true fuer Raster-Basiskarten, bei denen die OpenSeaMap-Seezeichen als Overlay (bm-seamarks) dienen */
export function usesRasterSeamarks(style: ChartStyle): boolean {
  return style !== 'vector'
}
