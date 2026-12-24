// Kuratierte Skipper-POIs fuer Lago Maggiore & Mittelmeer/Meer + optionaler OSM-Overpass-Abruf
import { bearingDeg, distNm, type LatLon } from './geo'

const NM_TO_KM = 1.852
import { cardinal } from './liveData'

export type SkipperPoiCategory = 'fuel' | 'gast' | 'harbour' | 'anchorage'

export interface SkipperPoi {
  id: string
  name: string
  category: SkipperPoiCategory
  lat: number
  lon: number
  revier: 'lago' | 'sea'
  noteDe: string
  noteEn: string
  /** Richtungen (Grad, Woher-Wind), gegen die der Platz geschuetzt ist */
  shelteredFrom?: number[]
  /** Richtungen (Grad, Woher-Wind), bei denen der Platz offen/unruhig liegt */
  exposedTo?: number[]
}

export const LAGO_SHORE_RULE = {
  zoneMeters: 300,
  maxSpeedKmh: 10,
  titleDe: '300-m-Uferzone (Lago Maggiore)',
  titleEn: '300 m Shore Zone (Lake Maggiore)',
  bodyDe: 'Innerhalb von 300 m ab Ufer gilt max. 10 km/h (ca. 5,4 kn). An- und Ablegen nur auf dem kürzesten Weg senkrecht zum Ufer.',
  bodyEn: 'Within 300 m of shore, max speed is 10 km/h (~5.4 kn). Approach and depart perpendicularly via the shortest route.',
}

export const LAGO_SKIPPER_POIS: SkipperPoi[] = [
  // Bootstankstellen
  {
    id: 'lago-fuel-ascona',
    name: 'Tankstelle Ascona · Porto Patriziale',
    category: 'fuel',
    lat: 46.1538,
    lon: 8.7712,
    revier: 'lago',
    noteDe: 'Bootstankstelle direkt bei der Hafeneinfahrt Ascona. Karte & Saisonzeiten beachten.',
    noteEn: 'Boat fuel dock right at Ascona harbour entrance. Check seasonal hours.',
  },
  {
    id: 'lago-fuel-locarno',
    name: 'Tankstelle Locarno · Porto Regionale',
    category: 'fuel',
    lat: 46.1659,
    lon: 8.8038,
    revier: 'lago',
    noteDe: 'Grosse Bootstankstelle am Porto Regionale Locarno, gut anfahrbar auch bei leichtem Wind.',
    noteEn: 'Main boat fuel station at Porto Regionale Locarno, easy approach.',
  },
  {
    id: 'lago-fuel-luino',
    name: 'Tankstelle Luino · Porto Nuovo',
    category: 'fuel',
    lat: 46.0031,
    lon: 8.7385,
    revier: 'lago',
    noteDe: 'Tankstelle im Porto Nuovo Luino (IT), Benzin & Diesel am Aussensteg.',
    noteEn: 'Fuel dock in Porto Nuovo Luino (IT), petrol & diesel on outer jetty.',
  },
  {
    id: 'lago-fuel-cannobio',
    name: 'Tankstelle Cannobio',
    category: 'fuel',
    lat: 46.0616,
    lon: 8.7024,
    revier: 'lago',
    noteDe: 'Bootstankstelle am Hafen Cannobio (IT), direkt südlich der Uferpromenade.',
    noteEn: 'Boat fuel dock at Cannobio harbour (IT), just south of the promenade.',
  },
  {
    id: 'lago-fuel-stresa',
    name: 'Tankstelle Stresa · Lido',
    category: 'fuel',
    lat: 45.8878,
    lon: 8.5326,
    revier: 'lago',
    noteDe: 'Bootstankstelle bei Stresa / Carciano gegenüber der Isola Bella.',
    noteEn: 'Fuel dock near Stresa / Carciano opposite Isola Bella.',
  },
  // Steg-Restaurants & Gaesteplaetze
  {
    id: 'lago-gast-ascona',
    name: 'Ascona Piazza · Gästeplätze',
    category: 'gast',
    lat: 46.1563,
    lon: 8.7734,
    revier: 'lago',
    noteDe: 'Kurzzeit-Gästeplätze direkt vor der Piazza Ascona. Kurzer Fussweg zu Restaurants & Gelaterias.',
    noteEn: 'Short-stay guest berths right off Piazza Ascona. Steps from restaurants.',
  },
  {
    id: 'lago-gast-brissago',
    name: 'Brissago-Inseln · Gästesteg',
    category: 'gast',
    lat: 46.1328,
    lon: 8.7359,
    revier: 'lago',
    noteDe: 'Anleger auf der Isola Grande (Botanischer Garten & Ristorante). Bei Südwind Schwell beachten.',
    noteEn: 'Jetty on Isola Grande (botanical garden & restaurant). Watch swell in S wind.',
  },
  {
    id: 'lago-gast-cannobio',
    name: 'Cannobio Ufer · Gästeplätze',
    category: 'gast',
    lat: 46.0635,
    lon: 8.7016,
    revier: 'lago',
    noteDe: 'Beliebter Tagesausflug ab Ascona (~20 min). Gästeplätze direkt an der Altstadt-Promenade.',
    noteEn: 'Popular day trip from Ascona (~20 min). Guest berths right by the old-town promenade.',
  },
  {
    id: 'lago-gast-cannero',
    name: 'Cannero Riviera · Hafen & Restaurants',
    category: 'gast',
    lat: 46.0235,
    lon: 8.6881,
    revier: 'lago',
    noteDe: 'Geschützte Bucht mit Uferrestaurants und Blick auf die Castelli di Cannero.',
    noteEn: 'Sheltered bay with lakeside restaurants and view of Castelli di Cannero.',
  },
  {
    id: 'lago-gast-pescatori',
    name: 'Isola dei Pescatori · Steg-Restaurants',
    category: 'gast',
    lat: 45.8998,
    lon: 8.5268,
    revier: 'lago',
    noteDe: 'Klassiker im Borromäischen Golf. Mehrere Fischrestaurants mit eigenem Gästesteg.',
    noteEn: 'Classic stop in the Borromean Gulf. Several lakeside restaurants with guest moorings.',
  },
]

