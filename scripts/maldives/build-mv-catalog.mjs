#!/usr/bin/env node
// Rebuild from the frozen v1 source, OSM audit and versioned editorial decisions.
// Run from the project root. Unlisted candidates always remain under review.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
const read = (path) => readFileSync(path, 'utf8')
const sha = (data) => createHash('sha256').update(data).digest('hex')
const dir = 'public/data/mv/',
  docs = 'docs/maldives/'
const review = JSON.parse(read('scripts/maldives/review-input.json'))
const { reviewDate, globalDbV1Sha256, geofabrikPbf, coverageGaps, licenses, attributions, definitions, history } =
  review
const version = { v: 2, region: 'MV', reviewDate }
const globalFile = 'public/data/dive-sites-global.json'
assert.equal(sha(read(globalFile)), globalDbV1Sha256, 'Review changed v1 before rebuilding')
const rows = JSON.parse(read(globalFile)).sites.filter((a) => a[3] === 'Malediven')
const legacy = new Map(
  rows.map(([id, name, region, , lat, lon, , min, max]) => [id, { id, name, region, lat, lon, min, max }])
)
assert.equal(legacy.size, 246)
assert.deepEqual([...legacy.keys()].sort(), Object.keys(history).sort())

// The audit CSV contains exactly one record per line, with doubled quotes.
const [header, ...lines] = read(docs + 'osm-abgleich-mv.csv')
  .trim()
  .split(/\r?\n/)
