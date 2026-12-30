#!/usr/bin/env node
// Sichtbarer Malediven-Bestand: alle bekannten Tauchplätze aus Marine v1 (Altbestand) und dem
// OSM-Abgleich (Geofabrik-Auszug 28.12.2026) werden als Karten angezeigt. Die Entscheidungshistorie
// (legacy-map.json, open-cases.v2.json, legacy-history-197.json) bleibt unverändert.
// Dubletten: gleicher Name (normalisiert) innerhalb von ca. 500 m = ein Platz; beide IDs bleiben als aliasIds.
// Die 8 Fehlverknüpfungen und die 6 zurückgestellten Zusammenführungen werden nie zusammengeführt.
// Aufruf aus dem Projektordner, nach build-mv-catalog.mjs. Idempotent.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const dir = 'public/data/mv/'
const read = (p) => readFileSync(p, 'utf8')
const payload = JSON.parse(read(dir + 'sites.v2.json'))
const legacyMap = JSON.parse(read(dir + 'legacy-map.json'))
const openCases = JSON.parse(read(dir + 'open-cases.v2.json'))
const manifest = JSON.parse(read(dir + 'manifest.json'))
const global = JSON.parse(read('public/data/dive-sites-global.json')).sites.filter((x) => x[3] === 'Malediven')

const csv = read('docs/maldives/osm-abgleich-mv.csv').trim().split(/\r?\n/)
const keys = csv[0].split(',')
const osm = csv.slice(1).map((line) => {
  const cells = [...(',' + line).matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2]).replaceAll('""', '"'))
  return Object.fromEntries(keys.map((k, i) => [k, cells[i]]))
})
const osmById = new Map(osm.map((o) => ['osm-' + o.osmId, o]))

const official = payload.sites.filter((s) => !s.catalogEntry)
const decisions = new Map(legacyMap.entries.map((e) => [e.legacyId, e]))

const hav = (a, b) => {
  const r = Math.PI / 180
  return (
    6371000 *
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
          Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lon - b.lon) * r) / 2) ** 2
      )
    )
  )
}
const norm = (n) =>
  n
    .normalize('NFD')
    .toLowerCase()
    .replace(/aa/g, 'a')
    .replace(/thila|tila/g, 'thila')
    .replace(/house ?reef|housereef|hausriff/g, 'housereef')
    .replace(/[^a-z0-9]/g, '')

// Ein-/Ausstiegspunkte mit Nummer sind Unterpunkte eines Tauchplatzes, keine eigenen Plätze.
const isEntryExit = (name) => /^(exit|entrence|entrance|entry)\b|exit$/i.test(name.trim())

// Nie zusammenführen: 8 Fehlverknüpfungen und 6 zurückgestellte Zusammenführungen (Paare Quelle ↔ Gegenstück).
const neverMerge = [
  ['osm-9555754853', 'mv-sa-dhigurah-beyru'],
  ['osm-8584458552', 'mv-na-bathala-maaga'],
  ['osm-14345794223', 'mv-sm-guraidhoo-corner'],
  ['osm-663869951', 'mv-sm-embudu-express'],
  ['osm-7158528485', 'mv-na-maaya-fushi'],
  ['osm-8584208531', 'mv-ra-caves'],
  ['osm-663869948', 'mv-sm-medhu-faru'],
  ['osm-663869910', 'mv-sm-rannaalhi-thila'],
  ['osm-7151743385', 'mv-vv-miyaru-kandu'],
  ['osm-7156015285', 'mv-sa-maamigili-beyru'],
  ['osm-7156015485', 'mv-sa-rangali-madivaru'],
  ['osm-8584302415', 'mv-sa-rangali-madivaru'],
  ['osm-9516447813', 'mv-fu-farikede'],
  ['osm-9526089945', 'mv-fu-tiger-zoo'],
]
const siteIdsOf = (id) => {
  const out = new Set([id])
  for (const s of official) if (s.legacyIds.includes(id)) out.add(s.siteId)
  return out
}
const forbidden = (a, bIds) =>
  neverMerge.some(([x, y]) => {
    const xs = siteIdsOf(x)
    const ys = siteIdsOf(y)
    return (xs.has(a) && [...bIds].some((b) => ys.has(b))) || (ys.has(a) && [...bIds].some((b) => xs.has(b)))
  })

