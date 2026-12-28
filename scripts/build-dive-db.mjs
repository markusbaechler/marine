#!/usr/bin/env node
// Build script for public/data/dive-sites-global.json
// Sources: Curated verified layer + Wikidata (CC0) + OpenStreetMap (ODbL)
// Zero proprietary scraping — 100% open data.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ROOT = path.resolve(import.meta.dirname, '..')
const DIVE_SITES_TS = path.join(ROOT, 'src/lib/diveSites.ts')
const OUT_FILE = path.join(ROOT, 'public/data/dive-sites-global.json')

const TYPE_ENCODE = { reef: 0, thila: 1, channel: 2, wall: 3, wreck: 4, cave: 5, manta: 6, muck: 7 }
const DIFF_ENCODE = { beginner: 0, intermediate: 1, advanced: 2 }
const CUR_ENCODE = { low: 0, medium: 1, high: 2 }
const SRC_ENCODE = { curated: 0, wikidata: 1, osm: 2 }

function encodeMonths(months) {
  if (!Array.isArray(months)) return 0
  let mask = 0
  for (const m of months) {
    if (m >= 1 && m <= 12) mask |= 1 << (m - 1)
  }
  return mask
}

function approxDistM(lat1, lon1, lat2, lon2) {
  const R = 6371000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function inferRegionCountry(lat, lon, tags = {}) {
  // Maldives bounding box
  if (lat >= -1.0 && lat <= 7.5 && lon >= 72.4 && lon <= 73.9) {
    let atoll = 'Malediven'
    if (lat >= 3.35 && lat <= 3.85 && lon >= 72.65 && lon <= 73.05) atoll = 'South Ari Atoll'
    else if (lat > 3.85 && lat <= 4.35 && lon >= 72.65 && lon <= 73.05) atoll = 'North Ari Atoll'
    else if (lat >= 4.15 && lat <= 4.75 && lon >= 73.25 && lon <= 73.78) atoll = 'North Malé Atoll'
    else if (lat >= 3.8 && lat < 4.15 && lon >= 73.25 && lon <= 73.65) atoll = 'South Malé Atoll'
    else if (lat >= 3.25 && lat < 3.8 && lon >= 73.3 && lon <= 73.75) atoll = 'Vaavu Atoll'
    else if (lat >= 4.8 && lat <= 5.35 && lon >= 72.75 && lon <= 73.25) atoll = 'Baa Atoll'
    else if (lat >= 5.2 && lat <= 5.65 && lon >= 73.25 && lon <= 73.7) atoll = 'Lhaviyani Atoll'
    else if (lat >= 2.7 && lat <= 3.2 && lon >= 73.3 && lon <= 73.7) atoll = 'Meemu Atoll'
    else if (lat >= -0.4 && lat <= -0.2 && lon >= 73.3 && lon <= 73.55) atoll = 'Fuvahmulah'
    else if (lat >= -0.8 && lat <= -0.5 && lon >= 73.0 && lon <= 73.3) atoll = 'Addu Atoll'
    return { region: atoll, country: 'Malediven' }
  }
  // Red Sea
  if (lat >= 12 && lat <= 30 && lon >= 32 && lon <= 44) return { region: 'Rotes Meer', country: 'Ägypten' }
  // Mediterranean
  if (lat >= 30 && lat <= 46 && lon >= -6 && lon <= 36) {
    if (lat >= 35.7 && lat <= 36.15 && lon >= 14.1 && lon <= 14.65) return { region: 'Malta & Gozo', country: 'Malta' }
    if (lat >= 42 && lat <= 46 && lon >= 13 && lon <= 19) return { region: 'Adria', country: 'Kroatien' }
    if (lat >= 36 && lat <= 44 && lon >= 7 && lon <= 19) return { region: 'Mittelmeer', country: 'Italien' }
    if (lat >= 35 && lat <= 42 && lon >= 19 && lon <= 29) return { region: 'Ägäis / Ionisches Meer', country: 'Griechenland' }
    if (lat >= 36 && lat <= 42 && lon >= -5 && lon <= 5) return { region: 'Mittelmeer', country: 'Spanien' }
    return { region: 'Mittelmeer', country: tags['addr:country'] || 'Mittelmeer' }
  }
  // Indonesia
  if (lat >= -11 && lat <= 6 && lon >= 95 && lon <= 141) return { region: 'Indonesien', country: 'Indonesien' }
  // Philippines
  if (lat >= 5 && lat <= 20 && lon >= 117 && lon <= 127) return { region: 'Philippinen', country: 'Philippinen' }
  // Thailand
  if (lat >= 5.5 && lat <= 14 && lon >= 97 && lon <= 103) return { region: 'Thailand', country: 'Thailand' }
  // Australia / GBR
  if (lat >= -44 && lat <= -10 && lon >= 112 && lon <= 155) return { region: 'Australien', country: 'Australien' }
  // Caribbean / Mexico
  if (lat >= 10 && lat <= 28 && lon >= -90 && lon <= -59) return { region: 'Karibik', country: 'Karibik' }
  // Swiss / DACH lakes
  if (lat >= 45.8 && lat <= 47.9 && lon >= 5.9 && lon <= 10.6) return { region: 'Schweiz (Süsswasser)', country: 'Schweiz' }
  return { region: tags['is_in'] || '', country: tags['addr:country'] || '' }
}

function classifyOsmType(tags, name) {
  const raw = ((tags['scuba_diving:type'] || '') + ' ' + (tags['seamark:type'] || '') + ' ' + name).toLowerCase()
  if (/wreck|wrack|relitto|épave|epave|pecio|shipwreck/.test(raw)) return 'wreck'
  if (/thila|pinnacle|seamount|sec|secca|haa|giri/.test(raw)) return 'thila'
  if (/kandu|channel|kanal|pass|passe/.test(raw)) return 'channel'
  if (/cave|cavern|höhle|grotta|grotte|cenote|arch|bogen|tunnel/.test(raw)) return 'cave'
  if (/wall|drop.?off|steilwand|parete|tombant/.test(raw)) return 'wall'
  if (/manta/.test(raw)) return 'manta'
  if (/muck|macro/.test(raw)) return 'muck'
  return 'reef'
}

function classifyDifficulty(tags) {
  const d = (tags['scuba_diving:difficulty'] || '').toLowerCase()
  if (/begin|easy|novice|open.?water|owd|1/.test(d)) return 'beginner'
  if (/adv|hard|expert|deep|tech|3/.test(d)) return 'advanced'
  return 'intermediate'
}

function classifyCurrent(tags, siteType) {
  const c = (tags['scuba_diving:current'] || '').toLowerCase()
  if (/strong|high|fast|heavy/.test(c) || siteType === 'channel') return 'high'
  if (/mild|low|weak|none|calm/.test(c)) return 'low'
  return 'medium'
}

const LAND_SHOP_RE =
  /(dives*(center|centre|shop|school|base|resort|academy|club|store|operat|safari|point|service|expedition|pro|world|zone|planet)|scubas*(center|centre|shop|school|club|resort|academy)|tauch(schule|basis|shop|center|zentrum|club|verein|sport|treff|laden)|centres+des+plong|clubs+des+plong|ecoles+des+plong|écoles+des+plong|centros+(immersion|sub|buceo)|escuelas+des+buceo|duik(school|centrum|shop)|padi|ssi|cmas)/i

function isLandDiveShop(tags, name) {
  if (tags.shop || tags.office || tags.building || tags.amenity || tags['addr:street'] || tags['addr:housenumber']) return true
  if (tags.tourism && !/attraction|viewpoint/.test(tags.tourism)) return true
  if (tags.club && !/houses*reef|hausriff/i.test(name)) return true
  if (/houses*reef|hausriff/i.test(name)) return false
  if (LAND_SHOP_RE.test(name)) return true
  return false
}

function loadCuratedSites() {
  const src = fs.readFileSync(DIVE_SITES_TS, 'utf8')
  const start = src.indexOf('export const CURATED_DIVE_SITES: DiveSite[] = [')
  const end = src.indexOf('\n]', start)
  const arrText = src.slice(src.indexOf('[', start), end + 2)
  // Safe static eval of our own TS object literal array
  const sites = new Function('return ' + arrText)()
  return sites.map((s) => ({
    id: s.id,
    name: s.name,
    region: s.region,
    country: s.country || '',
    lat: Number(s.lat),
    lon: Number(s.lon),
    siteType: s.siteType || 'reef',
    topDepthM: Number(s.topDepthM) || 5,
    maxDepthM: Number(s.maxDepthM) || 25,
    difficulty: s.difficulty || 'intermediate',
    currentExposure: s.currentExposure || 'medium',
    source: 'curated',
    bestMonths: s.bestMonths || [],
    highlights: (s.highlightsDe || []).slice(0, 4),
  }))
}

async function fetchWikidata() {
  const query = `
SELECT ?item ?itemLabel ?coord ?countryLabel WHERE {
  ?item wdt:P31/wdt:P279* wd:Q1076486 .
  ?item wdt:P625 ?coord .
  OPTIONAL { ?item wdt:P17 ?country . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "de,en". }
}
LIMIT 3000
`
  try {
    const res = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query), {
      headers: {
        Accept: 'application/sparql-results+json',
        'User-Agent': 'marine.mb73.ch-dive-db-builder/1.0 (https://marine.mb73.ch)',
      },
      signal: AbortSignal.timeout(45000),
    })
    if (!res.ok) {
      console.warn('Wikidata HTTP', res.status)
      return []
    }
    const json = await res.json()
    const out = []
    const seen = new Set()
    for (const b of json.results?.bindings || []) {
      const qid = (b.item?.value || '').split('/').pop()
      if (!qid || seen.has(qid)) continue
      seen.add(qid)
      const name = b.itemLabel?.value || ''
      if (!name || /^Q\d+$/.test(name)) continue
      const m = /Point\(([\-\d.]+)\s+([\-\d.]+)\)/.exec(b.coord?.value || '')
      if (!m) continue
      const lon = Number(m[1])
      const lat = Number(m[2])
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
      const siteType = classifyOsmType({}, name)
      const inferred = inferRegionCountry(lat, lon)
      const country = b.countryLabel?.value && !/^Q\d+$/.test(b.countryLabel.value) ? b.countryLabel.value : inferred.country
      out.push({
        id: 'wd-' + qid,
        name,
        region: inferred.region || country || 'Wikidata',
        country: country || '',
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        siteType,
        topDepthM: 8,
        maxDepthM: siteType === 'wreck' ? 30 : 25,
        difficulty: 'intermediate',
        currentExposure: siteType === 'channel' ? 'high' : 'medium',
        source: 'wikidata',
        bestMonths: [],
        highlights: [siteType === 'wreck' ? 'Wrack' : 'Tauchplatz'],
      })
    }
    console.log('Wikidata harvested:', out.length)
    return out
  } catch (err) {
    console.warn('Wikidata fetch error:', err.message)
    return []
  }
}