const keys = header.split(',')
const osm = lines.map((line) => {
  const cells = [...(',' + line).matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) =>
    (m[1] ?? m[2]).replaceAll('""', '"')
  )
  assert.equal(cells.length, keys.length)
  const o = Object.fromEntries(keys.map((k, i) => [k, cells[i]]))
  return { ...o, lat: Number(o.lat), lon: Number(o.lon) }
})
assert.equal(new Set(osm.map((r) => r.osmType + '/' + r.osmId)).size, 190)
assert.equal(osm.filter((r) => r.osmType === 'way').length, 12)
const keysOSM = osm.map((o) => o.osmType + '/' + o.osmId)
for (const addition of review.osmAdded) assert(keysOSM.includes(addition))
assert.equal(
  sha(
    keysOSM
      .filter((key) => !review.osmAdded.includes(key))
      .sort()
      .join('\n')
  ),
  review.osmReferenceSha256
)
const nodes = new Map(osm.filter((r) => r.osmType === 'node').map((r) => [r.osmId, r]))
const norm = (name) =>
  name
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
function distance(a, b) {
  const r = Math.PI / 180
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
          Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lon - b.lon) * r) / 2) ** 2
      )
    )
  ).toFixed(2)
}
const source = (id) => globalFile + '#' + id
const evidence = (value, unit, source, sourceIdOrUrl, license, verificationStatus = 'single_source') => ({
  value,
  unit,
  source,
  sourceIdOrUrl,
  license,
  fetchedAt: reviewDate,
  observedOrValidAt: 'unknown',
  verificationStatus,
})
const rejectedLinks = {
  'osm-9555754853': 'Fish Bank bezeichnet eine Bank. Kein Beleg für den Alias Dhigurah Beyru.',
  'osm-8584458552': 'Ähnliche Schreibweise. Beleg für die Identität von Kanthila und Bathala Maaga fehlt.',
  'osm-14345794223': 'Lhosfushi Kandu ist als Kanal benannt. Die Zuordnung zur Ecke bei Guraidhoo ist offen.',
  'osm-663869951': 'Embudu Kandu bezeichnet den Kanal. Die Gleichsetzung mit der Route Express ist offen.',
  'osm-7158528485': 'Maaya Lagoon ist als Lagune benannt. Der Teilbereich des Riffs ist offen.',
  'osm-8584208531': 'Madivaru Corner und Rasdhoo Caves bezeichnen unterschiedliche Geländeformen.',
  'osm-663869948': 'Cocoa Tila und Medhu Faru unterscheiden sich in Name und Riffbezeichnung.',
  'osm-663869910': 'Bodu Giri und Thila unterscheiden sich im Namen. Gleiche Insel genügt nicht.',
}
const reversed = new Map()
for (const [id, reason] of Object.entries(rejectedLinks)) {
  const [, old] = history[id],
    point = nodes.get(id.slice(4)),
    other = legacy.get(old)
  assert.equal(point.legacyId, id)
  assert.notEqual(norm(point.name), norm(other.name))
  const detail = `${point.name} (${id}) ↔ ${other.name} (${old}), ${distance(point, other)} km. ${reason}${point.category === 'unklar' ? ' Punktrolle ungeklärt.' : ''}`
  for (const k of [old, id]) reversed.set(k, { detail, url: point.osmUrl })
}
const sites = Object.entries(definitions).map(([siteId, def]) => {
  const {
    osmId,
    osmRefId,
    skipOsmNameMatch,
    identityUrl,
    rejected,
    epaCoord,
    epaConflictCoord,
    positionConfirmed,
    access,
    depths: depthDef,
    ...base
  } = def
  const original = base.legacyIds.length ? legacy.get(base.legacyIds[0]) : null
  const protection = base.protectedStatus,
    authority = protection.authorityUrl
  const snorkel = siteId === 'mv-b-hanifaru-bay'
  const accessStatus = access?.status ?? (snorkel ? 'snorkel_only' : 'unknown')
  const accessEvidence = {
    source: access?.source ?? (snorkel ? protection.regulationUrl : null),
    checkedAt: reviewDate,
    validFrom: access?.validFrom ?? null,
    validUntil: access?.validUntil ?? null,
    ...(access?.internalReviewDate ? { internalReviewDate: access.internalReviewDate } : {}),
    conditionsMet: Boolean(access?.conditionsMet),
  }
  const conflicts = [],
    positions = []
  const depths = { reefTopM: null, bottomDepthM: null, observedMaxDepthM: null, legacyUnverifiedRange: null }
  if (depthDef?.reefTop) {
    const [val, srcName, srcUrl] = depthDef.reefTop
    depths.reefTopM = evidence(val, 'm', srcName, srcUrl, 'Amtliche Referenz')
  }
  if (depthDef?.bottom) {
    const [val, srcName, srcUrl] = depthDef.bottom
    depths.bottomDepthM = evidence(val, 'm', srcName, srcUrl, 'Amtliche Referenz')
  }
  if (depthDef?.legacyRange && original) {
    depths.legacyUnverifiedRange = `${original.min}–${original.max} m · ${original.id} · v1`
  }

  // Confirmed position requires BOTH official ERA MPA coordinate AND concordant OSM node
  if (positionConfirmed && epaCoord) {
    const refOsm = osmId ? nodes.get(osmId) : osmRefId ? nodes.get(osmRefId) : null
    assert(refOsm, `positionConfirmed on ${siteId} requires concordant OSM node`)
    positions.push({
      lat: epaCoord.lat,
      lon: epaCoord.lon,
      type: 'reef',
      accuracyM: null,
      evidence: evidence(
        `${base.name} (ERA MPA + OSM ${refOsm.osmId})`,
        '',
        'Maldives Protected Areas (ERA) & OpenStreetMap',
        epaCoord.url,
        'Amtliche Referenz / ODbL 1.0',
        'confirmed'
      ),
    })
  } else if (osmId) {
    const node = nodes.get(osmId)
    assert(node && ['platz_kandidat', 'wrack'].includes(node.category), `Invalid OSM node ${osmId} for ${siteId}`)
    if (!skipOsmNameMatch) assert.equal(norm(base.name), norm(node.name))
    positions.push({
      lat: node.lat,
      lon: node.lon,
      type: 'approximate',
      accuracyM: null,
      evidence: evidence(node.name, '', 'OpenStreetMap', node.osmUrl, 'ODbL 1.0'),
    })
  } else if (epaCoord) {
    positions.push({
      lat: epaCoord.lat,
      lon: epaCoord.lon,
      type: 'approximate',
      accuracyM: null,
      evidence: evidence(base.name, '', 'Maldives Protected Areas (ERA)', epaCoord.url, 'Amtliche Referenz'),
    })
  }

  if (siteId === 'mv-fu-tiger-zoo' && original) {
    base.legacyMarker = { lat: original.lat, lon: original.lon, source: source(original.id) }
  }
  if (rejected && original) {
    const node = nodes.get('8584302416'),
      candidate = { lat: rejected[0], lon: rejected[1] }
    const offsets = `v1 ↔ OSM ${distance(original, node)} km · Entwurf (verworfen) ↔ v1 ${distance(candidate, original)} km · Entwurf (verworfen) ↔ OSM ${distance(candidate, node)} km`
    const recs = [
      [original, 'Marine v1 (innerhalb ERA-MPA)', source(original.id)],
      [node, 'OSM 8584302416 (innerhalb ERA-MPA)', node.osmUrl],
      [candidate, 'Entwurf (verworfen · ausserhalb ERA-MPA)', 'docs/maldives/pruefbericht-mv.md'],
    ]
    if (epaConflictCoord) {
      recs.push([epaConflictCoord, 'ERA MPA-Zentrum (269 ha)', epaConflictCoord.url])
    }
    conflicts.push({
      field: 'position',
      summaryDe: 'Position offen. ' + offsets,
      summaryEn: 'Location unresolved. ' + offsets.replaceAll('Entwurf (verworfen)', 'Draft (rejected)'),
      records: recs.map(([p, srcLabel, url]) => ({ source: srcLabel, value: `${p.lat} / ${p.lon}`, url })),
    })
    conflicts.push({
      field: 'depth',
      summaryDe: 'Der höchste Punkt von 2 m belegt keine übliche Tauchtiefe.',
      summaryEn: 'The 2 m high point does not establish a typical dive depth.',
      records: [{ source: 'Maldives Protected Areas (ERA)', url: authority, value: '2 m' }],
    })
  }
  const identitySource = identityUrl || authority || positions[0]?.evidence.sourceIdOrUrl
  assert(identitySource, `Missing identitySource for ${siteId}`)
  const defaultAccessDe = 'Keine aktuelle Freigabe für Gerätetauchen belegt. Schutzstatus und Auflagen lokal prüfen.'
  const defaultAccessEn = 'Current scuba permission is unverified. Check local protection status and rules.'
  const isConfirmedPos = positions[0]?.evidence.verificationStatus === 'confirmed'
  return {
    siteId,
    ...base,
    identitySource,
    positions,
    depths,
    conflicts,
    accessStatus,
    accessEvidence,
    ...(access?.breakdown ? { accessBreakdown: access.breakdown } : {}),
    difficulty: 'unknown',
    country: 'Maldives',
    accessNoteDe: access?.noteDe ?? defaultAccessDe,
    accessNoteEn: access?.noteEn ?? defaultAccessEn,
    briefingDe: isConfirmedPos
      ? 'Amtliche Schutzgebietsposition durch zweiten Beleg (OSM) bestätigt. Einstieg und Strömung vor Ort prüfen.'
      : positions.length
        ? 'Ungefähre Lage. Einstieg und Genauigkeit sind ungeklärt.'
        : 'Nur der Ort ist identifiziert. Die genaue Position ist ungeklärt.',
    briefingEn: isConfirmedPos
      ? 'Official MPA location confirmed by independent OSM record. Verify entry point and current locally.'
      : positions.length
        ? 'Approximate location. Entry point and accuracy are unverified.'
        : 'Site identified. Exact coordinates are unresolved.',
  }
})
// --- Lage-Rollen: Schutzgebiets-Referenzpunkt, Riff-/Objektlage, Altbestandspunkt, Taucheinstieg ---
// Nur dokumentierte Einzelfakten & Quellenverweise (keine rohen ERA-Grenzpolygone wegen ungeklärter Weitergaberechte).
const eraFacts = JSON.parse(read('scripts/maldives/era-mpa-facts.json'))
const eraBySite = new Map(eraFacts.areas.map((a) => [a.siteId, a]))
const factKey = (lat, lon) => `${Number(lat).toFixed(6)},${Number(lon).toFixed(6)}`
const isEraPoint = (p, area) =>
  area && Math.abs(p.lat - area.referencePoint.lat) < 2e-5 && Math.abs(p.lon - area.referencePoint.lon) < 2e-5

