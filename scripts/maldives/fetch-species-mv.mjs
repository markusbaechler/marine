#!/usr/bin/env node
// Abruf mariner Tierbeobachtungen für die Malediven (MV) über GBIF (iNaturalist Research-grade)
// und Taxonomie-Abgleich über WoRMS (Quellen 04 & 06).
// Nur CC0 / CC BY, keine Medien, keine Rohkoordinaten sensibler Arten.
import fs from 'node:fs'
import path from 'node:path'

const DATASET_KEY = '50c9509d-22c7-4a22-a47d-8c48425ef4a7'
const DATASET_DOI = 'https://doi.org/10.15468/ab3s5x'
const WORMS_DOI = 'https://doi.org/10.14284/170'
const FETCHED_AT = new Date().toISOString()

// Pilot-Zielarten (gemäss Arbeitspaket D: Riffmanta, Walhai, Grauer Riffhai, Hammerhaie, Schildkröten, Rifffische)
const TARGET_TAXA = [
  { queryName: 'Mobula alfredi', commonDe: 'Riffmanta', commonEn: 'Reef Manta Ray', group: 'manta', sensitive: true },
  { queryName: 'Mobula birostris', commonDe: 'Ozeanischer Manta', commonEn: 'Oceanic Manta Ray', group: 'manta', sensitive: true },
  { queryName: 'Rhincodon typus', commonDe: 'Walhai', commonEn: 'Whale Shark', group: 'shark', sensitive: true },
  { queryName: 'Carcharhinus amblyrhynchos', commonDe: 'Grauer Riffhai', commonEn: 'Grey Reef Shark', group: 'shark', sensitive: true },
  { queryName: 'Triaenodon obesus', commonDe: 'Weissspitzen-Riffhai', commonEn: 'Whitetip Reef Shark', group: 'shark', sensitive: false },
  { queryName: 'Carcharhinus melanopterus', commonDe: 'Schwarzspitzen-Riffhai', commonEn: 'Blacktip Reef Shark', group: 'shark', sensitive: false },
  { queryName: 'Sphyrna lewini', commonDe: 'Bogenstirn-Hammerhai', commonEn: 'Scalloped Hammerhead', group: 'shark', sensitive: true },
  { queryName: 'Chelonia mydas', commonDe: 'Grüne Meeresschildkröte', commonEn: 'Green Sea Turtle', group: 'turtle', sensitive: true },
  { queryName: 'Eretmochelys imbricata', commonDe: 'Echte Karettschildkröte', commonEn: 'Hawksbill Sea Turtle', group: 'turtle', sensitive: true },
  { queryName: 'Aetobatus ocellatus', commonDe: 'Gefleckter Adlerrochen', commonEn: 'Spotted Eagle Ray', group: 'ray', sensitive: false },
  { queryName: 'Cheilinus undulatus', commonDe: 'Napoleon-Lippfisch', commonEn: 'Humphead Wrasse', group: 'reef_fish', sensitive: true },
  { queryName: 'Zanclus cornutus', commonDe: 'Halfterfisch', commonEn: 'Moorish Idol', group: 'reef_fish', sensitive: false },
  { queryName: 'Amphiprion nigripes', commonDe: 'Malediven-Anemonenfisch', commonEn: 'Maldive Anemonefish', group: 'reef_fish', sensitive: false },
  { queryName: 'Naso lituratus', commonDe: 'Masken-Nasendoktorfisch', commonEn: 'Orangespine Unicornfish', group: 'reef_fish', sensitive: false },
  { queryName: 'Acanthurus leucosternon', commonDe: 'Weisskehl-Doktorfisch', commonEn: 'Powderblue Surgeonfish', group: 'reef_fish', sensitive: false },
  { queryName: 'Balistoides conspicillum', commonDe: 'Leoparden-Drückerfisch', commonEn: 'Clown Triggerfish', group: 'reef_fish', sensitive: false },
]

function isAllowedLicense(lic) {
  if (!lic) return false
  const l = String(lic).toLowerCase()
  if (l.includes('publicdomain/zero') || l.includes('cc0')) return true
  if ((l.includes('licenses/by/') || l.includes('cc_by_4_0') || l.includes('cc-by')) && !l.includes('by-nc') && !l.includes('by-nd') && !l.includes('by-sa')) return true
  return false
}