const ATOLL = {
  'South Ari Atoll': ['South Ari Atoll', 'Alifu Dhaalu (ADh)'],
  'North Ari Atoll': ['North Ari Atoll', 'Alifu Alifu (AA)'],
  'Baa Atoll (UNESCO)': ['Baa Atoll', 'Baa (B)'],
  'Baa Atoll': ['Baa Atoll', 'Baa (B)'],
  'North Malé Atoll': ['North Malé Atoll', 'Kaafu (K)'],
  'South Malé Atoll': ['South Malé Atoll', 'Kaafu (K)'],
  'Rasdhoo Atoll': ['Rasdhoo Atoll', 'Alifu Alifu (AA)'],
  'Vaavu Atoll': ['Vaavu Atoll', 'Vaavu (V)'],
  'Lhaviyani Atoll': ['Lhaviyani Atoll', 'Lhaviyani (Lh)'],
  'Meemu Atoll': ['Meemu Atoll', 'Meemu Atoll'],
  'Laamu Atoll': ['Laamu Atoll', 'Laamu Atoll'],
  'Noonu Atoll': ['Noonu Atoll', 'Noonu Atoll'],
  'Dhaalu Atoll': ['Dhaalu Atoll', 'Dhaalu Atoll'],
  'Faafu Atoll': ['Faafu Atoll', 'Faafu Atoll'],
  Fuvahmulah: ['Fuvahmulah', 'Gnaviyani (Gn)'],
  'Addu Atoll': ['Addu Atoll', 'Seenu (S)'],
}
const TYPE = ['reef', 'thila', 'channel', 'wall', 'wreck', 'cave', 'manta', 'muck']
function inferType(name, category) {
  const n = name.toLowerCase()
  if (category === 'wrack' || /wreck|wrack/.test(n)) return 'wreck'
  if (/thila|tila|giri/.test(n)) return 'thila'
  if (/kandu|channel/.test(n)) return 'channel'
  if (/cave|arch/.test(n)) return 'cave'
  if (/wall/.test(n)) return 'wall'
  if (/manta/.test(n)) return 'manta'
  return 'reef'
}

const legacyRows = new Map(global.map(([id, name, region, , lat, lon, type, min, max]) => [id, { id, name, region, lat, lon, type, min, max }]))

// Kandidaten
const candidates = []
const hidden = []
for (const row of legacyRows.values()) {
  const d = decisions.get(row.id)
  if (d.decision === 'keep' || d.decision === 'merge') continue // bereits als amtliche Karte bzw. darin enthalten
  if (d.decision === 'exclude' && isEntryExit(row.name)) {
    hidden.push({ id: row.id, name: row.name, why: 'Ein-/Ausstiegspunkt (Unterpunkt), kein eigener Tauchplatz' })
    continue
  }
  candidates.push({
    id: row.id,
    name: row.name,
    lat: row.lat,
    lon: row.lon,
    region: row.region,
    kind: 'legacy',
    source: row.id.startsWith('osm-') ? 'osm' : 'curated',
    weak: d.decision === 'exclude',
    type: TYPE[row.type] ?? 'reef',
    min: row.min,
    max: row.max,
  })
}
const referenceLinks = []
for (const c of openCases.cases.filter((c) => c.sourceKind === 'osm_extra')) {
  const id = 'osm-' + c.caseId.replace(/^osm-(node|way)-/, '')
  const o = osmById.get(id)
  if (!o) throw new Error('OSM fehlt ' + id)
  if (o.category === 'teilpunkt') {
    hidden.push({ id, name: o.name, why: 'Ein-/Ausstiegspunkt (Unterpunkt), kein eigener Tauchplatz' })
    continue
  }
  candidates.push({
    id,
    name: o.name || c.name,
    lat: c.lat,
    lon: c.lon,
    region: null,
    kind: 'osm_extra',
    source: 'osm',
    weak: o.category === 'unklar' || !o.name,
    type: inferType(o.name || '', o.category),
    osmType: o.osmType,
    nearestIsland: o.nearestIsland,
  })
}
for (const o of osm.filter((o) => o.inLegacy === 'False' && o.decision === 'exclude')) {
  hidden.push({ id: 'osm-' + o.osmId, name: o.name || '(ohne Namen)', why: o.reason })
}
for (const o of osm.filter((o) => o.decision === 'reference')) {
  referenceLinks.push({ id: 'osm-' + o.osmId, name: o.name, lat: +o.lat, lon: +o.lon })
}