for (const site of sites) {
  const area = eraBySite.get(site.siteId) ?? null
  const rel = (lat, lon) => area?.pointFacts?.[factKey(lat, lon)]?.mpa ?? null
  const relCore = (lat, lon) => area?.pointFacts?.[factKey(lat, lon)]?.coreArea ?? null
  const refs = []
  if (area) {
    site.mpaReference = {
      slug: area.slug,
      title: area.title,
      areaHa: area.areaHa,
      referenceLat: area.referencePoint.lat,
      referenceLon: area.referencePoint.lon,
      sourceUrl: area.sourceUrl,
      checkedAt: eraFacts.retrievedAt,
      proposedCoreArea: area.proposedCoreArea
        ? { name: area.proposedCoreArea.name, status: area.proposedCoreArea.status, sourceUrl: area.proposedCoreArea.sourceUrl }
        : null,
    }
    refs.push({
      role: 'mpa_reference',
      lat: area.referencePoint.lat,
      lon: area.referencePoint.lon,
      labelDe: `Schutzgebiets-Referenzpunkt (${area.title}, ${area.areaHa} ha) — keine Riffposition, kein Taucheinstieg`,
      labelEn: `Protected-area reference point (${area.title}, ${area.areaHa} ha) — not a reef position, not a dive entry`,
      source: 'Maldives Protected Areas (ERA)',
      sourceUrl: area.sourceUrl,
      verificationStatus: 'single_source',
      mpa: rel(area.referencePoint.lat, area.referencePoint.lon),
      coreArea: relCore(area.referencePoint.lat, area.referencePoint.lon),
    })
  } else {
    site.mpaReference = null
  }
  for (const p of site.positions) {
    if (isEraPoint(p, area)) {
      // Amtlicher Referenzpunkt des Schutzgebiets: nie als bestätigte Riffposition führen.
      p.type = 'mpa_reference'
      if (p.evidence.verificationStatus === 'confirmed') p.evidence.verificationStatus = 'single_source'
      continue
    }
    const osm = /openstreetmap\.org/.test(p.evidence.sourceIdOrUrl)
    refs.push({
      role: 'reef',
      lat: p.lat,
      lon: p.lon,
      labelDe: osm
        ? 'Riff-/Objektlage laut OpenStreetMap (Einzelquelle) — kein belegter Taucheinstieg'
        : 'Riff-/Objektlage — kein belegter Taucheinstieg',
      labelEn: osm
        ? 'Reef/feature location from OpenStreetMap (single source) — no evidenced dive entry'
        : 'Reef/feature location — no evidenced dive entry',
      source: p.evidence.source,
      sourceUrl: p.evidence.sourceIdOrUrl,
      verificationStatus: p.evidence.verificationStatus,
      mpa: rel(p.lat, p.lon),
      coreArea: relCore(p.lat, p.lon),
    })
  }
  const legacyPoints = []
  for (const id of site.legacyIds) {
    const l = legacy.get(id)
    if (!l) continue
    if (!id.startsWith('osm-')) legacyPoints.push({ id, lat: l.lat, lon: l.lon })
    else if (!refs.some((r) => r.role === 'reef' && Math.abs(r.lat - l.lat) < 1e-6 && Math.abs(r.lon - l.lon) < 1e-6)) {
      const node = nodes.get(id.slice(4))
      refs.push({
        role: 'reef',
        lat: l.lat,
        lon: l.lon,
        labelDe: `Riff-/Objektlage laut OpenStreetMap (${id}${node?.name ? ', ' + node.name : ''}) — kein belegter Taucheinstieg`,
        labelEn: `Reef/feature location from OpenStreetMap (${id}${node?.name ? ', ' + node.name : ''}) — no evidenced dive entry`,
        source: 'OpenStreetMap',
        sourceUrl: node?.osmUrl ?? 'https://www.openstreetmap.org/node/' + id.slice(4),
        verificationStatus: 'single_source',
        mpa: rel(l.lat, l.lon),
        coreArea: relCore(l.lat, l.lon),
      })
    }
  }
  if (site.legacyMarker && !legacyPoints.some((l) => l.lat === site.legacyMarker.lat && l.lon === site.legacyMarker.lon)) {
    legacyPoints.push({ id: 'Marine v1', lat: site.legacyMarker.lat, lon: site.legacyMarker.lon })
  }
  for (const l of legacyPoints) {
    if (site.positions.some((p) => Math.abs(p.lat - l.lat) < 1e-6 && Math.abs(p.lon - l.lon) < 1e-6)) continue
    refs.push({
      role: 'legacy_point',
      lat: l.lat,
      lon: l.lon,
      labelDe: `Altbestandspunkt Marine v1 (${l.id}) — ungeprüft, keine Navigation`,
      labelEn: `Legacy point Marine v1 (${l.id}) — unverified, do not navigate`,
      source: 'Marine v1',
      sourceUrl: source(l.id),
      verificationStatus: 'unverified',
      mpa: rel(l.lat, l.lon),
      coreArea: relCore(l.lat, l.lon),
    })
  }
  site.locationRefs = refs.filter(
    (r, i) => refs.findIndex((o) => o.role === r.role && Math.abs(o.lat - r.lat) < 2e-5 && Math.abs(o.lon - r.lon) < 2e-5) === i
  )
  site.diveEntry = {
    status: 'unverified',
    noteDe: 'Taucheinstieg nicht belegt. Kein Einstiegspunkt aus Schutzgebiets-, Riff- oder Altbestandsdaten abgeleitet.',
    noteEn: 'Dive entry not evidenced. No entry point is derived from protected-area, reef or legacy data.',
  }
  const shown = site.positions[0]
  if (shown?.type === 'mpa_reference') {
    site.briefingDe =
      'Angezeigt wird der amtliche Referenzpunkt des Schutzgebiets, keine bestätigte Riffposition. Taucheinstieg nicht belegt.'
    site.briefingEn =
      'Shown is the official protected-area reference point, not a confirmed reef position. Dive entry not evidenced.'
  } else if (shown) {
    site.briefingDe = 'Ungefähre Riff-/Objektlage. Taucheinstieg und Genauigkeit sind ungeklärt.'
    site.briefingEn = 'Approximate reef/feature location. Dive entry and accuracy are unverified.'
  } else {
    site.briefingDe = 'Nur der Ort ist identifiziert. Die genaue Position ist ungeklärt. Taucheinstieg nicht belegt.'
    site.briefingEn = 'Site identified. Exact coordinates are unresolved. Dive entry not evidenced.'
  }
}