function classifyAtoll(lat, lon) {
  if (lat >= 6.45) return 'Haa Alifu / Haa Dhaalu'
  if (lat >= 5.65) return 'Noonu / Shaviyani / Raa'
  if (lat >= 4.95 && lon < 73.30) return 'Baa Atoll'
  if (lat >= 5.15 && lon >= 73.30) return 'Lhaviyani Atoll'
  if (lat >= 4.10 && lon >= 73.30) return 'North Malé Atoll'
  if (lat >= 3.80 && lat < 4.10 && lon >= 73.30) return 'South Malé Atoll'
  if (lat >= 3.90 && lat < 4.50 && lon < 73.15) return 'North Ari / Rasdhoo Atoll'
  if (lat >= 3.35 && lat < 3.90 && lon < 73.15) return 'South Ari Atoll'
  if (lat >= 3.25 && lat < 3.80 && lon >= 73.25) return 'Vaavu Atoll'
  if (lat >= 2.65 && lat < 3.35 && lon >= 73.25) return 'Meemu Atoll'
  if (lat >= 2.65 && lat < 3.35 && lon < 73.15) return 'Faafu / Dhaalu Atoll'
  if (lat >= 1.70 && lat < 2.65) return 'Laamu / Thaa Atoll'
  if (lat >= 0.05 && lat < 1.15) return 'Gaafu Alifu / Gaafu Dhaalu'
  if (lat >= -0.40 && lat < -0.15) return 'Fuvahmulah'
  if (lat < -0.40) return 'Addu Atoll'
  return 'Malediven (Region)'
}

async function fetchWorms(name) {
  const url = `https://www.marinespecies.org/rest/AphiaRecordsByName/${encodeURIComponent(name)}?like=false&marine_only=true`
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) return null
    const data = await res.json()
    if (!Array.isArray(data) || data.length === 0) return null
    const accepted = data.filter((r) => r.status === 'accepted' && r.isMarine === 1)
    const picked = accepted.length === 1 ? accepted[0] : data.length === 1 && data[0].isMarine === 1 ? data[0] : null
    if (!picked) return null
    return {
      aphiaId: picked.valid_AphiaID || picked.AphiaID,
      validName: picked.valid_name || picked.scientificname,
      status: picked.status,
      isMarine: picked.isMarine === 1,
      citation: picked.citation || `WoRMS Editorial Board (2026). ${picked.valid_name || name}. DOI: 10.14284/170`,
      url: picked.url || `https://www.marinespecies.org/aphia.php?p=taxdetails&id=${picked.valid_AphiaID || picked.AphiaID}`,
      checkedAt: FETCHED_AT.slice(0, 10),
    }
  } catch {
    return null
  }
}

async function fetchGbifForSpecies(scientificName) {
  const all = []
  let offset = 0
  const limit = 300
  while (offset < 1200) {
    const url = `https://api.gbif.org/v1/occurrence/search?country=MV&datasetKey=${DATASET_KEY}&scientificName=${encodeURIComponent(scientificName)}&hasCoordinate=true&hasGeospatialIssue=false&occurrenceStatus=PRESENT&limit=${limit}&offset=${offset}`
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
    if (!res.ok) break
    const page = await res.json()
    if (Array.isArray(page.results)) all.push(...page.results)
    if (page.endOfRecords || !page.results || page.results.length < limit) break
    offset += limit
  }
  return all
}

const seenOccurrenceIds = new Set()
const speciesOut = []
let totalRaw = 0
let totalAccepted = 0
let totalExcludedLicense = 0
let totalExcludedWithheld = 0
let totalDeduplicated = 0

