import { getOpenMeteoBudgetUsage, openMeteoFetch } from './mv/conditions'
// Unterwasserströmungen, Gezeiten, Atoll-Analyse & Küsten-/Riff-Maskierung (Open-Meteo Marine + OSM Overpass, kostenlos)
import type { Lang } from './i18n'
import type { AtollSide, DiveSite } from './diveSites'

export type CurrentStrength = 'weak' | 'moderate' | 'strong' | 'very_strong'
export type TideState = 'rising' | 'falling' | 'slack'
export type FlowTrend = 'holds' | 'increasing' | 'decreasing'
export type VisibilityBand = 'gt20' | '10to20' | 'lt10'

export interface CurrentPoint {
  lat: number
  lon: number
  velocityKmh: number
  velocityKn: number
  velocityMs: number
  /** Richtung in Grad, IN DIE die Strömung fliesst (ozeanographische Konvention: 0=N, 90=O, 180=S, 270=W) */
  directionDeg: number
  strength: CurrentStrength
  time: string
}

export interface HourlyCurrentPoint {
  time: string
  velocityKn: number
  velocityMs: number
  directionDeg: number
  seaLevelM: number | null
  waveHeightM: number | null
  sstC: number | null
  strength: CurrentStrength
}

export interface TideExtremum {
  type: 'H' | 'L'
  time: string
  hourLabel: string
  heightM: number
  hourIndex: number
}

export interface TideSummary {
  state: TideState
  nextHigh: TideExtremum | null
  nextLow: TideExtremum | null
  extremaByDay: Record<string, TideExtremum[]>
}

export interface SiteCurrentForecast {
  lat: number
  lon: number
  fetchedAt: number
  current: CurrentPoint
  waveHeightM: number | null
  sstC: number | null
  hourly: HourlyCurrentPoint[]
  days: string[]
  tide: TideSummary
  flowTrend: FlowTrend
  source: string
}

export interface CurrentGridCell {
  lat: number
  lon: number
  velocityKn: number
  directionDeg: number
  valid: boolean
}

export interface ViewportCurrentGrid {
  cols: number
  rows: number
  south: number
  west: number
  north: number
  east: number
  cells: CurrentGridCell[]
  fetchedAt: number
  maxKn: number
  medianKn: number
  /** 48 stuendliche Zeitstempel (ISO, lokale Zeitzone) */
  hours?: string[]
  /** Pro Stunde (0..47) rohe Gitterzellen (valid=false fuer Land bleibt strikt erhalten) */
  hourlyCells?: CurrentGridCell[][]
  /** Stuendlicher Wasserstand (MSL m) am Kartenmittelpunkt */
  centerSeaLevelM?: (number | null)[]
  /** Stuendliche Wellenhoehe (m) am Kartenmittelpunkt */
  centerWaveM?: (number | null)[]
}

export interface SkipperCurrentReport {
  siteId: string
  strength: CurrentStrength
  directionDeg: number
  visibility?: VisibilityBand
  reportedAt: number
}

export interface CoastAndReefData {
  /** Geschlossene Insel-/Land-Polygone als [lon, lat][] zum Ausmaskieren der Strömung */
  landPolygons: [number, number][][]
  /** Riff- & Küstenlinien als [lon, lat][] für dezente goldene Riff-Konturen */
  reefOutlines: [number, number][][]
  fetchedAt: number
}

export interface AtollFlowInfo {
  kind: 'incoming' | 'outgoing' | 'cross' | 'flood' | 'ebb'
  label: string
  detail: string
  tone: 'good' | 'warn' | 'info'
}

export interface DynamicDivePlan {
  level: 'good' | 'warn' | 'bad'
  badge: string
  comingFromDeg: number
  comingFromCard: string
  goingToCard: string
  entryAdvice: string
  recommendedGear: string[]
}

const CACHE_TTL_MS = 30 * 60 * 1000
const COAST_TTL_MS = 24 * 60 * 60 * 1000
const SITE_CACHE_PREFIX = 'marine:current-site-v2:'
const GRID_CACHE_PREFIX = 'marine:current-grid-v2:'
const COAST_CACHE_PREFIX = 'marine:coast-reef-v1:'
const REPORTS_KEY = 'marine:dive-current-reports-v1'

const memSiteCache = new Map<string, SiteCurrentForecast>()
const memGridCache = new Map<string, ViewportCurrentGrid>()
const memCoastCache = new Map<string, CoastAndReefData>()

