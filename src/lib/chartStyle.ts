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
  // v48: Ohne eigene Wahl startet jede Karte (Tauchen, Navigation Meer, Navigation See) im Satelliten-Layer.
  // Eine bewusst gewählte und gespeicherte Basiskarte bleibt erhalten; alle Layer bleiben wählbar.
  void revier
  return 'satellite'
}

/** true fuer Raster-Basiskarten, bei denen die OpenSeaMap-Seezeichen als Overlay (bm-seamarks) dienen */
export function usesRasterSeamarks(style: ChartStyle): boolean {
  return style !== 'vector'
}
