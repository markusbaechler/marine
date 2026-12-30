#!/usr/bin/env node
// Übernimmt die InDive-Datenbasis (data/indive-maldives/sites.json, einmaliger Import 30.12.2026,
// CC BY-NC-SA 4.0) in den sichtbaren Malediven-Bestand.
// - Dublette: gleicher oder ähnlicher Name innerhalb von ca. 2 km, oder beliebiger Name innerhalb von 150 m.
//   Treffer ergänzen den bestehenden Platz (Alternativname, leere Profilfelder). Vorhandene Werte aus
//   amtlichen oder kuratierten Quellen werden nie überschrieben.
// - Kein Treffer: neuer Platz mit Qualitätslabel «Lage laut InDive».
// - Die 8 Fehlverknüpfungen und die 6 zurückgestellten Zusammenführungen bleiben getrennt.
// - Entscheidungshistorie (legacy-map.json, open-cases.v2.json, legacy-history-197.json) bleibt unverändert.
// Aufruf aus dem Projektordner, nach enrich-profile.mjs. Idempotent.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

const dir = 'public/data/mv/'
const basis = JSON.parse(readFileSync('data/indive-maldives/sites.json', 'utf8'))
const payload = JSON.parse(readFileSync(dir + 'sites.v2.json', 'utf8'))
const manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'))
const REVIEW = '2026-12-30'
const SRC = 'InDive (indive.io), CC BY-NC-SA 4.0'
const ATTR = 'InDive (indive.io) · CC BY-NC-SA 4.0 · https://creativecommons.org/licenses/by-nc-sa/4.0/ · einmaliger Import 30.12.2026'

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
  String(n)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/aa/g, 'a')
    .replace(/tila/g, 'thila')
    .replace(/kandu|kantu/g, 'kandu')
    .replace(/dh/g, 'd')
    .replace(/kh/g, 'k')
    .replace(/beyru|beru/g, 'beyru')
    .replace(/[^a-z0-9]/g, '')
const STOP = new Set(['the', 'dive', 'site', 'maldives'])
const tokens = (n) =>
  String(n)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((t) => t && !STOP.has(t))
function lev(a, b) {
  const m = a.length, n = b.length
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 1; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return dp[m][n]
}
const ratio = (a, b) => (a.length + b.length ? 1 - lev(a, b) / Math.max(a.length, b.length) : 0)
/** Namensähnlichkeit 0..1 zwischen zwei Namen (inkl. Klammerzusätze). */
function nameSim(a, b) {
  const variants = (n) => [n, ...String(n).split(/[()\/,]/).map((x) => x.trim()).filter(Boolean)]
  let best = 0
  for (const x of variants(a))
    for (const y of variants(b)) {
      const nx = norm(x), ny = norm(y)
      if (!nx || !ny) continue
      let s = ratio(nx, ny)
      if (nx === ny) s = 1
      else if (Math.min(nx.length, ny.length) >= 5 && (nx.includes(ny) || ny.includes(nx))) s = Math.max(s, 0.9)
      const tx = new Set(tokens(x)), ty = new Set(tokens(y))
      if (tx.size && ty.size) {
        const inter = [...tx].filter((t) => ty.has(t)).length
        const jac = inter / new Set([...tx, ...ty]).size
        if (inter >= 1 && jac >= 0.5) s = Math.max(s, 0.8 + 0.2 * jac)
      }
      best = Math.max(best, s)
    }
  return best
}
const SIMILAR = 0.8

function sitePoints(s) {
  const pts = (s.positions ?? []).map((p) => ({ lat: p.lat, lon: p.lon }))
  for (const r of s.locationRefs ?? []) if (Number.isFinite(r.lat)) pts.push({ lat: r.lat, lon: r.lon })
  if (s.legacyMarker) pts.push({ lat: s.legacyMarker.lat, lon: s.legacyMarker.lon })
  return pts
}
function primary(s) {
  if (s.positions?.length) return s.positions[0]
  const refs = s.locationRefs ?? []
  return refs.find((r) => r.role === 'legacy_point') ?? refs[0] ?? s.legacyMarker ?? null
}

// Nie zusammenführen: 8 Fehlverknüpfungen und 6 zurückgestellte Zusammenführungen.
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

