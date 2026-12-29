// Arbeitspaket E · Lokaler Garmin-FIT-Parser (session, record, dive_summary)
// Kein Upload, kein Garmin-Login. Verarbeitet File.arrayBuffer() rein im Browser.

export interface ParsedFitDive {
  checksum: string
  startedAtUtc: string
  durationSec: number | null
  maxDepthM: number | null
  avgDepthM: number | null
  minTempC: number | null
  startLat: number | null
  startLon: number | null
  profileSamples: { tSec: number; depthM: number; tempC?: number | null }[]
  messagesDecoded: { session: number; record: number; diveSummary: number }
}

const FIT_EPOCH_UNIX_SEC = 631065600 // 1989-12-31T00:00:00Z
const SEMICIRCLE_TO_DEG = 180 / 2147483648 // 180 / 2^31

// Deterministischer SHA-256 (WebCrypto) mit sicherem Fallback
export async function computeArrayBufferChecksum(buf: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', buf)
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  const bytes = new Uint8Array(buf)
  let h1 = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i]
    h1 = Math.imul(h1, 0x01000193)
  }
  return 'fnv1a-' + (h1 >>> 0).toString(16).padStart(8, '0') + '-' + bytes.length
}

interface FieldDef {
  num: number
  size: number
  baseType: number
}
interface MesgDef {
  arch: number // 0 = LE, 1 = BE
  globalMesgNum: number
  fields: FieldDef[]
}

function readFieldValue(view: DataView, offset: number, f: FieldDef, littleEndian: boolean): number | null {
  const bt = f.baseType & 0x1f
  if (offset + f.size > view.byteLength) return null
  if (bt === 1 && f.size === 1) {
    const v = view.getInt8(offset)
    return v === 0x7f ? null : v
  }
  if (bt === 2 && f.size === 1) {
    const v = view.getUint8(offset)
    return v === 0xff ? null : v
  }
  if (bt === 3 && f.size === 2) {
    const v = view.getInt16(offset, littleEndian)
    return v === 0x7fff ? null : v
  }
  if (bt === 4 && f.size === 2) {
    const v = view.getUint16(offset, littleEndian)
    return v === 0xffff ? null : v
  }
  if (bt === 5 && f.size === 4) {
    const v = view.getInt32(offset, littleEndian)
    return v === 0x7fffffff ? null : v
  }
  if (bt === 6 && f.size === 4) {
    const v = view.getUint32(offset, littleEndian)
    return v === 0xffffffff ? null : v
  }
  return null
}