/** Sofort verfügbare Fallback-Inselpolygone (South Ari Atoll) damit Inseln schon vor Overpass-Antwort sauber maskiert sind */
export const FALLBACK_LAND_POLYGONS: [number, number][][] = [
  // Dhigurah (OSM exakt)
  [[72.91414, 3.5136], [72.91266, 3.5117], [72.91241, 3.51144], [72.91203, 3.51114], [72.91063, 3.50973], [72.91074, 3.50947], [72.91211, 3.51081], [72.9125, 3.5111], [72.91275, 3.51136], [72.9143, 3.51341], [72.91483, 3.51431], [72.91538, 3.51495], [72.91597, 3.51556], [72.91678, 3.51667], [72.91829, 3.51826], [72.92003, 3.52045], [72.92179, 3.52272], [72.92264, 3.52398], [72.92459, 3.52659], [72.92649, 3.52945], [72.92834, 3.53206], [72.92995, 3.53489], [72.93031, 3.53545], [72.93158, 3.5378], [72.93199, 3.53831], [72.93204, 3.53846], [72.93255, 3.53843], [72.93271, 3.53944], [72.93233, 3.54022], [72.93232, 3.54083], [72.93228, 3.54083], [72.93228, 3.54022], [72.93264, 3.53943], [72.9325, 3.5385], [72.93172, 3.53854], [72.93153, 3.53989], [72.93182, 3.54018], [72.93184, 3.54056], [72.93193, 3.54066], [72.93194, 3.54084], [72.9319, 3.54084], [72.9319, 3.54071], [72.93129, 3.54088], [72.93068, 3.54061], [72.92961, 3.53897], [72.92902, 3.5382], [72.92821, 3.53705], [72.92765, 3.53589], [72.92714, 3.53451], [72.927, 3.53425], [72.92603, 3.53235], [72.92566, 3.53158], [72.92565, 3.53156], [72.92516, 3.53054], [72.92429, 3.52895], [72.92428, 3.52894], [72.92362, 3.52773], [72.9227, 3.52595], [72.92188, 3.52475], [72.92108, 3.52342], [72.92019, 3.52196], [72.91973, 3.52153], [72.9185, 3.51942], [72.91783, 3.51854], [72.917, 3.51764], [72.91625, 3.51685], [72.91585, 3.51621], [72.91547, 3.51562], [72.91495, 3.51471], [72.91414, 3.5136]],
  // way-19882130 (OSM exakt)
  [[72.91058, 3.50929], [72.91049, 3.50949], [72.90937, 3.5086], [72.90933, 3.50857], [72.90951, 3.50844], [72.91058, 3.50929]],
  // way-1037310512 (OSM exakt)
  [[72.91618, 3.51545], [72.91615, 3.51539], [72.91614, 3.51535], [72.91614, 3.51528], [72.91616, 3.51522], [72.91617, 3.51519], [72.91617, 3.51516], [72.91621, 3.51515], [72.91623, 3.51514], [72.91626, 3.51513], [72.91629, 3.51516], [72.91627, 3.5152], [72.91633, 3.51529], [72.9163, 3.51537], [72.91627, 3.51543], [72.91623, 3.51545], [72.91618, 3.51545]],
  // way-1037310513 (OSM exakt)
  [[72.91655, 3.51529], [72.91653, 3.51526], [72.91654, 3.51523], [72.91658, 3.51519], [72.91658, 3.51516], [72.91662, 3.51515], [72.91664, 3.51513], [72.91668, 3.51513], [72.9167, 3.51528], [72.91674, 3.51535], [72.91669, 3.51537], [72.91662, 3.51535], [72.91661, 3.51533], [72.91658, 3.51531], [72.91655, 3.51529]],
  // South Ari Islet (OSM exakt)
  [[72.95643, 3.6044], [72.95681, 3.60532], [72.95693, 3.60564], [72.95791, 3.60641], [72.95833, 3.60629], [72.95874, 3.60807], [72.95885, 3.60859], [72.95873, 3.60862], [72.95823, 3.60639], [72.95737, 3.60662], [72.95791, 3.60877], [72.95805, 3.60875], [72.95791, 3.60893], [72.95752, 3.60911], [72.95715, 3.60979], [72.95695, 3.61027], [72.95674, 3.61078], [72.95609, 3.61108], [72.95501, 3.61061], [72.95427, 3.61004], [72.95373, 3.60971], [72.95358, 3.60957], [72.95348, 3.60919], [72.95366, 3.60848], [72.95377, 3.60813], [72.9539, 3.60754], [72.95412, 3.60688], [72.95438, 3.6061], [72.95437, 3.60535], [72.95452, 3.60509], [72.95493, 3.60372], [72.95512, 3.60349], [72.95529, 3.60315], [72.95553, 3.60286], [72.95558, 3.60272], [72.95578, 3.60268], [72.95598, 3.60294], [72.95616, 3.60357], [72.95643, 3.6044]],
  // Kudarah (OSM exakt)
  [[72.91178, 3.57297], [72.91192, 3.57315], [72.91196, 3.57337], [72.91197, 3.57359], [72.91188, 3.5738], [72.91154, 3.57422], [72.91084, 3.57464], [72.91047, 3.57481], [72.91013, 3.57488], [72.90967, 3.57491], [72.90955, 3.57483], [72.90938, 3.57473], [72.9093, 3.57437], [72.90945, 3.57405], [72.90992, 3.57366], [72.91099, 3.57315], [72.91136, 3.57297], [72.91143, 3.57297], [72.91167, 3.57297], [72.91178, 3.57297]],
  // Villinglivaru (OSM exakt)
  [[72.955, 3.61887], [72.95537, 3.61886], [72.95563, 3.61882], [72.9559, 3.61859], [72.95676, 3.61851], [72.95696, 3.61889], [72.95694, 3.6191], [72.95612, 3.61929], [72.95615, 3.61949], [72.95606, 3.61951], [72.95594, 3.61933], [72.95467, 3.61945], [72.95397, 3.61937], [72.95356, 3.61933], [72.9535, 3.61919], [72.95354, 3.619], [72.95375, 3.61899], [72.95393, 3.61899], [72.95446, 3.61905], [72.95464, 3.61901], [72.955, 3.61887]],
  // way-19882052 (OSM exakt)
  [[72.91664, 3.6104], [72.91668, 3.61075], [72.91661, 3.61093], [72.91661, 3.61117], [72.91647, 3.61136], [72.91649, 3.61122], [72.91646, 3.61112], [72.91639, 3.61098], [72.91642, 3.61069], [72.91655, 3.6104], [72.91664, 3.6104]],
  // way-19882156 (OSM exakt)
  [[72.96437, 3.63337], [72.96434, 3.63361], [72.96426, 3.63388], [72.96404, 3.63406], [72.96396, 3.63398], [72.96388, 3.6338], [72.96395, 3.63382], [72.96399, 3.6339], [72.96405, 3.63396], [72.96413, 3.63387], [72.96412, 3.63377], [72.96406, 3.63371], [72.96419, 3.63361], [72.96426, 3.63353], [72.96428, 3.63339], [72.96422, 3.63333], [72.96425, 3.63326], [72.96431, 3.63325], [72.96437, 3.63337]],
  // Vilamendhoo Island Resort & Spa (OSM exakt)
  [[72.95939, 3.63296], [72.95965, 3.63298], [72.95988, 3.633], [72.96053, 3.63301], [72.96081, 3.63306], [72.96131, 3.6332], [72.96155, 3.63336], [72.96163, 3.6334], [72.96173, 3.63343], [72.9618, 3.63343], [72.96186, 3.63346], [72.96189, 3.63348], [72.9619, 3.63348], [72.96191, 3.63349], [72.96193, 3.63351], [72.96197, 3.63356], [72.96197, 3.63359], [72.96197, 3.63362], [72.96195, 3.63365], [72.96186, 3.6337], [72.96172, 3.63376], [72.96139, 3.63387], [72.96103, 3.63403], [72.96078, 3.63414], [72.9604, 3.63425], [72.9601, 3.63434], [72.95965, 3.63445], [72.95925, 3.63462], [72.95906, 3.63469], [72.95861, 3.63474], [72.95821, 3.63471], [72.95772, 3.63461], [72.95706, 3.6345], [72.95668, 3.6345], [72.95644, 3.63462], [72.95618, 3.63463], [72.95607, 3.63462], [72.95586, 3.63461], [72.95571, 3.63458], [72.95567, 3.63455], [72.95563, 3.63448], [72.95561, 3.63441], [72.95565, 3.63429], [72.95565, 3.63422], [72.95565, 3.63417], [72.95561, 3.63403], [72.9556, 3.63386], [72.95565, 3.63371], [72.95578, 3.63355], [72.9559, 3.63336], [72.95606, 3.63316], [72.95628, 3.63307], [72.9566, 3.63297], [72.95683, 3.63291], [72.95709, 3.63289], [72.95753, 3.63289], [72.95807, 3.63293], [72.95821, 3.63293], [72.95823, 3.63292], [72.95825, 3.63293], [72.95841, 3.63293], [72.9587, 3.63287], [72.95898, 3.63289], [72.95905, 3.63294], [72.95913, 3.63295], [72.95915, 3.63295], [72.95917, 3.63295], [72.95923, 3.63295], [72.95939, 3.63296]],
  // way-1107680802 (OSM exakt)
  [[72.93992, 3.61193], [72.9402, 3.6118], [72.94038, 3.61175], [72.94057, 3.61178], [72.94076, 3.61195], [72.94079, 3.61206], [72.94075, 3.61216], [72.94057, 3.61217], [72.94042, 3.61207], [72.94034, 3.61198], [72.94017, 3.61192], [72.94003, 3.612], [72.93992, 3.61193]],
]

/** km/h -> Knoten (1 kn = 1.852 km/h) */
export function kmhToKn(kmh: number): number {
  if (!Number.isFinite(kmh) || kmh < 0) return 0
  return kmh / 1.852
}

/** km/h -> m/s (1 m/s = 3.6 km/h) */
export function kmhToMs(kmh: number): number {
  if (!Number.isFinite(kmh) || kmh < 0) return 0
  return kmh / 3.6
}

export function knToMs(kn: number): number {
  if (!Number.isFinite(kn) || kn < 0) return 0
  return (kn * 1.852) / 3.6
}

export function classifyCurrentStrength(kn: number): CurrentStrength {
  if (!Number.isFinite(kn) || kn < 0.3) return 'weak'
  if (kn < 0.8) return 'moderate'
  if (kn < 1.5) return 'strong'
  return 'very_strong'
}