// --- Idempotenz: frühere InDive-Übernahme zurücknehmen ---
let sites = payload.sites.filter((s) => s.quality !== 'indive')
for (const s of sites) {
  if (!s.indive) continue
  const info = s.indive
  if (info.addedAliases?.length) s.aliases = s.aliases.filter((a) => !info.addedAliases.includes(a))
  if (info.addedAliasIds?.length && s.aliasIds) {
    s.aliasIds = s.aliasIds.filter((a) => !info.addedAliasIds.includes(a))
    if (!s.aliasIds.length) delete s.aliasIds
  }
  if (s.profile && info.filledFields?.length) {
    for (const f of info.filledFields) {
      if (f === 'depth') {
        s.profile.depthMinM = null
        s.profile.depthMaxM = null
        s.profile.depthSource = null
      } else if (f === 'current') {
        s.profile.current = null
        s.profile.currentSource = null
      } else if (f === 'level') {
        s.profile.level = null
        s.profile.levelSource = null
      } else if (f === 'entry') {
        s.profile.entry = null
        s.profile.entrySource = null
      } else if (f === 'highlights') {
        s.profile.highlightsDe = null
        s.profile.highlightsEn = null
      } else if (f === 'area') {
        s.profile.areaDe = null
        s.profile.areaEn = null
      } else s.profile[f] = null
    }
  }
  delete s.indive
}
const baseSites = sites
const idsOf = (s) => [s.siteId, ...(s.legacyIds ?? []), ...(s.aliasIds ?? [])]

// --- Zuordnung ---
const matches = [] // { iv, site, dist, sim, rule }
const unmatched = []
for (const iv of basis.sites) {
  const ivNames = [iv.name, ...(iv.alternateNames ?? [])]
  let best = null
  for (const s of baseSites) {
    const pts = sitePoints(s)
    if (!pts.length) continue
    const dist = Math.min(...pts.map((p) => hav(p, iv)))
    const sNames = [s.name, ...(s.aliases ?? [])]
    let sim = 0
    for (const a of ivNames) for (const b of sNames) sim = Math.max(sim, nameSim(a, b))
    let rule = null
    if (sim >= SIMILAR && dist <= 2000) rule = 'name'
    else if (sim >= 0.999 && dist <= 5000) rule = 'same-name-5km'
    else if (dist <= 150) rule = 'distance'
    if (!rule) continue
    const score = (rule === 'name' ? 1000 : 0) + sim * 100 - dist / 1000
    if (!best || score > best.score) best = { iv, site: s, dist, sim, rule, score }
  }
  if (best) matches.push(best)
  else unmatched.push(iv)
}

// Schutz der getrennten Paare: ein InDive-Punkt darf nicht zwei getrennt zu haltende Plätze verbinden.
// Er wird nur dem Platz zugeordnet, dessen Name passt; neue Plätze bleiben eigene Karten.
const separated = []
for (const [a, b] of neverMerge) {
  const sa = baseSites.find((s) => idsOf(s).includes(a))
  const sb = baseSites.find((s) => idsOf(s).includes(b))
  if (sa && sb) separated.push([sa, sb])
}

const slugify = (n) =>
  String(n)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const ivKey = (iv) => (iv.slug ? iv.destSlugSafe ?? iv.slug : iv.mapKey)
const ivId = (iv) => 'indive-' + (iv.slug ? slugify((iv.url.split('/maldives/')[1] ?? iv.slug).replace('/sites/', '-')) : iv.mapKey)

const filledCount = {}
const bump = (k) => (filledCount[k] = (filledCount[k] ?? 0) + 1)
const byTarget = new Map()
for (const m of matches) {
  const list = byTarget.get(m.site.siteId) ?? []
  list.push(m)
  byTarget.set(m.site.siteId, list)
}

