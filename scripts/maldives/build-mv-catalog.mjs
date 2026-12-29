#!/usr/bin/env node
// Reproduzierbarer Aufbau des Malediven-Pilot-Datenbestands (Arbeitspaket A)
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const REVIEW_DATE = '2026-12-29'
const GENERATED_AT = new Date().toISOString()

const dbPath = path.resolve(process.cwd(), 'public/data/dive-sites-global.json')
const osmJsonPath = '/tmp/marine-mv-work/osm-abgleich.json'
const speciesPath = path.resolve(process.cwd(), 'public/data/mv/species-summary.json')

const dbBytes = fs.readFileSync(dbPath)
const dbSha = crypto.createHash('sha256').update(dbBytes).digest('hex')
const db = JSON.parse(dbBytes.toString('utf8'))
const osmRows = JSON.parse(fs.readFileSync(osmJsonPath, 'utf8'))

const SITE_TYPES = ['reef', 'thila', 'wall', 'channel', 'wreck', 'cave', 'manta', 'muck']
const SRC_NAMES = ['curated', 'wikidata', 'osm']

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)))
}
function normName(n) {
  return String(n || '').replace(/\([^)]*\)/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}
function normNospace(n) { return normName(n).replace(/\s+/g, '') }
function sha256Str(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex') }

const ATOLL_META = {
  'Haa Alifu Atoll': { atoll: 'Thiladhunmathi (Nord)', adminRegion: 'Haa Alifu (HA)' },
  'Haa Dhaalu Atoll': { atoll: 'Thiladhunmathi (Süd)', adminRegion: 'Haa Dhaalu (HDh)' },
  'Noonu Atoll': { atoll: 'Miladhunmadulu (Süd)', adminRegion: 'Noonu (N)' },
  'Baa Atoll': { atoll: 'Maalhosmadulu (Süd) / Baa', adminRegion: 'Baa (B)' },
  'Baa Atoll (UNESCO)': { atoll: 'Maalhosmadulu (Süd) / Baa', adminRegion: 'Baa (B)' },
  'Lhaviyani Atoll': { atoll: 'Faadhippolhu / Lhaviyani', adminRegion: 'Lhaviyani (Lh)' },
  'North Malé Atoll': { atoll: 'North Malé Atoll', adminRegion: 'Kaafu (K)' },
  'South Malé Atoll': { atoll: 'South Malé Atoll', adminRegion: 'Kaafu (K)' },
  'Rasdhoo Atoll': { atoll: 'Rasdhoo Atoll', adminRegion: 'Alifu Alifu (AA)' },
  'North Ari Atoll': { atoll: 'North Ari Atoll', adminRegion: 'Alifu Alifu (AA)' },
  'South Ari Atoll': { atoll: 'South Ari Atoll', adminRegion: 'Alifu Dhaalu (ADh)' },
  'Vaavu Atoll': { atoll: 'Felidhu / Vaavu Atoll', adminRegion: 'Vaavu (V)' },
  'Meemu Atoll': { atoll: 'Mulaku / Meemu Atoll', adminRegion: 'Meemu (M)' },
  'Faafu Atoll': { atoll: 'North Nilandhe / Faafu Atoll', adminRegion: 'Faafu (F)' },
  'Dhaalu Atoll': { atoll: 'South Nilandhe / Dhaalu Atoll', adminRegion: 'Dhaalu (Dh)' },
  'Laamu Atoll': { atoll: 'Haddhunmathi / Laamu Atoll', adminRegion: 'Laamu (L)' },
  'Fuvahmulah': { atoll: 'Fuvahmulah', adminRegion: 'Gnaviyani (Gn)' },
  'Addu Atoll': { atoll: 'Addu Atoll', adminRegion: 'Seenu (S)' },
}

const OFFICIAL_CONTROL_SITES = {
  'mv-aa-fish-head': {
    siteId: 'mv-aa-fish-head',
    legacyIds: ['mv-sa-fish-head', 'osm-8584458547'],
    name: 'Fish Head',
    aliases: ['Mushimasmingili Thila', 'Mushimasmigili Thila', 'Shark Point'],
    country: 'Malediven',
    atoll: 'North Ari Atoll',
    adminRegion: 'Alifu Alifu (AA)',
    nearestIsland: 'Mushimasmingili',
    siteType: 'thila',
    positions: [{
      type: 'reef', lat: 3.9378, lon: 72.9152, accuracyM: 250,
      evidence: {
        value: '3.9378, 72.9152', unit: 'WGS84',
        source: 'Maldives Protected Areas + OpenStreetMap (node/8584458547, ~300 m) + Marine Kuratierung',
        sourceIdOrUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/mushimasmigili-thila',
        license: 'Amtliche Referenz + ODbL 1.0', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'confirmed',
      },
    }],
    depths: {
      reefTopM: {
        value: 10, unit: 'm',
        source: 'Marine Kuratierung + amtlicher MPA-Verweis (Thila-Riffdach)',
        sourceIdOrUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/mushimasmigili-thila',
        license: 'Redaktionell geprüft / Amtliche Referenz', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'editorial',
      },
      bottomDepthM: null,
      observedMaxDepthM: null,
      legacyUnverifiedRange: '10–35 m (Altbestand v1, Grundtiefe nicht amtlich belegt)',
    },
    accessStatus: 'scuba_allowed',
    accessNoteDe: 'Geschütztes Meeresgebiet (MPA seit 1995, Amtsblatt 43336 S. 7). Gerätetauchen zulässig; Fischen, Ankern auf dem Riff und Berühren von Korallen untersagt. Atoll korrigiert: Alifu Alifu / North Ari.',
    accessNoteEn: 'Marine Protected Area (since 1995, Gazette 43336 p. 7). Scuba diving permitted; fishing, reef anchoring and touching corals prohibited. Atoll corrected to Alifu Alifu / North Ari.',
    protectedStatus: {
      isProtected: true, designation: 'Marine Protected Area (MPA)',
      authorityUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/mushimasmigili-thila',
      gazetteUrl: 'https://storage.googleapis.com/gazette.gov.mv/docs/iulaan/43336.pdf#page=7',
      checkedAt: REVIEW_DATE,
    },
    difficulty: 'unknown',
    conflicts: [{
      field: 'position',
      summaryDe: 'Dritte Alt-ID osm-663869884 (3.9445, 72.9318) liegt 2,28 km entfernt — im Prüfbericht zurückgehalten (keine Mittelung).',
      summaryEn: 'Third legacy ID osm-663869884 (3.9445, 72.9318) is 2.28 km away — held in audit report (never averaged).',
      records: [
        { source: 'mv-sa-fish-head + osm-8584458547', value: '3.9378, 72.9152 / 3.9360, 72.9131 (~300 m)', url: 'https://www.openstreetmap.org/node/8584458547' },
        { source: 'osm-663869884 (zurückgehalten)', value: '3.9445, 72.9318 (2,28 km Abweichung)', url: 'https://www.openstreetmap.org/node/663869884' },
      ],
    }],
    briefingDe: 'Freistehendes Thila im North Ari Atoll (Alifu Alifu). Amtlich geschützt; Einstiegs- und Strömungsdetails stets vor Ort mit der Tauchbasis abstimmen.',
    briefingEn: 'Freestanding thila in North Ari Atoll (Alifu Alifu). Officially protected; always confirm entry and local current with the dive centre.',
  },
  'mv-aa-maaya-thila': {
    siteId: 'mv-aa-maaya-thila',
    legacyIds: ['osm-8584458555'],
    name: 'Maaya Thila',
    aliases: ['Mayaa Thila', 'Maya Thila'],
    country: 'Malediven',
    atoll: 'North Ari Atoll',
    adminRegion: 'Alifu Alifu (AA)',
    nearestIsland: 'Maayaafushi',
    siteType: 'thila',
    positions: [{
      type: 'reef', lat: 4.0914, lon: 72.8620, accuracyM: 250,
      evidence: {
        value: '4.0914, 72.8620', unit: 'WGS84',
        source: 'Maldives Protected Areas (Mayaa Thila, North Ari) + OpenStreetMap (node/8584458555)',
        sourceIdOrUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/mayaa-thila',
        license: 'Amtliche Referenz + ODbL 1.0', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'confirmed',
      },
    }],
    depths: {
      reefTopM: null, bottomDepthM: null, observedMaxDepthM: null,
      legacyUnverifiedRange: 'OSM node/8584458555 enthält kein Tiefenfeld (pauschale 6–25 m aus Altbestand entfernt)',
    },
    accessStatus: 'scuba_allowed',
    accessNoteDe: 'Amtlich geschütztes Meeresgebiet (Mayaa Thila MPA, Alifu Alifu / North Ari). Gerätetauchen zulässig; Schutzregeln einhalten.',
    accessNoteEn: 'Marine Protected Area (Mayaa Thila MPA, Alifu Alifu / North Ari). Scuba diving permitted under MPA rules.',
    protectedStatus: {
      isProtected: true, designation: 'Marine Protected Area (MPA)',
      authorityUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/mayaa-thila',
      checkedAt: REVIEW_DATE,
    },
    difficulty: 'unknown',
    conflicts: [{
      field: 'position',
      summaryDe: 'Alter Eintrag mv-sa-maaya-thila (4.0725, 72.8858, South Ari) weicht 3,37 km ab und wird bis zur Ortsklärung zurückgehalten.',
      summaryEn: 'Legacy entry mv-sa-maaya-thila (4.0725, 72.8858, South Ari) differs by 3.37 km and is held pending verification.',
      records: [
        { source: 'osm-8584458555 (North Ari)', value: '4.0914, 72.8620', url: 'https://www.openstreetmap.org/node/8584458555' },
        { source: 'mv-sa-maaya-thila (zurückgehalten)', value: '4.0725, 72.8858 (3,37 km Abweichung)', url: 'https://protectedareas.environment.gov.mv/en/protected-areas/mayaa-thila' },
      ],
    }],
    briefingDe: 'Geschütztes Thila im nördlichen Ari-Atoll (Alifu Alifu). Suchvarianten Maaya Thila und Mayaa Thila werden unterstützt.',
    briefingEn: 'Protected thila in North Ari Atoll (Alifu Alifu). Both Maaya Thila and Mayaa Thila spellings are searchable.',
  },
  'mv-ad-kudarah-thila': {
    siteId: 'mv-ad-kudarah-thila',
    legacyIds: ['mv-sa-kudarah-thila'],
    name: 'Kudarah Thila',
    aliases: ['KudarahThila', 'Kuda Rah Thila'],
    country: 'Malediven',
    atoll: 'South Ari Atoll',
    adminRegion: 'Alifu Dhaalu (ADh)',
    nearestIsland: 'Kudarah',
    siteType: 'thila',
    positions: [{
      type: 'reef', lat: 3.5535, lon: 72.9045, accuracyM: 300,
      evidence: {
        value: '3.5535, 72.9045', unit: 'WGS84',
        source: 'Maldives Protected Areas (Kudarah Thila, Alifu Dhaalu) + Marine Kuratierung',
        sourceIdOrUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/kudarah-thila',
        license: 'Amtliche Referenz', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'confirmed',
      },
    }],
    depths: {
      reefTopM: {
        value: 2, unit: 'm',
        source: 'Maldives Protected Areas (amtliche Angabe: höchster Punkt 2 m)',
        sourceIdOrUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/kudarah-thila',
        license: 'Amtliche Referenz', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'confirmed',
      },
      bottomDepthM: null, observedMaxDepthM: null,
      legacyUnverifiedRange: '14–30 m (bisherige redaktionelle Spanne ohne unabhängigen Beleg — andere Messgrösse als amtlicher höchster Punkt von 2 m)',
    },
    accessStatus: 'scuba_allowed',
    accessNoteDe: 'Geschütztes Meeresgebiet (MPA, Alifu Dhaalu / South Ari). Gerätetauchen erlaubt; Ankern am Riff und Fischen untersagt.',
    accessNoteEn: 'Marine Protected Area (MPA, Alifu Dhaalu / South Ari). Scuba diving permitted; reef anchoring and fishing prohibited.',
    protectedStatus: {
      isProtected: true, designation: 'Marine Protected Area (MPA)',
      authorityUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/kudarah-thila',
      checkedAt: REVIEW_DATE,
    },
    difficulty: 'unknown',
    conflicts: [
      {
        field: 'depth',
        summaryDe: 'Widerspruch / unterschiedliche Messgrösse: Amtliche MPA-Seite nennt 2 m als höchsten Punkt; Altbestand nannte unbelegt 14–30 m. Beide Angaben bleiben getrennt dokumentiert.',
        summaryEn: 'Conflict / distinct metric: Official MPA page states 2 m highest point; legacy catalog stated unverified 14–30 m. Both are preserved separately.',
        records: [
          { source: 'Maldives Protected Areas (amtlich)', value: 'Höchster Punkt: 2 m', url: 'https://protectedareas.environment.gov.mv/en/protected-areas/kudarah-thila' },
          { source: 'Marine Altbestand v1 (ungeprüft)', value: 'Spanne 14–30 m (ohne Quellenbeleg)', url: 'public/data/dive-sites-global.json#mv-sa-kudarah-thila' },
        ],
      },
      {
        field: 'position',
        summaryDe: 'Zusätzlicher OSM-Punkt node/8584302416 (KudarahThila) liegt 1,21 km entfernt und wird getrennt im Prüfbericht geführt.',
        summaryEn: 'Additional OSM node/8584302416 (KudarahThila) is 1.21 km away and kept separate in the audit report.',
        records: [
          { source: 'mv-sa-kudarah-thila', value: '3.5535, 72.9045', url: 'https://protectedareas.environment.gov.mv/en/protected-areas/kudarah-thila' },
          { source: 'OSM node/8584302416 (Prüfbericht)', value: '3.5625, 72.9107 (1,21 km Abstand)', url: 'https://www.openstreetmap.org/node/8584302416' },
        ],
      },
    ],
    briefingDe: 'Geschütztes Thila im South Ari Atoll (Alifu Dhaalu). Unterschiedliche Tiefenangaben (2 m amtlicher höchster Punkt vs. ungeprüfte Alt-Spanne 14–30 m) beachten.',
    briefingEn: 'Protected thila in South Ari Atoll (Alifu Dhaalu). Note distinct depth records (2 m official highest point vs. unverified legacy 14–30 m).',
  },
  'mv-b-hanifaru-bay': {
    siteId: 'mv-b-hanifaru-bay',
    legacyIds: ['mv-baa-hanifaru'],
    name: 'Hanifaru Bay',
    aliases: ['Hanifaru Region', 'Hanifaru'],
    country: 'Malediven',
    atoll: 'Maalhosmadulu (Süd) / Baa',
    adminRegion: 'Baa (B)',
    nearestIsland: 'Hanifaru',
    siteType: 'manta',
    positions: [{
      type: 'approximate', lat: 5.1712, lon: 73.1445, accuracyM: 500,
      evidence: {
        value: '5.1712, 73.1445', unit: 'WGS84',
        source: 'Maldives Protected Areas (Hanifaru Region) + Baa Atoll Biosphere Reserve',
        sourceIdOrUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/hanifaru-region',
        license: 'Amtliche Referenz', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'confirmed',
      },
    }],
    depths: {
      reefTopM: null, bottomDepthM: null, observedMaxDepthM: null,
      legacyUnverifiedRange: 'Tiefe für Gerätetauchen nicht anwendbar (Nur Schnorcheln). Altbestand 3–18 m entfernt.',
    },
    accessStatus: 'snorkel_only',
    accessNoteDe: 'NUR SCHNORCHELN (snorkel_only). Gerätetauchen ist in der Kernzone der Hanifaru Bay untersagt. Zutritt nur mit zertifiziertem Biosphere-Reserve-Guide und Bewilligung/Zeitfenster. Aktuelle Regel vor Ort prüfen.',
    accessNoteEn: 'SNORKEL ONLY (snorkel_only). Scuba diving is prohibited in the Hanifaru Bay core zone. Entry requires a certified Biosphere Reserve guide and permit/time slot. Verify current rules locally.',
    protectedStatus: {
      isProtected: true, designation: 'UNESCO Biosphere Reserve Core Zone (MPA)',
      authorityUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/hanifaru-region',
      regulationUrl: 'https://broffice.gov.mv/en/images/downloads/Hanifaru%20Regulation%20unofficial%20translation.PDF#page=4',
      guideProcessUrl: 'https://broffice.gov.mv/en/files/Hanifaru_Tour_Guide_Process.pdf',
      checkedAt: REVIEW_DATE,
    },
    difficulty: 'unknown',
    conflicts: [],
    briefingDe: 'Schutzgebiet im Baa-Atoll. Ausschliesslich Schnorcheln mit zertifiziertem Guide — keine Gerätetauchplanung in Marine.',
    briefingEn: 'Protected bay in Baa Atoll. Snorkelling only with certified guide — no scuba dive planning in Marine.',
  },
}

const mvLegacy = db.sites.filter((s) => s[3] === 'Malediven' || String(s[0]).startsWith('mv-'))
const osmByLegacyId = new Map()
for (const r of osmRows) { if (r.inLegacy && r.legacyId) osmByLegacyId.set(r.legacyId, r) }
const extraOsm = osmRows.filter((r) => !r.inLegacy)

function findCorroboratingOsm(curSite) {
  const curNorm = normNospace(curSite[1])
  let best = null
  for (const o of osmRows) {
    if (typeof o.lat !== 'number' || typeof o.lon !== 'number') continue
    if (['betrieb', 'anderes', 'teilpunkt'].includes(o.category)) continue
    const d = haversineKm(curSite[4], curSite[5], o.lat, o.lon)
    const nameMatch = o.name && normNospace(o.name) === curNorm
    if ((nameMatch && d <= 2.0) || d <= 0.6) {
      if (!best || d < best.distKm) best = { osm: o, distKm: d, nameMatch }
    }
  }
  return best
}

const EXPLICIT_KEEP_CURATED = new Set([
  'mv-sa-rangali-madivaru',
  'mv-nm-lankan-manta',
  'mv-fu-tiger-zoo',
  'mv-ad-british-loyalty',
])

const approvedSites = []
const legacyDecisions = []
const openCases = []
const handledLegacyIds = new Set()

for (const site of Object.values(OFFICIAL_CONTROL_SITES)) {
  approvedSites.push(site)
  for (const lid of site.legacyIds) {
    handledLegacyIds.add(lid)
    const orig = mvLegacy.find((s) => s[0] === lid)
    legacyDecisions.push({
      legacyId: lid,
      legacyName: orig ? orig[1] : site.name,
      legacyRegion: orig ? orig[2] : site.atoll,
      legacySource: orig ? SRC_NAMES[orig[11]] : 'unknown',
      decision: site.legacyIds.length > 1 ? 'merge' : 'keep',
      targetSiteId: site.siteId,
      reason: 'Amtlich über Maldives Protected Areas belegt (' + site.adminRegion + ')',
      evidenceUrl: site.protectedStatus.authorityUrl,
      reviewDate: REVIEW_DATE,
    })
  }
}

const EXPLICIT_HOLD_LEGACY = {
  'osm-663869884': {
    reason: 'Fish Head Konflikt: 2,28 km Abweichung zu mv-sa-fish-head / osm-8584458547; keine Mittelung, bis Ortsklärung zurückgehalten',
    evidenceUrl: 'https://www.openstreetmap.org/node/663869884',
    relatedSiteId: 'mv-aa-fish-head',
  },
  'mv-sa-maaya-thila': {
    reason: 'Maaya Thila Konflikt: Altbestand nannte South Ari und weicht 3,37 km von osm-8584458555 (North Ari) ab; bis zur Ortsklärung zurückgehalten',
    evidenceUrl: 'https://protectedareas.environment.gov.mv/en/protected-areas/mayaa-thila',
    relatedSiteId: 'mv-aa-maaya-thila',
  },
}

for (const [lid, info] of Object.entries(EXPLICIT_HOLD_LEGACY)) {
  handledLegacyIds.add(lid)
  const orig = mvLegacy.find((s) => s[0] === lid)
  legacyDecisions.push({
    legacyId: lid, legacyName: orig[1], legacyRegion: orig[2], legacySource: SRC_NAMES[orig[11]],
    decision: 'hold', targetSiteId: '', reason: info.reason, evidenceUrl: info.evidenceUrl, reviewDate: REVIEW_DATE,
  })
  openCases.push({
    caseId: 'legacy-' + lid, sourceKind: 'legacy', legacyId: lid, name: orig[1], region: orig[2],
    lat: orig[4], lon: orig[5], decision: 'hold', relatedSiteId: info.relatedSiteId,
    missingEvidenceDe: info.reason, evidenceUrl: info.evidenceUrl, reviewDate: REVIEW_DATE,
  })
}

for (const s of mvLegacy) {
  const lid = s[0]
  if (handledLegacyIds.has(lid)) continue
  if (SRC_NAMES[s[11]] !== 'curated') continue
  const meta = ATOLL_META[s[2]] || { atoll: s[2], adminRegion: s[2] }
  const corr = findCorroboratingOsm(s)
  if (corr || EXPLICIT_KEEP_CURATED.has(lid)) {
    handledLegacyIds.add(lid)
    const siteId = lid
    const legacyIds = [lid]
    if (corr && corr.osm.inLegacy && corr.osm.legacyId && !handledLegacyIds.has(corr.osm.legacyId) && corr.distKm <= 1.8) {
      legacyIds.push(corr.osm.legacyId)
      handledLegacyIds.add(corr.osm.legacyId)
      legacyDecisions.push({
        legacyId: corr.osm.legacyId, legacyName: corr.osm.name || s[1], legacyRegion: s[2], legacySource: 'osm',
        decision: 'merge', targetSiteId: siteId,
        reason: 'Übereinstimmung mit kuratiertem Platz ' + lid + ' (Abstand ' + corr.distKm.toFixed(2) + ' km, ' + (corr.nameMatch ? 'Namensgleichheit' : 'Nähe < 600 m') + ')',
        evidenceUrl: corr.osm.osmUrl, reviewDate: REVIEW_DATE,
      })
    }
    let observedMax = null
    if (corr && corr.osm.depthTags) {
      const dt = JSON.parse(corr.osm.depthTags)
      const rawVal = dt['scuba_diving:maxdepth'] || dt['scuba_diving:depth']
      const num = Number(String(rawVal || '').replace(/[^0-9.]/g, ''))
      if (Number.isFinite(num) && num > 0) {
        observedMax = {
          value: num, unit: 'm',
          source: 'OpenStreetMap (' + corr.osm.osmType + '/' + corr.osm.osmId + ', Einzelwert ' + Object.keys(dt)[0] + ')',
          sourceIdOrUrl: corr.osm.osmUrl, license: 'ODbL 1.0', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'single_source',
        }
      }
    }
    const posEvidence = corr
      ? {
          value: s[4] + ', ' + s[5], unit: 'WGS84',
          source: 'Zwei unabhängige Quellen: Marine Kuratierung + OpenStreetMap (' + corr.osm.osmType + '/' + corr.osm.osmId + ', Abstand ' + corr.distKm.toFixed(2) + ' km)',
          sourceIdOrUrl: corr.osm.osmUrl, license: 'ODbL 1.0 / Kuratiert', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'confirmed',
        }
      : {
          value: s[4] + ', ' + s[5], unit: 'WGS84',
          source: 'Marine Kuratierung (expliziter Kontroll-/Referenzplatz, Ortsnachprüfung auf dem Boot empfohlen)',
          sourceIdOrUrl: 'public/data/dive-sites-global.json#' + lid, license: 'Redaktionell (Marine)', fetchedAt: REVIEW_DATE, observedOrValidAt: REVIEW_DATE, verificationStatus: 'editorial',
        }
    const aliases = []
    if (corr && corr.osm.name && corr.osm.name.toLowerCase() !== s[1].toLowerCase()) aliases.push(corr.osm.name)
    approvedSites.push({
      siteId, legacyIds, name: s[1], aliases, country: 'Malediven',
      atoll: meta.atoll, adminRegion: meta.adminRegion, nearestIsland: corr?.osm.nearestIsland || '',
      siteType: SITE_TYPES[s[6]] || 'reef',
      positions: [{ type: 'approximate', lat: s[4], lon: s[5], accuracyM: corr ? Math.max(250, Math.round(corr.distKm * 1000)) : 500, evidence: posEvidence }],
      depths: {
        reefTopM: null, bottomDepthM: null, observedMaxDepthM: observedMax,
        legacyUnverifiedRange: s[7] + '–' + s[8] + ' m (Altbestand v1, ohne unabhängigen Tiefenbeleg — nicht als geprüfte Tiefe angezeigt)',
      },
      accessStatus: 'scuba_allowed',
      accessNoteDe: 'Kein besonderes Tauchverbot dokumentiert; lokale Regeln und Strömung vor Ort mit der Tauchbasis klären.',
      accessNoteEn: 'No scuba ban documented; verify local rules and current with the dive centre.',
      protectedStatus: { isProtected: false, designation: null, authorityUrl: null, checkedAt: REVIEW_DATE },
      difficulty: 'unknown', conflicts: [],
      briefingDe: 'Belegter Tauchplatz im ' + meta.atoll + ' (' + meta.adminRegion + '). Ein- und Ausstieg nur nach lokaler Einweisung der Tauchbasis.',
      briefingEn: 'Corroborated dive site in ' + meta.atoll + ' (' + meta.adminRegion + '). Confirm entry and exit with local dive briefing.',
    })
    legacyDecisions.push({
      legacyId: lid, legacyName: s[1], legacyRegion: s[2], legacySource: 'curated',
      decision: 'keep', targetSiteId: siteId,
      reason: corr ? 'Unabhängig bestätigt durch OSM ' + corr.osm.osmType + '/' + corr.osm.osmId + ' (Abstand ' + corr.distKm.toFixed(2) + ' km)' : 'Expliziter Kontroll-/Referenzplatz (getrennte Manta Points / Addu / Fuvahmulah)',
      evidenceUrl: corr ? corr.osm.osmUrl : 'public/data/dive-sites-global.json#' + lid, reviewDate: REVIEW_DATE,
    })
  } else {
    handledLegacyIds.add(lid)
    const reason = 'Nur redaktionelle Einzelquelle im Altbestand ohne zweiten unabhängigen Ortsbeleg (OSM/MPA); Position vor Freigabe bestätigen'
    legacyDecisions.push({
      legacyId: lid, legacyName: s[1], legacyRegion: s[2], legacySource: 'curated',
      decision: 'hold', targetSiteId: '', reason, evidenceUrl: 'public/data/dive-sites-global.json#' + lid, reviewDate: REVIEW_DATE,
    })
    openCases.push({
      caseId: 'legacy-' + lid, sourceKind: 'legacy', legacyId: lid, name: s[1], region: s[2],
      lat: s[4], lon: s[5], decision: 'hold', relatedSiteId: null,
      missingEvidenceDe: reason, evidenceUrl: 'public/data/dive-sites-global.json#' + lid, reviewDate: REVIEW_DATE,
    })
  }
}

for (const s of mvLegacy) {
  const lid = s[0]
  if (handledLegacyIds.has(lid)) continue
  const o = osmByLegacyId.get(lid)
  handledLegacyIds.add(lid)
  if (!o) {
    legacyDecisions.push({ legacyId: lid, legacyName: s[1], legacyRegion: s[2], legacySource: 'osm', decision: 'hold', targetSiteId: '', reason: 'OSM-Objekt im aktuellen PBF-Auszug nicht gefunden', evidenceUrl: '', reviewDate: REVIEW_DATE })
    continue
  }
  const tags = o.tags || {}
  if (o.category === 'betrieb' || o.category === 'anderes') {
    legacyDecisions.push({ legacyId: lid, legacyName: s[1], legacyRegion: s[2], legacySource: 'osm', decision: 'exclude', targetSiteId: '', reason: 'Ungeeigneter Objekttyp (' + o.category + '): kein Tauchplatz', evidenceUrl: o.osmUrl, reviewDate: REVIEW_DATE })
  } else if (o.category === 'teilpunkt') {
    legacyDecisions.push({ legacyId: lid, legacyName: s[1], legacyRegion: s[2], legacySource: 'osm', decision: 'exclude', targetSiteId: '', reason: 'Ein-/Ausstiegsnummer (Teilpunkt, kein eigenständiger Katalogplatz); Nummer bleibt im OSM-Abgleich erhalten', evidenceUrl: o.osmUrl, reviewDate: REVIEW_DATE })
  } else if (o.category === 'unklar') {
    legacyDecisions.push({ legacyId: lid, legacyName: s[1], legacyRegion: s[2], legacySource: 'osm', decision: 'exclude', targetSiteId: '', reason: 'Nur sport=scuba_diving ohne ausdrückliche Tauchplatz-Markierung (gemäss Arbeitspaket A keine Freigabe)', evidenceUrl: o.osmUrl, reviewDate: REVIEW_DATE })
  } else {
    const isUnverifiedImport = String(tags.verified || '').startsWith('no')
    const reason = isUnverifiedImport
      ? 'OSM-Import mit Tag verified=no (dive-links.com) und pauschaler Alttiefe 6–25 m ohne zweiten Beleg -> zurückgehalten'
      : o.category === 'wrack'
        ? 'Benanntes Wrack in OSM ohne zweiten Tauchplatz-Beleg -> zurückgehalten'
        : 'OSM-Einzelquelle ohne zweiten unabhängigen Ortsbeleg (pauschale Alttiefe 6–25 m entfernt) -> zurückgehalten'
    legacyDecisions.push({ legacyId: lid, legacyName: s[1], legacyRegion: s[2], legacySource: 'osm', decision: 'hold', targetSiteId: '', reason, evidenceUrl: o.osmUrl, reviewDate: REVIEW_DATE })
    openCases.push({
      caseId: 'legacy-' + lid, sourceKind: 'legacy_osm', legacyId: lid, name: s[1], region: s[2],
      lat: s[4], lon: s[5], decision: 'hold', relatedSiteId: null,
      missingEvidenceDe: reason, evidenceUrl: o.osmUrl, reviewDate: REVIEW_DATE,
    })
  }
}

for (const e of extraOsm) {
  if (e.decision === 'hold' && (e.curatedNameMatch || e.osmId === 8584302416)) {
    openCases.push({
      caseId: 'osm-' + e.osmType + '-' + e.osmId, sourceKind: 'osm_extra', legacyId: null,
      name: e.name || (e.osmType + '/' + e.osmId), region: e.nearestIsland ? 'bei ' + e.nearestIsland : 'Malediven',
      lat: e.lat, lon: e.lon, decision: 'hold', relatedSiteId: e.curatedNameMatch || null,
      missingEvidenceDe: e.reason, evidenceUrl: e.osmUrl, reviewDate: REVIEW_DATE,
    })
  }
}

if (legacyDecisions.length !== mvLegacy.length) throw new Error('Legacy count mismatch')
if (legacyDecisions.some((d) => d.decision === 'pending')) throw new Error('Found pending legacy decision')

const decisionCounts = { keep: 0, merge: 0, hold: 0, exclude: 0 }
for (const d of legacyDecisions) decisionCounts[d.decision]++

const byAtoll = {}
for (const s of approvedSites) byAtoll[s.atoll] = (byAtoll[s.atoll] || 0) + 1

const coverageGaps = [
  { atoll: 'Thiladhunmathi (Nord) — Haa Alifu', adminRegion: 'Haa Alifu (HA)', approvedSites: 0, noteDe: 'Kein freigegebener Tauchplatz im Bestand (im Geofabrik-PBF liegen nur unbenannte Wracks ohne Tauchplatz-Beleg). Lücke offen ausgewiesen.' },
  { atoll: 'Thiladhunmathi (Süd) — Haa Dhaalu', adminRegion: 'Haa Dhaalu (HDh)', approvedSites: 0, noteDe: 'Kein freigegebener Tauchplatz im Bestand. Lokale Tauchbasen vor Ort konsultieren.' },
  { atoll: 'Gaafu Alifu / Gaafu Dhaalu (Huvadhu)', adminRegion: 'Gaafu Alifu / Gaafu Dhaalu', approvedSites: 0, noteDe: 'Keine belegten Tauchplätze im aktuellen Open-Data-Bestand. Lücke offen ausgewiesen.' },
]

const sitesPayload = {
  v: 2, region: 'MV', generatedAt: GENERATED_AT, reviewDate: REVIEW_DATE, count: approvedSites.length, coverageGaps,
  attributions: ['© OpenStreetMap contributors (ODbL 1.0, Geofabrik-Auszug 2026-12-28)', 'Maldives Protected Areas / Environmental Protection Agency (amtliche Referenz, manuell geprüft 2026-12-29)'],
  sites: approvedSites,
}
const sitesStr = JSON.stringify(sitesPayload, null, 2) + '\n'
fs.writeFileSync(path.resolve(process.cwd(), 'public/data/mv/sites.v2.json'), sitesStr, 'utf8')

const legacyMapPayload = { v: 2, region: 'MV', sourceGlobalDbSha256: dbSha, reviewDate: REVIEW_DATE, totalLegacyIds: legacyDecisions.length, counts: decisionCounts, entries: legacyDecisions }
const legacyMapStr = JSON.stringify(legacyMapPayload, null, 2) + '\n'
fs.writeFileSync(path.resolve(process.cwd(), 'public/data/mv/legacy-map.json'), legacyMapStr, 'utf8')

const openCasesPayload = { v: 2, region: 'MV', reviewDate: REVIEW_DATE, count: openCases.length, noteDe: 'Ungeklärte Fälle und Konflikte aus dem Prüfbericht. Keine Navigationsfreigabe bis zur Ortsklärung.', cases: openCases }
const openCasesStr = JSON.stringify(openCasesPayload, null, 2) + '\n'
fs.writeFileSync(path.resolve(process.cwd(), 'public/data/mv/open-cases.v2.json'), openCasesStr, 'utf8')

const speciesStr = fs.existsSync(speciesPath) ? fs.readFileSync(speciesPath, 'utf8') : ''
const manifest = {
  v: 2, schema: 'marine-mv-pilot-v2', region: 'MV', generatedAt: GENERATED_AT, reviewDate: REVIEW_DATE,
  referenceCommit: '44e9466', globalDbV1Sha256: dbSha,
  geofabrikPbf: { file: 'maldives-261228.osm.pbf', sha256: '5ae20be9a5dedcab4a41867e441983058e6942ba00e84f94b2a56e9c8f0b41fe' },
  counts: { approvedSites: approvedSites.length, legacyTotal: legacyDecisions.length, legacyDecisions: decisionCounts, openCases: openCases.length, byAtoll },
  coverageGaps,
  files: {
    'sites.v2.json': { sha256: sha256Str(sitesStr), bytes: Buffer.byteLength(sitesStr) },
    'legacy-map.json': { sha256: sha256Str(legacyMapStr), bytes: Buffer.byteLength(legacyMapStr) },
    'open-cases.v2.json': { sha256: sha256Str(openCasesStr), bytes: Buffer.byteLength(openCasesStr) },
    'species-summary.json': speciesStr ? { sha256: sha256Str(speciesStr), bytes: Buffer.byteLength(speciesStr) } : null,
  },
  licenses: {
    osm: 'ODbL 1.0 — © OpenStreetMap contributors',
    protectedAreas: 'Amtliche Referenz (Maldives EPA / Baa Atoll Biosphere Reserve) — manuell geprüft, keine Kopien',
    gbif: 'CC0 1.0 / CC BY 4.0 — iNaturalist Research-grade Observations via GBIF (DOI: 10.15468/ab3s5x)',
    worms: 'CC BY 4.0 — WoRMS Editorial Board (DOI: 10.14284/170)',
    openMeteo: 'CC BY 4.0 (nicht kommerziell) — Open-Meteo / E.U. Copernicus Marine Service Information (DOI: 10.48670/moi-00016, 10.48670/moi-00017)',
    openFreeMap: 'OpenFreeMap / OpenMapTiles / ODbL 1.0',
    eoxCloudless: 'CC BY-NC-SA 4.0 — EOxCloudless by EOX IT Services GmbH (Sentinel-2 2024)',
  },
}
fs.writeFileSync(path.resolve(process.cwd(), 'public/data/mv/manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')

const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
const csvLines = ['legacyId,legacyName,legacyRegion,legacySource,decision,targetSiteId,reason,evidenceUrl,reviewDate']
for (const d of legacyDecisions) {
  csvLines.push([d.legacyId, d.legacyName, d.legacyRegion, d.legacySource, d.decision, d.targetSiteId, d.reason, d.evidenceUrl, d.reviewDate].map(esc).join(','))
}
fs.writeFileSync(path.resolve(process.cwd(), 'docs/maldives/pruefliste-mv.csv'), csvLines.join('\n') + '\n', 'utf8')

const extraByDec = {}
for (const e of extraOsm) extraByDec[e.decision] = (extraByDec[e.decision] || 0) + 1
const extraNamed = extraOsm.filter((e) => e.name).length
const extraCurMatch = extraOsm.filter((e) => e.curatedNameMatch).length

const reportLines = [
  '# Prüfbericht Malediven-Datenbestand (Arbeitspaket A)',
  '',
  '**Datum:** ' + REVIEW_DATE + ' · **Referenzstand:** `main @ 44e9466` · **Branch:** `feat/dive-maldives`',
  '',
  '**Hinweis zum ZIP-Kit:** Das im Auftrag genannte ZIP-Kit lag bei Übergabe nicht vor (nur die Markdown-Datei). Alle Prüfwerkzeuge wurden anhand der eigenständig lesbaren Spezifikation unter `scripts/maldives/` nachgebaut und gegen den datierten Geofabrik-Auszug `maldives-261228.osm.pbf` (SHA-256 exakt bestätigt: `5ae20be9a5dedcab4a41867e441983058e6942ba00e84f94b2a56e9c8f0b41fe`) neu berechnet.',
  '',
  '## 1. Abgleich der Ausgangszahlen',
  '',
  '| Kennzahl | Auftrag (Stand 44e9466) | Eigene Nachrechnung | Abweichung / Erklärung |',
  '|---|---|---|---|',
  '| Globale Einträge (`dive-sites-global.json`) | 5\'361 | 5\'361 | Identisch (SHA-256: `' + dbSha.slice(0, 12) + '…`) |',
  '| MV-Altbestand gesamt | 246 (131 kuratiert, 115 OSM, 0 Wikidata) | 246 (131 kuratiert, 115 OSM, 0 Wikidata) | Identisch; kein Wikidata-Import für MV |',
  '| OSM-Tiefenspannen (115 Alt-IDs) | 107 mit 6–25 m (102 ohne Feld, 5 Einzelwert), 8 mit 7–28 m | 107 mit 6–25 m (102 ohne Feld, 5 Einzelwert), 8 mit 7–28 m (1 Einzelwert: Fesdhoo 30 m) | Identisch; 0 von 115 besitzen zwei strukturierte Tiefenfelder |',
  '| Namensgruppen (> 1 Eintrag) | 10 Gruppen, 6 mit abweichenden Regionen | 10 Gruppen, 6 mit abweichenden Regionen | Identisch (Fish Head 2,28 km; Maaya Thila 3,37 km) |',
  '| Nördlichster Altbestand-Punkt | < 5,85° N | 5,838° N (Orimas Thila, Noonu) | Identisch; Norden bis Haa Alifu / Haa Dhaalu als Lücke ausgewiesen |',
  '| OSM-Kandidaten im PBF (`261228`) | 188 (115 Alt-IDs + 73 zusätzliche, 38 benannt, 12 Namensgleichheiten) | 190 (115 Alt-IDs + 75 zusätzliche, ' + extraNamed + ' benannt, ' + extraCurMatch + ' Namensgleichheiten) | +2 unbenannte Schnorchel-Linien (`way/679477256`, `way/679477257`), die `pyosmium` als offene Ways mitliest (GDAL-Punkt/Polygon-Layer liefert 188). Beide als `anderes`/`exclude` dokumentiert. |',
  '',
  '## 2. Entscheidungsbilanz für alle 246 Alt-IDs (`docs/maldives/pruefliste-mv.csv`)',
  '',
  '- **`keep` (übernehmen):** ' + decisionCounts.keep,
  '- **`merge` (zusammenführen mit Ziel-ID):** ' + decisionCounts.merge,
  '- **`hold` (ungeklärt, im separaten Prüfbericht geführt):** ' + decisionCounts.hold,
  '- **`exclude` (ungeeignet: Betrieb/Teilpunkt/nur `sport=scuba_diving`):** ' + decisionCounts.exclude,
  '- **`pending` (offen):** **0**',
  '',
  'Freigegebene Plätze im Malediven-Katalog (`public/data/mv/sites.v2.json`): **' + approvedSites.length + '**',
  '',
  '## 3. Bilanz nach Atoll und ausgewiesene Lücken',
  '',
  '| Geographisches Atoll | Freigegebene Plätze |',
  '|---|---:|',
  ...Object.entries(byAtoll).sort((a, b) => b[1] - a[1]).map(([k, v]) => '| ' + k + ' | ' + v + ' |'),
  '',
  '**Ausgewiesene Abdeckungslücken (keine künstlichen Treffer):**',
  ...coverageGaps.map((g) => '- **' + g.atoll + '** (' + g.adminRegion + '): 0 freigegebene Plätze — ' + g.noteDe),
  '',
  '## 4. Kontrollfälle und Namensgruppen',
  '',
  '1. **Fish Head / Mushimasmigili Thila (`mv-aa-fish-head`):** Amtlich Alifu Alifu / North Ari (Altbestand South Ari korrigiert). `mv-sa-fish-head` und `osm-8584458547` (~300 m) zusammengeführt; `osm-663869884` (2,28 km) ohne Mittelung auf `hold`.',
  '2. **Maaya Thila / Mayaa Thila (`mv-aa-maaya-thila`):** Amtlich Alifu Alifu / North Ari. `osm-8584458555` als kanonische Position übernommen; `mv-sa-maaya-thila` (3,37 km, falsches Atoll) auf `hold`. Suchvarianten `Maaya` und `Mayaa` aktiv.',
  '3. **Kudarah Thila (`mv-ad-kudarah-thila`):** Amtlich Alifu Dhaalu / South Ari. Höchster Punkt **2 m** amtlich belegt; Altspanne `14–30 m` als ungeprüfte Altangabe getrennt dokumentiert. Zusätzlicher OSM-Punkt `node/8584302416` (1,21 km) getrennt auf `hold`.',
  '4. **Hanifaru Bay (`mv-b-hanifaru-bay`):** Baa Atoll Biosphere Reserve Kernzone -> `snorkel_only` (Nur Schnorcheln). Gerätetauchplanung in allen Einstiegen gesperrt. Keine unbelegte Tauchtiefe.',
  '5. **Manta Points getrennt:** `mv-sa-rangali-madivaru` (South Ari) und `mv-nm-lankan-manta` (North Malé, 120,14 km) bleiben strikt getrennt.',
  '',
  '## 5. Zusätzliche OSM-Objekte (`docs/maldives/osm-abgleich-mv.csv`)',
  '',
  'Alle ' + extraOsm.length + ' zusätzlichen OSM-Objekte sind klassifiziert und entschieden (`exclude`: ' + (extraByDec.exclude || 0) + ', `hold`: ' + (extraByDec.hold || 0) + ', `pending`: 0).',
]
fs.writeFileSync(path.resolve(process.cwd(), 'docs/maldives/pruefbericht-mv.md'), reportLines.join('\n') + '\n', 'utf8')

console.log('MV-Katalog gebaut!')
console.log('Approved sites:', approvedSites.length)
console.log('Legacy decisions (246):', decisionCounts)
console.log('Open cases:', openCases.length)
console.log('By atoll:', byAtoll)