async function queryOverpass(ql) {
  const endpoints = [
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter',
  ]
  for (const ep of endpoints) {
    try {
      const res = await fetch(ep, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'marine.mb73.ch-dive-db-builder/1.0',
        },
        body: 'data=' + encodeURIComponent(ql),
        signal: AbortSignal.timeout(30000),
      })
      if (!res.ok) {
        console.warn('Overpass', ep, 'HTTP', res.status)
        continue
      }
      const data = await res.json()
      if (Array.isArray(data.elements)) return data.elements
    } catch (err) {
      console.warn('Overpass', ep, 'err:', err.message)
    }
  }
  return []
}

async function fetchOsmGlobal() {
  const bboxes = [
    ['Maldives', '-2,71,8,75'],
    ['Indian Ocean & East Africa', '-25,35,5,65'],
    ['Red Sea & Middle East', '12,32,31,60'],
    ['Mediterranean & Europe', '30,-11,62,36'],
    ['SE Asia & Indonesia', '-12,94,25,142'],
    ['Caribbean & Americas', '-25,-120,35,-55'],
    ['Australia & Pacific', '-45,112,25,180'],
  ]
  const elements = []
  for (const [label, bb] of bboxes) {
    const rql = `[out:json][timeout:25];(node["sport"="scuba_diving"](${bb});node["seamark:type"="diving"](${bb}););out body;`
    const part = await queryOverpass(rql)
    console.log('Overpass', label, '->', part.length)
    elements.push(...part)
    await new Promise((r) => setTimeout(r, 800))
  }
  console.log('Overpass total raw elements:', elements.length)

  const out = []
  const seenIds = new Set()
  for (const el of elements) {
    const key = el.type + '-' + el.id
    if (seenIds.has(key)) continue
    seenIds.add(key)
    const tags = el.tags || {}
    const lat = el.lat ?? el.center?.lat
    const lon = el.lon ?? el.center?.lon
    if (lat == null || lon == null) continue
    const name = (tags.name || tags['seamark:name'] || tags['scuba_diving:name'] || '').trim()
    if (!name || name.length < 2) continue
    if (isLandDiveShop(tags, name)) continue

    const siteType = classifyOsmType(tags, name)
    const rawMax = Number(String(tags['scuba_diving:maxdepth'] || tags.depth || '').replace(/[^0-9.]/g, ''))
    const rawMin = Number(String(tags['scuba_diving:mindepth'] || '').replace(/[^0-9.]/g, ''))
    const maxDepthM = Number.isFinite(rawMax) && rawMax >= 2 && rawMax <= 120 ? Math.round(rawMax) : siteType === 'wreck' ? 28 : 25
    const topDepthM = Number.isFinite(rawMin) && rawMin >= 1 && rawMin < maxDepthM ? Math.round(rawMin) : Math.min(8, Math.max(2, Math.round(maxDepthM * 0.25)))
    const difficulty = classifyDifficulty(tags)
    const currentExposure = classifyCurrent(tags, siteType)
    const inferred = inferRegionCountry(lat, lon, tags)
    const hl = []
    if (tags['scuba_diving:entry']) hl.push(tags['scuba_diving:entry'] === 'shore' ? 'Landtauchgang' : 'Bootstauchgang')
    if (siteType === 'wreck') hl.push('Wrack')
    else if (siteType === 'cave') hl.push('Höhle')
    else if (siteType === 'wall') hl.push('Steilwand')
    else if (siteType === 'thila') hl.push('Thila')
    else if (siteType === 'channel') hl.push('Kandu')

    out.push({
      id: 'osm-' + el.id,
      name,
      region: inferred.region || inferred.country || 'OpenStreetMap',
      country: inferred.country || '',
      lat: Number(lat.toFixed(5)),
      lon: Number(lon.toFixed(5)),
      siteType,
      topDepthM,
      maxDepthM,
      difficulty,
      currentExposure,
      source: 'osm',
      bestMonths: [],
      highlights: hl.slice(0, 3),
    })
  }
  console.log('OSM filtered clean dive sites:', out.length)
  return out
}