export function strengthMeta(
  strength: CurrentStrength,
  lang: Lang = 'de'
): {
  label: string
  color: string
  ringColor: string
  pillBg: string
  pillText: string
} {
  switch (strength) {
    case 'weak':
      return {
        label: lang === 'de' ? 'Schwach' : 'Weak',
        color: '#22d3ee',
        ringColor: '#38bdf8',
        pillBg: 'rgba(14, 116, 144, 0.90)',
        pillText: '#ecfeff',
      }
    case 'moderate':
      return {
        label: lang === 'de' ? 'Mässig' : 'Moderate',
        color: '#2dd4bf',
        ringColor: '#2dd4bf',
        pillBg: 'rgba(13, 148, 136, 0.92)',
        pillText: '#f0fdfa',
      }
    case 'strong':
      return {
        label: lang === 'de' ? 'Stark' : 'Strong',
        color: '#f59e0b',
        ringColor: '#fbbf24',
        pillBg: 'rgba(180, 83, 9, 0.92)',
        pillText: '#fffbeb',
      }
    case 'very_strong':
      return {
        label: lang === 'de' ? 'Sehr stark' : 'Very strong',
        color: '#fb7185',
        ringColor: '#f43f5e',
        pillBg: 'rgba(190, 18, 60, 0.92)',
        pillText: '#fff1f2',
      }
  }
}

const CARDINALS_DE = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
const CARDINALS_EN = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

export function cardinalDirection(deg: number, lang: Lang = 'de'): string {
  const norm = ((deg % 360) + 360) % 360
  const idx = Math.round(norm / 22.5) % 16
  return (lang === 'de' ? CARDINALS_DE : CARDINALS_EN)[idx]
}

export function oceanDirToUV(velocityKn: number, directionDeg: number): { u: number; v: number } {
  const rad = (((directionDeg % 360) + 360) % 360) * (Math.PI / 180)
  return {
    u: velocityKn * Math.sin(rad),
    v: velocityKn * Math.cos(rad),
  }
}

export function uvToDirDeg(u: number, v: number): number {
  const deg = (Math.atan2(u, v) * 180) / Math.PI
  return ((deg % 360) + 360) % 360
}

/**
 * Bestimmt für Atoll-Tauchplätze, ob die Strömung ins Atoll einströmt (klares Ozeanwasser & Grossfisch)
 * oder aus dem Atoll ausströmt (evtl. geringere Sicht), bzw. Flut-/Ebbstrom im offenen Meer.
 */
export function classifyAtollFlow(
  directionDeg: number,
  atollSide: AtollSide | undefined,
  tideState: TideState,
  lang: Lang = 'de'
): AtollFlowInfo {
  const norm = ((directionDeg % 360) + 360) % 360
  const isWestward = norm >= 200 && norm <= 340
  const isEastward = norm >= 20 && norm <= 160

  if (atollSide === 'east') {
    if (isWestward) {
      return {
        kind: 'incoming',
        label: lang === 'de' ? 'Einströmend' : 'Incoming',
        detail: lang === 'de' ? 'Klares Ozeanwasser & Grossfisch-Aktivität' : 'Clear ocean water & active pelagics',
        tone: 'good',
      }
    }
    if (isEastward) {
      return {
        kind: 'outgoing',
        label: lang === 'de' ? 'Ausströmend' : 'Outgoing',
        detail: lang === 'de' ? 'Lagunenwasser – evtl. geringere Sicht' : 'Lagoon water – potentially lower visibility',
        tone: 'warn',
      }
    }
    return {
      kind: 'cross',
      label: lang === 'de' ? 'Querströmung' : 'Cross-current',
      detail: lang === 'de' ? 'Parallel zur Atollkante' : 'Running along the atoll rim',
      tone: 'info',
    }
  }

  if (atollSide === 'west') {
    if (isEastward) {
      return {
        kind: 'incoming',
        label: lang === 'de' ? 'Einströmend' : 'Incoming',
        detail: lang === 'de' ? 'Klares Ozeanwasser ins Atoll' : 'Clear ocean water into the atoll',
        tone: 'good',
      }
    }
    if (isWestward) {
      return {
        kind: 'outgoing',
        label: lang === 'de' ? 'Ausströmend' : 'Outgoing',
        detail: lang === 'de' ? 'Lagunenwasser – evtl. geringere Sicht' : 'Lagoon water – potentially lower visibility',
        tone: 'warn',
      }
    }
    return {
      kind: 'cross',
      label: lang === 'de' ? 'Querströmung' : 'Cross-current',
      detail: lang === 'de' ? 'Parallel zur Atollkante' : 'Running along the atoll rim',
      tone: 'info',
    }
  }

  if (atollSide === 'channel') {
    const incoming = tideState === 'rising'
    return {
      kind: incoming ? 'incoming' : 'outgoing',
      label: incoming ? (lang === 'de' ? 'Einströmend (Kanal)' : 'Incoming (channel)') : (lang === 'de' ? 'Ausströmend (Kanal)' : 'Outgoing (channel)'),
      detail: incoming
        ? lang === 'de' ? 'Flut drückt frisches Wasser in den Kanal' : 'Rising tide pushes fresh water into channel'
        : lang === 'de' ? 'Ebbe zieht aus dem Kanal – Achtung Abdrift' : 'Falling tide draws out of channel – watch drift',
      tone: incoming ? 'good' : 'warn',
    }
  }

  const isFlood = tideState === 'rising'
  return {
    kind: isFlood ? 'flood' : 'ebb',
    label: isFlood ? (lang === 'de' ? 'Flutstrom' : 'Flood current') : (lang === 'de' ? 'Ebbstrom' : 'Ebb current'),
    detail: lang === 'de' ? 'Offene Küstenströmung' : 'Open coastal flow',
    tone: 'info',
  }
}

/** Berechnet dynamischen Tauchplan & Einstiegsempfehlung aus Live-Strömung & Tauchplatz-Typ */
export function buildDivePlan(
  site: DiveSite,
  directionDeg: number,
  velocityKn: number,
  lang: Lang = 'de'
): DynamicDivePlan {
  const strength = classifyCurrentStrength(velocityKn)
  const goingToDeg = ((directionDeg % 360) + 360) % 360
  const comingFromDeg = (goingToDeg + 180) % 360
  const comingFromCard = cardinalDirection(comingFromDeg, lang)
  const goingToCard = cardinalDirection(goingToDeg, lang)
  const fromPad = String(Math.round(comingFromDeg)).padStart(3, '0')

  let level: 'good' | 'warn' | 'bad' = 'good'
  let badge = lang === 'de' ? 'Ideal tauchbar' : 'Great dive conditions'
  if (strength === 'very_strong' || (strength === 'strong' && site.currentExposure === 'high')) {
    level = strength === 'very_strong' ? 'bad' : 'warn'
    badge =
      strength === 'very_strong'
        ? lang === 'de' ? 'Sehr stark – nur für Erfahrene' : 'Very strong – experienced only'
        : lang === 'de' ? 'Anspruchsvoll – SMB & Haken' : 'Challenging – SMB & hook'
  } else if (strength === 'strong') {
    level = 'warn'
    badge = lang === 'de' ? 'Sportlicher Drift – SMB & Haken' : 'Brisk drift – SMB & hook'
  }

  const entryAdvice =
    lang === 'de'
      ? 'Strömung kommt aus ' +
        comingFromCard +
        ' (' +
        fromPad +
        '°) → Einstieg an der ' +
        comingFromCard +
        '-Kante (Luv), am Riff entlang Richtung ' +
        goingToCard +
        ' driften und im Stromschatten der ' +
        goingToCard +
        '-Seite austauchen.'
      : 'Current comes from ' +
        comingFromCard +
        ' (' +
        fromPad +
        '°) → Drop in on the ' +
        comingFromCard +
        ' (up-current) edge, drift along the reef toward ' +
        goingToCard +
        ' and ascend in the ' +
        goingToCard +
        ' lee.'

  const recommendedGear: string[] = [lang === 'de' ? 'SMB (Boje)' : 'DSM / SMB']
  if (velocityKn >= 0.8 || site.currentExposure === 'high' || site.siteType === 'channel') {
    recommendedGear.push(lang === 'de' ? 'Strömungshaken' : 'Reef hook')
  }
  if (site.siteType === 'cave' || site.siteType === 'wreck') {
    recommendedGear.push(lang === 'de' ? 'Tauchlampe' : 'Dive torch')
  }

  return {
    level,
    badge,
    comingFromDeg,
    comingFromCard,
    goingToCard,
    entryAdvice,
    recommendedGear,
  }
}