/** Dekodiert eine Garmin-FIT-Datei lokal aus einem ArrayBuffer. */
export async function parseGarminFitFile(buf: ArrayBuffer): Promise<ParsedFitDive> {
  if (!buf || buf.byteLength < 14) {
    throw new Error('Ungültige FIT-Datei (zu kurz). Bitte eine gültige .fit-Datei wählen oder manuell erfassen.')
  }
  const view = new DataView(buf)
  const headerSize = view.getUint8(0)
  if (headerSize < 12 || headerSize > buf.byteLength) {
    throw new Error('Ungültiger FIT-Header. Bitte eine gültige Garmin-.fit-Datei wählen.')
  }
  const sig = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))
  if (sig !== '.FIT') {
    throw new Error('Keine gültige Garmin-FIT-Signatur (.FIT fehlt). Manuelle Erfassung steht bereit.')
  }
  const dataSize = view.getUint32(4, true)
  const dataEnd = Math.min(buf.byteLength, headerSize + dataSize)

  const defs = new Map<number, MesgDef>()
  let pos = headerSize
  let sessionCount = 0
  let recordCount = 0
  let diveSummaryCount = 0

  let startTimestampFit: number | null = null
  let durationSec: number | null = null
  let maxDepthM: number | null = null
  let avgDepthM: number | null = null
  let minTempC: number | null = null
  let startLat: number | null = null
  let startLon: number | null = null
  const samples: { tSec: number; depthM: number; tempC?: number | null }[] = []

  while (pos < dataEnd) {
    const header = view.getUint8(pos++)
    const isCompressed = (header & 0x80) !== 0
    if (isCompressed) {
      // Compressed timestamp header not expected in synthetic/modern dive logs; stop safely
      break
    }
    const isDefinition = (header & 0x40) !== 0
    const hasDevData = (header & 0x20) !== 0
    const localMesg = header & 0x0f

    if (isDefinition) {
      if (pos + 5 > dataEnd) break
      pos++ // reserved
      const arch = view.getUint8(pos++)
      const le = arch === 0
      const globalMesgNum = view.getUint16(pos, le)
      pos += 2
      const numFields = view.getUint8(pos++)
      const fields: FieldDef[] = []
      for (let i = 0; i < numFields && pos + 3 <= dataEnd; i++) {
        fields.push({ num: view.getUint8(pos), size: view.getUint8(pos + 1), baseType: view.getUint8(pos + 2) })
        pos += 3
      }
      if (hasDevData && pos < dataEnd) {
        const numDev = view.getUint8(pos++)
        pos += numDev * 3
      }
      defs.set(localMesg, { arch, globalMesgNum, fields })
    } else {
      const def = defs.get(localMesg)
      if (!def) break
      const le = def.arch === 0
      const vals = new Map<number, number | null>()
      for (const f of def.fields) {
        vals.set(f.num, readFieldValue(view, pos, f, le))
        pos += f.size
      }

      // Mesg 18 = session
      if (def.globalMesgNum === 18) {
        sessionCount++
        const st = vals.get(2) ?? vals.get(253)
        if (st !== null && st !== undefined) startTimestampFit = st
        const elapsedMs = vals.get(7) ?? vals.get(8)
        if (elapsedMs !== null && elapsedMs !== undefined && elapsedMs > 0) durationSec = Math.round(elapsedMs / 1000)
        const latSemi = vals.get(3)
        const lonSemi = vals.get(4)
        if (latSemi !== null && latSemi !== undefined && lonSemi !== null && lonSemi !== undefined) {
          const lat = latSemi * SEMICIRCLE_TO_DEG
          const lon = lonSemi * SEMICIRCLE_TO_DEG
          if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
            startLat = Number(lat.toFixed(5))
            startLon = Number(lon.toFixed(5))
          }
        }
        const tMin = vals.get(64) ?? vals.get(57)
        if (tMin !== null && tMin !== undefined && tMin >= -5 && tMin <= 45) minTempC = tMin
      }

      // Mesg 258 = dive_summary
      if (def.globalMesgNum === 258) {
        diveSummaryCount++
        const avgMm = vals.get(2)
        const maxMm = vals.get(3)
        const bottomMs = vals.get(11)
        if (avgMm !== null && avgMm !== undefined && avgMm > 0) avgDepthM = Number((avgMm / 1000).toFixed(1))
        if (maxMm !== null && maxMm !== undefined && maxMm > 0) maxDepthM = Number((maxMm / 1000).toFixed(1))
        if (bottomMs !== null && bottomMs !== undefined && bottomMs > 0 && durationSec === null) {
          durationSec = Math.round(bottomMs / 1000)
        }
      }

      // Mesg 20 = record
      if (def.globalMesgNum === 20) {
        recordCount++
        const ts = vals.get(253)
        const depthMm = vals.get(92)
        const tempC = vals.get(13)
        const latSemi = vals.get(0)
        const lonSemi = vals.get(1)
        if (startLat === null && latSemi !== null && latSemi !== undefined && lonSemi !== null && lonSemi !== undefined) {
          const lat = latSemi * SEMICIRCLE_TO_DEG
          const lon = lonSemi * SEMICIRCLE_TO_DEG
          if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
            startLat = Number(lat.toFixed(5))
            startLon = Number(lon.toFixed(5))
          }
        }
        if (ts !== null && ts !== undefined && startTimestampFit === null) startTimestampFit = ts
        if (depthMm !== null && depthMm !== undefined && depthMm >= 0 && depthMm <= 200000) {
          const dM = Number((depthMm / 1000).toFixed(1))
          const tSec = ts !== null && ts !== undefined && startTimestampFit !== null ? Math.max(0, ts - startTimestampFit) : samples.length * 60
          samples.push({ tSec, depthM: dM, tempC: tempC !== null && tempC !== undefined ? tempC : null })
          if (maxDepthM === null || dM > maxDepthM) maxDepthM = dM
        }
        if (tempC !== null && tempC !== undefined && tempC >= -5 && tempC <= 45) {
          if (minTempC === null || tempC < minTempC) minTempC = tempC
        }
      }
    }
  }

  if (sessionCount === 0 && recordCount === 0 && diveSummaryCount === 0) {
    throw new Error('Die FIT-Datei enthält keine Tauchdaten (session, record oder dive_summary).')
  }

  if (avgDepthM === null && samples.length > 0) {
    avgDepthM = Number((samples.reduce((s, p) => s + p.depthM, 0) / samples.length).toFixed(1))
  }

  const startedAtUtc =
    startTimestampFit !== null
      ? new Date((startTimestampFit + FIT_EPOCH_UNIX_SEC) * 1000).toISOString()
      : new Date().toISOString()

  const checksum = await computeArrayBufferChecksum(buf)
  return {
    checksum,
    startedAtUtc,
    durationSec,
    maxDepthM,
    avgDepthM,
    minTempC,
    startLat,
    startLon,
    profileSamples: samples,
    messagesDecoded: { session: sessionCount, record: recordCount, diveSummary: diveSummaryCount },
  }
}

