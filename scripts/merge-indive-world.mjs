#!/usr/bin/env node
// Fuehrt data/indive-world/sites.json (InDive, CC BY-NC-SA 4.0) mit der unveraenderten
// globalen Datenbank public/data/dive-sites-global.json zusammen.
// Ausgabe: nachladbare Regionaldateien in public/data/world-dives/ (nicht im Precache).
// Die bestehende globale Datei und der Malediven-Katalog bleiben unveraendert.
// Treffer: aehnlicher Name innerhalb ~2 km oder sehr nahe Lage (<= 50 m), jeweils eins zu eins.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = path.resolve(import.meta.dirname, '..')
const BASE = path.join(ROOT, 'public/data/dive-sites-global.json')
const INDIVE = path.join(ROOT, 'data/indive-world/sites.json')
const OUT_DIR = path.join(ROOT, 'public/data/world-dives')
const MANIFEST = path.join(ROOT, 'src/lib/worldDivesManifest.json')
const REPORT = path.join(ROOT, 'data/indive-world/merge-report.json')

const TYPE_ENCODE = { reef: 0, thila: 1, channel: 2, wall: 3, wreck: 4, cave: 5, manta: 6, muck: 7 }
const DIFF_ENCODE = { beginner: 0, intermediate: 1, advanced: 2 }
const CUR_ENCODE = { low: 0, medium: 1, high: 2 }
const SRC_INDIVE = 3