const entries = [],
  cases = [],
  counts = { keep: 0, merge: 0, hold: 0, exclude: 0 }
for (const row of legacy.values()) {
  const { id, name, region, lat, lon } = row
  const node = id.startsWith('osm-') ? nodes.get(id.slice(4)) : null
  if (id.startsWith('osm-')) assert.equal(node?.legacyId, id)
  const site = sites.find((s) => s.legacyIds.includes(id))
  const previous = history[id]
  const decision = site ? (site.legacyIds[0] === id ? 'keep' : 'merge') : review.exclude[id] ? 'exclude' : 'hold'
  if (site) assert(site.identitySource, `Promoted site ${site.siteId} must have identitySource`)
  const same = osm.filter((o) => o.name && o.legacyId !== id && norm(o.name) === norm(name))
  const match = same.map((o) => `${o.osmType}/${o.osmId} · ${distance(row, o)} km`).join(', ')
  const nearby = [...legacy.values()].filter(
    (o) => !o.id.startsWith('osm-') && o.id !== id && norm(o.name.split(' (')[0]) === norm(name)
  )
  const comparison = nearby.map((o) => `${o.id} · ${distance(node ?? row, o)} km`).join(', ')
  const hint = [match, comparison].filter(Boolean).join(', ')
  const deficit =
    reversed.get(id)?.detail ||
    (hint
      ? `Identität und Lage gegenüber ${hint} klären.`
      : review.osmFlagged.includes(id)
        ? 'OSM-Prüfvermerk offen. Benötigt unabhängige Bestätigung der Lage und Punktrolle.'
        : node?.category === 'wrack'
          ? 'Nutzung des Wracks als Tauchplatz offen.'
          : node
            ? `OSM ${node.osmType}/${node.osmId} (${node.category}). Unabhängiger Orts- und Rollenbeleg fehlt.`
            : 'Kein gleichnamiger OSM- oder ERA-Beleg im Auszug. Lokaler Ortsbeleg und Punktrolle fehlen.')
  const url = site?.identitySource || reversed.get(id)?.url || node?.osmUrl || same[0]?.osmUrl || source(id)
  const reason =
    `${id} · ${name} (${region}, ${lat}/${lon}). ` +
    (site
      ? `Identität unter ${site.name} in ${site.atoll} amtlich dokumentiert (${site.identitySource}).`
      : review.exclude[id] || deficit)
  const targetSiteId = site?.siteId ?? ''
  entries.push({
    legacyId: id,
    legacyName: name,
    legacyRegion: region,
    legacySource: node ? 'osm' : 'curated',
    decision,
    targetSiteId,
    reason,
    evidenceUrl: url,
    reviewDate,
    previousDecision: previous[0],
    previousTargetSiteId: previous[1],
  })
  counts[decision]++
  if (decision === 'hold')
    cases.push({
      caseId: 'legacy-' + id,
      sourceKind: node ? 'legacy_osm' : 'legacy',
      legacyId: id,
      name,
      region,
      lat,
      lon,
      decision,
      relatedSiteId: null,
      missingEvidenceDe: reason,
      missingEvidenceEn: `${id} · ${name} (${lat}/${lon}). Verify identity, location and point role${hint ? ' against ' + hint : ''}.`,
      evidenceUrl: url,
      reviewDate,
    })
}
for (const o of osm.filter((o) => o.inLegacy === 'False')) {
  if (Object.values(definitions).some((def) => def.osmId === o.osmId || def.osmRefId === o.osmId)) {
    o.decision = 'reference'
    o.reason = 'Gleicher Name und passender Objekttyp (mit amtlichem ERA-MPA abgeglichen). Nur Lagehinweis, kein Einstieg.'
  }
  if (o.decision === 'hold')
    cases.push({
      caseId: `osm-${o.osmType}-${o.osmId}`,
      sourceKind: 'osm_extra',
      legacyId: null,
      name: o.name || 'OSM ' + o.osmId,
      region: o.nearestIsland || 'MV',
      lat: o.lat,
      lon: o.lon,
      decision: 'hold',
      relatedSiteId: null,
      missingEvidenceDe: o.reason,
      missingEvidenceEn: `OSM ${o.osmType}/${o.osmId}. Confirm site name, location and point role.`,
      evidenceUrl: o.osmUrl,
      reviewDate,
    })
}
const csv = (file, rows, keys) =>
  writeFileSync(
    docs + file,
    keys.join(',') +
      '\n' +
      rows.map((o) => keys.map((k) => '"' + String(o[k] ?? '').replaceAll('"', '""') + '"').join(',')).join('\n') +
      '\n'
  )