// Spatial grid dedupe (220m radius) with priority: curated > wikidata > osm
function dedupeAll(curated, wikidata, osm) {
  const cellDeg = 0.01 // ~1.1 km grid cell
  const grid = new Map()
  const kept = []

  function cellKey(lat, lon) {
    return Math.floor(lat / cellDeg) + ',' + Math.floor(lon / cellDeg)
  }

  function isNearExisting(lat, lon, nameKey, radiusM) {
    const cx = Math.floor(lat / cellDeg)
    const cy = Math.floor(lon / cellDeg)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = grid.get(cx + dx + ',' + (cy + dy))
        if (!bucket) continue
        for (const other of bucket) {
          const d = approxDistM(lat, lon, other.lat, other.lon)
          if (d < radiusM) return true
          if (d < 1500 && other.nameKey === nameKey) return true
        }
      }
    }
    return false
  }

  function addItem(item, radiusM) {
    const nameKey = item.name.toLowerCase().replace(/[^a-z0-9äöü]/g, '')
    if (radiusM > 0 && isNearExisting(item.lat, item.lon, nameKey, radiusM)) return false
    const entry = { ...item, nameKey }
    kept.push(entry)
    const k = cellKey(item.lat, item.lon)
    let bucket = grid.get(k)
    if (!bucket) {
      bucket = []
      grid.set(k, bucket)
    }
    bucket.push(entry)
    return true
  }

  let cCount = 0
  let wCount = 0
  let oCount = 0
  for (const s of curated) {
    if (addItem(s, 0)) cCount++
  }
  for (const s of wikidata) {
    if (addItem(s, 220)) wCount++
  }
  for (const s of osm) {
    if (addItem(s, 220)) oCount++
  }

  const maldivesCount = kept.filter((s) => s.country === 'Malediven' || (s.lat >= -1 && s.lat <= 7.5 && s.lon >= 72.4 && s.lon <= 73.9)).length
  const ariCount = kept.filter((s) => /ari atoll/i.test(s.region) || (s.lat >= 3.35 && s.lat <= 4.35 && s.lon >= 72.65 && s.lon <= 73.05)).length
  return { kept, counts: { total: kept.length, curated: cCount, wikidata: wCount, osm: oCount, maldives: maldivesCount, ari: ariCount } }
}

