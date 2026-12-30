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
  if ((bt === 0 || bt === 2) && f.size === 1) {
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
// FIT integrity covers the declared header, data and trailing CRC (reflected CRC-16).
function validCrc(bytes: Uint8Array) {
  let crc = 0
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xa001 : 0)
  }
  return crc === 0
}

export async function parseGarminFitFile(buf: ArrayBuffer): Promise<ParsedFitDive> {
  const bytes = new Uint8Array(buf),
    view = new DataView(buf)
  const header = bytes[0]
  const invalid = () =>
    new Error('FIT-Datei unvollständig oder beschädigt. Länge, Datensätze und Prüfsumme kontrollieren.')
  if (bytes.length < 14 || ![12, 14].includes(header) || view.getUint32(8) !== 0x2e464954) throw invalid()
  const end = header + view.getUint32(4, true)
  if (
    end + 2 !== bytes.length ||
    !validCrc(bytes) ||
    (header === 14 && view.getUint16(12) !== 0 && !validCrc(bytes.subarray(0, 14)))
  )
    throw invalid()
  let cursor = header
  const take = (n: number) => {
    if (cursor + n > end) throw invalid()
    cursor += n
    return cursor - n
  }
  type Fields = Record<number, number | undefined>
  const defs = new Map<number, MesgDef>()
  const sessions: Fields[] = [],
    summaries: Fields[] = [],
    records: Fields[] = []
  let activity = false
  while (cursor < end) {
    const tag = bytes[take(1)],
      local = tag & 15
    if (tag & 128) throw Error('Komprimierte FIT-Zeitstempel werden nicht unterstützt. Import abgebrochen.')
    if (tag & 64) {
      const start = take(5),
        arch = bytes[start + 1]
      if (arch > 1) throw invalid()
      const globalMesgNum = view.getUint16(start + 2, arch === 0)
      const fields: FieldDef[] = []
      const readDefs = (count: number, developer = false) => {
        for (let i = 0; i < count; i++) {
          const offset = take(3)
          if (!bytes[offset + 1]) throw invalid()
          fields.push({ num: developer ? -1 : bytes[offset], size: bytes[offset + 1], baseType: bytes[offset + 2] })
        }
      }
      readDefs(bytes[start + 4])
      if (tag & 32) readDefs(bytes[take(1)], true)
      defs.set(local, { arch, globalMesgNum, fields })
      continue
    }
    const def = defs.get(local)
    if (!def || tag & 32) throw invalid()
    const fields: Fields = {}
    for (const f of def.fields) {
      const offset = take(f.size)
      if (f.num === -1) continue
      const val = readFieldValue(view, offset, f, def.arch === 0)
      if (val != null) fields[f.num] = val
    }
    switch (def.globalMesgNum) {
      case 0:
        activity = fields[0] === 4
        break
      case 18:
        sessions.push(fields)
        break
      case 20:
        records.push(fields)
        break
      case 268:
        if (fields[0] == null || fields[0] === 18) summaries.push(fields)
        break
      // dive_settings (258) and other non-profile records carry no summary.
    }
  }
  const session = sessions[0],
    summary = summaries[0] ?? {}
  if (!activity || sessions.length !== 1 || session[5] !== 53 || summaries.length > 1)
    throw Error('Genau eine FIT-Aktivität der Sportart Tauchen ist erforderlich.')
  const start = session[2]
  if (start == null || start < 0x10000000) throw Error('Gültige Startzeit fehlt. Import abgebrochen.')
  const duration = session[8] ?? session[7]
  const samples: ParsedFitDive['profileSamples'] = []
  let minTemp: number | null = null,
    maxSample: number | null = null
  const gps = records.find((row) => row[0] != null && row[1] != null)
  const coords = session[3] != null && session[4] != null ? [session[3], session[4]] : [gps?.[0], gps?.[1]]
  for (const row of records) {
    if (row[92] == null) continue
    const time = row[253]
    if (time == null || time < start || time - start < (samples.at(-1)?.tSec ?? 0)) throw invalid()
    const depthM = row[92] / 1000,
      tempC = row[13] ?? null
    maxSample = Math.max(maxSample ?? 0, depthM)
    if (tempC != null) minTemp = Math.min(minTemp ?? Infinity, tempC)
    samples.push({ tSec: time - start, depthM, tempC })
  }
  const max = summary[3] ?? session[141],
    avg = summary[2] ?? session[140]
  if (max == null && maxSample == null) throw Error('FIT enthält keine nutzbaren Tiefendaten.')
  if (max != null && avg != null && avg > max) throw invalid()
  const lat = coords[0] != null ? coords[0] * SEMICIRCLE_TO_DEG : null
  const lon = coords[1] != null ? coords[1] * SEMICIRCLE_TO_DEG : null
  const positioned = lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
  return {
    checksum: await computeArrayBufferChecksum(buf),
    startedAtUtc: new Date((start + FIT_EPOCH_UNIX_SEC) * 1000).toISOString(),
    durationSec: duration != null ? duration / 1000 : null,
    maxDepthM: max == null ? maxSample : max / 1000,
    avgDepthM: avg == null ? null : avg / 1000,
    minTempC: session[150] ?? minTemp,
    startLat: positioned ? lat : null,
    startLon: positioned ? lon : null,
    profileSamples: samples,
    messagesDecoded: { session: sessions.length, record: records.length, diveSummary: summaries.length },
  }
}
