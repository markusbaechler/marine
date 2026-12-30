import { openMeteoFetch } from './mv/conditions'
// 72h Wind-, Wolken- & Niederschlags-Raster für den Karten-Viewport (Open-Meteo Multi-Point)
import type { SeaWeatherModel } from './liveData'

export interface GridCell {
  lat: number
  lon: number
  windKn: number[] // pro Stunde (0..71)
  windDir: number[] // Grad, woher der Wind kommt
  precipMm: number[]
  cloudPct: number[]
  times: string[]
}

export interface ViewportWeatherGrid {
  cols: number
  rows: number
  south: number
  west: number
  north: number
  east: number
  cells: GridCell[] // row-major: r * cols + c
  times: string[]
  model: SeaWeatherModel
}

export async function fetchViewportWeatherGrid(
  bounds: { south: number; west: number; north: number; east: number },
  model: SeaWeatherModel = 'best_match'
): Promise<ViewportWeatherGrid> {
  const cols = 4
  const rows = 3
  const pts: { lat: number; lon: number }[] = []
  const dLat = Math.max(0.05, bounds.north - bounds.south)
  const dLon = Math.max(0.05, bounds.east - bounds.west)

  for (let r = 0; r < rows; r++) {
    const lat = bounds.south + (r / (rows - 1)) * dLat
    for (let c = 0; c < cols; c++) {
      const lon = bounds.west + (c / (cols - 1)) * dLon
      pts.push({ lat, lon })
    }
  }

  const latStr = pts.map((p) => p.lat.toFixed(3)).join(',')
  const lonStr = pts.map((p) => p.lon.toFixed(3)).join(',')
  const modelParam = model === 'best_match' ? '' : `&models=${model}`
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latStr}&longitude=${lonStr}` +
    `&hourly=wind_speed_10m,wind_direction_10m,precipitation,cloud_cover` +
    `&forecast_hours=72&wind_speed_unit=kn&timezone=auto${modelParam}`

  const res = await openMeteoFetch(url)
  if (!res.ok) throw new Error(`Open-Meteo Grid ${res.status}`)
  const raw = await res.json()
  const arr = Array.isArray(raw) ? raw : [raw]

  const times: string[] = arr[0]?.hourly?.time ?? []
  const cells: GridCell[] = pts.map((p, i) => {
    const h = arr[i]?.hourly ?? arr[0]?.hourly ?? {}
    return {
      lat: p.lat,
      lon: p.lon,
      windKn: (h.wind_speed_10m ?? []).map((v: number) => Number(v ?? 0)),
      windDir: (h.wind_direction_10m ?? []).map((v: number) => Number(v ?? 0)),
      precipMm: (h.precipitation ?? []).map((v: number) => Number(v ?? 0)),
      cloudPct: (h.cloud_cover ?? []).map((v: number) => Number(v ?? 0)),
      times,
    }
  })

  return {
    cols,
    rows,
    south: bounds.south,
    west: bounds.west,
    north: bounds.north,
    east: bounds.east,
    cells,
    times,
    model,
  }
}

/** Bilineare Interpolation von Windvektor (u, v in kn), Speed, Regen & Wolken an (lat, lon) für Stunde h */
export function sampleGridAt(
  grid: ViewportWeatherGrid,
  lat: number,
  lon: number,
  hourIdx: number
): { u: number; v: number; speedKn: number; precipMm: number; cloudPct: number } {
  const h = Math.max(0, Math.min(hourIdx, Math.max(0, grid.times.length - 1)))
  const fx = Math.max(0, Math.min(1, (lon - grid.west) / Math.max(1e-6, grid.east - grid.west))) * (grid.cols - 1)
  const fy = Math.max(0, Math.min(1, (lat - grid.south) / Math.max(1e-6, grid.north - grid.south))) * (grid.rows - 1)

  const c0 = Math.floor(fx)
  const r0 = Math.floor(fy)
  const c1 = Math.min(grid.cols - 1, c0 + 1)
  const r1 = Math.min(grid.rows - 1, r0 + 1)
  const tx = fx - c0
  const ty = fy - r0

  const cell = (r: number, c: number) => grid.cells[r * grid.cols + c]
  const uv = (cl: GridCell) => {
    const spd = cl.windKn[h] ?? 0
    const dirToRad = (((cl.windDir[h] ?? 0) + 180) * Math.PI) / 180
    return {
      u: Math.sin(dirToRad) * spd, // Ost (+)
      v: Math.cos(dirToRad) * spd, // Nord (+)
      precip: cl.precipMm[h] ?? 0,
      cloud: cl.cloudPct[h] ?? 0,
    }
  }

  const a = uv(cell(r0, c0))
  const b = uv(cell(r0, c1))
  const c = uv(cell(r1, c0))
  const d = uv(cell(r1, c1))

  const bilerp = (v00: number, v10: number, v01: number, v11: number) =>
    (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty

  const u = bilerp(a.u, b.u, c.u, d.u)
  const v = bilerp(a.v, b.v, c.v, d.v)
  return {
    u,
    v,
    speedKn: Math.hypot(u, v),
    precipMm: bilerp(a.precip, b.precip, c.precip, d.precip),
    cloudPct: bilerp(a.cloud, b.cloud, c.cloud, d.cloud),
  }
}

/** Geschwindigkeit (kn) → Farbe (blau → grün → gelb → orange → rot) */
export function windSpeedColor(kn: number): string {
  if (kn < 5) return '#38bdf8' // blau
  if (kn < 10) return '#2dd4bf' // cyan/türkis
  if (kn < 16) return '#22c55e' // grün
  if (kn < 22) return '#facc15' // gelb
  if (kn < 30) return '#f97316' // orange
  return '#ef4444' // rot
}
