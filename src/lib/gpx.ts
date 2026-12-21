// GPX 1.1 & JSON Export/Import für Routen, Tracks und Logbuch-Einträge
import type { Entry } from './types'

export interface Waypoint {
  id: string
  name: string
  lat: number
  lon: number
}

export interface TrackPoint {
  lat: number
  lon: number
  ts: number
  speedKn?: number | null
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function exportRouteGpx(waypoints: Waypoint[], routeName = 'Marine Route'): string {
  const pts = waypoints
    .map(
      (w) =>
        `    <rtept lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}"><name>${xmlEscape(w.name)}</name></rtept>`
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="marine.mb73.ch" xmlns="http://www.topografix.com/GPX/1/1">
  <rte>
    <name>${xmlEscape(routeName)}</name>
${pts}
  </rte>
</gpx>
`
}

export function exportTrackGpx(points: TrackPoint[], trackName = 'Marine Track'): string {
  const pts = points
    .map(
      (p) =>
        `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><time>${new Date(p.ts).toISOString()}</time></trkpt>`
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="marine.mb73.ch" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${xmlEscape(trackName)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`
}

export function exportRouteJson(waypoints: Waypoint[]): string {
  return JSON.stringify(
    {
      format: 'marine-route-v1',
      exportedAt: new Date().toISOString(),
      waypoints: waypoints.map((w) => ({ name: w.name, lat: w.lat, lon: w.lon })),
    },
    null,
    2
  )
}

export function parseRouteImport(text: string): Waypoint[] {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('Leere Datei')

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as unknown
    const arr = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { waypoints?: unknown[] }).waypoints)
        ? (parsed as { waypoints: unknown[] }).waypoints
        : null
    if (!arr) throw new Error('Ungültiges JSON-Routenformat')
    const wps: Waypoint[] = []
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i] as Record<string, unknown>
      const lat = Number(item.lat)
      const lon = Number(item.lon ?? item.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
      wps.push({
        id: `imp-${Date.now()}-${i}`,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `WP ${wps.length + 1}`,
        lat,
        lon,
      })
    }
    if (!wps.length) throw new Error('Keine gültigen Wegpunkte gefunden')
    return wps
  }

  const wps: Waypoint[] = []
  const tagRegex = /<(?:rtept|wpt|trkpt)\b([^>]*)>([\s\S]*?)<\/(?:rtept|wpt|trkpt)>|<(?:rtept|wpt|trkpt)\b([^>]*)\/>/gi
  let m: RegExpExecArray | null
  let idx = 0
  while ((m = tagRegex.exec(trimmed)) !== null) {
    const attrs = m[1] || m[3] || ''
    const inner = m[2] || ''
    const latM = attrs.match(/\blat=["']([^"']+)["']/i)
    const lonM = attrs.match(/\blon=["']([^"']+)["']/i)
    if (!latM || !lonM) continue
    const lat = Number(latM[1])
    const lon = Number(lonM[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const nameM = inner.match(/<name>([^<]+)<\/name>/i)
    wps.push({
      id: `gpx-${Date.now()}-${idx++}`,
      name: nameM ? nameM[1].trim() : `WP ${wps.length + 1}`,
      lat,
      lon,
    })
  }
  if (!wps.length) throw new Error('Keine gültigen GPX-Wegpunkte gefunden')
  return wps
}

export function exportEntriesCsv(entries: Entry[]): string {
  const headers = [
    'date', 'harborFrom', 'harborTo', 'engineHours', 'fuelLiters', 'fuelCostChf',
    'paidBy', 'notes', 'weatherTempC', 'weatherWindKn', 'weatherWindDir', 'weatherDesc',
  ]
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = entries.map((e) =>
    [
      e.date, e.harborFrom, e.harborTo, e.engineHours, e.fuelLiters, e.fuelCostChf,
      e.paidBy, e.notes, e.weatherTempC, e.weatherWindKn, e.weatherWindDir, e.weatherDesc,
    ]
      .map(esc)
      .join(';')
  )
  return [headers.join(';'), ...rows].join('\n') + '\n'
}

export function exportEntriesJson(entries: Entry[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    null,
    2
  )
}

export function triggerDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
