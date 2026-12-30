// Datenvertrag für den Malediven-Tauchpiloten (Arbeitspakete A–E)

export type MvPositionType = 'reef' | 'entry' | 'exit' | 'mooring' | 'approximate' | 'mpa_reference'
export type MvVerificationStatus = 'confirmed' | 'single_source' | 'editorial' | 'unverified' | 'conflict'
export type MvAccessStatus = 'scuba_allowed' | 'permit_required' | 'snorkel_only' | 'closed' | 'unknown'
export type MvLegacyDecision = 'keep' | 'merge' | 'hold' | 'exclude'
export type MvSiteType = 'reef' | 'thila' | 'wall' | 'channel' | 'wreck' | 'cave' | 'manta' | 'muck'
export type MvDifficulty = 'beginner' | 'intermediate' | 'advanced' | 'unknown'

export interface MvFieldEvidence {
  value: string | number
  unit: string
  source: string
  sourceIdOrUrl: string
  license: string
  fetchedAt: string
  observedOrValidAt: string
  verificationStatus: MvVerificationStatus
}

export interface MvPosition {
  type: MvPositionType
  lat: number
  lon: number
  accuracyM: number | null
  evidence: MvFieldEvidence
}

export interface MvDepths {
  reefTopM: MvFieldEvidence | null
  bottomDepthM: MvFieldEvidence | null
  observedMaxDepthM: MvFieldEvidence | null
  legacyUnverifiedRange: string | null
}

export interface MvProtectedStatus {
  isProtected: boolean | null
  designation: string | null
  authorityUrl: string | null
  gazetteUrl?: string | null
  regulationUrl?: string | null
  guideProcessUrl?: string | null
  checkedAt: string
}

export interface MvConflict {
  field: string
  summaryDe: string
  summaryEn: string
  records: { source: string; value: string; url: string }[]
}

/** Rolle eines Lagepunkts: Schutzgebiets-Referenzpunkt, Riff-/Objektlage, Altbestandspunkt oder Taucheinstieg. */
export type MvLocationRole = 'mpa_reference' | 'reef' | 'legacy_point' | 'dive_entry'

export interface MvSpatialRelation {
  inside: boolean
  boundaryDistanceM: number
}

export interface MvLocationRef {
  role: MvLocationRole
  lat: number
  lon: number
  labelDe: string
  labelEn: string
  source: string
  sourceUrl: string
  verificationStatus: MvVerificationStatus
  mpa: MvSpatialRelation | null
  coreArea: MvSpatialRelation | null
}

export interface MvMpaReference {
  slug: string
  title: string
  areaHa: string
  referenceLat: number
  referenceLon: number
  sourceUrl: string
  checkedAt: string
  proposedCoreArea: { name: string; status: string; sourceUrl: string } | null
}

export interface MvDiveEntry {
  status: 'unverified'
  noteDe: string
  noteEn: string
}


/** Profilfelder nach dem Aufbau von InDive. Alle optional; null = keine erlaubte Quelle hat einen Wert. */
export type MvCurrent = 'low' | 'medium' | 'high'
export type MvLevel = 'beginner' | 'intermediate' | 'advanced'
export type MvEntry = 'boat' | 'shore'

export interface MvSiteProfile {
  depthMinM: number | null
  depthMaxM: number | null
  depthSource: string | null
  current: MvCurrent | null
  currentSource: string | null
  level: MvLevel | null
  levelSource: string | null
  diveTypes: string[] | null
  highlightsDe: string[] | null
  highlightsEn: string[] | null
  bestMonths: number[] | null
  entry: MvEntry | null
  entrySource: string | null
  /** Bereich innerhalb des Atolls (z. B. Ostseite). */
  areaDe: string | null
  areaEn: string | null
  /** Bewertung: keine erlaubte Quelle, bleibt null. */
  rating: number | null
  profileSource: string | null
}

export interface MvSite {
  siteId: string
  legacyIds: string[]
  /** Weitere Quell-IDs (Dubletten, zurückgestellte Alt-IDs), die zu dieser sichtbaren Karte gehören. */
  aliasIds?: string[]
  /** «listed»: sichtbare Karte aus Altbestand/OSM ohne amtliche Aufnahme. */
  catalogEntry?: 'listed'
  quality?: 'approximate' | 'unverified' | 'indive'
  /** InDive-Bezug (einmaliger Import 30.12.2026, CC BY-NC-SA 4.0): neuer Platz oder ergänzter bestehender Platz. */
  indive?: {
    source: string
    role: 'new' | 'matched'
    records: { id: string; indiveId: string | null; name: string; url: string; lat: number; lon: number; distanceM?: number; nameSimilarity?: number; rule?: string }[]
    addedAliases?: string[]
    addedAliasIds?: string[]
    filledFields?: string[]
  }
  name: string
  aliases: string[]
  country: string
  atoll: string
  adminRegion: string
  nearestIsland: string
  siteType: MvSiteType
  positions: MvPosition[]
  depths: MvDepths
  accessStatus: MvAccessStatus
  legacyMarker?: { lat: number; lon: number; source: string }
  locationRefs?: MvLocationRef[]
  mpaReference?: MvMpaReference | null
  diveEntry?: MvDiveEntry
  identitySource: string
  accessEvidence: {
    source: string | null
    checkedAt: string
    validFrom: string | null
    validUntil: string | null
    internalReviewDate?: string | null
    conditionsMet: boolean
  }
  accessBreakdown?: {
    areaActivityDe: string
    areaActivityEn: string
    visitorConditionDe: string
    visitorConditionEn: string
    conditionFulfilled: 'met' | 'unmet' | 'unclear'
  }
  accessNoteDe: string
  accessNoteEn: string
  protectedStatus: MvProtectedStatus
  difficulty: MvDifficulty
  conflicts: MvConflict[]
  briefingDe: string
  briefingEn: string
  /** Profilfelder (Tiefe, Strömung, Level, Zugang …); fehlt bei älteren Ständen. */
  profile?: MvSiteProfile
}

