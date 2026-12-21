// Live-AIS Client: Open Waters WebSocket (wss://ais.openwaters.io/v1/stream) + REST-Fallback + optionales Relay
// WICHTIG: Open Waters erwartet bbox als south,west,north,east!

export type VesselCategory = 'cargo' | 'tanker' | 'passenger' | 'pleasure' | 'fishing' | 'sar' | 'aton' | 'other'

export interface AisVessel {
  mmsi: string
  name: string
  callsign: string
  lat: number
  lon: number
  sog: number | null
  cog: number | null
  heading: number | null
  dest: string
  shipType: string
  shipTypeCode: number | null
  category: VesselCategory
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

const NAV_STATUS_MAP: Record<number, string> = {
  0: 'In Fahrt (Motor)',
  1: 'Vor Anker',
  2: 'Manövrierunfähig',
  3: 'Manövrierbehindert',
  4: 'Tiefgangbehindert',
  5: 'Festgemacht',
  6: 'Auf Grund',
  7: 'Fischen',
  8: 'Unter Segel',
  15: 'Unbekannt',
}

export function classifyVessel(typeCode: number | null, kind: AisVessel['kind']): { category: VesselCategory; label: string } {
  if (kind === 'aton') return { category: 'aton', label: 'Seezeichen (AtoN)' }
  if (kind === 'sar') return { category: 'sar', label: 'SAR / Rettung' }
  if (typeCode == null) return { category: 'other', label: 'Schiff' }
  if (typeCode >= 70 && typeCode <= 79) return { category: 'cargo', label: 'Frachter' }
  if (typeCode >= 80 && typeCode <= 89) return { category: 'tanker', label: 'Tanker' }
  if (typeCode >= 60 && typeCode <= 69) return { category: 'passenger', label: 'Passagier / Fähre' }
  if (typeCode === 36) return { category: 'pleasure', label: 'Segelyacht' }
  if (typeCode === 37) return { category: 'pleasure', label: 'Sportboot / Yacht' }
  if (typeCode === 30) return { category: 'fishing', label: 'Fischerei' }
  if (typeCode === 51 || typeCode === 52 || typeCode === 31 || typeCode === 32) return { category: 'sar', label: 'Schlepper / Dienst' }
  if (typeCode >= 40 && typeCode <= 49) return { category: 'passenger', label: 'Schnellfähre' }
  return { category: 'other', label: `Typ ${typeCode}` }
}

export const VESSEL_COLORS: Record<VesselCategory, string> = {
  cargo: '#38bdf8',
  tanker: '#f97316',
  passenger: '#a855f7',
  pleasure: '#22c55e',
  fishing: '#eab308',
  sar: '#ef4444',
  aton: '#ec4899',
  other: '#f2b705',
}

export function parseAisRecord(raw: Record<string, unknown>, now = Date.now()): AisVessel | null {
  const mmsi = String(raw.mmsi ?? raw.MMSI ?? raw.id ?? '').trim()
  const lat = Number(raw.lat ?? raw.latitude)
  const lon = Number(raw.lon ?? raw.lng ?? raw.longitude)
  if (!mmsi || !Number.isFinite(lat) || !Number.isFinite(lon)) return null

  const seenRaw = raw.seen ?? raw.ts ?? raw.timestamp ?? raw.seenAt ?? raw.lastSeen
  let seenAt = now
  if (typeof seenRaw === 'number') seenAt = seenRaw > 1e12 ? seenRaw : seenRaw * 1000
  else if (typeof seenRaw === 'string') {
    const parsed = Date.parse(seenRaw)
    if (!Number.isNaN(parsed)) seenAt = parsed
  }

  const kindRaw = String(raw.kind ?? raw.category ?? 'vessel').toLowerCase()
  const kind: AisVessel['kind'] = kindRaw.includes('aton') ? 'aton' : kindRaw.includes('sar') ? 'sar' : 'vessel'

  const rawType = raw.type ?? raw.shipType ?? raw.vesselType
  const shipTypeCode = rawType != null && Number.isFinite(Number(rawType)) ? Number(rawType) : null
  const classified = classifyVessel(shipTypeCode, kind)
  const shipType = typeof rawType === 'string' && isNaN(Number(rawType)) && rawType.trim() ? rawType.trim() : classified.label

  const rawNav = raw.nav_status ?? raw.navStatus ?? raw.status
  let status = ''
  if (rawNav != null && Number.isFinite(Number(rawNav))) {
    status = NAV_STATUS_MAP[Number(rawNav)] ?? `Status ${rawNav}`
  } else if (typeof rawNav === 'string') {
    status = rawNav.trim()
  }

  const hdgNum = raw.heading != null && Number.isFinite(Number(raw.heading)) ? Number(raw.heading) : null
  const heading = hdgNum != null && hdgNum >= 0 && hdgNum < 360 ? hdgNum : null
  const cogNum = raw.cog != null && Number.isFinite(Number(raw.cog)) ? Number(raw.cog) : null
  const cog = cogNum != null && cogNum >= 0 && cogNum < 360 ? cogNum : null

  return {
    mmsi,
    name: String(raw.name ?? raw.shipName ?? '').trim() || `MMSI ${mmsi}`,
    callsign: String(raw.callsign ?? '').trim(),
    lat,
    lon,
    sog: raw.sog != null && Number.isFinite(Number(raw.sog)) ? Number(raw.sog) : null,
    cog,
    heading,
    dest: String(raw.destination ?? raw.dest ?? '').trim(),
    shipType,
    shipTypeCode,
    category: classified.category,
    flag: String(raw.flag ?? raw.country ?? '').trim(),
    length: raw.length != null && Number.isFinite(Number(raw.length)) && Number(raw.length) > 0 ? Number(raw.length) : null,
    draught: raw.draught != null && Number.isFinite(Number(raw.draught)) && Number(raw.draught) > 0 ? Number(raw.draught) : null,
    status,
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
  // Open Waters AIS erwartet south,west,north,east!
  const owBbox = `${bbox.south.toFixed(4)},${bbox.west.toFixed(4)},${bbox.north.toFixed(4)},${bbox.east.toFixed(4)}`
  const relayBbox = `${bbox.west.toFixed(4)},${bbox.south.toFixed(4)},${bbox.east.toFixed(4)},${bbox.north.toFixed(4)}`
  const url = customRelayUrl?.trim()
    ? `${customRelayUrl.trim().replace(/\/$/, '')}/?bbox=${relayBbox}`
    : `https://ais.openwaters.io/v1/vessels?bbox=${owBbox}`

  const res = await fetch(url)
  if (!res.ok) throw new Error(`AIS HTTP ${res.status}`)
  const data = await res.json()
  const out: AisVessel[] = []
  if (Array.isArray(data.features)) {
    for (const f of data.features) {
      if (f.geometry?.type !== 'Point') continue
      const [lon, lat] = f.geometry.coordinates
      const parsed = parseAisRecord({ ...(f.properties ?? {}), mmsi: f.properties?.mmsi ?? f.id, lat, lon })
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