/** 4-stufige Modell-Konfidenz (ehrlicher Hinweis zu ~8 km SMOC-Auflösung an Riffen/Kanälen) */
export function currentConfidence(site: DiveSite, lang: Lang = 'de'): { segments: number; label: string; note: string } {
  const isLocalReef = site.siteType === 'thila' || site.siteType === 'channel'
  if (isLocalReef) {
    return {
      segments: 2,
      label: lang === 'de' ? 'Mittel' : 'Medium',
      note: lang === 'de' ? 'Globales ~8-km-Modell (SMOC) – Riffe & Kanäle können lokal ablenken.' : 'Global ~8 km model (SMOC) – reefs & channels can deflect flow locally.',
    }
  }
  return {
    segments: 3,
    label: lang === 'de' ? 'Gut' : 'Good',
    note: lang === 'de' ? 'Offene Lage – gutes Signal aus Meteo-France SMOC.' : 'Open exposure – reliable Meteo-France SMOC signal.',
  }
}

export function analyzeTides(hourly: HourlyCurrentPoint[], nowIdx = 0): TideSummary {
  const extremaByDay: Record<string, TideExtremum[]> = {}
  const allExtrema: TideExtremum[] = []

  const vals = hourly.map((p) => p.seaLevelM)
  for (let i = 1; i < vals.length - 1; i++) {
    const prev = vals[i - 1]
    const cur = vals[i]
    const next = vals[i + 1]
    if (prev == null || cur == null || next == null) continue

    const isHigh = cur >= prev && cur > next
    const isLow = cur <= prev && cur < next
    if (!isHigh && !isLow) continue

    const last = allExtrema[allExtrema.length - 1]
    if (last && last.type === (isHigh ? 'H' : 'L') && i - last.hourIndex < 4) {
      if ((isHigh && cur > last.heightM) || (isLow && cur < last.heightM)) {
        const day = hourly[i].time.slice(0, 10)
        const updated: TideExtremum = {
          type: isHigh ? 'H' : 'L',
          time: hourly[i].time,
          hourLabel: hourly[i].time.slice(11, 16),
          heightM: cur,
          hourIndex: i,
        }
        allExtrema[allExtrema.length - 1] = updated
        const arr = extremaByDay[day]
        if (arr && arr.length > 0) arr[arr.length - 1] = updated
      }
      continue
    }

    const day = hourly[i].time.slice(0, 10)
    const ex: TideExtremum = {
      type: isHigh ? 'H' : 'L',
      time: hourly[i].time,
      hourLabel: hourly[i].time.slice(11, 16),
      heightM: cur,
      hourIndex: i,
    }
    allExtrema.push(ex)
    if (!extremaByDay[day]) extremaByDay[day] = []
    extremaByDay[day].push(ex)
  }

  const safeIdx = Math.max(0, Math.min(nowIdx, Math.max(0, vals.length - 1)))
  const curVal = vals[safeIdx]
  const nextVal = vals[Math.min(vals.length - 1, safeIdx + 1)]
  const prevVal = vals[Math.max(0, safeIdx - 1)]

  let state: TideState = 'slack'
  if (curVal != null && nextVal != null && Math.abs(nextVal - curVal) >= 0.015) {
    state = nextVal > curVal ? 'rising' : 'falling'
  } else if (curVal != null && prevVal != null && Math.abs(curVal - prevVal) >= 0.015) {
    state = curVal > prevVal ? 'rising' : 'falling'
  }

  const nextHigh = allExtrema.find((e) => e.type === 'H' && e.hourIndex >= safeIdx) ?? null
  const nextLow = allExtrema.find((e) => e.type === 'L' && e.hourIndex >= safeIdx) ?? null

  return { state, nextHigh, nextLow, extremaByDay }
}

export function analyzeFlowTrend(hourly: HourlyCurrentPoint[], nowIdx = 0): FlowTrend {
  if (hourly.length < 4) return 'holds'
  const start = Math.max(0, Math.min(nowIdx, hourly.length - 1))
  const near = hourly.slice(start, Math.min(hourly.length, start + 3))
  const later = hourly.slice(Math.min(hourly.length - 1, start + 3), Math.min(hourly.length, start + 9))
  if (!near.length || !later.length) return 'holds'

  const avgNear = near.reduce((s, p) => s + p.velocityKn, 0) / near.length
  const avgLater = later.reduce((s, p) => s + p.velocityKn, 0) / later.length
  const diff = avgLater - avgNear

  if (diff >= 0.2) return 'increasing'
  if (diff <= -0.2) return 'decreasing'
  return 'holds'
}

function roundGridCoord(v: number): string {
  return (Math.round(v * 20) / 20).toFixed(2)
}

function readLocalCache<T extends { fetchedAt: number }>(key: string, ttlMs: number, allowStale = false): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as T
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null
    if (!allowStale && Date.now() - parsed.fetchedAt > ttlMs) return null
    return parsed
  } catch {
    return null
  }
}

function writeLocalCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

function findCurrentHourIndex(times: string[], currentIso?: string): number {
  if (!times.length) return 0
  if (currentIso) {
    const prefix = currentIso.slice(0, 13)
    const idx = times.findIndex((t) => t.startsWith(prefix))
    if (idx >= 0) return idx
  }
  const nowPrefix = new Date().toISOString().slice(0, 13)
  const idx = times.findIndex((t) => t.startsWith(nowPrefix))
  return idx >= 0 ? idx : 0
}