export const SEA_SKIPPER_POIS: SkipperPoi[] = [
  // Elba · Mittelmeer
  {
    id: 'sea-elba-portoferraio',
    name: 'Portoferraio · Darsena Medicea',
    category: 'harbour',
    lat: 42.8148,
    lon: 10.3318,
    revier: 'sea',
    noteDe: 'Sicherer Naturhafen im Herzen von Elba. Rundum geschützt, Wasser, Strom & Altstadt direkt am Kai.',
    noteEn: 'Well-protected natural harbour in Elba. Water, power and old town right on the quay.',
    shelteredFrom: [0, 45, 90, 180, 225, 270, 315],
  },
  {
    id: 'sea-elba-campo',
    name: 'Marina di Campo · Ankerbucht',
    category: 'anchorage',
    lat: 42.7438,
    lon: 10.2419,
    revier: 'sea',
    noteDe: 'Weite Sandbucht im Süden Elbas mit gutem Ankergrund (5–8 m). Offen bei Süd- bis Südostwind.',
    noteEn: 'Wide sandy bay on Elba south coast, good holding (5–8 m). Open to S–SE.',
    shelteredFrom: [270, 315, 0, 45],
    exposedTo: [135, 180, 225],
  },
  {
    id: 'sea-elba-lacona',
    name: 'Golfo di Lacona · Ankerbucht',
    category: 'anchorage',
    lat: 42.7575,
    lon: 10.3041,
    revier: 'sea',
    noteDe: 'Ruhige Ankerbucht über Sand, ideal bei Nord- und Westwind. Vor Südwind nicht geschützt.',
    noteEn: 'Calm sandy anchorage, great in N and W winds. Exposed to southerly swell.',
    shelteredFrom: [270, 315, 0, 45],
    exposedTo: [150, 180, 210],
  },
  {
    id: 'sea-elba-marciana',
    name: 'Marciana Marina',
    category: 'harbour',
    lat: 42.8075,
    lon: 10.1972,
    revier: 'sea',
    noteDe: 'Charmante Marina an Elbas Nordküste. Bei starkem Nord-/Nordostwind Schwell in der Einfahrt.',
    noteEn: 'Charming marina on Elba north coast. Swell at entrance in strong N/NE.',
    shelteredFrom: [135, 180, 225, 270],
    exposedTo: [0, 45],
  },
  // Palma · Balearen
  {
    id: 'sea-palma-club',
    name: 'Palma · Club de Mar / Paseo Marítimo',
    category: 'harbour',
    lat: 39.5562,
    lon: 2.6345,
    revier: 'sea',
    noteDe: 'Vollservice-Marina in der Bucht von Palma, ideal für Crewwechsel, Bunkern & Schutz.',
    noteEn: 'Full-service marina in Palma Bay, ideal for crew change and shelter.',
    shelteredFrom: [0, 45, 90, 270, 315],
  },
  {
    id: 'sea-palma-calapi',
    name: 'Cala Pi · Ankerbucht',
    category: 'anchorage',
    lat: 39.3622,
    lon: 2.8364,
    revier: 'sea',
    noteDe: 'Malerische Felsbucht im Süden Mallorcas. Gut geschützt ausser bei Südwestwind.',
    noteEn: 'Scenic rocky cove in south Mallorca. Sheltered except in SW wind.',
    shelteredFrom: [315, 0, 45, 90],
    exposedTo: [200, 225],
  },
  // Korsika
  {
    id: 'sea-korsika-bonifacio',
    name: 'Bonifacio · Fjord-Hafen',
    category: 'harbour',
    lat: 41.3879,
    lon: 9.1588,
    revier: 'sea',
    noteDe: 'Spektakulärer, perfekt geschützter Naturfjord an der Strasse von Bonifacio.',
    noteEn: 'Spectacular, fully sheltered natural fjord on the Strait of Bonifacio.',
    shelteredFrom: [0, 45, 90, 135, 180, 225, 270, 315],
  },
  // Split & Zadar · Adria
  {
    id: 'sea-split-aci',
    name: 'ACI Marina Split',
    category: 'harbour',
    lat: 43.5015,
    lon: 16.4302,
    revier: 'sea',
    noteDe: 'Zentrale Marina in Split mit Wellenbrecher, Tankstelle und direktem Zugang zur Altstadt.',
    noteEn: 'Central Split marina with breakwater, fuel and walk to old town.',
    shelteredFrom: [0, 45, 90, 270, 315],
  },
  {
    id: 'sea-split-palmizana',
    name: 'Palmižana · Pakleni-Inseln',
    category: 'anchorage',
    lat: 43.1618,
    lon: 16.3948,
    revier: 'sea',
    noteDe: 'Beliebte Bucht & ACI Marina gegenüber Hvar. Gut geschützt bei Süd/West, bei Bora Acht geben.',
    noteEn: 'Popular cove & ACI Marina opposite Hvar. Good in S/W, watch Bora (NE).',
    shelteredFrom: [135, 180, 225, 270],
    exposedTo: [0, 45],
  },
  {
    id: 'sea-zadar-telascica',
    name: 'Telašćica · Naturpark-Bucht',
    category: 'anchorage',
    lat: 43.8965,
    lon: 15.1615,
    revier: 'sea',
    noteDe: 'Eine der sichersten Naturbuchten der Adria mit Bojenfeldern und Rundumschutz.',
    noteEn: 'One of the safest natural bays in the Adriatic with mooring buoys.',
    shelteredFrom: [0, 45, 90, 135, 180, 225, 270, 315],
  },
  // Kieler Foerde
  {
    id: 'sea-kiel-schilksee',
    name: 'Olympiahafen Kiel-Schilksee',
    category: 'harbour',
    lat: 54.4262,
    lon: 10.1748,
    revier: 'sea',
    noteDe: 'Grosser Yachthafen am Ausgang der Kieler Förde mit Gästeplätzen und Service.',
    noteEn: 'Large yacht harbour at Kiel Fjord entrance with guest berths.',
    shelteredFrom: [180, 225, 270, 315, 0],
  },
]

