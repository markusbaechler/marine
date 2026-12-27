// Kuratierte bekannte Tauchplätze (Malediven, Mittelmeer, Rotes Meer) + optionaler OSM-Overpass-Fallback
import type { Lang } from './i18n'

export type DiveSiteType = 'thila' | 'reef' | 'wreck' | 'wall' | 'channel' | 'cave'

export interface DiveSite {
  id: string
  name: string
  region: string
  lat: number
  lon: number
  siteType: DiveSiteType
  depthRange: string
  noteDe: string
  noteEn: string
  source?: 'curated' | 'osm'
}

export function diveSiteTypeLabel(type: DiveSiteType, lang: Lang = 'de'): string {
  const map: Record<DiveSiteType, [string, string]> = {
    thila: ['Thila', 'Thila'],
    reef: ['Riff', 'Reef'],
    wreck: ['Wrack', 'Wreck'],
    wall: ['Steilwand', 'Wall'],
    channel: ['Kanal / Kandu', 'Channel / Kandu'],
    cave: ['Höhle / Bogen', 'Cave / Arch'],
  }
  return map[type][lang === 'de' ? 0 : 1]
}

export const CURATED_DIVE_SITES: DiveSite[] = [
  // MALEDIVEN – SOUTH ARI ATOLL
  { id: 'mv-sa-dhangethi-thila', name: 'Dhangethi Thila', region: 'South Ari Atoll', lat: 3.5752, lon: 72.9428, siteType: 'thila', depthRange: '12–30 m', noteDe: 'Fischreiche Unterwasser-Kuppe vor Dhangethi mit Überhängen, Weichkorallen und lebendigen Strömungskanten.', noteEn: 'Fish-rich pinnacle off Dhangethi with overhangs, soft corals and lively current edges.' },
  { id: 'mv-sa-thinfushi-ethere-thila', name: 'Thinfushi Ethere Thila', region: 'South Ari Atoll', lat: 3.5625, lon: 72.9408, siteType: 'thila', depthRange: '10–28 m', noteDe: 'Geschützte Innenriff-Thila im Kanal nördlich von Broken Rock mit Glasfischen, Schnappern und Schildkröten.', noteEn: 'Sheltered inner-reef thila north of Broken Rock with glassfish, snappers and turtles.' },
  { id: 'mv-sa-kudarah-thila', name: 'Kudarah Thila', region: 'South Ari Atoll', lat: 3.5582, lon: 72.9122, siteType: 'thila', depthRange: '14–30 m', noteDe: 'Berühmtes Meeresschutzgebiet mit riesigen Blaustreifen-Schnapper-Schwärmen, Grauen Riffhaien und Korallenbogen.', noteEn: 'Famous marine protected pinnacle with massive blue-striped snapper schools, grey reef sharks and a coral arch.' },
  { id: 'mv-sa-broken-rock', name: 'Broken Rock', region: 'South Ari Atoll', lat: 3.5542, lon: 72.9378, siteType: 'thila', depthRange: '12–30 m', noteDe: 'Markanter Canyon quer durch das Riff – eindrückliches Durchtauchen bei mässiger Strömung, Fächerkorallen.', noteEn: 'Iconic canyon splitting the reef in two – thrilling swim-through in moderate current with sea fans.' },
  { id: 'mv-sa-dhigurah-thila', name: 'Dhigurah Thila', region: 'South Ari Atoll', lat: 3.5478, lon: 72.9355, siteType: 'thila', depthRange: '12–28 m', noteDe: 'Langgezogene Thila nördlich von Dhigurah mit Adlerrochen, Makrelen und dichten Weichkorallen.', noteEn: 'Elongated thila north of Dhigurah with eagle rays, trevallies and lush soft corals.' },
  { id: 'mv-sa-dhigurah-arches', name: 'Dhigurah Arches', region: 'South Ari Atoll', lat: 3.5392, lon: 72.9188, siteType: 'cave', depthRange: '10–26 m', noteDe: 'Spektakuläre Unterwasser-Bögen und Überhänge an der Nordspitze von Dhigurah, leuchtende Weichkorallen.', noteEn: 'Spectacular underwater arches and overhangs off Dhigurah north tip, vibrant soft corals.' },
  { id: 'mv-sa-maaya-thila', name: 'Maaya Thila', region: 'South Ari Atoll', lat: 4.0725, lon: 72.8858, siteType: 'thila', depthRange: '6–30 m', noteDe: 'Legendäre Haie-Thila für Tag- und Nachttauchgänge: Weiss- und Graue Riffhaie, Barrakudas, Stachelrochen.', noteEn: 'Legendary shark pinnacle for day and night dives: whitetip & grey reef sharks, barracudas, stingrays.' },
  { id: 'mv-sa-fish-head', name: 'Fish Head (Mushimasmingili Thila)', region: 'South Ari Atoll', lat: 3.9378, lon: 72.9152, siteType: 'thila', depthRange: '10–30 m', noteDe: 'Klassiker im Ari-Atoll mit treppenförmigen Überhängen, vielen Grauen Riffhaien und Füsilier-Wolken.', noteEn: 'Classic Ari Atoll pinnacle with terraced overhangs, numerous grey reef sharks and clouds of fusiliers.' },
  { id: 'mv-sa-vilamendhoo-thila', name: 'Vilamendhoo Thila', region: 'South Ari Atoll', lat: 3.6338, lon: 72.9592, siteType: 'thila', depthRange: '10–30 m', noteDe: 'Schöne Strömungs-Thila nahe Vilamendhoo mit Adlerrochen, Schnappern und bunten Korallenblöcken.', noteEn: 'Scenic drift thila near Vilamendhoo with eagle rays, snappers and colourful coral heads.' },
  { id: 'mv-sa-radhdhiggaa-thila', name: 'Radhdhiggaa Thila', region: 'South Ari Atoll', lat: 3.7248, lon: 72.7715, siteType: 'thila', depthRange: '10–28 m', noteDe: 'Farbenprächtige Weichkorallen-Thila im Westen des South Ari Atolls mit Schildkröten und Makroleben.', noteEn: 'Vibrant soft-coral thila in western South Ari Atoll with turtles and rich macro life.' },
  { id: 'mv-sa-five-rocks', name: 'Five Rocks', region: 'South Ari Atoll', lat: 3.6225, lon: 72.9195, siteType: 'thila', depthRange: '12–30 m', noteDe: 'Fünf markante Korallen-Felsformationen mit kleinen Schluchten, Überhängen und viel Schwarmfisch.', noteEn: 'Five distinct coral pinnacles with mini-canyons, overhangs and abundant schooling fish.' },
  { id: 'mv-sa-sun-island-outreef', name: 'Sun Island Outreef', region: 'South Ari Atoll', lat: 3.4795, lon: 72.8025, siteType: 'reef', depthRange: '8–30 m', noteDe: 'Südliches Aussenriff im Walhai-Korridor (SAMPA) – gute Chancen auf Walhaie und Mantas beim Drift.', noteEn: 'Southern outer reef inside the whale shark corridor (SAMPA) – great chances for whale sharks and mantas.' },
  { id: 'mv-sa-maamigili-beyru', name: 'Maamigili Beyru (Whale Shark Point)', region: 'South Ari Atoll', lat: 3.4655, lon: 72.8425, siteType: 'reef', depthRange: '8–28 m', noteDe: 'Bekanntester Walhai-Abschnitt der Malediven entlang des Süd-Aussenriffs vor Maamigili.', noteEn: 'Most famous whale shark stretch in the Maldives along the southern outer reef off Maamigili.' },
  { id: 'mv-sa-rangali-madivaru', name: 'Manta Point (Rangali Madivaru)', region: 'South Ari Atoll', lat: 3.6192, lon: 72.7115, siteType: 'reef', depthRange: '8–22 m', noteDe: 'Berühmte Manta-Putzerstation am Westrand des South Ari Atolls (besonders Dez–Apr im Nordost-Monsun).', noteEn: 'Renowned manta cleaning station on the western rim of South Ari Atoll (prime Dec–Apr in NE monsoon).' },
  { id: 'mv-sa-hukuru-elhi-faru', name: 'Hukuru Elhi Faru', region: 'South Ari Atoll', lat: 3.5162, lon: 72.7692, siteType: 'reef', depthRange: '8–25 m', noteDe: 'Schöne Manta-Putzerstation im Südwesten mit entspanntem Riffplateau und Adlerrochen.', noteEn: 'Lovely manta cleaning station in the southwest with an easy reef plateau and eagle rays.' },
  { id: 'mv-sa-machchafushi-wreck', name: 'Machchafushi Wreck', region: 'South Ari Atoll', lat: 3.5912, lon: 72.8935, siteType: 'wreck', depthRange: '12–30 m', noteDe: 'Aufrecht liegendes Frachter-Wrack (Kudimaa) nahe Machchafushi – stark bewachsen, Fledermausfische und Steinfische.', noteEn: 'Upright cargo wreck (Kudimaa) near Machchafushi – heavily encrusted, batfish and stonefish.' },
  { id: 'mv-sa-ranveli-rock', name: 'Ranveli Rock', region: 'South Ari Atoll', lat: 3.6352, lon: 72.9362, siteType: 'thila', depthRange: '10–28 m', noteDe: 'Kompakte Thila mit steilen Wänden, Anemonen, Muränen und schönem Lichtspiel.', noteEn: 'Compact pinnacle with steep walls, anemones, morays and great light.' },
  { id: 'mv-sa-panettone', name: 'Panettone (Kalhahandi Huraa)', region: 'South Ari Atoll', lat: 3.8768, lon: 72.7425, siteType: 'channel', depthRange: '10–30 m', noteDe: 'Abwechslungsreicher Kanal-Tauchplatz mit Mantas, Grauen Riffhaien und kräftiger Strömung.', noteEn: 'Exciting channel dive with mantas, grey reef sharks and brisk current.' },
  { id: 'mv-sa-moofushi-kandu', name: 'Moofushi Kandu', region: 'South Ari Atoll', lat: 3.8845, lon: 72.7285, siteType: 'channel', depthRange: '12–30 m', noteDe: 'Einer der besten Manta- und Grossfisch-Kanäle im westlichen Ari-Atoll (v. a. bei eingehender Strömung).', noteEn: 'One of the finest manta and pelagic channels in western Ari Atoll (best on incoming current).' },
  { id: 'mv-sa-kuda-rah-kandu', name: 'Kuda Rah Kandu', region: 'South Ari Atoll', lat: 3.5515, lon: 72.9245, siteType: 'channel', depthRange: '14–30 m', noteDe: 'Strömungsreicher Kanal zwischen Kudarah und Dhigurah – Grossfisch, Riffhaie und Adlerrochen.', noteEn: 'Current-swept channel between Kudarah and Dhigurah – pelagics, reef sharks and eagle rays.' },
  // MALEDIVEN – WEITERE ATOLLE
  { id: 'mv-nm-banana-reef', name: 'Banana Reef', region: 'North Malé Atoll', lat: 4.2412, lon: 73.5325, siteType: 'reef', depthRange: '5–30 m', noteDe: 'Erstes geschütztes Tauchgebiet der Malediven: Überhänge, Schluchten und grosse Schnapper-Schwärme.', noteEn: 'First protected dive site in the Maldives: overhangs, gullies and huge snapper schools.' },
  { id: 'mv-nm-hp-reef', name: 'HP Reef (Girifushi Thila)', region: 'North Malé Atoll', lat: 4.3168, lon: 73.5752, siteType: 'thila', depthRange: '10–30 m', noteDe: 'Berühmt für leuchtend blaue Weichkorallen, Kamin-Durchtauchen und sportliche Strömung.', noteEn: 'Famous for electric-blue soft corals, a vertical chimney swim-through and brisk current.' },
  { id: 'mv-nm-lankan-manta', name: 'Manta Point (Lankan Finolhu)', region: 'North Malé Atoll', lat: 4.2875, lon: 73.5625, siteType: 'reef', depthRange: '8–22 m', noteDe: 'Beliebte Manta-Putzerstation am Ostrand des Nord-Malé-Atolls (v. a. Südwest-Monsun Mai–Nov).', noteEn: 'Popular manta cleaning station on the eastern rim of North Malé Atoll (prime SW monsoon May–Nov).' },
  { id: 'mv-sm-kandooma-thila', name: 'Kandooma Thila', region: 'South Malé Atoll', lat: 3.9035, lon: 73.4755, siteType: 'thila', depthRange: '14–30 m', noteDe: 'Grossfisch-Thila im Kandooma-Kanal: Graue Riffhaie, Adlerrochen, grüne Schildkröten, starke Strömung.', noteEn: 'Big-fish pinnacle in Kandooma Channel: grey reef sharks, eagle rays, green turtles, strong current.' },
  { id: 'mv-ra-madivaru', name: 'Rasdhoo Madivaru (Hammerhead Point)', region: 'Rasdhoo Atoll', lat: 4.2632, lon: 73.0052, siteType: 'wall', depthRange: '15–35 m', noteDe: 'Frühmorgendlicher Blauwasser-Tauchgang auf Hammerhaie und Riffhaie an der Aussenkante.', noteEn: 'Early-morning blue-water dive for scalloped hammerheads and reef sharks off the outer drop-off.' },
  { id: 'mv-baa-hanifaru', name: 'Hanifaru Bay', region: 'Baa Atoll (UNESCO)', lat: 5.1715, lon: 73.1458, siteType: 'reef', depthRange: '5–18 m', noteDe: 'UNESCO-Biosphärenreservat (Schnorchel-Schutzzone) – weltberühmt für Manta-Ansammlungen.', noteEn: 'UNESCO Biosphere Reserve (snorkel-only sanctuary) – world-famous for manta aggregations.' },
  { id: 'mv-vv-alimathaa', name: 'Alimathaa House Reef', region: 'Vaavu Atoll', lat: 3.5955, lon: 73.4978, siteType: 'reef', depthRange: '8–20 m', noteDe: 'Weltbekannter Nachttauchplatz mit Dutzenden Ammenhaien, Stachelrochen und Makrelen.', noteEn: 'World-famous night dive with dozens of nurse sharks, stingrays and giant trevallies.' },
  { id: 'mv-vv-miyaru-kandu', name: 'Miyaru Kandu', region: 'Vaavu Atoll', lat: 3.5882, lon: 73.4935, siteType: 'channel', depthRange: '14–30 m', noteDe: 'Klassischer Hai-Kanal im Vaavu-Atoll – bei eingehender Strömung patrouillieren viele Graue Riffhaie.', noteEn: 'Classic shark channel in Vaavu Atoll – grey reef sharks patrol the mouth on incoming current.' },
  // MITTELMEER
  { id: 'med-elba-scoglietto', name: 'Scoglietto (Elba)', region: 'Elba · Mittelmeer', lat: 42.8265, lon: 10.3268, siteType: 'reef', depthRange: '5–35 m', noteDe: 'Meeresschutzgebiet direkt vor Portoferraio: zutrauliche Zackenbarsche, Barrakudas und Zahnbrassen.', noteEn: 'Marine reserve right off Portoferraio: friendly groupers, barracudas and dentex.' },
  { id: 'med-elba-pomonte', name: 'Relitto di Pomonte (Elviscot)', region: 'Elba · Mittelmeer', lat: 42.7422, lon: 10.1205, siteType: 'wreck', depthRange: '3–13 m', noteDe: 'Sehr gut zugängliches Frachter-Wrack (1972 gesunken) in klarem Flachwasser vor Pomonte.', noteEn: 'Easily accessible cargo wreck (sunk 1972) in crystal-clear shallow water off Pomonte.' },
  { id: 'med-mal-cabrera', name: 'Cabrera · Cova Blava', region: 'Mallorca · Balearen', lat: 39.1528, lon: 2.9482, siteType: 'cave', depthRange: '6–25 m', noteDe: 'Nationalpark-Archipel südlich von Mallorca mit leuchtend blauer Grotte und reichem Fischbestand (Bewilligung nötig).', noteEn: 'National park archipelago south of Mallorca with glowing blue grotto and abundant fish (permit required).' },
  { id: 'med-mal-dragonera', name: 'Sa Dragonera · La Trapa', region: 'Mallorca · Balearen', lat: 39.5855, lon: 2.3185, siteType: 'wall', depthRange: '10–32 m', noteDe: 'Steilwände, Grotten und grosse Barrakuda-Schwärme im Schutzgebiet vor Mallorcas Westspitze.', noteEn: 'Drop-offs, caverns and large barracuda schools in the marine reserve off western Mallorca.' },
  { id: 'med-cor-lavezzi', name: 'Îles Lavezzi · Mérouville', region: 'Korsika · Bonifacio', lat: 41.3412, lon: 9.2572, siteType: 'reef', depthRange: '15–30 m', noteDe: 'Granitblöcke in der Strasse von Bonifacio – berühmt für Dutzende grosse Zackenbarsche.', noteEn: 'Granite boulders in the Strait of Bonifacio – famous for dozens of large dusky groupers.' },
  { id: 'med-sar-tavolara', name: 'Tavolara · Secca del Papa', region: 'Sardinien · Mittelmeer', lat: 40.9165, lon: 9.7495, siteType: 'wall', depthRange: '15–40 m', noteDe: 'Top-Tauchplatz im Meeresschutzgebiet Tavolara: Gorgonienwälder, Zackenbarsche und Brassen.', noteEn: 'Premier site in Tavolara Marine Reserve: gorgonian forests, groupers and seabream.' },
  { id: 'med-hr-baron-gautsch', name: 'Baron Gautsch', region: 'Kroatien · Istrien', lat: 44.9415, lon: 13.5238, siteType: 'wreck', depthRange: '28–40 m', noteDe: 'Eines der bekanntesten Wracks der Adria (Passagierdampfer, 1914) vor Rovinj – nur mit lizenziertem Guide.', noteEn: 'One of the Adriatic’s most famous wrecks (passenger steamer, 1914) off Rovinj – licensed dive centre required.' },
  { id: 'med-hr-kornaten', name: 'Kornaten · Mana Steilwand', region: 'Kroatien · Dalmatien', lat: 43.8005, lon: 15.2655, siteType: 'wall', depthRange: '8–40 m', noteDe: 'Spektakuläre rote Gorgonien-Steilwand im Nationalpark Kornaten mit sehr guter Sicht.', noteEn: 'Dramatic red-gorgonian wall in Kornati National Park with excellent visibility.' },
  { id: 'med-hr-vis-b17', name: 'Vis · B-17 Wrack', region: 'Kroatien · Dalmatien', lat: 43.0218, lon: 16.2192, siteType: 'wreck', depthRange: '65–72 m', noteDe: 'Sehr gut erhaltener B-17-Bomber (Tieftauch-/Tec-Platz) vor der Insel Vis.', noteEn: 'Remarkably preserved B-17 bomber (deep/tech dive) off the island of Vis.' },
  { id: 'med-mt-blue-hole', name: 'Blue Hole (Gozo)', region: 'Malta & Gozo', lat: 36.0532, lon: 14.1885, siteType: 'cave', depthRange: '5–30 m', noteDe: 'Natürlicher Fels-Schacht mit Bogen ins offene Meer, Kamin und kristallklarem Wasser.', noteEn: 'Natural limestone sinkhole with an archway to the open sea, chimney and crystal-clear water.' },
  { id: 'med-mt-um-el-faroud', name: 'Um El Faroud', region: 'Malta & Gozo', lat: 35.8195, lon: 14.4488, siteType: 'wreck', depthRange: '18–36 m', noteDe: '115 m langer Tanker (künstliches Riff) vor Wied iz-Zurrieq mit Barrakudas und Makrelen.', noteEn: '115 m tanker wreck (artificial reef) off Wied iz-Zurrieq with barracudas and jacks.' },
  // ROTES MEER
  { id: 'rs-ras-mohammed', name: 'Ras Mohammed · Shark & Yolanda Reef', region: 'Rotes Meer · Sinai', lat: 27.7218, lon: 34.2592, siteType: 'wall', depthRange: '10–35 m', noteDe: 'Weltklasse-Drift an zwei Steilwand-Riffen mit riesigen Fischschwärmen und der Ladung der Yolanda.', noteEn: 'World-class drift along twin drop-offs with massive fish schools and the Yolanda cargo.' },
  { id: 'rs-thistlegorm', name: 'SS Thistlegorm', region: 'Rotes Meer · Sinai', lat: 27.8142, lon: 33.9205, siteType: 'wreck', depthRange: '16–32 m', noteDe: 'Berühmtestes Wrack im Roten Meer (1941) mit Motorrädern, LKWs und starker Strömung.', noteEn: 'Most famous wreck in the Red Sea (1941) with motorcycles, trucks and brisk currents.' },
  { id: 'rs-elphinstone', name: 'Elphinstone Reef', region: 'Rotes Meer · Marsa Alam', lat: 25.3088, lon: 34.8602, siteType: 'wall', depthRange: '12–40 m', noteDe: 'Langgezogenes Aussenriff mit starken Strömungen, Weichkorallen, Weiss-Spitzen-Hochseehaien und Hammerhaien.', noteEn: 'Elongated offshore reef with strong currents, soft corals, oceanic whitetips and hammerheads.' },
  { id: 'rs-brothers', name: 'Brothers Islands (Big Brother)', region: 'Rotes Meer · Offshore', lat: 26.3135, lon: 34.8442, siteType: 'wall', depthRange: '10–40 m', noteDe: 'Abgelegenes Offshore-Riff mit den Wracks Numidia & Aida, Fuchshaien und Grauen Riffhaien.', noteEn: 'Remote offshore reef with the Numidia & Aida wrecks, thresher sharks and grey reef sharks.' },
  { id: 'rs-daedalus', name: 'Daedalus Reef', region: 'Rotes Meer · Offshore', lat: 24.9232, lon: 35.8595, siteType: 'wall', depthRange: '12–40 m', noteDe: 'Grosses Offshore-Riff mit Leuchtturm – bekannt für Hammerhai-Schulen an der Nordspitze.', noteEn: 'Large offshore reef with lighthouse – famed for schooling hammerheads at the north plateau.' },
  { id: 'rs-abu-nuhas', name: 'Abu Nuhas (Giannis D)', region: 'Rotes Meer · Hurghada', lat: 27.5768, lon: 33.9242, siteType: 'wreck', depthRange: '10–27 m', noteDe: 'Berühmtes Wrack-Riff mit vier Frachtern (Giannis D, Carnatic, Chrisoula K, Kimon M).', noteEn: 'Famous wreck reef home to four cargo ships (Giannis D, Carnatic, Chrisoula K, Kimon M).' },
]