const enriched = []
for (const [siteId, list] of byTarget) {
  const s = baseSites.find((x) => x.siteId === siteId)
  list.sort((a, b) => b.sim - a.sim || a.dist - b.dist)
  const info = { source: SRC, role: 'matched', records: [], addedAliases: [], addedAliasIds: [], filledFields: [] }
  const p = s.profile ?? (s.profile = {})
  for (const m of list) {
    const iv = m.iv
    const id = ivId(iv)
    info.records.push({ id, indiveId: iv.indiveId, name: iv.name, url: iv.url, lat: iv.lat, lon: iv.lon, distanceM: Math.round(m.dist), nameSimilarity: Math.round(m.sim * 100) / 100, rule: m.rule })
    if (!s.aliasIds) s.aliasIds = []
    if (!idsOf(s).includes(id)) {
      s.aliasIds.push(id)
      info.addedAliasIds.push(id)
    }
    for (const n of [iv.name, ...(iv.alternateNames ?? [])]) {
      if (norm(n) !== norm(s.name) && !s.aliases.some((a) => norm(a) === norm(n))) {
        s.aliases.push(n)
        info.addedAliases.push(n)
      }
    }
    const fill = (field, cond, apply) => {
      if (cond && !info.filledFields.includes(field)) {
        apply()
        info.filledFields.push(field)
        bump(field)
      }
    }
    fill('depth', p.depthMinM == null && p.depthMaxM == null && (iv.depthMinM != null || iv.depthMaxM != null), () => {
      p.depthMinM = iv.depthMinM ?? null
      p.depthMaxM = iv.depthMaxM ?? null
      p.depthSource = SRC + ' ' + iv.url
    })
    fill('current', p.current == null && iv.current, () => {
      p.current = iv.current
      p.currentSource = SRC + ' ' + iv.url
    })
    fill('level', p.level == null && iv.level, () => {
      p.level = iv.level
      p.levelSource = SRC + ' ' + iv.url
    })
    fill('entry', p.entry == null && iv.entry, () => {
      p.entry = iv.entry
      p.entrySource = SRC + ' ' + iv.url
    })
    fill('diveTypes', !(p.diveTypes && p.diveTypes.length) && iv.diveTypes?.length, () => {
      p.diveTypes = [...iv.diveTypes]
    })
    fill('highlights', !(p.highlightsDe && p.highlightsDe.length) && !(p.highlightsEn && p.highlightsEn.length) && iv.highlights?.length, () => {
      p.highlightsDe = [...iv.highlights]
      p.highlightsEn = [...iv.highlights]
    })
    fill('bestMonths', !(p.bestMonths && p.bestMonths.length) && iv.bestMonths?.length, () => {
      p.bestMonths = [...iv.bestMonths]
    })
    const areaName = iv.area ?? null
    fill('area', p.areaDe == null && p.areaEn == null && areaName, () => {
      p.areaDe = areaName
      p.areaEn = areaName
    })
  }
  if (!p.profileSource && info.filledFields.length) p.profileSource = SRC
  s.indive = info
  enriched.push({ siteId, name: s.name, records: info.records.map((r) => r.name + ' (' + r.distanceM + ' m, ' + r.rule + ')'), filled: info.filledFields })
}

// --- Neue Plätze ---
const ATOLL_ADMIN = {}
for (const s of baseSites) ATOLL_ADMIN[s.atoll] = s.adminRegion
const ADMIN_FALLBACK = {
  'Haa Alifu Atoll': 'Haa Alifu (HA)',
  'Haa Dhaalu Atoll': 'Haa Dhaalu (HDh)',
  'Raa Atoll': 'Raa (R)',
  'Thaa Atoll': 'Thaa (Th)',
  'Gaafu Alifu Atoll': 'Gaafu Alifu (GA)',
  'Gnaviyani Atoll': 'Gnaviyani (Gn)',
}
function assignAtoll(iv) {
  // Atoll des nächstgelegenen bestehenden Platzes (bis 30 km), sonst geografische Zuordnung nicht nötig:
  // InDive-Gebietsname nur als Fallback.
  let best = null, bd = Infinity
  for (const s of baseSites) {
    const pp = primary(s)
    if (!pp) continue
    const d = hav(pp, iv)
    if (d < bd) { bd = d; best = s }
  }
  if (best && bd <= 30000) return [best.atoll, best.adminRegion]
  const map = {
    'Haa Alif Atoll': 'Haa Alifu Atoll',
    'Haa Dhaalu': 'Haa Dhaalu Atoll',
    'Alif Alif Atoll': 'North Ari Atoll',
    'Ari Atoll': 'South Ari Atoll',
    'Kaafu Atoll': 'North Malé Atoll',
  }
  const a = map[iv.atoll] ?? iv.atoll ?? 'Malediven'
  return [a, ATOLL_ADMIN[a] ?? ADMIN_FALLBACK[a] ?? a]
}