const COUNTRY_DE = {
  'Brunei Darussalam': 'Brunei', 'Curaçao': 'Curaçao', 'Czechia': 'Tschechien', 'Hungary': 'Ungarn',
  'Isle of Man': 'Isle of Man', 'Republic of Cabo Verde': 'Kap Verde', 'São Tomé and Príncipe': 'São Tomé und Príncipe',
  'São Tomé and Principe': 'São Tomé und Príncipe', 'United States Virgin Islands': 'Amerikanische Jungferninseln',
  'Maldives': 'Malediven', 'Indonesia': 'Indonesien', 'United States': 'Vereinigte Staaten', 'Philippines': 'Philippinen',
  'Spain': 'Spanien', 'Italy': 'Italien', 'Egypt': 'Ägypten', 'Greece': 'Griechenland', 'Mexico': 'Mexiko', 'France': 'Frankreich',
  'Cayman Islands': 'Kaimaninseln', 'Malaysia': 'Malaysia', 'Portugal': 'Portugal', 'Australia': 'Australien', 'Thailand': 'Thailand',
  'Croatia': 'Kroatien', 'Honduras': 'Honduras', 'Belize': 'Belize', 'Malta': 'Malta', 'Turkey': 'Türkei', 'Japan': 'Japan',
  'United Kingdom': 'Vereinigtes Königreich', 'Ireland': 'Irland', 'Netherlands': 'Niederlande', 'Germany': 'Deutschland',
  'Switzerland': 'Schweiz', 'Austria': 'Österreich', 'Cyprus': 'Zypern', 'Bahamas': 'Bahamas', 'Cuba': 'Kuba',
  'Dominican Republic': 'Dominikanische Republik', 'Costa Rica': 'Costa Rica', 'Panama': 'Panama', 'Colombia': 'Kolumbien',
  'Brazil': 'Brasilien', 'Ecuador': 'Ecuador', 'Peru': 'Peru', 'Chile': 'Chile', 'Argentina': 'Argentinien', 'South Africa': 'Südafrika',
  'Mozambique': 'Mosambik', 'Tanzania': 'Tansania', 'Kenya': 'Kenia', 'Seychelles': 'Seychellen', 'Mauritius': 'Mauritius',
  'Sri Lanka': 'Sri Lanka', 'India': 'Indien', 'Vietnam': 'Vietnam', 'Cambodia': 'Kambodscha', 'Fiji': 'Fidschi',
  'French Polynesia': 'Französisch-Polynesien', 'New Zealand': 'Neuseeland', 'Palau': 'Palau', 'Micronesia': 'Mikronesien',
  'Papua New Guinea': 'Papua-Neuguinea', 'Solomon Islands': 'Salomonen', 'Vanuatu': 'Vanuatu', 'New Caledonia': 'Neukaledonien',
  'Jordan': 'Jordanien', 'Saudi Arabia': 'Saudi-Arabien', 'Oman': 'Oman', 'United Arab Emirates': 'Vereinigte Arabische Emirate',
  'Israel': 'Israel', 'Lebanon': 'Libanon', 'Morocco': 'Marokko', 'Tunisia': 'Tunesien', 'Cape Verde': 'Kap Verde',
  'Canary Islands': 'Spanien', 'Norway': 'Norwegen', 'Sweden': 'Schweden', 'Denmark': 'Dänemark', 'Iceland': 'Island',
  'Finland': 'Finnland', 'Poland': 'Polen', 'Belgium': 'Belgien', 'Montenegro': 'Montenegro', 'Albania': 'Albanien',
  'Trinidad and Tobago': 'Trinidad und Tobago', 'Bonaire': 'Bonaire', 'Curacao': 'Curaçao', 'Aruba': 'Aruba',
  'Saint Lucia': 'St. Lucia', 'Grenada': 'Grenada', 'Antigua and Barbuda': 'Antigua und Barbuda', 'Dominica': 'Dominica',
  'Martinique': 'Martinique', 'Guadeloupe': 'Guadeloupe', 'Jamaica': 'Jamaika', 'Puerto Rico': 'Puerto Rico',
  'Turks and Caicos Islands': 'Turks- und Caicosinseln', 'British Virgin Islands': 'Britische Jungferninseln',
  'US Virgin Islands': 'Amerikanische Jungferninseln', 'Saba': 'Saba', 'Sint Eustatius': 'Sint Eustatius', 'Canada': 'Kanada',
  'Taiwan': 'Taiwan', 'China': 'China', 'Hong Kong': 'Hongkong', 'Singapore': 'Singapur', 'Myanmar': 'Myanmar',
  'Djibouti': 'Dschibuti', 'Sudan': 'Sudan', 'Eritrea': 'Eritrea', 'Madagascar': 'Madagaskar', 'Mayotte': 'Mayotte',
  'Reunion': 'Réunion', 'Réunion': 'Réunion', 'Senegal': 'Senegal', 'Mauritania': 'Mauretanien', 'Tonga': 'Tonga',
  'Cook Islands': 'Cookinseln', 'Samoa': 'Samoa', 'Guam': 'Guam', 'Northern Mariana Islands': 'Nördliche Marianen',
  'Marshall Islands': 'Marshallinseln', 'Timor-Leste': 'Osttimor', 'East Timor': 'Osttimor', 'Brunei': 'Brunei',
  'South Korea': 'Südkorea', 'Russia': 'Russland', 'Ukraine': 'Ukraine', 'Georgia': 'Georgien', 'Bulgaria': 'Bulgarien',
  'Romania': 'Rumänien', 'Slovenia': 'Slowenien', 'Monaco': 'Monaco', 'Gibraltar': 'Gibraltar', 'Jersey': 'Jersey',
  'Barbados': 'Barbados', 'Saint Vincent and the Grenadines': 'St. Vincent und die Grenadinen', 'Nicaragua': 'Nicaragua',
  'Guatemala': 'Guatemala', 'El Salvador': 'El Salvador', 'Venezuela': 'Venezuela', 'Uruguay': 'Uruguay', 'Haiti': 'Haiti',
  'Saint Kitts and Nevis': 'St. Kitts und Nevis', 'Anguilla': 'Anguilla', 'Bermuda': 'Bermuda', 'Greenland': 'Grönland',
  'Faroe Islands': 'Färöer', 'Estonia': 'Estland', 'Latvia': 'Lettland', 'Lithuania': 'Litauen', 'Libya': 'Libyen',
  'Algeria': 'Algerien', 'Namibia': 'Namibia', 'Angola': 'Angola', 'Gabon': 'Gabun', 'Ghana': 'Ghana', 'Comoros': 'Komoren',
  'Qatar': 'Katar', 'Bahrain': 'Bahrain', 'Kuwait': 'Kuwait', 'Pakistan': 'Pakistan', 'Bangladesh': 'Bangladesch',
  'New Caledonia ': 'Neukaledonien', 'French Guiana': 'Französisch-Guayana', 'Suriname': 'Suriname', 'Guyana': 'Guyana',
}