export interface MvCoverageGap {
  atoll: string
  adminRegion: string
  approvedSites: number
  noteDe: string
  noteEn: string
}

export interface MvSitesPayload {
  v: number
  region: 'MV'
  generatedAt: string
  reviewDate: string
  count: number
  coverageGaps: MvCoverageGap[]
  attributions: string[]
  sites: MvSite[]
}

export interface MvLegacyMapEntry {
  legacyId: string
  legacyName: string
  legacyRegion: string
  legacySource: string
  decision: MvLegacyDecision
  targetSiteId: string
  reason: string
  evidenceUrl: string
  reviewDate: string
}

export interface MvLegacyMapPayload {
  v: number
  region: 'MV'
  sourceGlobalDbSha256: string
  reviewDate: string
  totalLegacyIds: number
  counts: Record<MvLegacyDecision, number>
  entries: MvLegacyMapEntry[]
}

export interface MvOpenCase {
  caseId: string
  sourceKind: 'legacy' | 'legacy_osm' | 'osm_extra'
  legacyId: string | null
  name: string
  region: string
  lat: number | string
  lon: number | string
  decision: 'hold'
  relatedSiteId: string | null
  missingEvidenceDe: string
  missingEvidenceEn: string
  evidenceUrl: string
  reviewDate: string
}

export interface MvOpenCasesPayload {
  v: number
  region: 'MV'
  reviewDate: string
  count: number
  noteDe: string
  cases: MvOpenCase[]
}

export interface MvWormsTaxon {
  aphiaId: number
  validName: string
  status: string
  isMarine: boolean
  citation: string
  url: string
  checkedAt: string
}

export interface MvSpeciesEntry {
  scientificName: string
  commonDe: string
  commonEn: string
  group: 'manta' | 'shark' | 'turtle' | 'ray' | 'reef_fish'
  sensitive: boolean
  worms: MvWormsTaxon | null
  observationCount: number
  observationDays: number
  yearsObserved: number
  earliestDate: string | null
  latestMonth: string | null
  seasonEligible: boolean
  monthlyObservationDays: number[] | null
  licenses: string[]
  regionalByAtoll: Record<
    string,
    {
      count: number
      observationDays: number
      yearsObserved: number
      monthlyObservationDays: number[] | null
      lastMonth: string | null
    }
  >
  localPoints: [number, number, number, string][]
}

export interface MvSpeciesPayload {
  v: number
  region: 'MV'
  generatedAt: string
  source: {
    gbifDatasetKey: string
    gbifDatasetDoi: string
    wormsDoi: string
    allowedLicenses: string[]
    attribution: string
    rules: {
      seasonThreshold: string
      localRadiusRule: string
      sensitiveSpeciesRule: string
    }
  }
  stats: {
    taxaChecked: number
    rawRecords: number
    acceptedRecords: number
    deduplicated: number
    excludedLicense: number
    generalizedOrWithheld: number
  }
  species: MvSpeciesEntry[]
}

export interface MvManifest {
  v: number
  schema: string
  region: 'MV'
  generatedAt: string
  reviewDate: string
  referenceCommit: string
  files: Record<string, { bytes: number; sha256: string }>
  globalDbV1Sha256: string
  counts: {
    approvedSites: number
    legacyTotal: number
    legacyDecisions: Record<MvLegacyDecision, number>
    openCases: number
    byAtoll: Record<string, number>
  }
  coverageGaps: MvCoverageGap[]
  licenses: Record<string, string>
}

export interface MvLocalDive {
  id: string
  checksum: string
  source: 'fit' | 'manual'
  fileName?: string
  siteId: string | null
  siteConfirmed: boolean
  startedAtUtc: string
  durationSec: number | null
  maxDepthM: number | null
  avgDepthM: number | null
  minTempC: number | null
  startLat: number | null
  startLon: number | null
  profileSamples: { tSec: number; depthM: number; tempC?: number | null }[]
  visibilityM: number | null
  currentNote: string
  speciesSeen: string[]
  notes: string
  createdAtUtc: string
}

export interface MvLocalObservation {
  id: string
  siteId: string
      origin: 'self' | 'dive_centre'
      observedAtUtc: string
      depthM: number | null
      conditionsNote: string
      visibilityM: number | null
      currentNote: string
      speciesNote: string
      createdAtUtc: string
}