csv('pruefliste-mv.csv', entries, Object.keys(entries[0]))
csv('osm-abgleich-mv.csv', osm, keys)
const byAtoll = {}
for (const s of sites) byAtoll[s.atoll] = (byAtoll[s.atoll] || 0) + 1
const fauna = JSON.parse(read(dir + 'species-summary.json'))
assert.equal(fauna.species.length, fauna.stats.taxaChecked)
assert(fauna.stats.acceptedRecords > 0)
assert(fauna.species.every((e) => !e.sensitive || e.localPoints.length === 0))
const write = (name, obj) => writeFileSync(dir + name, JSON.stringify(obj, null, 2) + '\n')
const generatedAt = fauna.generatedAt
write('sites.v2.json', { ...version, generatedAt, coverageGaps, sites, count: sites.length, attributions })
write('legacy-map.json', {
  ...version,
  sourceGlobalDbSha256: globalDbV1Sha256,
  totalLegacyIds: entries.length,
  counts,
  entries,
})
write('open-cases.v2.json', { ...version, count: cases.length, noteDe: 'Separat prüfen. Keine Planung.', cases })
const files = {}
for (const file of ['sites.v2.json', 'legacy-map.json', 'open-cases.v2.json', 'species-summary.json']) {
  const raw = readFileSync(dir + file)
  files[file] = { sha256: sha(raw), bytes: raw.length }
}
const planningAllowedCount = sites.filter(
  (s) =>
    s.accessStatus === 'scuba_allowed' &&
    s.accessEvidence?.conditionsMet === true &&
    s.positions[0]?.evidence.verificationStatus === 'confirmed' &&
    s.conflicts.length === 0
).length
write('manifest.json', {
  ...version,
  schema: 'marine-mv-pilot-v2',
  generatedAt,
  globalDbV1Sha256,
  geofabrikPbf,
  files,
  licenses,
  coverageGaps,
  counts: {
    approvedSites: sites.length,
    planningAllowedSites: planningAllowedCount,
    legacyTotal: entries.length,
    legacyDecisions: counts,
    openCases: cases.length,
    byAtoll,
  },
})
const groups = [
  ...new Set([...entries.map((x) => x.legacyRegion), ...coverageGaps.map((g) => g.atoll), ...Object.keys(byAtoll)]),
].sort()
const md = [
  '# Malediven · Prüfung am ' + reviewDate,
  '',
  `Stand mit amtlichem ERA-MPA-Abgleich (protectedareas.environment.gov.mv). ${sites.length} dokumentierte Orte, davon ${planningAllowedCount} für die Geräteplanung freigegeben. 2 Orte (Maldives Victory Wreck, Rasdhoo Madivaru) haben eine unbefristete amtliche Gebiets-Zugangserlaubnis (ohne bestätigte Objekt-/Einstiegsposition); bei Farikede ist die Sonderbewilligungspflicht für touristische Besuche ungeklärt (permit_required). Bewilligungspflichtig: ${sites.filter((s) => s.accessStatus === 'permit_required').length}.`,
  '',
  '| Atoll | keep | merge | hold | exclude | Infokarten |',
  '|---|---:|---:|---:|---:|---:|',
]
for (const region of groups)
  md.push(
    '| ' +
      [
        region,
        ...Object.keys(counts).map((d) => entries.filter((e) => e.decision === d && e.legacyRegion === region).length),
        byAtoll[region] || 0,
      ].join(' | ') +
      ' |'
  )