export async function fetchSiteCurrentForecast(
  lat: number,
  lon: number,
  opts?: { force?: boolean }
): Promise<SiteCurrentForecast> {
  const key = SITE_CACHE_PREFIX + roundGridCoord(lat) + ',' + roundGridCoord(lon)

  if (!opts?.force) {
    const mem = memSiteCache.get(key)
    if (mem && Date.now() - mem.fetchedAt <= CACHE_TTL_MS) return mem
    const disk = readLocalCache<SiteCurrentForecast>(key, CACHE_TTL_MS, false)
    if (disk && disk.current && Array.isArray(disk.hourly) && Array.isArray(disk.days) && disk.tide && disk.tide.extremaByDay) {
      memSiteCache.set(key, disk)
      return disk
    }
  }

  const url =
    'https://marine-api.open-meteo.com/v1/marine?latitude=' + lat.toFixed(4) + '&longitude=' + lon.toFixed(4) +
    '&current=ocean_current_velocity,ocean_current_direction,wave_height,sea_surface_temperature' +
    '&hourly=ocean_current_velocity,ocean_current_direction,sea_level_height_msl,wave_height,sea_surface_temperature' +
    '&forecast_days=5&timezone=auto'

  try {
    const res = await openMeteoFetch(url)
    if (!res.ok) throw new Error('Open-Meteo Marine ' + res.status)
    const d = await res.json()

    const h = d.hourly ?? {}
    const times: string[] = Array.isArray(h.time) ? h.time : []
    const velArr: (number | null)[] = h.ocean_current_velocity ?? []
    const dirArr: (number | null)[] = h.ocean_current_direction ?? []
    const mslArr: (number | null)[] = h.sea_level_height_msl ?? []
    const waveArr: (number | null)[] = h.wave_height ?? []
    const sstArr: (number | null)[] = h.sea_surface_temperature ?? []

    const hourly: HourlyCurrentPoint[] = times.map((time, i) => {
      const kmh = Number(velArr[i] ?? 0)
      const kn = kmhToKn(kmh)
      return {
        time,
        velocityKn: kn,
        velocityMs: kmhToMs(kmh),
        directionDeg: Number(dirArr[i] ?? 0),
        seaLevelM: mslArr[i] != null ? Number(mslArr[i]) : null,
        waveHeightM: waveArr[i] != null ? Number(waveArr[i]) : null,
        sstC: sstArr[i] != null ? Number(sstArr[i]) : null,
        strength: classifyCurrentStrength(kn),
      }
    })

    const days = Array.from(new Set(times.map((t) => t.slice(0, 10)))).slice(0, 5)
    const curKmh = Number(d.current?.ocean_current_velocity ?? velArr[0] ?? 0)
    const curKn = kmhToKn(curKmh)
    const curDir = Number(d.current?.ocean_current_direction ?? dirArr[0] ?? 0)
    const curTime = String(d.current?.time ?? times[0] ?? new Date().toISOString())
    const nowIdx = findCurrentHourIndex(times, curTime)

    const forecast: SiteCurrentForecast = {
      lat,
      lon,
      fetchedAt: Date.now(),
      current: {
        lat,
        lon,
        velocityKmh: curKmh,
        velocityKn: curKn,
        velocityMs: kmhToMs(curKmh),
        directionDeg: curDir,
        strength: classifyCurrentStrength(curKn),
        time: curTime,
      },
      waveHeightM: d.current?.wave_height != null ? Number(d.current.wave_height) : hourly[nowIdx]?.waveHeightM ?? null,
      sstC: d.current?.sea_surface_temperature != null ? Number(d.current.sea_surface_temperature) : hourly[nowIdx]?.sstC ?? null,
      hourly,
      days,
      tide: analyzeTides(hourly, nowIdx),
      flowTrend: analyzeFlowTrend(hourly, nowIdx),
      source: 'Open-Meteo · Meteo-France SMOC',
    }

    memSiteCache.set(key, forecast)
    writeLocalCache(key, forecast)
    return forecast
  } catch (err) {
    const stale = memSiteCache.get(key) ?? readLocalCache<SiteCurrentForecast>(key, CACHE_TTL_MS, true)
    if (stale) return stale
    throw err
  }
}

/** Glättet gueltige Wasserzellen im (u, v)-Raum. Landzellen (valid=false / null) bleiben STRIKT Land und werden NIE aufgefuellt! */
export function smoothCurrentCells(cells: CurrentGridCell[], cols: number, rows: number): CurrentGridCell[] {
  if (cells.length !== cols * rows || cells.length === 0) return cells
  let cur = cells.map((c) => {
    if (!c.valid) return { ...c, u: 0, v: 0, velocityKn: 0 }
    const uv = oceanDirToUV(c.velocityKn, c.directionDeg)
    return { ...c, u: uv.u, v: uv.v }
  })

  const validOnly = cur.filter((c) => c.valid)
  if (validOnly.length === 0) return cells

  let sumU = 0
  let sumV = 0
  let sumW = 0
  for (const c of validOnly) {
    const w = 0.25 + c.velocityKn
    sumU += c.u * w
    sumV += c.v * w
    sumW += w
  }
  const meanU = sumW > 0 ? sumU / sumW : 0
  const meanV = sumW > 0 ? sumV / sumW : 0

  // Bei kleinen 3x3-Regionalrastern leichtes regionales Mittel gegen Atoll-Rauschen; bei 5x5-Ozeanrastern lokal bleiben
  const regionalBlend = cols <= 3 ? 0.30 : 0.08

  for (let pass = 0; pass < 2; pass++) {
    cur = cur.map((c, idx) => {
      if (!c.valid) return c
      const r = Math.floor(idx / cols)
      const col = idx % cols
      let accU = 0
      let accV = 0
      let accW = 0
      for (let dr = -1; dr <= 1; dr++) {
        const nr = r + dr
        if (nr < 0 || nr >= rows) continue
        for (let dc = -1; dc <= 1; dc++) {
          const nc = col + dc
          if (nc < 0 || nc >= cols) continue
          const nb = cur[nr * cols + nc]
          if (!nb.valid) continue
          const spatialW = dr === 0 && dc === 0 ? 1.8 : Math.abs(dr) + Math.abs(dc) === 1 ? 1.1 : 0.65
          const speedW = 0.35 + nb.velocityKn
          const w = spatialW * speedW
          accU += nb.u * w
          accV += nb.v * w
          accW += w
        }
      }
      const localU = accW > 0 ? accU / accW : c.u
      const localV = accW > 0 ? accV / accW : c.v
      const u = localU * (1 - regionalBlend) + meanU * regionalBlend
      const v = localV * (1 - regionalBlend) + meanV * regionalBlend
      return {
        ...c,
        u,
        v,
        velocityKn: Math.hypot(u, v),
        directionDeg: Math.hypot(u, v) > 0.001 ? uvToDirDeg(u, v) : c.directionDeg,
      }
    })
  }

  return cur.map(({ u: _u, v: _v, ...rest }) => rest)
}
const smoothedHourMemo = new WeakMap<ViewportCurrentGrid, Map<number, CurrentGridCell[]>>()

/** Liefert die geglaetteten Gitterzellen fuer Stunde hourIndex (0..47), memoisiert und strikt ohne Land-Auffuellung */
export function getSmoothedCellsForHour(grid: ViewportCurrentGrid, hourIndex = 0): CurrentGridCell[] {
  if (!grid.hourlyCells || grid.hourlyCells.length === 0) return grid.cells
  const idx = Math.max(0, Math.min(grid.hourlyCells.length - 1, Math.floor(hourIndex)))
  let byHour = smoothedHourMemo.get(grid)
  if (!byHour) {
    byHour = new Map<number, CurrentGridCell[]>()
    smoothedHourMemo.set(grid, byHour)
  }
  const cached = byHour.get(idx)
  if (cached) return cached
  const smoothed = smoothCurrentCells(grid.hourlyCells[idx], grid.cols, grid.rows)
  byHour.set(idx, smoothed)
  return smoothed
}

export interface GridHourSummary {
  maxKn: number
  medianKn: number
  centerSpeedKn: number
  centerSpeedMs: number
  centerDirDeg: number
  timeIso: string | null
  seaLevelM: number | null
  waveM: number | null
}

export function getGridSummaryForHour(grid: ViewportCurrentGrid, hourIndex = 0): GridHourSummary {
  const cells = getSmoothedCellsForHour(grid, hourIndex)
  const valid = cells.filter((c) => c.valid)
  const speeds = valid.map((c) => c.velocityKn).sort((a, b) => a - b)
  const maxKn = speeds.length ? speeds[speeds.length - 1] : grid.maxKn
  const medianKn = speeds.length ? speeds[Math.floor(speeds.length / 2)] : grid.medianKn
  const centerIdx = Math.floor(grid.rows / 2) * grid.cols + Math.floor(grid.cols / 2)
  const cCell = cells[centerIdx]?.valid ? cells[centerIdx] : valid[Math.floor(valid.length / 2)]
  const centerSpeedKn = cCell ? cCell.velocityKn : medianKn
  const centerDirDeg = cCell ? cCell.directionDeg : 0
  const idx = grid.hours?.length ? Math.max(0, Math.min(grid.hours.length - 1, Math.floor(hourIndex))) : 0
  return {
    maxKn,
    medianKn,
    centerSpeedKn,
    centerSpeedMs: centerSpeedKn * 0.514444,
    centerDirDeg,
    timeIso: grid.hours?.[idx] ?? null,
    seaLevelM: grid.centerSeaLevelM?.[idx] ?? null,
    waveM: grid.centerWaveM?.[idx] ?? null,
  }
}

