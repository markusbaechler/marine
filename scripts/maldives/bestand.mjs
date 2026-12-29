#!/usr/bin/env node
// Bestandsprüfung für Marine dive-sites-global.json (Format v1)
// Nachbau des im Auftrag (Abschnitt 5) beschriebenen Werkzeugs bestand.mjs
import fs from 'node:fs'
import crypto from 'node:crypto'

const args = process.argv.slice(2)
const dbPath = args.find((a) => !a.startsWith('--')) || 'public/data/dive-sites-global.json'
const asCsv = args.includes('--csv')

const rawBytes = fs.readFileSync(dbPath)
const sha256 = crypto.createHash('sha256').update(rawBytes).digest('hex')
const db = JSON.parse(rawBytes.toString('utf8'))

const SRC_NAMES = ['curated', 'wikidata', 'osm']
const SITE_TYPES = ['reef', 'thila', 'wall', 'channel', 'wreck', 'cave', 'manta', 'muck']

function normName(n) {
  return String(n || '')
    .replace(/\([^)]*\)/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

const mv = db.sites.filter((s) => s[3] === 'Malediven' || String(s[0]).startsWith('mv-'))

if (asCsv) {
  const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  console.log('legacyId,name,region,lat,lon,siteType,depthMin,depthMax,source,decision,targetSiteId,reason,evidenceUrl,reviewDate')
  for (const s of mv) {
    console.log([
      s[0], s[1], s[2], s[4], s[5], SITE_TYPES[s[6]] || 'reef', s[7], s[8], SRC_NAMES[s[11]] || 'unknown',
      'pending', '', '', '', ''
    ].map(esc).join(','))
  }
  process.exit(0)
}

const bySource = { curated: 0, osm: 0, wikidata: 0 }
const osmDepthSpans = {}
for (const s of mv) {
  const src = SRC_NAMES[s[11]] || 'unknown'
  bySource[src] = (bySource[src] || 0) + 1
  if (src === 'osm') {
    const k = `${s[7]}-${s[8]}`
    osmDepthSpans[k] = (osmDepthSpans[k] || 0) + 1
  }
}

const groups = new Map()
for (const s of mv) {
  const k = normName(s[1])
  if (!groups.has(k)) groups.set(k, [])
  groups.get(k).push(s)
}

const nameGroups = []
let groupsWithDiffRegions = 0
for (const [key, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (list.length < 2) continue
  const regions = [...new Set(list.map((s) => s[2]))]
  if (regions.length > 1) groupsWithDiffRegions++
  let maxDistKm = 0
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const d = haversineKm(list[i][4], list[i][5], list[j][4], list[j][5])
      if (d > maxDistKm) maxDistKm = d
    }
  }
  nameGroups.push({
    normalizedName: key,
    count: list.length,
    regions,
    maxDistKm: Number(maxDistKm.toFixed(2)),
    ids: list.map((s) => s[0]),
  })
}

const report = {
  file: dbPath,
  sha256,
  generatedAt: db.generatedAt,
  globalTotal: db.sites.length,
  mvTotal: mv.length,
  mvBySource: bySource,
  osmDepthSpans,
  latRange: {
    min: Number(Math.min(...mv.map((s) => s[4])).toFixed(4)),
    max: Number(Math.max(...mv.map((s) => s[4])).toFixed(4)),
    anyAtOrNorthOf585: mv.some((s) => s[4] >= 5.85),
  },
  nameGroupCount: nameGroups.length,
  nameGroupsWithDiffRegions: groupsWithDiffRegions,
  nameGroups,
}
console.log(JSON.stringify(report, null, 2))