for (const taxon of TARGET_TAXA) {
  const worms = await fetchWorms(taxon.queryName)
  const searchName = worms?.validName || taxon.queryName
  const records = await fetchGbifForSpecies(searchName)
  totalRaw += records.length

  const cleanLocalPoints = [] // only for non-sensitive species with known uncertainty
  const regionalByAtoll = {}
  const obsDays = new Set()
  const obsYears = new Set()
  const monthCounts = Array(12).fill(0)
  const monthDays = Array.from({ length: 12 }, () => new Set())
  let countClean = 0
  let earliestDate = null
  let latestDate = null
  const licenses = new Set()

  for (const r of records) {
    const occKey = r.occurrenceID || `gbif:${r.key}`
    if (seenOccurrenceIds.has(occKey)) {
      totalDeduplicated++
      continue
    }
    if (!isAllowedLicense(r.license)) {
      totalExcludedLicense++
      continue
    }
    if (r.occurrenceStatus && String(r.occurrenceStatus).toUpperCase() === 'ABSENT') continue
    const lat = Number(r.decimalLatitude)
    const lon = Number(r.decimalLongitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue

    const withheld = Boolean(r.informationWithheld)
    const generalized = Boolean(r.dataGeneralizations)
    const uncertaintyM = r.coordinateUncertaintyInMeters !== undefined && r.coordinateUncertaintyInMeters !== null
      ? Number(r.coordinateUncertaintyInMeters)
      : null

    seenOccurrenceIds.add(occKey)
    countClean++
    totalAccepted++
    licenses.add(r.license)

    const dayStr = r.eventDate ? String(r.eventDate).slice(0, 10) : null
    if (dayStr && /^\d{4}-\d{2}-\d{2}$/.test(dayStr)) {
      obsDays.add(dayStr)
      obsYears.add(dayStr.slice(0, 4))
      const mIdx = Number(dayStr.slice(5, 7)) - 1
      if (mIdx >= 0 && mIdx < 12) {
        monthCounts[mIdx]++
        monthDays[mIdx].add(dayStr)
      }
      if (!earliestDate || dayStr < earliestDate) earliestDate = dayStr
      if (!latestDate || dayStr > latestDate) latestDate = dayStr
    }

    const atoll = classifyAtoll(lat, lon)
    if (!regionalByAtoll[atoll]) regionalByAtoll[atoll] = { count: 0, days: new Set(), lastMonth: null }
    regionalByAtoll[atoll].count++
    if (dayStr) {
      regionalByAtoll[atoll].days.add(dayStr)
      const ym = dayStr.slice(0, 7)
      if (!regionalByAtoll[atoll].lastMonth || ym > regionalByAtoll[atoll].lastMonth) {
        regionalByAtoll[atoll].lastMonth = ym
      }
    }

    if (withheld || generalized) {
      totalExcludedWithheld++
      continue
    }

    // Für sensible Arten keine Rohkoordinaten ausliefern; nur grobe Gebietsaggregate
    if (!taxon.sensitive && uncertaintyM !== null && Number.isFinite(uncertaintyM) && uncertaintyM <= 20000) {
      cleanLocalPoints.push([Number(lat.toFixed(4)), Number(lon.toFixed(4)), Math.round(uncertaintyM), dayStr ? dayStr.slice(0, 7) : ''])
    }
  }

  const regionalSummary = {}
  for (const [atoll, val] of Object.entries(regionalByAtoll)) {
    regionalSummary[atoll] = {
      count: val.count,
      observationDays: val.days.size,
      lastMonth: val.lastMonth,
    }
  }

  const seasonEligible = obsDays.size >= 10 && obsYears.size >= 2

  speciesOut.push({
    scientificName: searchName,
    commonDe: taxon.commonDe,
    commonEn: taxon.commonEn,
    group: taxon.group,
    sensitive: taxon.sensitive,
    worms,
    observationCount: countClean,
    observationDays: obsDays.size,
    yearsObserved: obsYears.size,
    earliestDate,
    latestMonth: latestDate ? latestDate.slice(0, 7) : null,
    seasonEligible,
    monthlyObservationDays: seasonEligible ? monthDays.map((s) => s.size) : null,
    licenses: [...licenses],
    regionalByAtoll: regionalSummary,
    // Nur für nicht-sensible Arten mit belegter Ortsunsicherheit: [lat, lon, uncertaintyM, YYYY-MM]
    localPoints: taxon.sensitive ? [] : cleanLocalPoints,
  })
}

const out = {
  v: 2,
  region: 'MV',
  generatedAt: FETCHED_AT,
  source: {
    gbifDatasetKey: DATASET_KEY,
    gbifDatasetDoi: DATASET_DOI,
    wormsDoi: WORMS_DOI,
    allowedLicenses: ['CC0 1.0', 'CC BY 4.0'],
    attribution: 'iNaturalist Research-grade Observations via GBIF.org (DOI: 10.15468/ab3s5x); Taxonomie: WoRMS (DOI: 10.14284/170)',
    rules: {
      seasonThreshold: 'Mindestens 10 verschiedene Beobachtungstage in mindestens 2 Jahren (Darstellungsregel)',
      localRadiusRule: 'Distanz + bekannte Ortsunsicherheit (coordinateUncertaintyInMeters) <= Suchradius (1 / 5 / 20 km)',
      sensitiveSpeciesRule: 'Für sensible Arten keine punktgenauen Rohkoordinaten; nur zulässige regionale Atoll-Aggregate',
    },
  },
  stats: {
    taxaChecked: TARGET_TAXA.length,
    rawRecords: totalRaw,
    acceptedRecords: totalAccepted,
    deduplicated: totalDeduplicated,
    excludedLicense: totalExcludedLicense,
    generalizedOrWithheld: totalExcludedWithheld,
  },
  species: speciesOut,
}

const outPath = path.resolve(process.cwd(), 'public/data/mv/species-summary.json')
fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n', 'utf8')
console.log('Geschrieben:', outPath)
console.log('Statistik:', JSON.stringify(out.stats, null, 2))
for (const s of speciesOut) {
  console.log(`  ${s.scientificName} (${s.commonDe}): n=${s.observationCount}, days=${s.observationDays}, years=${s.yearsObserved}, season=${s.seasonEligible}, localPts=${s.localPoints.length}, aphia=${s.worms?.aphiaId}`)
}
