// Live-AIS Client: WebSocket (wss://ais.openwaters.io/v1/stream) + REST-Fallback + optionales Relay

export interface AisVessel {
  mmsi: string
  name: string
  lat: number
  lon: number
  sog: number | null
  cog: number | null
  heading: number | null
  dest: string
  shipType: string
  flag: string
  length: number | null
  draught: number | null
  status: string
  kind: 'vessel' | 'aton' | 'sar'
  seenAt: number // epoch ms
}

export type AisStatus = 'off' | 'connecting' | 'live' | 'poll' | 'wide' | 'error'

export const AIS_STALE_MS = 10 * 60 * 1000
export const AIS_DROP_MS = 30 * 60 * 1000

export function parseAisRecord(raw: Record<string, unknown>, now = Date.now()): AisVessel | null {
  const mmsi = String(raw.mmsi ?? raw.MMSI ?? raw.id ?? '').trim()
  const lat = Number(raw.lat ?? raw.latitude)
  const lon = Number(raw.lon ?? raw.lng ?? raw.longitude)
  if (!mmsi || !Number.isFinite(lat) || !Number.isFinite(lon)) return null

  const seenRaw = raw.ts ?? raw.timestamp ?? raw.seenAt ?? raw.lastSeen
  let seenAt = now
  if (typeof seenRaw === 'number') seenAt = seenRaw > 1e12 ? seenRaw : seenRaw * 1000
  else if (typeof seenRaw === 'string') {
    const parsed = Date.parse(seenRaw)
    if (!Number.isNaN(parsed)) seenAt = parsed
  }

  const kindRaw = String(raw.kind ?? raw.category ?? 'vessel').toLowerCase()
  const kind: AisVessel['kind'] = kindRaw.includes('aton') ? 'aton' : kindRaw.includes('sar') ? 'sar' : 'vessel'

  return {
    mmsi,
    name: String(raw.name ?? raw.shipName ?? '').trim() || `MMSI ${mmsi}`,
    lat,
    lon,
    sog: raw.sog != null && Number.isFinite(Number(raw.sog)) ? Number(raw.sog) : null,
    cog: raw.cog != null && Number.isFinite(Number(raw.cog)) ? Number(raw.cog) : null,
    heading: raw.heading != null && Number.isFinite(Number(raw.heading)) ? Number(raw.heading) : null,
    dest: String(raw.destination ?? raw.dest ?? '').trim(),
    shipType: String(raw.shipType ?? raw.type ?? raw.vesselType ?? '').trim(),
    flag: String(raw.flag ?? raw.country ?? '').trim(),
    length: raw.length != null && Number.isFinite(Number(raw.length)) ? Number(raw.length) : null,
    draught: raw.draught != null && Number.isFinite(Number(raw.draught)) ? Number(raw.draught) : null,
    status: String(raw.navStatus ?? raw.status ?? '').trim(),
    kind,
    seenAt,
  }
}

export function pruneVessels(map: Map<string, AisVessel>, now = Date.now()): AisVessel[] {
  for (const [id, v] of map.entries()) {
    if (now - v.seenAt > AIS_DROP_MS) map.delete(id)
  }
  return [...map.values()].sort((a, b) => b.seenAt - a.seenAt)
}

export function isStaleVessel(v: AisVessel, now = Date.now()): boolean {
  return now - v.seenAt > AIS_STALE_MS
}

export async function fetchAisSnapshot(
  bbox: { south: number; west: number; north: number; east: number },
  customRelayUrl?: string
): Promise<AisVessel[]> {
  const bStr = `${bbox.west.toFixed(4)},${bbox.south.toFixed(4)},${bbox.east.toFixed(4)},${bbox.north.toFixed(4)}`
  const base = customRelayUrl?.trim()
    ? `${customRelayUrl.trim().replace(/\/$/, '')}/?bbox=${bStr}`
    : `https://ais.openwaters.io/v1/vessels?bbox=${bStr}`

  const res = await fetch(base)
  if (!res.ok) throw new Error(`AIS HTTP ${res.status}`)
  const data = await res.json()
  const out: AisVessel[] = []
  if (Array.isArray(data.features)) {
    for (const f of data.features) {
      if (f.geometry?.type !== 'Point') continue
      const [lon, lat] = f.geometry.coordinates
      const parsed = parseAisRecord({ ...(f.properties ?? {}), lat, lon })
      if (parsed) out.push(parsed)
    }
  } else if (Array.isArray(data.ships)) {
    for (const s of data.ships) {
      const parsed = parseAisRecord(s)
      if (parsed) out.push(parsed)
    }
  }
  return out
}