// Anzeigeposition der amtlichen Karten (ohne Schutzgebietsbezug bevorzugt: Riff, sonst Altbestandspunkt)
function officialPoint(s) {
  const refs = s.locationRefs ?? []
  const reef = refs.find((r) => r.role === 'reef')
  if (reef) return { lat: reef.lat, lon: reef.lon }
  if (s.positions[0] && s.positions[0].type !== 'mpa_reference') return s.positions[0]
  const legacy = refs.find((r) => r.role === 'legacy_point')
  if (legacy) return { lat: legacy.lat, lon: legacy.lon }
  if (s.legacyMarker) return s.legacyMarker
  if (s.positions[0]) return s.positions[0]
  return null
}

const clusters = official.map((s) => ({
  official: s,
  name: s.name,
  names: [s.name, ...s.aliases],
  points: [officialPoint(s)].filter(Boolean),
  ids: [s.siteId, ...s.legacyIds],
  members: [],
}))

const dedupes = []
// kuratierte Altbestandspunkte zuerst, dann OSM
const order = [...candidates].sort((a, b) => (a.source === b.source ? 0 : a.source === 'curated' ? -1 : 1))
for (const c of order) {
  let hit = null
  let hitDist = Infinity
  for (const cl of clusters) {
    const sameName = norm(cl.name) === norm(c.name)
    if (!sameName) continue
    const d = Math.min(...cl.points.map((p) => hav(p, c)))
    if (d <= 500 && d < hitDist && !forbidden(c.id, new Set(cl.ids))) {
      hit = cl
      hitDist = d
    }
  }
  if (hit) {
    hit.members.push(c)
    hit.ids.push(c.id)
    hit.points.push({ lat: c.lat, lon: c.lon })
    if (!hit.names.includes(c.name)) hit.names.push(c.name)
    dedupes.push({ id: c.id, name: c.name, into: hit.official ? hit.official.siteId : hit.members[0].id, intoName: hit.name, distM: Math.round(hitDist) })
  } else {
    clusters.push({ official: null, name: c.name, names: [c.name], points: [{ lat: c.lat, lon: c.lon }], ids: [c.id], members: [c] })
  }
}
// OSM-Referenzobjekte (Lagehinweise zu amtlichen Karten) als Alias-ID anhängen
for (const r of referenceLinks) {
  const cl = clusters.find((cl) => cl.official && cl.names.some((n) => norm(n) === norm(r.name)) && Math.min(...cl.points.map((p) => hav(p, r))) <= 500)
  if (cl) {
    cl.ids.push(r.id)
    dedupes.push({ id: r.id, name: r.name, into: cl.official.siteId, intoName: cl.name, distM: Math.round(Math.min(...cl.points.map((p) => hav(p, r)))), reference: true })
  } else hidden.push({ id: r.id, name: r.name, why: 'Referenzobjekt ohne Zuordnung' })
}

const reviewDate = payload.reviewDate
const depthFromTags = (id) => {
  const o = osmById.get(id)
  if (!o || !o.depthTags) return null
  try {
    const t = JSON.parse(o.depthTags)
    return t['scuba_diving:depth'] ?? t['scuba_diving:maxdepth'] ?? t.depth ?? null
  } catch {
    return null
  }
}

function nearestRegion(p) {
  let best = null
  let bd = Infinity
  for (const row of legacyRows.values()) {
    const d = hav(row, p)
    if (d < bd) {
      bd = d
      best = row.region
    }
  }
  return best
}

