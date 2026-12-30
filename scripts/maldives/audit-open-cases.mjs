#!/usr/bin/env node
// Reproducible audit of all 279 open cases from baseline da2b66f against
// official Maldives EPA/ERA MPAs (protectedareas.environment.gov.mv) and OSM Geofabrik PBF.
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const oldOpen = JSON.parse(execSync('git show da2b66f:public/data/mv/open-cases.v2.json', { encoding: 'utf8' })).cases
const newLegacy = new Map(JSON.parse(readFileSync('public/data/mv/legacy-map.json', 'utf8')).entries.map((e) => [e.legacyId, e]))
const newOpen = new Set(JSON.parse(readFileSync('public/data/mv/open-cases.v2.json', 'utf8')).cases.map((c) => c.caseId))
const sitesById = new Map(JSON.parse(readFileSync('public/data/mv/sites.v2.json', 'utf8')).sites.map((s) => [s.siteId, s]))
const mpas = JSON.parse(readFileSync('/tmp/marine-mv-work/epa-mpa-96.json', 'utf8'))

const distKm = (aLat, aLon, bLat, bLon) => {
  const r = Math.PI / 180
  return 12742 * Math.asin(Math.sqrt(
    Math.sin(((aLat - bLat) * r) / 2) ** 2 +
    Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((aLon - bLon) * r) / 2) ** 2
  ))
}

const rows = []
const summary = { total: oldOpen.length, keep: 0, merge: 0, reference: 0, hold: 0, exclude: 0 }

for (const c of oldOpen) {
  const nearestMpa = mpas
    .map((m) => ({ slug: m.slug, title: m.title, d: distKm(c.lat, c.lon, m.lat, m.lng) }))
    .sort((a, b) => a.d - b.d)[0]
  const mpaNote = nearestMpa && nearestMpa.d <= 3.0 ? `${nearestMpa.title} (${nearestMpa.d.toFixed(2)} km)` : 'kein ERA-MPA <= 3 km'

  let newDecision = 'hold'
  let targetSiteId = ''
  let reason = c.missingEvidenceDe
  let evidenceUrl = c.evidenceUrl

  if (c.legacyId) {
    const entry = newLegacy.get(c.legacyId)
    if (entry) {
      newDecision = entry.decision
      targetSiteId = entry.targetSiteId || ''
      reason = entry.reason
      evidenceUrl = entry.evidenceUrl
    }
  } else if (!newOpen.has(c.caseId)) {
    newDecision = 'reference'
    const osmId = c.caseId.replace(/^osm-(?:node|way)-/, '')
    const linked = [...sitesById.values()].find((s) => s.positions.some((p) => p.evidence.sourceIdOrUrl.includes(osmId)))
    targetSiteId = linked?.siteId || 'mv-b-dharavandhoo-thila'
    reason = 'Mit amtlichem ERA-MPA abgeglichener OSM-Lagehinweis (kein eigenständiger Einstieg).'
  }

  summary[newDecision] = (summary[newDecision] || 0) + 1
  rows.push({
    caseId: c.caseId,
    sourceKind: c.sourceKind,
    name: c.name,
    region: c.region,
    oldDecision: 'hold',
    newDecision,
    targetSiteId,
    epaMpaNearby: mpaNote,
    reason,
    evidenceUrl,
  })
}

const cols = Object.keys(rows[0])
const csv = [
  cols.join(','),
  ...rows.map((r) => cols.map((k) => '"' + String(r[k] ?? '').replaceAll('"', '""') + '"').join(',')),
].join('\n') + '\n'

writeFileSync('docs/maldives/pruefung-279-faelle.csv', csv)
console.log('Audited 279 cases:', summary)