function distM(a, b, c, d) {
  const r = Math.PI / 180
  const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

const GENERIC = new Set(['dive', 'site', 'the', 'diving', 'scuba', 'and', 'of', 'de', 'del', 'la', 'el', 'le'])
// Typwoerter: unterscheiden Plaetze (Wrack vs. Riff vs. Thila). Werden beim Vergleich nicht entfernt.
const TYPEWORD = {
  wreck: 'wreck', wrack: 'wreck', wracks: 'wreck', relitto: 'wreck', epave: 'wreck', pecio: 'wreck',
  reef: 'reef', riff: 'reef', arrecife: 'reef', recife: 'reef',
  thila: 'thila', thilla: 'thila', giri: 'giri', faru: 'faru', faro: 'faru', haa: 'haa',
  kandu: 'kandu', channel: 'kandu', canal: 'kandu', kanal: 'kandu', pass: 'kandu', passe: 'kandu',
  cave: 'cave', caves: 'cave', cavern: 'cave', grotto: 'cave', hole: 'cave',
  wall: 'wall', pinnacle: 'thila', lagoon: 'lagoon', point: 'point', corner: 'corner', rock: 'rock', rocks: 'rock',
}
function norm(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
function tokens(s) {
  return norm(s).split(' ').filter((t) => t && !GENERIC.has(t))
}
function typeWords(ts) {
  return new Set(ts.filter((t) => TYPEWORD[t]).map((t) => TYPEWORD[t]))
}
function similarCore(a, b) {
  const na = norm(a), nb = norm(b)
  if (!na || !nb) return false
  if (na === nb) return true
  const ta = tokens(a), tb = tokens(b)
  if (!ta.length || !tb.length) return false
  if (ta.join(' ') === tb.join(' ')) return true
  const ya = typeWords(ta), yb = typeWords(tb)
  if (ya.size && yb.size && ![...ya].some((t) => yb.has(t))) return false
  const sa = new Set(ta), sb = new Set(tb)
  const small = sa.size <= sb.size ? sa : sb
  const big = sa.size <= sb.size ? sb : sa
  if ([...small].every((t) => big.has(t))) {
    const core = [...small].filter((t) => !TYPEWORD[t])
    const extraCore = [...big].filter((t) => !small.has(t) && !TYPEWORD[t])
    // Nur Typwoerter duerfen abweichen («Halaveli Wreck» / «Halaveli»); zusaetzliche Eigennamen («Ethere», «Maaga») nicht.
    if (core.join('').length >= 4 && extraCore.length === 0) return true
  }
  // Schreibvarianten («Khan»/«Kan», «Maamigili»/«Maamigilli»): nur bei sehr aehnlicher Zeichenfolge
  const ca = ta.join(''), cb = tb.join('')
  if (Math.min(ca.length, cb.length) < 6) return false
  return 1 - lev(ca, cb) / Math.max(ca.length, cb.length) >= 0.88
}
function lev(a, b) {
  const m = a.length, n = b.length
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}
function variants(s) {
  const out = [s]
  const m = /^(.*?)\s*\(([^)]+)\)\s*(.*)$/.exec(s || '')
  if (m) {
    const outer = (m[1] + ' ' + m[3]).trim()
    if (outer) out.push(outer)
    out.push(m[2])
  }
  return out
}
function similar(a, b) {
  const na = (norm(a).match(/\d+/g) || []).join(',')
  const nb = (norm(b).match(/\d+/g) || []).join(',')
  // Nummerierte Plaetze (z. B. Bima Sakti 1 / 2) sind verschiedene Plaetze.
  if (na && nb && na !== nb) return false
  return variants(a).some((x) => variants(b).some((y) => similarCore(x, y)))
}

function encodeMonths(months) {
  let mask = 0
  for (const m of months || []) if (m >= 1 && m <= 12) mask |= 1 << (m - 1)
  return mask
}


const base = JSON.parse(fs.readFileSync(BASE, 'utf8'))
const ind = JSON.parse(fs.readFileSync(INDIVE, 'utf8'))
if (base.sites.some((r) => r[11] === SRC_INDIVE || String(r[0]).startsWith('indive-'))) {
  throw new Error('Die Ausgangsdatei public/data/dive-sites-global.json enthält bereits InDive-Plätze.')
}

function isMaldives(country, lat, lon) {
  return /^(Malediven|Maldives|MV)$/i.test(country || '') ||
    (lat >= -0.95 && lat <= 7.3 && lon >= 72.3 && lon <= 74)
}
function validCoord(s) {
  return Number.isFinite(s.lat) && Number.isFinite(s.lon) && Math.abs(s.lat) <= 90 && Math.abs(s.lon) <= 180 &&
    !(s.lat === 0 && s.lon === 0)
}

class Grid {
  constructor() { this.map = new Map(); this.cell = 0.025 }
  add(item, lat, lon) {
    const k = Math.floor(lat / this.cell) + ',' + Math.floor(lon / this.cell)
    if (!this.map.has(k)) this.map.set(k, [])
    this.map.get(k).push(item)
  }
  near(lat, lon) {
    const out = []
    const x = Math.floor(lat / this.cell), y = Math.floor(lon / this.cell)
    const span = Math.min(20, Math.ceil(1 / Math.max(0.05, Math.cos(lat * Math.PI / 180))))
    for (let dx = -1; dx <= 1; dx++) for (let dy = -span; dy <= span; dy++) {
      let yy = y + dy
      const width = Math.round(360 / this.cell)
      const min = -Math.ceil(180 / this.cell)
      if (yy < min) yy += width
      if (yy >= min + width) yy -= width
      const b = this.map.get((x + dx) + ',' + yy)
      if (b) for (const item of b) out.push(item)
    }
    return out
  }
}

const rows = base.sites.map((r) => r.slice())
const grid = new Grid()
rows.forEach((r, i) => {
  if (!String(r[0]).startsWith('mv-') && !isMaldives(r[3], r[4], r[5])) grid.add(i, r[4], r[5])
})

const stats = {
  parsed: ind.sites.length,
  pageSites: ind.sites.filter((s) => s.hasSitePage !== false).length,
  mapOnlySites: ind.sites.filter((s) => s.hasSitePage === false).length,
  noCoord: 0, maldivesExcluded: 0, matched: 0, matchedByName: 0, matchedByProximity: 0,
  new: 0, newFromPages: 0, newFromMaps: 0, dupWithinIndive: 0, enrichedFields: {},
}
const bump = (f) => (stats.enrichedFields[f] = (stats.enrichedFields[f] || 0) + 1)

// Vollständige Platzseiten haben Vorrang vor reinen Kartenpunkten.
const candidates = []
const ordered = [...ind.sites].sort((a, b) => Number(a.hasSitePage === false) - Number(b.hasSitePage === false))
for (const s of ordered) {
  if (!validCoord(s)) { stats.noCoord++; continue }
  if (s.countrySlug === 'maldives' || isMaldives(s.country, s.lat, s.lon)) { stats.maldivesExcluded++; continue }
  candidates.push(s)
}

// Erst Namensgleichheit, dann ähnliche Namen, zuletzt reine Nähe zuordnen.
const enrichedBy = new Map()
const matchedSites = new Set()
const matchLog = []
for (const phase of ['exact', 'similar', 'proximity']) {
  const pairs = []
  candidates.forEach((s, ci) => {
    if (matchedSites.has(ci)) return
    for (const i of grid.near(s.lat, s.lon)) {
      if (enrichedBy.has(i)) continue
      const row = rows[i]
      const d = distM(s.lat, s.lon, row[4], row[5])
      if (d > 2000) continue
      const names = [s.name, ...(s.alternativeNames || [])].filter(Boolean)
      let hit = false
      if (phase === 'exact') hit = names.some((n) => norm(n) && norm(n) === norm(row[1])) ||
        names.some((n) => !norm(n) && n.trim().toLowerCase() === String(row[1]).trim().toLowerCase())
      else if (phase === 'similar') hit = names.some((n) => similar(n, row[1]))
      else hit = d <= 50
      if (hit) pairs.push({ ci, i, d, phase })
    }
  })
  // Vollständige Seiten bevorzugen, danach die kleinste Distanz.
  pairs.sort((a, b) =>
    Number(candidates[a.ci].hasSitePage === false) - Number(candidates[b.ci].hasSitePage === false) ||
    a.d - b.d || a.ci - b.ci || a.i - b.i)
  for (const p of pairs) {
    if (matchedSites.has(p.ci) || enrichedBy.has(p.i)) continue
    // Ein reiner Näherungstreffer darf keinen späteren, besseren Namenstreffer blockieren;
    // deshalb laufen die Phasen getrennt.
    matchedSites.add(p.ci)
    const s = candidates[p.ci]
    enrichedBy.set(p.i, s)
    stats.matched++
    if (p.phase === 'proximity') stats.matchedByProximity++
    else stats.matchedByName++
    matchLog.push({ indive: s.name, url: s.url, existing: rows[p.i][1], existingId: rows[p.i][0],
      distM: Math.round(p.d), by: p.phase })
  }
}

function depthIsDefault(row) {
  if (row[11] === 1) return true
  if (row[11] === 2) return (row[7] === 6 && row[8] === 25) || (row[7] === 7 && row[8] === 28)
  return false
}
function highlightsEmpty(row) {
  const h = row[13] || []
  if (!h.length) return true
  return row[11] === 1 && h.length === 1 && (h[0] === 'Tauchplatz' || h[0] === 'Wrack')
}
const UNWANTED = /schutzgebiet|protected area|marine park|schnorchel|snorkel|keine empfohlene tauchtiefe/i
const cleanHighlights = (list) => (list || []).filter((h) => typeof h === 'string' && h.trim() && !UNWANTED.test(h))

const updates = []
for (const [i, s] of enrichedBy) {
  const row = rows[i]
  const patch = {}
  if (row[11] !== 0) {
    if (s.depthMaxM != null && s.depthMaxM > 0 && depthIsDefault(row)) {
      row[8] = s.depthMaxM
      row[7] = s.depthMinM != null ? s.depthMinM : Math.min(row[7], s.depthMaxM)
      patch.min = row[7]; patch.max = row[8]
      bump('depth')
    }
    if (s.level && row[9] === 1 && DIFF_ENCODE[s.level] !== 1) { patch.level = DIFF_ENCODE[s.level]; bump('level') }
    if (s.current && row[10] === 1 && CUR_ENCODE[s.current] !== 1) { patch.current = CUR_ENCODE[s.current]; bump('current') }
    if (!row[12] && s.bestMonths?.length) { patch.months = encodeMonths(s.bestMonths); bump('bestMonths') }
    const hs = cleanHighlights(s.species).slice(0, 4)
    if (highlightsEmpty(row) && hs.length) { patch.highlights = hs; bump('highlights') }
    if (s.siteType && row[6] === 0 && s.siteTypeSource !== 'name' && TYPE_ENCODE[s.siteType] !== 0) {
      patch.type = TYPE_ENCODE[s.siteType]; bump('siteType')
    }
    if (!row[3] && s.country) { patch.country = COUNTRY_DE[s.country] || s.country; bump('country') }
  }
  const aliases = [...new Set([s.name, ...(s.alternativeNames || [])].filter(Boolean))]
    .filter((a) => a.trim().toLowerCase() !== String(row[1]).trim().toLowerCase())
  if (aliases.length) { patch.aliases = aliases; bump('aliases') }
  if (s.entry) patch.entry = s.entry
  patch.path = s.url.replace('https://indive.io/', '')
  updates.push({ id: row[0], lat: row[4], lon: row[5], patch })
}

const added = []
const addedGrid = new Grid()
candidates.forEach((s, ci) => {
  if (matchedSites.has(ci)) return
  const sNames = new Set([s.name].map((n) => norm(n) || String(n).toLowerCase()))
  let dup = null
  for (const a of addedGrid.near(s.lat, s.lon)) {
    const d = distM(s.lat, s.lon, a.lat, a.lon)
    const an = norm(a.name) || String(a.name).toLowerCase()
    if ((d <= 2000 && sNames.has(an)) || (d <= 5 && similar(s.name, a.name))) { dup = a; break }
  }
  if (dup) { stats.dupWithinIndive++; return }
  added.push(s)
  addedGrid.add(s, s.lat, s.lon)
})

// Kompakte Regionaldateien. Orte werden über ein Wörterbuch gespeichert.
const ids = new Set(base.sites.map((r) => r[0]))
const items = []
for (const s of added) {
  let id = 'indive-' + s.countrySlug + '-' + s.slug
  if (ids.has(id)) {
    const suffix = createHash('sha1').update(s.url + '|' + s.name).digest('hex').slice(0, 8)
    id += '-' + suffix
  }
  if (ids.has(id)) throw new Error('Doppelte ID: ' + id)
  ids.add(id)
  const country = COUNTRY_DE[s.country] || s.country || ''
  const rawRegion = s.area && s.region && s.area !== s.region ? s.region + ' · ' + s.area : s.region || country
  const region = rawRegion === s.country ? country : rawRegion
  items.push({ kind: 'new', id, s, country, region, lat: s.lat, lon: s.lon })
  stats.new++
  if (s.hasSitePage === false) stats.newFromMaps++; else stats.newFromPages++
}
for (const u of updates) items.push({ kind: 'update', ...u })

// Geografische Rasterzellen, grosse Zellen werden geteilt, damit die Karte nur den
// sichtbaren Ausschnitt nachladen muss.
function coordCell(lat, lon, size) {
  return Math.floor((lat + 90) / size) + '_' + Math.floor((lon + 180) / size)
}
const cells = new Map()
for (const it of items) {
  const k = coordCell(it.lat, it.lon, 20)
  if (!cells.has(k)) cells.set(k, [])
  cells.get(k).push(it)
}

// Kleine Zellen zu grösseren Gebieten bündeln, begrenzt auf dieselbe Weltregion.
const groups = new Map()
const small = new Map()
for (const [k, list] of [...cells].sort((a, b) => a[0].localeCompare(b[0], 'en'))) {
  if (list.length >= 120) groups.set('g' + k, list)
  else {
    const [y, x] = k.split('_').map(Number)
    const wk = 'w' + Math.floor(y / 3) + '_' + Math.floor(x / 3)
    if (!small.has(wk)) small.set(wk, [])
    small.get(wk).push(...list)
  }
}
for (const [k, list] of small) groups.set(k, list)

function split(id, list, out) {
  if (list.length <= 800) { out.push([id, list]); return out }
  let south = 90, north = -90, west = 180, east = -180
  for (const p of list) {
    south = Math.min(south, p.lat); north = Math.max(north, p.lat)
    west = Math.min(west, p.lon); east = Math.max(east, p.lon)
  }
  const byLat = north - south > (east - west) * Math.cos((south + north) / 2 * Math.PI / 180)
  const sorted = [...list].sort((a, b) => (byLat ? a.lat - b.lat : a.lon - b.lon) ||
    a.id.localeCompare(b.id, 'en'))
  const mid = Math.floor(sorted.length / 2)
  split(id + 'a', sorted.slice(0, mid), out)
  split(id + 'b', sorted.slice(mid), out)
  return out
}

fs.mkdirSync(OUT_DIR, { recursive: true })
for (const f of fs.readdirSync(OUT_DIR)) {
  if (/^(?:[gw]\d+_\d+[ab]*\.[a-f0-9]{12}\.json|LICENSE\.md)$/.test(f)) fs.unlinkSync(path.join(OUT_DIR, f))
}

const regions = []
let totalBytes = 0
for (const [id, list] of [...groups].flatMap(([k, v]) => split(k, v, []))) {
  const places = []
  const placeIndex = new Map()
  const place = (v) => {
    if (!placeIndex.has(v)) { placeIndex.set(v, places.length); places.push(v) }
    return placeIndex.get(v)
  }
  const sites = []
  const patches = []
  let south = 90, north = -90, west = 180, east = -180
  list.sort((a, b) => a.id.localeCompare(b.id, 'en'))
  for (const it of list) {
    south = Math.min(south, it.lat); north = Math.max(north, it.lat)
    west = Math.min(west, it.lon); east = Math.max(east, it.lon)
    if (it.kind === 'update') { patches.push([it.id, it.patch]); continue }
    const s = it.s
    const flags =
      (s.siteType ? 1 : 0) |
      (s.level ? 2 : 0) |
      (s.current ? 4 : 0) |
      (s.hasSitePage === false ? 8 : 0) |
      (s.level ? DIFF_ENCODE[s.level] << 4 : 0) |
      (s.current ? CUR_ENCODE[s.current] << 6 : 0)
    const rel = s.url.replace('https://indive.io/', '')
    // URL kann rekonstruiert werden, wenn der Platz direkt unter Land/Gebiet liegt.
    const row = [
      it.id.slice('indive-'.length),
      s.name,
      place(it.region),
      place(it.country),
      s.lat,
      s.lon,
      s.siteType ? (TYPE_ENCODE[s.siteType] ?? 0) : 0,
      s.depthMinM ?? null,
      s.depthMaxM ?? null,
      flags,
      rel,
    ]
    const extra = {}
    const hs = cleanHighlights(s.species).slice(0, 4)
    if (s.bestMonths?.length) extra.m = encodeMonths(s.bestMonths)
    if (hs.length) extra.h = hs
    const aliases = [...new Set((s.alternativeNames || []).filter((a) => a && a.toLowerCase() !== s.name.toLowerCase()))]
    if (aliases.length) extra.a = aliases
    if (s.entry) extra.e = s.entry
    if (s.diveTypes?.length) extra.t = s.diveTypes
    if (Object.keys(extra).length) row.push(extra)
    sites.push(row)
  }
  const payload = {
    v: 1,
    id,
    attribution: 'Daten: InDive, CC BY-NC-SA',
    license: 'CC BY-NC-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    places,
    sites,
    updates: patches,
  }
  const text = JSON.stringify(payload)
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 12)
  const file = id + '.' + hash + '.json'
  fs.writeFileSync(path.join(OUT_DIR, file), text)
  const bytes = Buffer.byteLength(text)
  totalBytes += bytes
  regions.push({ id, file, count: sites.length, updates: patches.length, bounds: [west, south, east, north], bytes })
}

const worldwideBase = base.sites.filter((r) => !String(r[0]).startsWith('mv-') && !isMaldives(r[3], r[4], r[5])).length
const counts = {
  base: base.sites.length,
  worldwideBefore: worldwideBase,
  new: stats.new,
  worldwideTotal: worldwideBase + stats.new,
  enriched: updates.length,
  regions: regions.length,
  bytes: totalBytes,
}
if (stats.noCoord + stats.maldivesExcluded + stats.matched + stats.new + stats.dupWithinIndive !== stats.parsed) {
  throw new Error('Zählung unvollständig: ' + JSON.stringify(stats))
}
const manifest = { v: 1, retrievedAt: ind.retrievedAt, counts, regions: regions.sort((a, b) => a.id.localeCompare(b.id, 'en')) }
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n')
fs.writeFileSync(REPORT, JSON.stringify({ stats, counts, extraction: ind.extraction ?? null, matches: matchLog }) + '\n')
const lic = path.join(ROOT, 'data/indive-world/LICENSE.md')
if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(OUT_DIR, 'LICENSE.md'))
console.log(JSON.stringify({ stats, counts }, null, 1))