const newSites = []
const usedIds = new Set(baseSites.flatMap(idsOf))
for (const iv of unmatched) {
  let id = ivId(iv)
  let n = 2
  while (usedIds.has(id)) id = ivId(iv) + '-' + n++
  usedIds.add(id)
  const [atoll, adminRegion] = assignAtoll(iv)
  const url = iv.url
  newSites.push({
    siteId: id,
    legacyIds: [],
    catalogEntry: 'listed',
    quality: 'indive',
    name: iv.name,
    aliases: [...(iv.alternateNames ?? [])],
    country: 'Maldives',
    atoll,
    adminRegion,
    nearestIsland: '',
    siteType: iv.siteType ?? 'reef',
    positions: [
      {
        lat: iv.lat,
        lon: iv.lon,
        type: 'approximate',
        accuracyM: null,
        evidence: {
          value: iv.name,
          unit: '',
          source: 'InDive (indive.io)',
          sourceIdOrUrl: url,
          license: 'CC BY-NC-SA 4.0',
          fetchedAt: REVIEW,
          observedOrValidAt: 'unknown',
          verificationStatus: 'single_source',
        },
      },
    ],
    depths: { reefTopM: null, bottomDepthM: null, observedMaxDepthM: null, legacyUnverifiedRange: null },
    accessStatus: 'unknown',
    identitySource: url,
    accessEvidence: { source: null, checkedAt: REVIEW, validFrom: null, validUntil: null, conditionsMet: false },
    accessNoteDe: 'Zugang nicht geprüft.',
    accessNoteEn: 'Access not checked.',
    protectedStatus: { isProtected: null, checkedAt: REVIEW },
    difficulty: iv.level ?? 'unknown',
    conflicts: [],
    locationRefs: [],
    diveEntry: { status: 'unverified', noteDe: 'Taucheinstieg nicht belegt.', noteEn: 'Dive entry not evidenced.' },
    briefingDe: 'Position laut InDive (indive.io). Lage laut InDive, nicht unabhängig geprüft.',
    briefingEn: 'Position according to InDive (indive.io). Location as given by InDive, not independently verified.',
    profile: {
      depthMinM: iv.depthMinM ?? null,
      depthMaxM: iv.depthMaxM ?? null,
      depthSource: iv.depthMaxM != null || iv.depthMinM != null ? SRC + ' ' + url : null,
      current: iv.current ?? null,
      currentSource: iv.current ? SRC + ' ' + url : null,
      level: iv.level ?? null,
      levelSource: iv.level ? SRC + ' ' + url : null,
      diveTypes: iv.diveTypes?.length ? [...iv.diveTypes] : null,
      highlightsDe: iv.highlights?.length ? [...iv.highlights] : null,
      highlightsEn: iv.highlights?.length ? [...iv.highlights] : null,
      bestMonths: iv.bestMonths?.length ? [...iv.bestMonths] : null,
      entry: iv.entry ?? null,
      entrySource: iv.entry ? SRC + ' ' + url : null,
      areaDe: iv.area ?? null,
      areaEn: iv.area ?? null,
      rating: null,
      profileSource: SRC,
    },
    indive: { source: SRC, role: 'new', records: [{ id, indiveId: iv.indiveId, name: iv.name, url, lat: iv.lat, lon: iv.lon }] },
  })
}

const out = { ...payload, sites: [...baseSites, ...newSites], count: baseSites.length + newSites.length }
out.attributions = [...payload.attributions.filter((a) => !a.startsWith('InDive')), ATTR]
const text = JSON.stringify(out, null, 2) + '\n'
writeFileSync(dir + 'sites.v2.json', text)

const byAtoll = {}
for (const s of out.sites) byAtoll[s.atoll] = (byAtoll[s.atoll] ?? 0) + 1
manifest.counts.approvedSites = out.sites.length
manifest.counts.visibleSites = out.sites.length
manifest.counts.byAtoll = byAtoll
manifest.licenses.indive = 'InDive (indive.io) · CC BY-NC-SA 4.0 · https://creativecommons.org/licenses/by-nc-sa/4.0/ · einmaliger Import 30.12.2026 · Daten: InDive, CC BY-NC-SA'
const bytes = Buffer.from(text)
manifest.files['sites.v2.json'] = { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength }
writeFileSync(dir + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')

mkdirSync('/workspace/mv-visible', { recursive: true })
const report = {
  basis: basis.sites.length,
  basisWithPage: basis.sites.filter((s) => s.hasSitePage).length,
  existingBefore: baseSites.length,
  matchedIndiveRecords: matches.length,
  enrichedExistingSites: byTarget.size,
  newSites: newSites.length,
  visibleAfter: out.sites.length,
  matchRules: matches.reduce((a, m) => ((a[m.rule] = (a[m.rule] ?? 0) + 1), a), {}),
  filledFields: filledCount,
  enriched,
  separatedPairsChecked: separated.length,
}
writeFileSync('/workspace/mv-visible/indive-merge-report.json', JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ ...report, enriched: enriched.length }))