export async function fetchViewportCurrentGrid(
  bounds: {
    south: number
    west: number
    north: number
    east: number
  },
  opts?: { zoom?: number }
): Promise<ViewportCurrentGrid> {
  const dLat = Math.max(0.06, bounds.north - bounds.south)
  const dLon = Math.max(0.06, bounds.east - bounds.west)
  const isWide = (opts?.zoom != null && opts.zoom < 7) || dLat > 6 || dLon > 6
  const south = bounds.south
  const west = bounds.west
  const north = south + dLat
  const east = west + dLon
  const extent = [south, west, north, east].map(roundGridCoord).join(',')
  const keyFor = (size: number) => GRID_CACHE_PREFIX + size + 'x' + size + ':' + extent

  // Existing 6x6 entries can still serve offline users. They cost no API units.
  const sizes = isWide ? [5, 6, 3] : [3]
  const cachedGrid = (allowStale: boolean) => {
    for (const size of sizes) {
      const key = keyFor(size)
      const mem = memGridCache.get(key)
      if (mem && (allowStale || Date.now() - mem.fetchedAt <= CACHE_TTL_MS)) return mem
      const disk = readLocalCache<ViewportCurrentGrid>(key, CACHE_TTL_MS, allowStale)
      if (disk && disk.cols === size && disk.rows === size && Array.isArray(disk.cells) &&
          disk.cells.length === size * size && Array.isArray(disk.hours) && Array.isArray(disk.hourlyCells)) {
        memGridCache.set(key, disk)
        return disk
      }
    }
    return null
  }
  const fresh = cachedGrid(false)
  if (fresh) return fresh

  // Four fields over 48 h cost one unit per location. Use an odd side length
  // for a real centre cell. openMeteoFetch alone debits the budget and enforces backoff.
  const { limits, minute, hour, day, month } = getOpenMeteoBudgetUsage()
  const remaining = Math.min(
    limits.perMinute - minute, limits.perHour - hour, limits.perDay - day, limits.perMonth - month
  )
  const cols = isWide && remaining >= 25 ? 5 : 3
  const rows = cols
  const cacheKey = keyFor(cols)

  const pts: { lat: number; lon: number }[] = []
  for (let r = 0; r < rows; r++) {
    const lat = south + (r / (rows - 1)) * dLat
    for (let c = 0; c < cols; c++) {
      const lon = west + (c / (cols - 1)) * dLon
      pts.push({ lat, lon })
    }
  }

  const latStr = pts.map((p) => p.lat.toFixed(3)).join(',')
  const lonStr = pts.map((p) => p.lon.toFixed(3)).join(',')
  const url =
    'https://marine-api.open-meteo.com/v1/marine?latitude=' + latStr + '&longitude=' + lonStr +
    '&hourly=ocean_current_velocity,ocean_current_direction,sea_level_height_msl,wave_height&forecast_hours=48&timezone=auto'

  try {
    const res = await openMeteoFetch(url)
    if (!res.ok) throw new Error('Open-Meteo Marine Grid ' + res.status)
    const raw = await res.json()
    const arr = Array.isArray(raw) ? raw : [raw]

    const firstWithTime = arr.find((item: { hourly?: { time?: string[] } }) => Array.isArray(item?.hourly?.time) && item.hourly.time.length > 0)
    const hours: string[] = Array.isArray(firstWithTime?.hourly?.time) ? firstWithTime.hourly.time.slice(0, 48) : []
    const hourCount = Math.max(1, hours.length)

    // Pro Stunde (0..47) rohe Zellen aufbauen: null-Werte bleiben STRIKT valid:false (Land)!
    const hourlyCells: CurrentGridCell[][] = []
    for (let h = 0; h < hourCount; h++) {
      const cellsAtH: CurrentGridCell[] = pts.map((p, i) => {
        const hh = arr[i]?.hourly
        const vel = hh?.ocean_current_velocity?.[h]
        const dir = hh?.ocean_current_direction?.[h]
        if (vel == null || dir == null || !Number.isFinite(Number(vel)) || !Number.isFinite(Number(dir))) {
          return { lat: p.lat, lon: p.lon, velocityKn: 0, directionDeg: 0, valid: false }
        }
        return {
          lat: p.lat,
          lon: p.lon,
          velocityKn: kmhToKn(Number(vel)),
          directionDeg: Number(dir),
          valid: true,
        }
      })
      hourlyCells.push(cellsAtH)
    }

    const centerIdx = Math.floor(rows / 2) * cols + Math.floor(cols / 2)
    const centerHourly = arr[centerIdx]?.hourly ?? firstWithTime?.hourly ?? {}
    const centerSeaLevelM: (number | null)[] = Array.from({ length: hourCount }, (_, h) => {
      const v = centerHourly.sea_level_height_msl?.[h]
      return v != null && Number.isFinite(Number(v)) ? Number(v) : null
    })
    const centerWaveM: (number | null)[] = Array.from({ length: hourCount }, (_, h) => {
      const v = centerHourly.wave_height?.[h]
      return v != null && Number.isFinite(Number(v)) ? Number(v) : null
    })

    // Landzellen (valid=false / null) STRIKT als Land behalten – niemals ueber Land auffuellen!
    const smoothedCells = smoothCurrentCells(hourlyCells[0], cols, rows)
    const validSmoothed = smoothedCells.filter((c) => c.valid)
    const speeds = validSmoothed.map((c) => c.velocityKn).sort((a, b) => a - b)
    const maxKn = speeds.length ? speeds[speeds.length - 1] : 0
    const medianKn = speeds.length ? speeds[Math.floor(speeds.length / 2)] : 0

    const grid: ViewportCurrentGrid = {
      cols,
      rows,
      south,
      west,
      north,
      east,
      cells: smoothedCells,
      fetchedAt: Date.now(),
      maxKn,
      medianKn,
      hours,
      hourlyCells,
      centerSeaLevelM,
      centerWaveM,
    }

    memGridCache.set(cacheKey, grid)
    writeLocalCache(cacheKey, grid)
    return grid
  } catch (err) {
    const stale = cachedGrid(true)
    if (stale) return stale
    throw err
  }
}