/** Erzeugt eine gültige synthetische Garmin-FIT-Tauchdatei für automatisierte Tests (keine echten Privatdaten). */
export function buildSyntheticFitDive(opts: {
  startUnixSec?: number
  durationSec?: number
  maxDepthM?: number
  avgDepthM?: number
  minTempC?: number
  lat?: number | null
  lon?: number | null
  samples?: { tSec: number; depthM: number; tempC: number }[]
}): ArrayBuffer {
  const startFit = (opts.startUnixSec ?? Math.floor(Date.UTC(2026, 11, 20, 5, 30, 0) / 1000)) - FIT_EPOCH_UNIX_SEC
  const durationMs = (opts.durationSec ?? 2700) * 1000
  const maxMm = Math.round((opts.maxDepthM ?? 24.5) * 1000)
  const avgMm = Math.round((opts.avgDepthM ?? 14.2) * 1000)
  const minTemp = opts.minTempC ?? 28
  const latSemi = opts.lat !== undefined && opts.lat !== null ? Math.round(opts.lat / SEMICIRCLE_TO_DEG) : 0x7fffffff
  const lonSemi = opts.lon !== undefined && opts.lon !== null ? Math.round(opts.lon / SEMICIRCLE_TO_DEG) : 0x7fffffff
  const samples = opts.samples ?? [
    { tSec: 0, depthM: 0.5, tempC: 29 },
    { tSec: 600, depthM: 18.0, tempC: 28 },
    { tSec: 1500, depthM: opts.maxDepthM ?? 24.5, tempC: minTemp },
    { tSec: 2400, depthM: 5.0, tempC: 29 },
    { tSec: 2700, depthM: 0.2, tempC: 29 },
  ]

  const chunks: number[] = []
  const pushU8 = (v: number) => chunks.push(v & 0xff)
  const pushI8 = (v: number) => chunks.push(v & 0xff)
  const pushU16 = (v: number) => chunks.push(v & 0xff, (v >> 8) & 0xff)
  const pushU32 = (v: number) => chunks.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff)
  const pushI32 = (v: number) => pushU32(v)

  // Definition local 0 -> session (18): fields 2(u32), 3(i32), 4(i32), 7(u32), 64(i8)
  pushU8(0x40); pushU8(0); pushU8(0); pushU16(18); pushU8(5)
  pushU8(2); pushU8(4); pushU8(0x86)
  pushU8(3); pushU8(4); pushU8(0x85)
  pushU8(4); pushU8(4); pushU8(0x85)
  pushU8(7); pushU8(4); pushU8(0x86)
  pushU8(64); pushU8(1); pushU8(0x01)
  // Data local 0
  pushU8(0x00); pushU32(startFit); pushI32(latSemi); pushI32(lonSemi); pushU32(durationMs); pushI8(minTemp)

  // Definition local 1 -> dive_summary (258): fields 2(u32 avg_depth), 3(u32 max_depth), 11(u32 bottom_time)
  pushU8(0x41); pushU8(0); pushU8(0); pushU16(258); pushU8(3)
  pushU8(2); pushU8(4); pushU8(0x86)
  pushU8(3); pushU8(4); pushU8(0x86)
  pushU8(11); pushU8(4); pushU8(0x86)
  // Data local 1
  pushU8(0x01); pushU32(avgMm); pushU32(maxMm); pushU32(durationMs)

  // Definition local 2 -> record (20): fields 253(u32 ts), 92(u32 depth mm), 13(i8 temp)
  pushU8(0x42); pushU8(0); pushU8(0); pushU16(20); pushU8(3)
  pushU8(253); pushU8(4); pushU8(0x86)
  pushU8(92); pushU8(4); pushU8(0x86)
  pushU8(13); pushU8(1); pushU8(0x01)
  for (const s of samples) {
    pushU8(0x02); pushU32(startFit + s.tSec); pushU32(Math.round(s.depthM * 1000)); pushI8(s.tempC)
  }

  const dataBytes = new Uint8Array(chunks)
  const total = new Uint8Array(14 + dataBytes.length + 2)
  const dv = new DataView(total.buffer)
  dv.setUint8(0, 14) // header size
  dv.setUint8(1, 0x20) // protocol 2.0
  dv.setUint16(2, 2140, true) // profile version
  dv.setUint32(4, dataBytes.length, true)
  total[8] = 0x2e; total[9] = 0x46; total[10] = 0x49; total[11] = 0x54 // '.FIT'
  dv.setUint16(12, 0, true)
  total.set(dataBytes, 14)
  return total.buffer
}