const listed = []
for (const cl of clusters) {
  if (cl.official) {
    const extra = cl.ids.filter((id) => id !== cl.official.siteId && !cl.official.legacyIds.includes(id))
    const s = { ...cl.official }
    if (extra.length) s.aliasIds = extra
    else delete s.aliasIds
    const extraNames = cl.names.filter((n) => n !== s.name && !s.aliases.includes(n))
    if (extraNames.length) s.aliases = [...s.aliases, ...extraNames]
    listed.push(s)
    continue
  }
  const primary = cl.members[0]
  const p = { lat: primary.lat, lon: primary.lon }
  const region = primary.region ?? nearestRegion(p)
  const [atoll, adminRegion] = ATOLL[region] ?? [region, region]
  const aliasIds = cl.members.map((m) => m.id)
  const osmMember = cl.members.find((m) => m.id.startsWith('osm-'))
  const curated = cl.members.find((m) => m.source === 'curated')
  const identitySource = osmMember
    ? 'https://www.openstreetmap.org/' + (osmById.get(osmMember.id)?.osmType ?? 'node') + '/' + osmMember.id.slice(4)
    : 'public/data/dive-sites-global.json#' + primary.id
  const unnamed = /^OSM \d+$/.test(primary.name) || /^\?/.test(primary.name)
  const weak = cl.members.every((m) => m.weak) || unnamed
  const depths = { reefTopM: null, bottomDepthM: null, observedMaxDepthM: null, legacyUnverifiedRange: null }
  if (curated) depths.legacyUnverifiedRange = curated.min + '–' + curated.max + ' m · ' + curated.id + ' · v1'
  for (const m of cl.members) {
    const dv = depthFromTags(m.id)
    if (dv && !depths.observedMaxDepthM) {
      depths.observedMaxDepthM = {
        value: dv,
        unit: 'm',
        source: 'OpenStreetMap',
        sourceIdOrUrl: 'https://www.openstreetmap.org/node/' + m.id.slice(4),
        license: 'ODbL 1.0',
        fetchedAt: reviewDate,
        observedOrValidAt: 'unknown',
        verificationStatus: 'single_source',
      }
    }
  }
  const srcLabel = primary.source === 'curated' ? 'Marine v1 (kuratierter Altbestand)' : 'OpenStreetMap'
  listed.push({
    siteId: primary.id,
    legacyIds: [],
    aliasIds,
    catalogEntry: 'listed',
    quality: weak ? 'unverified' : 'approximate',
    name: unnamed && /^OSM \d+$/.test(primary.name) ? primary.name + ' (ohne Namen in OSM)' : primary.name,
    aliases: cl.names.filter((n) => n !== primary.name),
    country: 'Maldives',
    atoll,
    adminRegion,
    nearestIsland: primary.nearestIsland ?? '',
    siteType: primary.type,
    positions: [
      {
        lat: p.lat,
        lon: p.lon,
        type: 'approximate',
        accuracyM: null,
        evidence: {
          value: primary.name,
          unit: '',
          source: srcLabel,
          sourceIdOrUrl: osmMember && !curated ? identitySource : 'public/data/dive-sites-global.json#' + primary.id,
          license: primary.source === 'curated' ? 'Marine v1' : 'ODbL 1.0',
          fetchedAt: reviewDate,
          observedOrValidAt: 'unknown',
          verificationStatus: 'single_source',
        },
      },
    ],
    depths,
    accessStatus: 'unknown',
    identitySource,
    accessEvidence: { source: null, checkedAt: reviewDate, validFrom: null, validUntil: null, conditionsMet: false },
    accessNoteDe: 'Zugang nicht geprüft.',
    accessNoteEn: 'Access not checked.',
    protectedStatus: { isProtected: null, checkedAt: reviewDate },
    difficulty: 'unknown',
    conflicts: [],
    locationRefs: [],
    diveEntry: {
      status: 'unverified',
      noteDe: 'Taucheinstieg nicht belegt.',
      noteEn: 'Dive entry not evidenced.',
    },
    briefingDe: 'Position aus ' + srcLabel + '. Lage ungefähr.',
    briefingEn: 'Position from ' + (primary.source === 'curated' ? 'Marine v1 (curated legacy)' : 'OpenStreetMap') + '. Approximate location.',
  })
}

const out = { ...payload, sites: listed, count: listed.length }
const sitesText = JSON.stringify(out, null, 2) + '\n'
writeFileSync(dir + 'sites.v2.json', sitesText)

const byAtoll = {}
for (const s of listed) byAtoll[s.atoll] = (byAtoll[s.atoll] ?? 0) + 1
manifest.counts.approvedSites = listed.length
manifest.counts.byAtoll = byAtoll
manifest.counts.visibleSites = listed.length
manifest.counts.officialCards = official.length
const bytes = Buffer.from(sitesText)
manifest.files['sites.v2.json'] = { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength }
writeFileSync(dir + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')

const report = {
  official: official.length,
  candidates: candidates.length,
  visible: listed.length,
  listedNew: listed.filter((s) => s.catalogEntry === 'listed').length,
  dedupes,
  hidden,
  quality: listed.reduce((a, s) => ((a[s.quality ?? 'official'] = (a[s.quality ?? 'official'] ?? 0) + 1), a), {}),
}
writeFileSync('/workspace/mv-visible/visible-report.json', JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ ...report, dedupes: dedupes.length, hidden: hidden.length }))