/** Laedt OSM-Insel-/Kuestenpolygone (Land-Maske) und Riff-Umrisse (goldene Kontur) fuer den Viewport */
export async function fetchViewportCoastAndReefs(bounds: {
  south: number
  west: number
  north: number
  east: number
}): Promise<CoastAndReefData> {
  if (bounds.north - bounds.south > 1.2 || bounds.east - bounds.west > 1.2) {
    return { landPolygons: FALLBACK_LAND_POLYGONS, reefOutlines: [], fetchedAt: Date.now() }
  }
  const pad = 0.03
  const s = bounds.south - pad
  const w = bounds.west - pad
  const n = bounds.north + pad
  const e = bounds.east + pad
  const key = COAST_CACHE_PREFIX + [s, w, n, e].map((v) => (Math.round(v * 10) / 10).toFixed(1)).join(',')

  const mem = memCoastCache.get(key)
  if (mem && Date.now() - mem.fetchedAt <= COAST_TTL_MS) return mem
  const disk = readLocalCache<CoastAndReefData>(key, COAST_TTL_MS, false)
  if (disk) {
    memCoastCache.set(key, disk)
    return disk
  }

  const bbox = s.toFixed(3) + ',' + w.toFixed(3) + ',' + n.toFixed(3) + ',' + e.toFixed(3)
  const query =
    '[out:json][timeout:10];(' +
    'way["natural"="coastline"](' + bbox + ');' +
    'way["place"="island"](' + bbox + ');' +
    'way["natural"="reef"](' + bbox + ');' +
    ');out geom 80;'

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'data=' + encodeURIComponent(query),
    })
    if (!res.ok) throw new Error('Overpass ' + res.status)
    const json = await res.json()
    const els: Array<{ tags?: Record<string, string>; geometry?: Array<{ lat: number; lon: number }> }> = json.elements ?? []
    const landPolygons: [number, number][][] = [...FALLBACK_LAND_POLYGONS]
    const reefOutlines: [number, number][][] = []
    for (const el of els) {
      const geom = el.geometry
      if (!geom || geom.length < 3) continue
      const ring: [number, number][] = geom.map((p) => [p.lon, p.lat])
      const isReef = el.tags?.natural === 'reef'
      const isLand = el.tags?.natural === 'coastline' || el.tags?.place === 'island'
      if (isReef) {
        reefOutlines.push(ring)
      } else if (isLand) {
        reefOutlines.push(ring)
        const first = ring[0]
        const last = ring[ring.length - 1]
        const closed = Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.008
        if (closed) landPolygons.push(ring)
      }
    }
    const data: CoastAndReefData = { landPolygons, reefOutlines, fetchedAt: Date.now() }
    memCoastCache.set(key, data)
    writeLocalCache(key, data)
    return data
  } catch {
    const stale = readLocalCache<CoastAndReefData>(key, COAST_TTL_MS, true)
    if (stale) return stale
    return { landPolygons: FALLBACK_LAND_POLYGONS, reefOutlines: [], fetchedAt: Date.now() }
  }
}

/** Bilineare Interpolation nur ueber gueltige Wasserzellen – gibt null zurueck, wenn die Stelle auf Land liegt */
export function sampleCurrentGridAt(
  grid: ViewportCurrentGrid,
  lat: number,
  lon: number,
  hourIndex = 0
): { u: number; v: number; speedKn: number; directionDeg: number } | null {
  const fx = Math.max(0, Math.min(1, (lon - grid.west) / Math.max(1e-6, grid.east - grid.west))) * (grid.cols - 1)
  const fy = Math.max(0, Math.min(1, (lat - grid.south) / Math.max(1e-6, grid.north - grid.south))) * (grid.rows - 1)

  const c0 = Math.floor(fx)
  const r0 = Math.floor(fy)
  const c1 = Math.min(grid.cols - 1, c0 + 1)
  const r1 = Math.min(grid.rows - 1, r0 + 1)
  const tx = fx - c0
  const ty = fy - r0

  const activeCells = getSmoothedCellsForHour(grid, hourIndex)
  const cell = (r: number, c: number) => activeCells[r * grid.cols + c]
  const cl00 = cell(r0, c0)
  const cl10 = cell(r0, c1)
  const cl01 = cell(r1, c0)
  const cl11 = cell(r1, c1)

  // Kuestennahe Wasserflaechen lueckenlos interpolieren (Land wird pixelgenau durch seamap/land + world-land-50m maskiert)
  const corners = [
    { cl: cl00, w: (1 - tx) * (1 - ty) },
    { cl: cl10, w: tx * (1 - ty) },
    { cl: cl01, w: (1 - tx) * ty },
    { cl: cl11, w: tx * ty },
  ]

  let sumU = 0
  let sumV = 0
  let sumW = 0
  let fallbackDir = 0
  for (const { cl, w } of corners) {
    if (!cl?.valid) continue
    const effW = Math.max(0.02, w)
    const uv = oceanDirToUV(cl.velocityKn, cl.directionDeg)
    sumU += uv.u * effW
    sumV += uv.v * effW
    sumW += effW
    fallbackDir = cl.directionDeg
  }

  // Falls alle 4 Ecken Land sind (z. B. schmale Meeresbuchten / Persischer Golf bei 500 nm): naechste gueltige Wasserzelle <= 0.9 Zellen
  if (sumW <= 0) {
    let bestD = 0.9
    let bestCell: CurrentGridCell | null = null
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const cand = cell(r, c)
        if (!cand?.valid) continue
        const d = Math.hypot(r - fy, c - fx)
        if (d <= bestD) {
          bestD = d
          bestCell = cand
        }
      }
    }
    if (!bestCell) return null
    const uv = oceanDirToUV(bestCell.velocityKn, bestCell.directionDeg)
    return { u: uv.u, v: uv.v, speedKn: bestCell.velocityKn, directionDeg: bestCell.directionDeg }
  }

  const u = sumU / sumW
  const v = sumV / sumW
  const speedKn = Math.hypot(u, v)
  const directionDeg = speedKn > 0.001 ? uvToDirDeg(u, v) : fallbackDir

  return { u, v, speedKn, directionDeg }
}
/** Ruhige, aquatische Strömungsfarbe (Meergrün/Cyan statt grellem Wind-Weiss) */
export function currentStreamColor(speedKn: number, nightMode = false): string {
  if (nightMode) {
    if (speedKn >= 1.5) return 'rgba(255, 75, 75, 0.72)'
    if (speedKn >= 0.8) return 'rgba(229, 57, 53, 0.62)'
    return 'rgba(198, 40, 40, 0.45)'
  }
  if (speedKn >= 1.5) return 'rgba(251, 113, 133, 0.70)'
  if (speedKn >= 0.8) return 'rgba(45, 212, 191, 0.66)'
  if (speedKn >= 0.3) return 'rgba(94, 234, 212, 0.56)'
  return 'rgba(148, 240, 236, 0.44)'
}

/** Ruhige aquatische Geschwindigkeits-Farbskala (Sky-Cyan -> Ocean-Teal -> Marine-Indigo -> Reef-Violett; kein grelles Wind-Orange) */
export function currentSpeedColor(speedKn: number, isDarkBase: boolean, isNight = false): string {
  if (isNight) {
    if (speedKn >= 1.5) return '#ef4444'
    if (speedKn >= 1.0) return '#dc2626'
    if (speedKn >= 0.5) return '#b91c1c'
    return '#991b1b'
  }
  if (isDarkBase) {
    if (speedKn >= 1.5) return '#c084fc'
    if (speedKn >= 1.0) return '#60a5fa'
    if (speedKn >= 0.5) return '#2dd4bf'
    return '#7dd3fc'
  }
  if (speedKn >= 1.5) return '#7c3aed'
  if (speedKn >= 1.0) return '#2563eb'
  if (speedKn >= 0.5) return '#0d9488'
  return '#0ea5e9'
}

