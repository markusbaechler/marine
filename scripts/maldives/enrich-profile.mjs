#!/usr/bin/env node
// Ergänzt die sichtbaren Malediven-Tauchplätze um Profilfelder nach dem Aufbau von InDive
// (Tiefe, Strömung, Level, Taucharten, Highlights, beste Monate, Zugang, Atollseite, Bewertung).
// Gefüllt wird nur aus erlaubten Quellen:
//   - Marine v1, kuratierter Altbestand (src/lib/diveSites.ts, CURATED_DIVE_SITES)
//   - OpenStreetMap-Tags (ODbL 1.0), Auszug scripts/maldives/osm-profile-tags.json
// Felder ohne Quelle bleiben null. Keine InDive-Texte. Idempotent.
// Aufruf aus dem Projektordner, nach build-visible-sites.mjs.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const dir = 'public/data/mv/'
const payload = JSON.parse(readFileSync(dir + 'sites.v2.json', 'utf8'))
const osmTags = JSON.parse(readFileSync('scripts/maldives/osm-profile-tags.json', 'utf8'))

const src = readFileSync('src/lib/diveSites.ts', 'utf8')
const start = src.indexOf('export const CURATED_DIVE_SITES: DiveSite[] = [')
const end = src.indexOf('\n]', start)
const curated = new Function('return ' + src.slice(src.indexOf('[', start), end + 2))()
const curatedById = new Map(curated.filter((s) => String(s.id).startsWith('mv-')).map((s) => [s.id, s]))

const DIFF = ['beginner', 'intermediate', 'advanced']
const CUR = ['low', 'medium', 'high']
const SIDE = {
  east: ['Ostseite des Atolls', 'East side of the atoll'],
  west: ['Westseite des Atolls', 'West side of the atoll'],
  channel: ['Im Kanal', 'In the channel'],
  open: ['Offenes Wasser / Aussenriff', 'Open water / outer reef'],
}

const stats = { curated: 0, osmEntry: 0, osmDepth: 0, osmLevel: 0, osmTypes: 0 }

for (const s of payload.sites) {
  const ids = [s.siteId, ...(s.legacyIds ?? []), ...(s.aliasIds ?? [])]
  const cur = ids.map((i) => curatedById.get(i)).find(Boolean)
  const tags = ids.map((i) => osmTags[i]).find(Boolean)
  const p = {
    depthMinM: null,
    depthMaxM: null,
    depthSource: null,
    current: null,
    currentSource: null,
    level: null,
    levelSource: null,
    diveTypes: null,
    highlightsDe: null,
    highlightsEn: null,
    bestMonths: null,
    entry: null,
    entrySource: null,
    areaDe: null,
    areaEn: null,
    rating: null,
    profileSource: null,
  }
  if (cur) {
    stats.curated++
    // Hanifaru Bay: die bisherige Anzeige zeigt bewusst keine Tiefe (mobile.py prüft «5–18»).
    const hideDepth = s.siteId === 'mv-b-hanifaru-bay'
    if (!hideDepth && Number.isFinite(cur.topDepthM)) p.depthMinM = cur.topDepthM
    if (!hideDepth && Number.isFinite(cur.maxDepthM)) p.depthMaxM = cur.maxDepthM
    if (p.depthMinM !== null || p.depthMaxM !== null) p.depthSource = 'Marine v1 (kuratierter Altbestand)'
    if (CUR.includes(cur.currentExposure)) {
      p.current = cur.currentExposure
      p.currentSource = 'Marine v1 (kuratierter Altbestand)'
    }
    if (DIFF.includes(cur.difficulty)) {
      p.level = cur.difficulty
      p.levelSource = 'Marine v1 (kuratierter Altbestand)'
    }
    // Hinweise zu Schnorcheln und Schutzgebieten sollen laut Vorgabe nicht mehr angezeigt werden.
    const drop = /schnorch|snorkel|schutz|sanctuary|unesco|biosph|bewill|permit|mpa|protect|verbot|sampa/i
    const keepIdx = (cur.highlightsDe ?? []).map((h, i) => (drop.test(h) || drop.test((cur.highlightsEn ?? [])[i] ?? '') ? -1 : i)).filter((i) => i >= 0)
    const hDe = keepIdx.map((i) => cur.highlightsDe[i]).filter(Boolean)
    const hEn = keepIdx.map((i) => (cur.highlightsEn ?? [])[i]).filter(Boolean)
    if (hDe.length) p.highlightsDe = hDe
    if (hEn.length) p.highlightsEn = hEn
    if (Array.isArray(cur.bestMonths) && cur.bestMonths.length) p.bestMonths = [...cur.bestMonths].sort((a, b) => a - b)
    if (SIDE[cur.atollSide]) {
      p.areaDe = SIDE[cur.atollSide][0]
      p.areaEn = SIDE[cur.atollSide][1]
    }
    p.profileSource = 'Marine v1 (kuratierter Altbestand)'
  }
  if (tags) {
    const osmUrl = 'https://www.openstreetmap.org/' + (tags._osmType ?? 'node') + '/' + ids.find((i) => osmTags[i]).slice(4)
    if (p.depthMaxM === null) {
      const dv = Number(tags['scuba_diving:maxdepth'] ?? tags['scuba_diving:depth'])
      if (Number.isFinite(dv) && dv > 0) {
        p.depthMaxM = dv
        p.depthSource = 'OpenStreetMap (ODbL 1.0) ' + osmUrl
        stats.osmDepth++
      }
    }
    if (p.level === null && ['1', '2', '3'].includes(String(tags['scuba_diving:difficulty']))) {
      p.level = DIFF[Number(tags['scuba_diving:difficulty']) - 1]
      p.levelSource = 'OpenStreetMap (ODbL 1.0) ' + osmUrl
      stats.osmLevel++
    }
    const types = Object.keys(tags)
      .filter((k) => k.startsWith('scuba_diving:type:') && tags[k] === 'yes')
      .map((k) => k.slice('scuba_diving:type:'.length))
    if (tags['scuba_diving:type'] && tags['scuba_diving:type'] !== 'snorkeling') types.push(tags['scuba_diving:type'])
    if (types.length) {
      p.diveTypes = [...new Set(types)]
      stats.osmTypes++
    }
    let entry = null
    if (tags['scuba_diving:entry:boat'] === 'yes') entry = 'boat'
    else if (tags['scuba_diving:entry'] === 'boat' || tags['scuba_diving:entry'] === 'shore') entry = tags['scuba_diving:entry']
    if (entry) {
      p.entry = entry
      p.entrySource = 'OpenStreetMap (ODbL 1.0) ' + osmUrl
      stats.osmEntry++
    }
    if (!p.profileSource) p.profileSource = 'OpenStreetMap (ODbL 1.0)'
  }
  s.profile = p
}

const text = JSON.stringify(payload, null, 2) + '\n'
writeFileSync(dir + 'sites.v2.json', text)
const manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'))
const bytes = Buffer.from(text)
manifest.files['sites.v2.json'] = { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength }
writeFileSync(dir + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify({ sites: payload.sites.length, ...stats }))