md.push(
  '| **Total** | ' + [...Object.values(counts), sites.length].join(' | ') + ' |',
  '',
  'Alle acht früher aufgelösten Verknüpfungen bleiben aufgelöst. Jede Aufnahme in den Katalog stützt sich auf amtliche ERA-Schutzgebietsnachweise (protectedareas.environment.gov.mv) und/oder OSM-Objekte (Geofabrik-Auszug vom 28.12.2026).',
  '',
  '## OSM',
  '',
  '178 Knoten und 12 Wege im Geofabrik-Auszug vom 28.12.2026. © OpenStreetMap contributors, ODbL 1.0. 115 Knoten verweisen auf Alt-IDs. Die 73 ursprünglichen Zusatzobjekte und die beiden ergänzten Wege 679477256 und 679477257 sind im CSV einzeln zugeordnet.',
  '',
  ...['hold', 'exclude', 'reference'].map(
    (d) =>
      '- ' +
      d +
      ' bei Zusatzobjekten einschliesslich Wegen · ' +
      osm.filter((r) => r.inLegacy === 'False' && r.decision === d).length
  ),
  '',
  '## Acht aufgelöste Verknüpfungen',
  '',
  ...Object.keys(rejectedLinks).map((id) => '- ' + reversed.get(id).detail),
  '',
  '## Identität, Lage und Zugang',
  '',
  ...sites.map(
    (s) =>
      `- [${s.name}](${s.identitySource}) · ${s.positions.length ? s.positions[0].evidence.sourceIdOrUrl : 'Position offen'} · ${s.accessStatus} · ${s.accessNoteDe}`
  ),
  '',
  ...sites.flatMap((s) =>
    s.conflicts.map((c) => c.summaryDe + ' ' + c.records.map((r) => r.source + ' ' + r.value).join(' · '))
  ),
  ''
)
writeFileSync(docs + 'pruefbericht-mv.md', md.join('\n'))
console.log({ counts, planningAllowedCount, sites: sites.length, byAtoll, open: cases.length })