function angularDiff(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360 + 540) % 360 - 180)
  return d
}

/** Praktischer Windschutz-Hinweis relativ zur aktuellen Windrichtung */
export function windShelterHint(poi: SkipperPoi, windDirDeg: number | null, de: boolean): string | null {
  if (poi.revier !== 'sea') return null
  if (windDirDeg == null) {
    if (poi.exposedTo?.length) {
      const dirs = poi.exposedTo.slice(0, 2).map(cardinal).join('/')
      return de ? `Offen bei ${dirs}` : `Exposed to ${dirs}`
    }
    return poi.category === 'harbour' ? (de ? 'Gut geschützter Hafen' : 'Well-sheltered harbour') : null
  }
  const dirLbl = cardinal(windDirDeg)
  const isExposed = (poi.exposedTo ?? []).some((d) => angularDiff(d, windDirDeg) <= 45)
  const isSheltered = (poi.shelteredFrom ?? []).some((d) => angularDiff(d, windDirDeg) <= 45)

  if (isExposed) {
    return de ? `Offen bei aktuellem Wind (${dirLbl})` : `Exposed to current wind (${dirLbl})`
  }
  if (isSheltered) {
    const exp = poi.exposedTo?.length ? ` · ${de ? 'Offen bei' : 'Open to'} ${cardinal(poi.exposedTo[0])}` : ''
    return de ? `Geschützt bei ${dirLbl}${exp}` : `Sheltered in ${dirLbl}${exp}`
  }
  return poi.category === 'harbour' ? (de ? `Hafenschutz bei ${dirLbl}` : `Harbour shelter in ${dirLbl}`) : null
}

