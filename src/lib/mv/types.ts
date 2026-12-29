// Datenvertrag für den Malediven-Tauchpiloten (Arbeitspakete A–E)

export type MvPositionType = 'reef' | 'entry' | 'exit' | 'mooring' | 'approximate'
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
  accuracyM: number
  evidence: MvFieldEvidence
}

export interface MvDepths {
  reefTopM: MvFieldEvidence | null
  bottomDepthM: MvFieldEvidence | null
  observedMaxDepthM: MvFieldEvidence | null
  legacyUnverifiedRange: string | null
}

export interface MvProtectedStatus {
  isProtected: boolean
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

export interface MvSite {
  siteId: string
  legacyIds: string[]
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
  accessNoteDe: string
  accessNoteEn: string
  protectedStatus: MvProtectedStatus
  difficulty: MvDifficulty
  conflicts: MvConflict[]
  briefingDe: string
  briefingEn: string
}

export interface MvCoverageGap {
  atoll: string
  adminRegion: string
  approvedSites: number
  noteDe: string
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
  regionalByAtoll: Record<string, { count: number; observationDays: number; lastMonth: string | null }>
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
