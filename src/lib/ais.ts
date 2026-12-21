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

export interface AisBbox {
  south: number
  west: number
  north: number
  east: number
}

export const AIS_STALE_MS = 10 * 60 * 1000
export const AIS_DROP_MS = 30 * 60 * 1000
export const AIS_MIN_ZOOM = 8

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

function asRecord(v: unknown): Record<string, unknown> | null {
  return v != null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function cleanAisText(v: unknown): string {
  if (v == null) return ''
  return String(v).replace(/@+$/g, '').trim()
}

function finiteNum(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function isStaticAisEvent(raw: Record<string, unknown>): boolean {
  const msgType = String(raw.msg_type ?? '')
  return raw.synthesized === true || msgType === 'ShipStaticData' || msgType === 'StaticDataReport'
}

export function parseAisRecord(raw: Record<string, unknown>, now = Date.now()): AisVessel | null {
  const envelopeType = typeof raw.type === 'string' ? raw.type.toLowerCase() : ''
  // Ignore WebSocket control frames
  if (envelopeType === 'welcome' || envelopeType === 'subscribed' || envelopeType === 'error' || envelopeType === 'ping' || envelopeType === 'pong') {
    return null
  }

  const msg = asRecord(raw.message)
  const reportA = asRecord(msg?.ReportA)
  const reportB = asRecord(msg?.ReportB)
  const msgType = String(raw.msg_type ?? '')

  // Ignore Base Stations
  const kindRaw = String(raw.kind ?? raw.category ?? '').toLowerCase()
  if (kindRaw === 'base' || msgType === 'BaseStationReport') return null

  const mmsi = String(raw.mmsi ?? raw.MMSI ?? msg?.UserID ?? raw.id ?? '').trim()
  const lat = finiteNum(raw.lat ?? raw.latitude ?? msg?.Latitude)
  const lon = finiteNum(raw.lon ?? raw.lng ?? raw.longitude ?? msg?.Longitude)
  if (!mmsi || lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null

  const seenRaw = raw.seen ?? raw.time ?? raw.ts ?? raw.timestamp ?? raw.seenAt ?? raw.lastSeen
  let seenAt = now
  if (typeof seenRaw === 'number') seenAt = seenRaw > 1e12 ? seenRaw : seenRaw * 1000
  else if (typeof seenRaw === 'string') {
    const parsed = Date.parse(seenRaw)
    if (!Number.isNaN(parsed)) seenAt = parsed
  }

  const kind: AisVessel['kind'] =
    kindRaw.includes('aton') || msgType === 'AidToNavigationReport'
      ? 'aton'
      : kindRaw.includes('sar') || msgType.includes('SearchAndRescue')
        ? 'sar'
        : 'vessel'

  // WICHTIG: Niemals envelope type="event" als Schiffstyp interpretieren!
  const topType = envelopeType === 'event' ? undefined : raw.type
  const rawType = topType ?? raw.shipType ?? raw.vesselType ?? msg?.Type ?? reportB?.ShipType
  const shipTypeCode = finiteNum(rawType)
  const classified = classifyVessel(shipTypeCode, kind)
  const shipType =
    typeof rawType === 'string' && Number.isNaN(Number(rawType)) && rawType.trim()
      ? rawType.trim()
      : classified.label

  const rawNav = raw.nav_status ?? raw.navStatus ?? raw.status ?? msg?.NavigationalStatus
  let status = ''
  const navNum = finiteNum(rawNav)
  if (navNum != null) {
    status = NAV_STATUS_MAP[navNum] ?? `Status ${navNum}`
  } else if (typeof rawNav === 'string') {
    status = rawNav.trim()
  }

  const hdgNum = finiteNum(raw.heading ?? msg?.TrueHeading)
  const heading = hdgNum != null && hdgNum >= 0 && hdgNum < 360 ? hdgNum : null
  const cogNum = finiteNum(raw.cog ?? msg?.Cog)
  const cog = cogNum != null && cogNum >= 0 && cogNum < 360 ? cogNum : null
  const sogNum = finiteNum(raw.sog ?? msg?.Sog)
  const sog = sogNum != null && sogNum >= 0 && sogNum < 102.2 ? sogNum : null

  const nameClean = cleanAisText(
    raw.name ?? raw.shipName ?? msg?.Name ?? (reportA?.Valid !== false ? reportA?.Name : undefined)
  )
  const callsign = cleanAisText(
    raw.callsign ?? msg?.CallSign ?? (reportB?.Valid !== false ? reportB?.CallSign : undefined)
  )
  const dest = cleanAisText(raw.destination ?? raw.dest ?? msg?.Destination)

  let length = finiteNum(raw.length)
  if (length == null || length <= 0) {
    const dim = asRecord(msg?.Dimension) ?? asRecord(reportB?.Dimension)
    const a = finiteNum(dim?.A)
    const b = finiteNum(dim?.B)
    if (a != null && b != null && a + b > 0) length = a + b
    else length = null
  }

  const draughtNum = finiteNum(raw.draught ?? msg?.MaximumStaticDraught)
  const draught = draughtNum != null && draughtNum > 0 ? draughtNum : null

  return {
    mmsi,
    name: nameClean || `MMSI ${mmsi}`,
    callsign,
    lat,
    lon,
    sog,
    cog,
    heading,
    dest,
    shipType,
    shipTypeCode,
    category: classified.category,
    flag: cleanAisText(raw.flag ?? raw.country),
    length,
    draught,
    status,
    kind,
    seenAt,
  }
}

function isFallbackName(v: AisVessel): boolean {
  return !v.name || v.name === `MMSI ${v.mmsi}`
}

/** Führt ein AIS-Update verlustfrei mit einem bestehenden Datensatz zusammen */
export function mergeAisVessel(
  prev: AisVessel | undefined,
  next: AisVessel,
  opts?: { isStaticReport?: boolean }
): AisVessel {
  if (!prev) return next

  const keepPrevPos = Boolean(opts?.isStaticReport)
  const keepPrevType = next.shipTypeCode == null && prev.shipTypeCode != null
  const keepPrevCat = next.category === 'other' && prev.category !== 'other'

  return {
    mmsi: next.mmsi,
    name: isFallbackName(next) && !isFallbackName(prev) ? prev.name : next.name,
    callsign: next.callsign || prev.callsign,
    lat: keepPrevPos ? prev.lat : next.lat,
    lon: keepPrevPos ? prev.lon : next.lon,
    sog: next.sog ?? prev.sog,
    cog: next.cog ?? prev.cog,
    heading: next.heading ?? prev.heading,
    dest: next.dest || prev.dest,
    shipType: keepPrevType || keepPrevCat ? prev.shipType : next.shipType,
    shipTypeCode: keepPrevType ? prev.shipTypeCode : next.shipTypeCode,
    category: keepPrevCat ? prev.category : next.category,
    flag: next.flag || prev.flag,
    length: next.length ?? prev.length,
    draught: next.draught ?? prev.draught,
    status: next.status || prev.status,
    kind: next.kind === 'vessel' && prev.kind !== 'vessel' ? prev.kind : next.kind,
    seenAt: Math.max(prev.seenAt, next.seenAt),
  }
}

export function pruneVessels(
  map: Map<string, AisVessel>,
  now = Date.now(),
  bounds?: AisBbox | null
): AisVessel[] {
  let padLat = 0
  let padLon = 0
  if (bounds) {
    padLat = Math.max(0.05, (bounds.north - bounds.south) * 0.25)
    padLon = Math.max(0.05, (bounds.east - bounds.west) * 0.25)
  }

  for (const [id, v] of map.entries()) {
    if (now - v.seenAt > AIS_DROP_MS) {
      map.delete(id)
      continue
    }
    if (
      bounds &&
      (v.lat < bounds.south - padLat ||
        v.lat > bounds.north + padLat ||
        v.lon < bounds.west - padLon ||
        v.lon > bounds.east + padLon)
    ) {
      map.delete(id)
    }
  }
  return [...map.values()].sort((a, b) => b.seenAt - a.seenAt)
}

export function isStaleVessel(v: AisVessel, now = Date.now()): boolean {
  return now - v.seenAt > AIS_STALE_MS
}

export async function fetchAisSnapshot(
  bbox: AisBbox,
  customRelayUrl?: string,
  signal?: AbortSignal
): Promise<AisVessel[]> {
  // Open Waters AIS erwartet south,west,north,east!
  const owBbox = `${bbox.south.toFixed(4)},${bbox.west.toFixed(4)},${bbox.north.toFixed(4)},${bbox.east.toFixed(4)}`
  const relayBbox = `${bbox.west.toFixed(4)},${bbox.south.toFixed(4)},${bbox.east.toFixed(4)},${bbox.north.toFixed(4)}`
  const url = customRelayUrl?.trim()
    ? `${customRelayUrl.trim().replace(/\/$/, '')}/?bbox=${relayBbox}`
    : `https://ais.openwaters.io/v1/vessels?bbox=${owBbox}`

  const res = await fetch(url, { signal })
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