/** Distanz-Formatierung (km auf Lago, sm auf Meer) */
export function formatPoiDistance(from: LatLon, poi: SkipperPoi, de: boolean): string {
  const nm = distNm(from, { lat: poi.lat, lon: poi.lon })
  if (poi.revier === 'lago') {
    const km = nm * NM_TO_KM
    const s = km < 10 ? km.toFixed(1) : Math.round(km).toString()
    return `${de ? s.replace('.', ',') : s} km`
  }
  const s = nm < 10 ? nm.toFixed(1) : Math.round(nm).toString()
  return `${de ? s.replace('.', ',') : s} ${de ? 'sm' : 'nm'}`
}

export function poiBearing(from: LatLon, poi: SkipperPoi): number {
  return Math.round(bearingDeg(from.lat, from.lon, poi.lat, poi.lon))
}

const overpassCache = new Map<string, SkipperPoi[]>()

/** Optionaler OSM-Overpass-Abruf fuer zusaetzliche Haefen & Ankerbuchten im Kartenausschnitt (gecached, Fallback bei Fehler) */
export async function fetchOverpassSeaPois(
  bbox: { south: number; west: number; north: number; east: number },
  signal?: AbortSignal
): Promise<SkipperPoi[]> {
  // Auf grobe 0.25°-Zelle runden fuer effektives Caching
  const key = [
    Math.floor(bbox.south * 4),
    Math.floor(bbox.west * 4),
    Math.ceil(bbox.north * 4),
    Math.ceil(bbox.east * 4),
  ].join(':')
  const cached = overpassCache.get(key)
  if (cached) return cached

  // Zu grosse Ausschnitte nicht abfragen (Rate-Limit schonen)
  if (bbox.north - bbox.south > 1.2 || bbox.east - bbox.west > 1.6) return []

  const bb = `${bbox.south.toFixed(3)},${bbox.west.toFixed(3)},${bbox.north.toFixed(3)},${bbox.east.toFixed(3)}`
  const q = `[out:json][timeout:8];(node["seamark:type"~"harbour|anchorage"](${bb});node["leisure"="marina"](${bb});way["leisure"="marina"](${bb}););out center 35;`

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(q),
      signal,
    })
    if (!res.ok) return []
    const json = (await res.json()) as {
      elements?: {
        id: number
        lat?: number
        lon?: number
        center?: { lat: number; lon: number }
        tags?: Record<string, string>
      }[]
    }
    const out: SkipperPoi[] = []
    for (const el of json.elements ?? []) {
      const lat = el.lat ?? el.center?.lat
      const lon = el.lon ?? el.center?.lon
      const name = el.tags?.name || el.tags?.['seamark:name']
      if (lat == null || lon == null || !name) continue
      const isAnch = el.tags?.['seamark:type'] === 'anchorage'
      out.push({
        id: `osm-${el.id}`,
        name,
        category: isAnch ? 'anchorage' : 'harbour',
        lat,
        lon,
        revier: 'sea',
        noteDe: isAnch ? 'Ankerplatz (OpenStreetMap / OpenSeaMap).' : 'Hafen / Marina (OpenStreetMap / OpenSeaMap).',
        noteEn: isAnch ? 'Anchorage (OpenStreetMap / OpenSeaMap).' : 'Harbour / Marina (OpenStreetMap / OpenSeaMap).',
      })
    }
    overpassCache.set(key, out)
    return out
  } catch {
    return []
  }
}