async function main() {
  console.log('Building global open-data dive-site database...')
  const curated = loadCuratedSites()
  console.log('Curated sites loaded:', curated.length)
  const [wikidata, osm] = await Promise.all([fetchWikidata(), fetchOsmGlobal()])
  const { kept, counts } = dedupeAll(curated, wikidata, osm)

  // Compact tuple encoding
  const sites = kept.map((s) => [
    s.id,
    s.name,
    s.region,
    s.country,
    s.lat,
    s.lon,
    TYPE_ENCODE[s.siteType] ?? 0,
    s.topDepthM,
    s.maxDepthM,
    DIFF_ENCODE[s.difficulty] ?? 1,
    CUR_ENCODE[s.currentExposure] ?? 1,
    SRC_ENCODE[s.source] ?? 2,
    encodeMonths(s.bestMonths),
    s.highlights,
  ])

  const payload = {
    v: 1,
    generatedAt: new Date().toISOString(),
    counts,
    sites,
  }

  const json = JSON.stringify(payload)
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true })
  fs.writeFileSync(OUT_FILE, json)
  const gz = zlib.gzipSync(json)
  console.log('Wrote', OUT_FILE)
  console.log('Counts:', counts)
  console.log('Raw size:', (json.length / 1024).toFixed(1), 'KB | Gzip:', (gz.length / 1024).toFixed(1), 'KB')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
