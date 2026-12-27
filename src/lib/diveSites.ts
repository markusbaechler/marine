// Kuratierte bekannte Tauchplätze mit Taucher-Briefing, Tiefenprofil & Highlights + OSM-Overpass-Fallback
import type { Lang } from './i18n'

export type DiveSiteType = 'thila' | 'reef' | 'wreck' | 'wall' | 'channel' | 'cave'
export type DiveDifficulty = 'beginner' | 'intermediate' | 'advanced'
export type CurrentExposure = 'low' | 'medium' | 'high'
export type AtollSide = 'east' | 'west' | 'channel' | 'open'
export type ReefShape = 'thila' | 'wall' | 'channel' | 'canyon' | 'corner' | 'wreck'

export interface DiveSite {
  id: string
  name: string
  region: string
  lat: number
  lon: number
  siteType: DiveSiteType
  depthRange: string
  topDepthM: number
  maxDepthM: number
  difficulty: DiveDifficulty
  currentExposure: CurrentExposure
  atollSide?: AtollSide
  reefShape?: ReefShape
  reefAxisDeg?: number
  highlightsDe: string[]
  highlightsEn: string[]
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

export function difficultyLabel(diff: DiveDifficulty, lang: Lang = 'de'): string {
  const map: Record<DiveDifficulty, [string, string]> = {
    beginner: ['Anfänger', 'Beginner'],
    intermediate: ['Fortgeschritten', 'Intermediate'],
    advanced: ['Erfahren', 'Advanced'],
  }
  return map[diff][lang === 'de' ? 0 : 1]
}

export const CURATED_DIVE_SITES: DiveSite[] = [
  // MALEDIVEN – SOUTH ARI ATOLL (inkl. Dhigurah & Dhangethi Region)
  { id: 'mv-sa-dhangethi-thila', reefShape: 'thila', reefAxisDeg: 25, name: 'Dhangethi Thila', region: 'South Ari Atoll', lat: 3.5752, lon: 72.9428, siteType: 'thila', depthRange: '12–30 m', topDepthM: 12, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Weichkorallen', 'Füsiliere', 'Graue Riffhaie', 'Adlerrochen'], highlightsEn: ['Soft corals', 'Fusiliers', 'Grey reef sharks', 'Eagle rays'], noteDe: 'Fischreiche Unterwasser-Kuppe vor Dhangethi mit Überhängen und farbenfrohen Weichkorallen. Bei einströmendem Wasser sammeln sich Füsiliere, Schnapper und Riffhaie an der Luv-Kante.', noteEn: 'Fish-rich pinnacle off Dhangethi with overhangs and lush soft corals. On incoming flow, fusiliers, snappers and reef sharks gather on the up-current edge.' },
  { id: 'mv-sa-hudhu-thila', name: 'Hudhu Thila', region: 'South Ari Atoll', lat: 3.5695, lon: 72.9418, siteType: 'thila', depthRange: '10–28 m', topDepthM: 10, maxDepthM: 28, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Fächerkorallen', 'Schildkröten', 'Glasbarsche', 'Überhänge'], highlightsEn: ['Sea fans', 'Turtles', 'Glassfish', 'Overhangs'], noteDe: 'Kompakte Thila zwischen Dhangethi und Thinfushi mit schönen Überhängen, Fächerkorallen und entspanntem Riffdach zum Austauchen.', noteEn: 'Compact pinnacle between Dhangethi and Thinfushi with scenic overhangs, sea fans and a comfortable top reef for safety stops.' },
  { id: 'mv-sa-thinfushi-ethere-thila', name: 'Thinfushi Ethere Thila', region: 'South Ari Atoll', lat: 3.5625, lon: 72.9408, siteType: 'thila', depthRange: '10–28 m', topDepthM: 10, maxDepthM: 28, difficulty: 'beginner', currentExposure: 'low', atollSide: 'east', highlightsDe: ['Geschützte Innen-Thila', 'Glasfische', 'Schnapper', 'Schildkröten'], highlightsEn: ['Sheltered inner thila', 'Glassfish', 'Snappers', 'Turtles'], noteDe: 'Etwas geschütztere Innenriff-Thila nördlich von Broken Rock – ideal auch wenn der Hauptkanal stark zieht. Viele Glasfische und Karettschildkröten.', noteEn: 'More sheltered inner-reef thila north of Broken Rock – great option when the main channel runs strong. Rich in glassfish and hawksbill turtles.' },
  { id: 'mv-sa-kudarah-thila', reefShape: 'thila', reefAxisDeg: 35, name: 'Kudarah Thila', region: 'South Ari Atoll', lat: 3.5582, lon: 72.9122, siteType: 'thila', depthRange: '14–30 m', topDepthM: 14, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'east', highlightsDe: ['Meeresschutzgebiet', 'Blaustreifen-Schnapper', 'Korallenbogen', 'Graue Riffhaie'], highlightsEn: ['Marine Protected Area', 'Blue-striped snappers', 'Coral arch', 'Grey reef sharks'], noteDe: 'Eines der berühmtesten Schutzgebiete der Malediven: dichte Wolken aus Blaustreifen-Schnappern, ein farbenfroher Durchschwimm-Bogen und Riffhaie. Zügig auf 14 m abtauchen – Strömung oft kräftig.', noteEn: 'One of the Maldives’ most iconic MPAs: dense clouds of blue-striped snappers, a vibrant swim-through arch and reef sharks. Negative entry to 14 m recommended in brisk flow.' },
  { id: 'mv-sa-broken-rock', reefShape: 'canyon', reefAxisDeg: 15, name: 'Broken Rock', region: 'South Ari Atoll', lat: 3.5542, lon: 72.9378, siteType: 'thila', depthRange: '12–30 m', topDepthM: 12, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'high', atollSide: 'east', highlightsDe: ['Riff-Canyon (Riss)', 'Fächerkorallen', 'Napoleon', 'Schildkröten'], highlightsEn: ['Reef canyon split', 'Sea fans', 'Napoleon wrasse', 'Turtles'], noteDe: 'Markanter tiefer Canyon, der die Thila komplett teilt. Bei mässiger Strömung ein Traum-Durchtauchgang zwischen riesigen Fächerkorallen – bei starker Strömung aussen herum driften.', noteEn: 'Iconic deep canyon splitting the pinnacle in two. Unforgettable swim-through past giant sea fans in moderate flow; drift the outer walls when current peaks.' },
  { id: 'mv-sa-dhigurah-thila', reefShape: 'thila', reefAxisDeg: 20, name: 'Dhigurah Thila', region: 'South Ari Atoll', lat: 3.5478, lon: 72.9355, siteType: 'thila', depthRange: '12–28 m', topDepthM: 12, maxDepthM: 28, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Adlerrochen', 'Makrelen', 'Weichkorallen', 'Riffhaie'], highlightsEn: ['Eagle rays', 'Trevallies', 'Soft corals', 'Reef sharks'], noteDe: 'Langgezogene Thila direkt nördlich von Dhigurah. An der Strömungskante patrouillieren Adlerrochen und jagende Makrelen; auf der Leeseite ruhiges Austauchen.', noteEn: 'Elongated thila just north of Dhigurah. Eagle rays and hunting trevallies patrol the current edge, with an easy leeward finish.' },
  { id: 'mv-sa-dhigurah-arches', reefShape: 'wall', reefAxisDeg: 30, name: 'Dhigurah Arches', region: 'South Ari Atoll', lat: 3.5392, lon: 72.9188, siteType: 'cave', depthRange: '10–26 m', topDepthM: 10, maxDepthM: 26, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Durchschwimm-Bögen', 'Leuchtende Weichkorallen', 'Walhai-Zone', 'Schildkröten'], highlightsEn: ['Swim-through arches', 'Vibrant soft corals', 'Whale shark zone', 'Turtles'], noteDe: 'Spektakuläre Unterwasser-Bögen und Überhänge an der Nordwest-Spitze von Dhigurah. Die Decken sind dicht mit gelben und violetten Weichkorallen bewachsen.', noteEn: 'Spectacular underwater arches and overhangs off Dhigurah’s NW tip, ceilings draped in yellow and purple soft corals.' },
  { id: 'mv-sa-dhigurah-corner', reefShape: 'corner', reefAxisDeg: 28, name: 'Dhigurah Corner', region: 'South Ari Atoll', lat: 3.5432, lon: 72.9348, siteType: 'wall', depthRange: '8–30 m', topDepthM: 8, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Steilkante', 'Adlerrochen', 'Graue Riffhaie', 'Füsiliere'], highlightsEn: ['Drop-off corner', 'Eagle rays', 'Grey reef sharks', 'Fusiliers'], noteDe: 'Markante Riff-Ecke direkt vor der Nordost-Küste von Dhigurah – tolle Drift-Strecke mit guten Chancen auf Adlerrochen und Riffhaie im Blauwasser.', noteEn: 'Distinct reef corner right off Dhigurah’s NE tip – rewarding drift with regular eagle rays and reef sharks in the blue.' },
  { id: 'mv-sa-dhigurah-beyru', reefShape: 'wall', reefAxisDeg: 28, name: 'Dhigurah Beyru (Whale Shark Reef)', region: 'South Ari Atoll', lat: 3.5165, lon: 72.9205, siteType: 'reef', depthRange: '6–28 m', topDepthM: 6, maxDepthM: 28, difficulty: 'beginner', currentExposure: 'low', atollSide: 'east', highlightsDe: ['Walhai-Korridor', 'Aussenriff', 'Mantas', 'Entspannter Drift'], highlightsEn: ['Whale shark corridor', 'Outer reef', 'Mantas', 'Relaxed drift'], noteDe: 'Schönes Aussenriff entlang der Insel Dhigurah im Übergang zum Walhai-Schutzgebiet (SAMPA) – immer wieder Blick ins Blauwasser werfen!', noteEn: 'Scenic outer reef running along Dhigurah towards the SAMPA whale shark sanctuary – keep an eye on the blue!' },
  { id: 'mv-sa-kuda-rah-kandu', reefShape: 'channel', reefAxisDeg: 110, name: 'Kuda Rah Kandu', region: 'South Ari Atoll', lat: 3.5515, lon: 72.9245, siteType: 'channel', depthRange: '14–30 m', topDepthM: 14, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'channel', highlightsDe: ['Hai-Kanal', 'Adlerrochen', 'Grossfisch', 'Strömungshaken'], highlightsEn: ['Shark channel', 'Eagle rays', 'Pelagics', 'Reef hook dive'], noteDe: 'Strömungsreicher Kanal zwischen Kudarah und Dhigurah. Bei eingehender Flut an der Kanal-Kante einhaken und Graue Riffhaie sowie Adlerrochen beobachten.', noteEn: 'Current-swept channel between Kudarah and Dhigurah. Hook in on the mouth during incoming tide for grey reef sharks and eagle rays.' },
  { id: 'mv-sa-maaya-thila', name: 'Maaya Thila', region: 'South Ari Atoll', lat: 4.0725, lon: 72.8858, siteType: 'thila', depthRange: '6–30 m', topDepthM: 6, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Weissspitzen-Riffhaie', 'Nachttauch-Klassiker', 'Barrakudas', 'Stachelrochen'], highlightsEn: ['Whitetip reef sharks', 'Night dive classic', 'Barracudas', 'Stingrays'], noteDe: 'Legendäre Haie-Thila für Tag- und Nachttauchgänge: kompakte Kuppe, die sich in einem Tauchgang umrunden lässt, voller Riffhaie und jagender Makrelen.', noteEn: 'Legendary shark pinnacle for day and night dives: compact enough to circumnavigate in one dive, packed with reef sharks and hunting trevallies.' },
  { id: 'mv-sa-fish-head', name: 'Fish Head (Mushimasmingili Thila)', region: 'South Ari Atoll', lat: 3.9378, lon: 72.9152, siteType: 'thila', depthRange: '10–30 m', topDepthM: 10, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'east', highlightsDe: ['Graue Riffhaie', 'Treppen-Überhänge', 'Füsilier-Wolken', 'Schutzgebiet'], highlightsEn: ['Grey reef sharks', 'Terraced overhangs', 'Fusilier clouds', 'Protected MPA'], noteDe: 'Klassiker im Ari-Atoll mit treppenförmigen Überhängen, vielen Grauen Riffhaien und riesigen Füsilier-Schwärmen an der Luv-Kante.', noteEn: 'Classic Ari Atoll pinnacle with terraced overhangs, numerous grey reef sharks and huge fusilier schools on the up-current edge.' },
  { id: 'mv-sa-vilamendhoo-thila', name: 'Vilamendhoo Thila', region: 'South Ari Atoll', lat: 3.6275, lon: 72.9635, siteType: 'thila', depthRange: '10–30 m', topDepthM: 10, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Adlerrochen', 'Schnapper', 'Korallenblöcke', 'Drift'], highlightsEn: ['Eagle rays', 'Snappers', 'Coral heads', 'Drift dive'], noteDe: 'Abwechslungsreiche Strömungs-Thila nahe Vilamendhoo mit Adlerrochen, bunten Korallenblöcken und gutem Schutz auf der Leeseite.', noteEn: 'Varied drift thila near Vilamendhoo with eagle rays, colourful coral heads and a sheltered leeward side.' },
  { id: 'mv-sa-radhdhiggaa-thila', name: 'Radhdhiggaa Thila', region: 'South Ari Atoll', lat: 3.7248, lon: 72.7715, siteType: 'thila', depthRange: '10–28 m', topDepthM: 10, maxDepthM: 28, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'west', highlightsDe: ['Weichkorallen', 'Schildkröten', 'Makro-Paradies', 'Überhänge'], highlightsEn: ['Soft corals', 'Turtles', 'Macro paradise', 'Overhangs'], noteDe: 'Farbenprächtige Weichkorallen-Thila im Westen des South Ari Atolls mit Schildkröten, Fangschreckenkrebsen und tollem Lichtspiel.', noteEn: 'Vibrant soft-coral thila in western South Ari Atoll with turtles, mantis shrimp and great light.' },
  { id: 'mv-sa-five-rocks', name: 'Five Rocks', region: 'South Ari Atoll', lat: 3.6225, lon: 72.9195, siteType: 'thila', depthRange: '12–30 m', topDepthM: 12, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Fünf Korallen-Türme', 'Mini-Canyons', 'Schwarmfisch', 'Weichkorallen'], highlightsEn: ['Five coral spires', 'Mini canyons', 'Schooling fish', 'Soft corals'], noteDe: 'Fünf markante Korallen-Felsformationen mit schmalen Schluchten, Überhängen und dichtem Schwarmfisch dazwischen.', noteEn: 'Five distinct coral spires with narrow gullies, overhangs and dense schooling fish weaving between them.' },
  { id: 'mv-sa-sun-island-outreef', name: 'Sun Island Outreef', region: 'South Ari Atoll', lat: 3.4795, lon: 72.8025, siteType: 'reef', depthRange: '8–30 m', topDepthM: 8, maxDepthM: 30, difficulty: 'beginner', currentExposure: 'low', atollSide: 'west', highlightsDe: ['Walhai-Zone (SAMPA)', 'Mantas', 'Schildkröten', 'Aussenriff'], highlightsEn: ['Whale shark zone (SAMPA)', 'Mantas', 'Turtles', 'Outer reef'], noteDe: 'Südliches Aussenriff im Walhai-Korridor (SAMPA) – entspannter Drift mit regelmässigen Walhai- und Manta-Sichtungen.', noteEn: 'Southern outer reef inside the SAMPA whale shark corridor – relaxed drift with regular whale shark and manta sightings.' },
  { id: 'mv-sa-lux-house-reef', name: 'LUX* South Ari House Reef', region: 'South Ari Atoll', lat: 3.4735, lon: 72.8115, siteType: 'reef', depthRange: '5–22 m', topDepthM: 5, maxDepthM: 22, difficulty: 'beginner', currentExposure: 'low', atollSide: 'east', highlightsDe: ['Flaches Riffdach', 'Walhai-Nähe', 'Schildkröten', 'Anfänger-freundlich'], highlightsEn: ['Shallow top reef', 'Near whale sharks', 'Turtles', 'Beginner friendly'], noteDe: 'Leicht zu betauchendes Riff im Süden des Atolls mit flachem Korallengarten, Schildkröten und guter Sicht.', noteEn: 'Easy southern atoll reef with a shallow coral garden, turtles and clear water.' },
  { id: 'mv-sa-maamigili-beyru', name: 'Maamigili Beyru (Whale Shark Point)', region: 'South Ari Atoll', lat: 3.4655, lon: 72.8425, siteType: 'reef', depthRange: '8–28 m', topDepthM: 8, maxDepthM: 28, difficulty: 'beginner', currentExposure: 'low', atollSide: 'east', highlightsDe: ['Walhai-Hotspot', 'SAMPA Schutzgebiet', 'Adlerrochen', 'Blauwasser-Drift'], highlightsEn: ['Whale shark hotspot', 'SAMPA sanctuary', 'Eagle rays', 'Blue-water drift'], noteDe: 'Bekanntester Walhai-Abschnitt der Malediven entlang des Süd-Aussenriffs vor Maamigili. Abstand & Schutzregeln (min. 3 m) einhalten.', noteEn: 'Most famous whale shark stretch in the Maldives along Maamigili’s outer reef. Respect SAMPA distance rules (min 3 m).' },
  { id: 'mv-sa-rangali-madivaru', name: 'Manta Point (Rangali Madivaru)', region: 'South Ari Atoll', lat: 3.6192, lon: 72.7115, siteType: 'reef', depthRange: '8–22 m', topDepthM: 8, maxDepthM: 22, difficulty: 'beginner', currentExposure: 'medium', atollSide: 'west', highlightsDe: ['Manta-Putzerstation', 'Dez–Apr Top-Saison', 'Riffplateau', 'Adlerrochen'], highlightsEn: ['Manta cleaning station', 'Prime Dec–Apr', 'Reef plateau', 'Eagle rays'], noteDe: 'Berühmte Manta-Putzerstation am Westrand des South Ari Atolls – im Nordost-Monsun (Dez–Apr) ziehen Mantas direkt über die Putzerblöcke.', noteEn: 'Renowned manta cleaning station on South Ari’s western rim – during NE monsoon (Dec–Apr) mantas hover right over the cleaning blocks.' },
  { id: 'mv-sa-hukuru-elhi-faru', name: 'Hukuru Elhi Faru', region: 'South Ari Atoll', lat: 3.5162, lon: 72.7692, siteType: 'reef', depthRange: '8–25 m', topDepthM: 8, maxDepthM: 25, difficulty: 'beginner', currentExposure: 'low', atollSide: 'west', highlightsDe: ['Manta-Putzerstation', 'Riffplateau', 'Adlerrochen', 'Ruhiger Drift'], highlightsEn: ['Manta cleaning station', 'Reef plateau', 'Eagle rays', 'Gentle drift'], noteDe: 'Schöne Manta-Putzerstation im Südwesten mit entspanntem Riffplateau, Adlerrochen und viel Schwarmfisch.', noteEn: 'Lovely manta cleaning station in the southwest with an easy reef plateau, eagle rays and schooling fish.' },
  { id: 'mv-sa-machchafushi-wreck', reefShape: 'wreck', reefAxisDeg: 40, name: 'Machchafushi Wreck', region: 'South Ari Atoll', lat: 3.5912, lon: 72.8935, siteType: 'wreck', depthRange: '12–30 m', topDepthM: 12, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'low', atollSide: 'east', highlightsDe: ['Frachter Kudimaa', 'Aufrecht liegend', 'Fledermausfische', 'Steinfische'], highlightsEn: ['Kudimaa cargo wreck', 'Sitting upright', 'Batfish', 'Stonefish'], noteDe: 'Aufrecht liegendes 52-m-Frachter-Wrack (Kudimaa) nahe Machchafushi – stark bewachsen, grosse Fledermausfische und tolle Fotomotive.', noteEn: 'Upright 52 m cargo wreck (Kudimaa) near Machchafushi – heavily encrusted with batfish and great photo ops.' },
  { id: 'mv-sa-ranveli-rock', name: 'Ranveli Rock', region: 'South Ari Atoll', lat: 3.6352, lon: 72.9362, siteType: 'thila', depthRange: '10–28 m', topDepthM: 10, maxDepthM: 28, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Steile Wände', 'Anemonen', 'Muränen', 'Gute Sicht'], highlightsEn: ['Steep walls', 'Anemones', 'Moray eels', 'Clear water'], noteDe: 'Kompakte Thila mit steilen Wänden, bunten Anemonenfeldern, Muränen und schönem Lichtspiel am Riffdach.', noteEn: 'Compact pinnacle with steep walls, colourful anemone beds, morays and great top-reef light.' },
  { id: 'mv-sa-panettone', name: 'Panettone (Kalhahandi Huraa)', region: 'South Ari Atoll', lat: 3.8768, lon: 72.7425, siteType: 'channel', depthRange: '10–30 m', topDepthM: 10, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'west', highlightsDe: ['Mantas', 'Graue Riffhaie', 'Kanal-Drift', 'Strömungshaken'], highlightsEn: ['Mantas', 'Grey reef sharks', 'Channel drift', 'Reef hook'], noteDe: 'Abwechslungsreicher Kanal-Tauchplatz mit Mantas, Grauen Riffhaien und kräftiger Strömung an der Kante.', noteEn: 'Exciting channel dive with mantas, grey reef sharks and brisk current along the drop-off.' },
  { id: 'mv-sa-moofushi-kandu', name: 'Moofushi Kandu', region: 'South Ari Atoll', lat: 3.8845, lon: 72.7285, siteType: 'channel', depthRange: '12–30 m', topDepthM: 12, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'west', highlightsDe: ['Manta-Kanal', 'Grossfisch', 'Riffhaie', 'Adlerrochen'], highlightsEn: ['Manta channel', 'Pelagics', 'Reef sharks', 'Eagle rays'], noteDe: 'Einer der besten Manta- und Grossfisch-Kanäle im westlichen Ari-Atoll, besonders stark bei eingehender Strömung.', noteEn: 'One of the finest manta and pelagic channels in western Ari Atoll, best on incoming current.' },
  // MALEDIVEN – WEITERE ATOLLE
  { id: 'mv-nm-banana-reef', name: 'Banana Reef', region: 'North Malé Atoll', lat: 4.2412, lon: 73.5325, siteType: 'reef', depthRange: '5–30 m', topDepthM: 5, maxDepthM: 30, difficulty: 'beginner', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Schutzgebiet', 'Überhänge', 'Schnapper-Schwärme', 'Schluchten'], highlightsEn: ['Protected MPA', 'Overhangs', 'Snapper schools', 'Gullies'], noteDe: 'Erstes geschütztes Tauchgebiet der Malediven: markante Überhänge, Schluchten und grosse Gelbstreifen-Schnapper-Schwärme.', noteEn: 'First protected dive site in the Maldives: dramatic overhangs, gullies and huge yellow-striped snapper schools.' },
  { id: 'mv-nm-hp-reef', name: 'HP Reef (Girifushi Thila)', region: 'North Malé Atoll', lat: 4.3168, lon: 73.5752, siteType: 'thila', depthRange: '10–30 m', topDepthM: 10, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'east', highlightsDe: ['Blaue Weichkorallen', 'Vertikaler Kamin', 'Grossfisch', 'Starke Strömung'], highlightsEn: ['Blue soft corals', 'Vertical chimney', 'Pelagics', 'Strong current'], noteDe: 'Berühmt für leuchtend blaue Weichkorallen, einen vertikalen Kamin und sportliche Strömung.', noteEn: 'Famous for electric-blue soft corals, a vertical chimney swim-through and brisk current.' },
  { id: 'mv-nm-lankan-manta', name: 'Manta Point (Lankan Finolhu)', region: 'North Malé Atoll', lat: 4.2875, lon: 73.5625, siteType: 'reef', depthRange: '8–22 m', topDepthM: 8, maxDepthM: 22, difficulty: 'beginner', currentExposure: 'medium', atollSide: 'east', highlightsDe: ['Manta-Putzerstation', 'Mai–Nov Top-Saison', 'Schildkröten', 'Korallenblöcke'], highlightsEn: ['Manta cleaning station', 'Prime May–Nov', 'Turtles', 'Coral blocks'], noteDe: 'Beliebte Manta-Putzerstation am Ostrand des Nord-Malé-Atolls (v. a. Südwest-Monsun Mai–Nov).', noteEn: 'Popular manta cleaning station on North Malé’s eastern rim (prime SW monsoon May–Nov).' },
  { id: 'mv-sm-kandooma-thila', name: 'Kandooma Thila', region: 'South Malé Atoll', lat: 3.9035, lon: 73.4755, siteType: 'thila', depthRange: '14–30 m', topDepthM: 14, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'channel', highlightsDe: ['Graue Riffhaie', 'Adlerrochen', 'Grüne Schildkröten', 'Strömungshaken'], highlightsEn: ['Grey reef sharks', 'Eagle rays', 'Green turtles', 'Reef hook'], noteDe: 'Grossfisch-Thila im Kandooma-Kanal: Graue Riffhaie, Adlerrochen und grüne Schildkröten – oft sehr starke Strömung.', noteEn: 'Big-fish pinnacle in Kandooma Channel: grey reef sharks, eagle rays and green turtles – often strong flow.' },
  { id: 'mv-ra-madivaru', name: 'Rasdhoo Madivaru (Hammerhead Point)', region: 'Rasdhoo Atoll', lat: 4.2632, lon: 73.0052, siteType: 'wall', depthRange: '15–35 m', topDepthM: 15, maxDepthM: 35, difficulty: 'advanced', currentExposure: 'high', atollSide: 'east', highlightsDe: ['Hammerhaie', 'Frühmorgens', 'Blauwasser', 'Steilkante'], highlightsEn: ['Hammerheads', 'Early morning', 'Blue water', 'Drop-off'], noteDe: 'Frühmorgendlicher Blauwasser-Tauchgang auf Hammerhaie und Riffhaie an der Aussenkante.', noteEn: 'Early-morning blue-water dive for scalloped hammerheads and reef sharks off the outer drop-off.' },
  { id: 'mv-baa-hanifaru', name: 'Hanifaru Bay', region: 'Baa Atoll (UNESCO)', lat: 5.1715, lon: 73.1458, siteType: 'reef', depthRange: '5–18 m', topDepthM: 5, maxDepthM: 18, difficulty: 'beginner', currentExposure: 'low', atollSide: 'east', highlightsDe: ['UNESCO-Schutzzone', 'Manta-Ansammlungen', 'Walhaie', 'Nur Schnorcheln'], highlightsEn: ['UNESCO sanctuary', 'Manta aggregations', 'Whale sharks', 'Snorkel only'], noteDe: 'UNESCO-Biosphärenreservat (Schnorchel-Schutzzone) – weltberühmt für riesige Manta-Ansammlungen.', noteEn: 'UNESCO Biosphere Reserve (snorkel-only sanctuary) – world-famous for manta aggregations.' },
  { id: 'mv-vv-alimathaa', name: 'Alimathaa House Reef', region: 'Vaavu Atoll', lat: 3.5955, lon: 73.4978, siteType: 'reef', depthRange: '8–20 m', topDepthM: 8, maxDepthM: 20, difficulty: 'beginner', currentExposure: 'low', atollSide: 'east', highlightsDe: ['Ammenhaie', 'Nachttauch-Ikone', 'Stachelrochen', 'Makrelen'], highlightsEn: ['Nurse sharks', 'Night dive icon', 'Stingrays', 'Trevallies'], noteDe: 'Weltbekannter Nachttauchplatz mit Dutzenden Ammenhaien, Stachelrochen und grossen Makrelen.', noteEn: 'World-famous night dive with dozens of nurse sharks, stingrays and giant trevallies.' },
  { id: 'mv-vv-miyaru-kandu', name: 'Miyaru Kandu', region: 'Vaavu Atoll', lat: 3.5882, lon: 73.4935, siteType: 'channel', depthRange: '14–30 m', topDepthM: 14, maxDepthM: 30, difficulty: 'advanced', currentExposure: 'high', atollSide: 'channel', highlightsDe: ['Hai-Kanal', 'Graue Riffhaie', 'Adlerrochen', 'Strömungshaken'], highlightsEn: ['Shark channel', 'Grey reef sharks', 'Eagle rays', 'Reef hook'], noteDe: 'Klassischer Hai-Kanal im Vaavu-Atoll – bei eingehender Strömung patrouillieren viele Graue Riffhaie an der Kante.', noteEn: 'Classic shark channel in Vaavu Atoll – grey reef sharks patrol the mouth on incoming current.' },
  // MITTELMEER
  { id: 'med-elba-scoglietto', name: 'Scoglietto (Elba)', region: 'Elba · Mittelmeer', lat: 42.8265, lon: 10.3268, siteType: 'reef', depthRange: '5–35 m', topDepthM: 5, maxDepthM: 35, difficulty: 'beginner', currentExposure: 'low', atollSide: 'open', highlightsDe: ['Meeresschutzgebiet', 'Zackenbarsche', 'Barrakudas', 'Zahnbrassen'], highlightsEn: ['Marine reserve', 'Dusky groupers', 'Barracudas', 'Dentex'], noteDe: 'Meeresschutzgebiet direkt vor Portoferraio: zutrauliche Zackenbarsche, Barrakudas und Zahnbrassen in klarem Wasser.', noteEn: 'Marine reserve right off Portoferraio: friendly groupers, barracudas and dentex in clear water.' },
  { id: 'med-elba-pomonte', name: 'Relitto di Pomonte (Elviscot)', region: 'Elba · Mittelmeer', lat: 42.7422, lon: 10.1205, siteType: 'wreck', depthRange: '3–13 m', topDepthM: 3, maxDepthM: 13, difficulty: 'beginner', currentExposure: 'low', atollSide: 'open', highlightsDe: ['Frachter-Wrack (1972)', 'Flachwasser', 'Klare Sicht', 'Foto-Spot'], highlightsEn: ['Cargo wreck (1972)', 'Shallow water', 'Clear visibility', 'Photo spot'], noteDe: 'Sehr gut zugängliches Frachter-Wrack (1972 gesunken) in kristallklarem Flachwasser vor Pomonte.', noteEn: 'Easily accessible cargo wreck (sunk 1972) in crystal-clear shallow water off Pomonte.' },
  { id: 'med-mal-cabrera', name: 'Cabrera · Cova Blava', region: 'Mallorca · Balearen', lat: 39.1528, lon: 2.9482, siteType: 'cave', depthRange: '6–25 m', topDepthM: 6, maxDepthM: 25, difficulty: 'intermediate', currentExposure: 'low', atollSide: 'open', highlightsDe: ['Nationalpark', 'Blaue Grotte', 'Zackenbarsche', 'Bewilligung nötig'], highlightsEn: ['National park', 'Blue grotto', 'Groupers', 'Permit required'], noteDe: 'Nationalpark-Archipel südlich von Mallorca mit leuchtend blauer Grotte und reichem Fischbestand.', noteEn: 'National park archipelago south of Mallorca with glowing blue grotto and abundant fish.' },
  { id: 'med-mal-dragonera', name: 'Sa Dragonera · La Trapa', region: 'Mallorca · Balearen', lat: 39.5855, lon: 2.3185, siteType: 'wall', depthRange: '10–32 m', topDepthM: 10, maxDepthM: 32, difficulty: 'intermediate', currentExposure: 'low', atollSide: 'open', highlightsDe: ['Steilwände', 'Grotten', 'Barrakudas', 'Schutzgebiet'], highlightsEn: ['Drop-offs', 'Caverns', 'Barracudas', 'Marine reserve'], noteDe: 'Steilwände, Grotten und grosse Barrakuda-Schwärme im Schutzgebiet vor Mallorcas Westspitze.', noteEn: 'Drop-offs, caverns and large barracuda schools in the marine reserve off western Mallorca.' },
  { id: 'med-cor-lavezzi', name: 'Îles Lavezzi · Mérouville', region: 'Korsika · Bonifacio', lat: 41.3412, lon: 9.2572, siteType: 'reef', depthRange: '15–30 m', topDepthM: 15, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'open', highlightsDe: ['Granitblöcke', 'Grosse Zackenbarsche', 'Strasse von Bonifacio', 'Schutzgebiet'], highlightsEn: ['Granite boulders', 'Large groupers', 'Strait of Bonifacio', 'Reserve'], noteDe: 'Beeindruckende Granitblöcke in der Strasse von Bonifacio – berühmt für Dutzende grosse Zackenbarsche.', noteEn: 'Granite boulders in the Strait of Bonifacio – famous for dozens of large dusky groupers.' },
  { id: 'med-sar-tavolara', name: 'Tavolara · Secca del Papa', region: 'Sardinien · Mittelmeer', lat: 40.9165, lon: 9.7495, siteType: 'wall', depthRange: '15–40 m', topDepthM: 15, maxDepthM: 40, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'open', highlightsDe: ['Gorgonienwälder', 'Zackenbarsche', 'Brassen', 'Schutzgebiet'], highlightsEn: ['Gorgonian forests', 'Groupers', 'Seabream', 'Marine reserve'], noteDe: 'Top-Tauchplatz im Meeresschutzgebiet Tavolara: rote Gorgonienwälder, Zackenbarsche und Brassen.', noteEn: 'Premier site in Tavolara Marine Reserve: red gorgonian forests, groupers and seabream.' },
  { id: 'med-hr-baron-gautsch', name: 'Baron Gautsch', region: 'Kroatien · Istrien', lat: 44.9415, lon: 13.5238, siteType: 'wreck', depthRange: '28–40 m', topDepthM: 28, maxDepthM: 40, difficulty: 'advanced', currentExposure: 'low', atollSide: 'open', highlightsDe: ['Passagierdampfer (1914)', 'Adria-Ikone', 'Tieftauchgang', 'Guide-Pflicht'], highlightsEn: ['Passenger steamer (1914)', 'Adriatic icon', 'Deep dive', 'Guide required'], noteDe: 'Eines der bekanntesten Wracks der Adria (1914) vor Rovinj – nur mit lizenzierter Tauchbasis.', noteEn: 'One of the Adriatic’s most famous wrecks (1914) off Rovinj – licensed dive centre required.' },
  { id: 'med-hr-kornaten', name: 'Kornaten · Mana Steilwand', region: 'Kroatien · Dalmatien', lat: 43.8005, lon: 15.2655, siteType: 'wall', depthRange: '8–40 m', topDepthM: 8, maxDepthM: 40, difficulty: 'intermediate', currentExposure: 'low', atollSide: 'open', highlightsDe: ['Rote Gorgonien', 'Nationalpark', 'Steilwand', 'Top-Sicht'], highlightsEn: ['Red gorgonians', 'National park', 'Wall dive', 'Clear visibility'], noteDe: 'Spektakuläre rote Gorgonien-Steilwand im Nationalpark Kornaten mit sehr guter Sicht.', noteEn: 'Dramatic red-gorgonian wall in Kornati National Park with excellent visibility.' },
  { id: 'med-hr-vis-b17', name: 'Vis · B-17 Wrack', region: 'Kroatien · Dalmatien', lat: 43.0218, lon: 16.2192, siteType: 'wreck', depthRange: '65–72 m', topDepthM: 65, maxDepthM: 72, difficulty: 'advanced', currentExposure: 'low', atollSide: 'open', highlightsDe: ['B-17 Bomber', 'Tec-Tauchplatz', 'Sehr gut erhalten', 'Tieftauchgang'], highlightsEn: ['B-17 bomber', 'Tech dive', 'Well preserved', 'Deep wreck'], noteDe: 'Sehr gut erhaltener B-17-Bomber (reiner Tec-Tauchplatz) vor der Insel Vis.', noteEn: 'Remarkably preserved B-17 bomber (technical dive only) off Vis island.' },
  { id: 'med-mt-blue-hole', name: 'Blue Hole (Gozo)', region: 'Malta & Gozo', lat: 36.0532, lon: 14.1885, siteType: 'cave', depthRange: '5–30 m', topDepthM: 5, maxDepthM: 30, difficulty: 'intermediate', currentExposure: 'low', atollSide: 'open', highlightsDe: ['Fels-Schacht', 'Unterwasser-Bogen', 'Kamin', 'Kristallklares Wasser'], highlightsEn: ['Limestone sinkhole', 'Underwater arch', 'Chimney', 'Crystal water'], noteDe: 'Natürlicher Fels-Schacht mit Bogen ins offene Meer, Kamin und kristallklarem Wasser.', noteEn: 'Natural limestone sinkhole with an archway to the open sea, chimney and crystal-clear water.' },
  { id: 'med-mt-um-el-faroud', name: 'Um El Faroud', region: 'Malta & Gozo', lat: 35.8195, lon: 14.4488, siteType: 'wreck', depthRange: '18–36 m', topDepthM: 18, maxDepthM: 36, difficulty: 'intermediate', currentExposure: 'low', atollSide: 'open', highlightsDe: ['115-m-Tanker', 'Künstliches Riff', 'Barrakudas', 'Makrelen'], highlightsEn: ['115 m tanker', 'Artificial reef', 'Barracudas', 'Jacks'], noteDe: '115 m langer Tanker (künstliches Riff) vor Wied iz-Zurrieq mit Barrakudas und Makrelen.', noteEn: '115 m tanker wreck (artificial reef) off Wied iz-Zurrieq with barracudas and jacks.' },
  // ROTES MEER
  { id: 'rs-ras-mohammed', name: 'Ras Mohammed · Shark & Yolanda Reef', region: 'Rotes Meer · Sinai', lat: 27.7218, lon: 34.2592, siteType: 'wall', depthRange: '10–35 m', topDepthM: 10, maxDepthM: 35, difficulty: 'intermediate', currentExposure: 'high', atollSide: 'open', highlightsDe: ['Zwei Steilwände', 'Fischschwärme', 'Yolanda-Ladung', 'Weltklasse-Drift'], highlightsEn: ['Twin drop-offs', 'Huge fish schools', 'Yolanda cargo', 'World-class drift'], noteDe: 'Weltklasse-Drift an zwei Steilwand-Riffen mit riesigen Fischschwärmen und der Ladung der Yolanda.', noteEn: 'World-class drift along twin drop-offs with massive fish schools and the Yolanda cargo.' },
  { id: 'rs-thistlegorm', name: 'SS Thistlegorm', region: 'Rotes Meer · Sinai', lat: 27.8142, lon: 33.9205, siteType: 'wreck', depthRange: '16–32 m', topDepthM: 16, maxDepthM: 32, difficulty: 'advanced', currentExposure: 'high', atollSide: 'open', highlightsDe: ['WWII-Frachter (1941)', 'Motorräder & LKWs', 'Kräftige Strömung', 'Top-Wrack'], highlightsEn: ['WWII freighter (1941)', 'Motorcycles & trucks', 'Brisk current', 'Top wreck'], noteDe: 'Berühmtestes Wrack im Roten Meer (1941) mit Motorrädern, LKWs und oft starker Strömung.', noteEn: 'Most famous wreck in the Red Sea (1941) with motorcycles, trucks and often brisk currents.' },
  { id: 'rs-elphinstone', name: 'Elphinstone Reef', region: 'Rotes Meer · Marsa Alam', lat: 25.3088, lon: 34.8602, siteType: 'wall', depthRange: '12–40 m', topDepthM: 12, maxDepthM: 40, difficulty: 'advanced', currentExposure: 'high', atollSide: 'open', highlightsDe: ['Longimanus', 'Hammerhaie', 'Weichkorallen', 'Offshore-Steilwand'], highlightsEn: ['Oceanic whitetips', 'Hammerheads', 'Soft corals', 'Offshore wall'], noteDe: 'Langgezogenes Aussenriff mit starken Strömungen, Weichkorallen, Longimanus und Hammerhaien.', noteEn: 'Elongated offshore reef with strong currents, soft corals, oceanic whitetips and hammerheads.' },
  { id: 'rs-brothers', name: 'Brothers Islands (Big Brother)', region: 'Rotes Meer · Offshore', lat: 26.3135, lon: 34.8442, siteType: 'wall', depthRange: '10–40 m', topDepthM: 10, maxDepthM: 40, difficulty: 'advanced', currentExposure: 'high', atollSide: 'open', highlightsDe: ['Numidia & Aida Wracks', 'Fuchshaie', 'Graue Riffhaie', 'Offshore'], highlightsEn: ['Numidia & Aida wrecks', 'Thresher sharks', 'Grey reef sharks', 'Offshore'], noteDe: 'Abgelegenes Offshore-Riff mit den Wracks Numidia & Aida, Fuchshaien und Grauen Riffhaien.', noteEn: 'Remote offshore reef with the Numidia & Aida wrecks, thresher sharks and grey reef sharks.' },
  { id: 'rs-daedalus', name: 'Daedalus Reef', region: 'Rotes Meer · Offshore', lat: 24.9232, lon: 35.8595, siteType: 'wall', depthRange: '12–40 m', topDepthM: 12, maxDepthM: 40, difficulty: 'advanced', currentExposure: 'high', atollSide: 'open', highlightsDe: ['Hammerhai-Schulen', 'Leuchtturm', 'Steilwand', 'Offshore'], highlightsEn: ['Schooling hammerheads', 'Lighthouse', 'Drop-off', 'Offshore'], noteDe: 'Grosses Offshore-Riff mit Leuchtturm – bekannt für Hammerhai-Schulen am Nordplateau.', noteEn: 'Large offshore reef with lighthouse – famed for schooling hammerheads at the north plateau.' },
  { id: 'rs-abu-nuhas', name: 'Abu Nuhas (Giannis D)', region: 'Rotes Meer · Hurghada', lat: 27.5768, lon: 33.9242, siteType: 'wreck', depthRange: '10–27 m', topDepthM: 10, maxDepthM: 27, difficulty: 'intermediate', currentExposure: 'medium', atollSide: 'open', highlightsDe: ['Vier Frachter-Wracks', 'Giannis D', 'Carnatic', 'Korallenbewuchs'], highlightsEn: ['Four cargo wrecks', 'Giannis D', 'Carnatic', 'Coral growth'], noteDe: 'Berühmtes Wrack-Riff mit vier Frachtern (Giannis D, Carnatic, Chrisoula K, Kimon M).', noteEn: 'Famous wreck reef home to four cargo ships (Giannis D, Carnatic, Chrisoula K, Kimon M).' },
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
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: 'data=' + encodeURIComponent(query),
    })
    if (!res.ok) return []
    const json = await res.json()
    const els: Array<{ id: number; lat?: number; lon?: number; tags?: Record<string, string> }> = json.elements ?? []
    const sites: DiveSite[] = []
    for (const el of els) {
      if (el.lat == null || el.lon == null || !el.tags?.name) continue
      const isWreck = el.tags['seamark:type'] === 'wreck' || /wreck|wrack|relitto/i.test(el.tags.name)
      const depthNum = Number(el.tags['scuba_diving:maxdepth'] || el.tags['depth'] || 25)
      const maxD = Number.isFinite(depthNum) && depthNum > 0 ? depthNum : 25
      sites.push({
        id: 'osm-dive-' + el.id,
        name: el.tags.name,
        region: 'OpenStreetMap',
        lat: el.lat,
        lon: el.lon,
        siteType: isWreck ? 'wreck' : 'reef',
        depthRange: '8–' + maxD + ' m',
        topDepthM: 8,
        maxDepthM: maxD,
        difficulty: 'intermediate',
        currentExposure: 'medium',
        atollSide: 'open',
        highlightsDe: [isWreck ? 'Wrack' : 'Tauchplatz', 'OpenStreetMap'],
        highlightsEn: [isWreck ? 'Wreck' : 'Dive site', 'OpenStreetMap'],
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

function approxDistMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Raeumliche Deduplizierung: Kuratierte Spots haben immer Vorrang; OSM-Duplikate im Umkreis werden entfernt */
export function dedupeDiveSites(
  curated: DiveSite[],
  osm: DiveSite[],
  curatedRadiusM = 450,
  osmRadiusM = 350
): DiveSite[] {
  const kept: DiveSite[] = []
  const seenNames = new Set<string>()
  for (const s of curated) {
    const key = s.name.trim().toLowerCase()
    if (seenNames.has(key)) continue
    seenNames.add(key)
    kept.push(s)
  }
  for (const o of osm) {
    const key = o.name.trim().toLowerCase()
    if (seenNames.has(key)) continue
    const nearCurated = curated.some((c) => approxDistMeters(c.lat, c.lon, o.lat, o.lon) < curatedRadiusM)
    if (nearCurated) continue
    const nearKeptOsm = kept.some((k) => k.source === 'osm' && approxDistMeters(k.lat, k.lon, o.lat, o.lon) < osmRadiusM)
    if (nearKeptOsm) continue
    seenNames.add(key)
    kept.push(o)
  }
  return kept
}