/** Transluzente aquatische Stroemungsfarbe fuer sanfte Unterwasser-Baender auf dem Canvas */
export function currentSpeedRgba(speedKn: number, isDarkBase: boolean, isNight = false): string {
  if (isNight) {
    if (speedKn >= 1.5) return 'rgba(239, 68, 68, 0.52)'
    if (speedKn >= 1.0) return 'rgba(220, 38, 38, 0.44)'
    if (speedKn >= 0.5) return 'rgba(185, 28, 28, 0.36)'
    return 'rgba(153, 27, 27, 0.28)'
  }
  if (isDarkBase) {
    if (speedKn >= 1.5) return 'rgba(192, 132, 252, 0.62)'
    if (speedKn >= 1.0) return 'rgba(96, 165, 250, 0.56)'
    if (speedKn >= 0.5) return 'rgba(45, 212, 191, 0.50)'
    return 'rgba(125, 211, 252, 0.42)'
  }
  if (speedKn >= 1.5) return 'rgba(124, 58, 237, 0.56)'
  if (speedKn >= 1.0) return 'rgba(37, 99, 235, 0.50)'
  if (speedKn >= 0.5) return 'rgba(13, 148, 136, 0.44)'
  return 'rgba(14, 165, 233, 0.36)'
}

export function currentLegendStops(isDarkBase: boolean, isNight = false): Array<{ label: string; color: string }> {
  return [
    { label: '<0.5', color: currentSpeedColor(0.2, isDarkBase, isNight) },
    { label: '0.5–1.0', color: currentSpeedColor(0.75, isDarkBase, isNight) },
    { label: '1.0–1.5', color: currentSpeedColor(1.25, isDarkBase, isNight) },
    { label: '>1.5 kn', color: currentSpeedColor(1.8, isDarkBase, isNight) },
  ]
}

/** Transluzenter Ozean-Geschwindigkeits-Wash (Layer A, smooth RGBA 0..255 fuer Offscreen-Heatmap) */
export function currentWashRgba(speedKn: number, isDarkBase: boolean, isNight = false): [number, number, number, number] {
  const s = Math.max(0, Math.min(2.4, speedKn))
  const stops: Array<[number, number, number, number, number]> = isNight
    ? [
        [0.0, 220, 38, 38, 0.03],
        [0.5, 220, 38, 38, 0.10],
        [1.0, 220, 38, 38, 0.18],
        [1.5, 239, 68, 68, 0.24],
        [2.2, 248, 113, 113, 0.28],
      ]
    : isDarkBase
      ? [
          [0.0, 56, 189, 248, 0.04],
          [0.25, 56, 189, 248, 0.06],
          [0.5, 34, 211, 238, 0.14],
          [1.0, 20, 184, 166, 0.24],
          [1.5, 59, 130, 246, 0.30],
          [2.0, 168, 85, 247, 0.35],
        ]
      : [
          [0.0, 14, 165, 233, 0.02],
          [0.25, 14, 165, 233, 0.04],
          [0.5, 6, 182, 212, 0.13],
          [1.0, 13, 148, 136, 0.22],
          [1.5, 29, 78, 216, 0.28],
          [2.0, 109, 40, 217, 0.33],
        ]

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    if (s <= b[0] || i === stops.length - 2) {
      const t = Math.max(0, Math.min(1, (s - a[0]) / Math.max(0.001, b[0] - a[0])))
      return [
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t),
        Math.round(a[3] + (b[3] - a[3]) * t),
        Math.round((a[4] + (b[4] - a[4]) * t) * 255),
      ]
    }
  }
  return [14, 165, 233, 10]
}

/** Kontraststarke Filament- & Kopf-Farben fuer seidig verjuengte Geodaesie-Stromlinien ueber dem Velocity-Wash */
export function currentFilamentColors(speedKn: number, isDarkBase: boolean, isNight = false): { rgb: string; dot: string } {
  if (isNight) {
    return speedKn >= 1.2 ? { rgb: '248, 113, 113', dot: '#fca5a5' } : { rgb: '220, 38, 38', dot: '#f87171' }
  }
  if (isDarkBase) {
    if (speedKn >= 1.5) return { rgb: '233, 213, 255', dot: '#ffffff' }
    if (speedKn >= 1.0) return { rgb: '191, 219, 254', dot: '#f0f9ff' }
    if (speedKn >= 0.5) return { rgb: '153, 246, 228', dot: '#ecfeff' }
    return { rgb: '186, 230, 253', dot: '#e0f2fe' }
  }
  if (speedKn >= 1.5) return { rgb: '76, 29, 149', dot: '#6d28d9' }
  if (speedKn >= 1.0) return { rgb: '30, 58, 138', dot: '#1d4ed8' }
  if (speedKn >= 0.5) return { rgb: '15, 118, 110', dot: '#0d9488' }
  return { rgb: '3, 105, 161', dot: '#0284c7' }
}

export function readAllCurrentReports(): Record<string, SkipperCurrentReport> {
  try {
    const raw = localStorage.getItem(REPORTS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function getCurrentReport(siteId: string): SkipperCurrentReport | null {
  const all = readAllCurrentReports()
  return all[siteId] ?? null
}

export function saveCurrentReport(
  siteId: string,
  strength: CurrentStrength,
  directionDeg: number,
  visibility?: VisibilityBand
): SkipperCurrentReport {
  const report: SkipperCurrentReport = {
    siteId,
    strength,
    directionDeg: ((directionDeg % 360) + 360) % 360,
    visibility,
    reportedAt: Date.now(),
  }
  const all = readAllCurrentReports()
  all[siteId] = report
  try {
    localStorage.setItem(REPORTS_KEY, JSON.stringify(all))
  } catch {}
  return report
}


export interface ReefSplitAnalysis {
  /** Richtung, aus der die Strömung auf das Riff trifft (Split-Punkt / Luv) */
  incomingFromDeg: number
  /** Richtung hinter das Riff (Stromschatten / Lee) */
  leeDeg: number
  /** Linker Split-Ast (Blick stromabwärts links / Backbord-Flanke) */
  leftSplitDeg: number
  /** Rechter Split-Ast (Blick stromabwärts rechts / Steuerbord-Flanke) */
  rightSplitDeg: number
  splitIntensity: 'calm' | 'clear' | 'strong'
  splitPointCard: string
  leeCard: string
  leftSplitCard: string
  rightSplitCard: string
  splitPointLabel: string
  leftSplitLabel: string
  rightSplitLabel: string
  leeLabel: string
}

/** Berechnet Split-Punkt, beide Riff-Flanken-Splits und Stromschatten (Lee) aus der Live-Strömung */
export function computeReefSplit(
  directionDeg: number,
  velocityKn: number,
  _site: DiveSite,
  lang: Lang = 'de'
): ReefSplitAnalysis {
  const leeDeg = ((directionDeg % 360) + 360) % 360
  const incomingFromDeg = (leeDeg + 180) % 360
  const leftSplitDeg = (leeDeg - 55 + 360) % 360
  const rightSplitDeg = (leeDeg + 55) % 360

  const splitPointCard = cardinalDirection(incomingFromDeg, lang)
  const leeCard = cardinalDirection(leeDeg, lang)
  const leftSplitCard = cardinalDirection(leftSplitDeg, lang)
  const rightSplitCard = cardinalDirection(rightSplitDeg, lang)

  const splitIntensity: 'calm' | 'clear' | 'strong' =
    velocityKn >= 0.8 ? 'strong' : velocityKn >= 0.3 ? 'clear' : 'calm'

  return {
    incomingFromDeg,
    leeDeg,
    leftSplitDeg,
    rightSplitDeg,
    splitIntensity,
    splitPointCard,
    leeCard,
    leftSplitCard,
    rightSplitCard,
    splitPointLabel: (lang === 'de' ? 'Split-Punkt ' : 'Split point ') + splitPointCard,
    leftSplitLabel: leftSplitCard + '-Split',
    rightSplitLabel: rightSplitCard + '-Split',
    leeLabel: (lang === 'de' ? 'Lee · ' : 'Lee · ') + leeCard,
  }
}

/** Schneller Ray-Casting Point-in-Polygon Test für Land-/Insel-Maskierung */
export function pointInPolygon(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}