export function searchDiveSites(query: string, limit = 6): DiveSite[] {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  const matches = CURATED_DIVE_SITES.filter(
    (s) => s.name.toLowerCase().includes(q) || s.region.toLowerCase().includes(q)
  )
  matches.sort((a, b) => {
    const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1
    const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1
    if (aStarts !== bStarts) return aStarts - bStarts
    return a.name.localeCompare(b.name)
  })
  return matches.slice(0, limit)
}

const OVERPASS_CACHE_PREFIX = 'marine:dive-osm-v1:'
const OVERPASS_TTL_MS = 12 * 60 * 60 * 1000
const memOverpass = new Map<string, { fetchedAt: number; sites: DiveSite[] }>()

export async function fetchOverpassDiveSites(bounds: {
  south: number
  west: number
  north: number
  east: number
}): Promise<DiveSite[]> {
  if (bounds.north - bounds.south > 3.2 || bounds.east - bounds.west > 3.2) return []

  const key =
    OVERPASS_CACHE_PREFIX +
    [bounds.south, bounds.west, bounds.north, bounds.east].map((v) => (Math.round(v * 4) / 4).toFixed(2)).join(',')

  const mem = memOverpass.get(key)
  if (mem && Date.now() - mem.fetchedAt <= OVERPASS_TTL_MS) return mem.sites

  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw) as { fetchedAt: number; sites: DiveSite[] }
      if (parsed && Date.now() - parsed.fetchedAt <= OVERPASS_TTL_MS) {
        memOverpass.set(key, parsed)
        return parsed.sites
      }
    }
  } catch {}

  const bbox = bounds.south.toFixed(3) + ',' + bounds.west.toFixed(3) + ',' + bounds.north.toFixed(3) + ',' + bounds.east.toFixed(3)
  const query =
    '[out:json][timeout:10];(' +
    'node["sport"="scuba_diving"]["name"](' + bbox + ');' +
    'node["seamark:type"="wreck"]["name"](' + bbox + ');' +
    ');out body 30;'

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query),
    })
    if (!res.ok) return []
    const json = await res.json()
    const els: Array<{ id: number; lat?: number; lon?: number; tags?: Record<string, string> }> = json.elements ?? []
    const sites: DiveSite[] = []
    for (const el of els) {
      if (el.lat == null || el.lon == null || !el.tags?.name) continue
      const isWreck = el.tags['seamark:type'] === 'wreck' || /wreck|wrack|relitto/i.test(el.tags.name)
      const depth = el.tags['scuba_diving:maxdepth'] || el.tags['depth'] || ''
      sites.push({
        id: 'osm-dive-' + el.id,
        name: el.tags.name,
        region: 'OpenStreetMap',
        lat: el.lat,
        lon: el.lon,
        siteType: isWreck ? 'wreck' : 'reef',
        depthRange: depth ? depth + ' m' : '–',
        noteDe: el.tags.description || 'Tauchplatz aus OpenStreetMap.',
        noteEn: el.tags.description || 'Dive site from OpenStreetMap.',
        source: 'osm',
      })
    }
    const entry = { fetchedAt: Date.now(), sites }
    memOverpass.set(key, entry)
    try {
      localStorage.setItem(key, JSON.stringify(entry))
    } catch {}
    return sites
  } catch {
    return []
  }
}
