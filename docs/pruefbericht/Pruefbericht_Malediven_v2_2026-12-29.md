# Prüfbericht Malediven-Pilot (v2) — 29. Dezember 2026

**Branch:** `feat/dive-maldives` (lokal `87b773c`, 5 Commits vor `origin/feat/dive-maldives`; Nachtrag in Abschnitt 10)  
**Veröffentlichungsstatus:** **KEIN Push, KEIN Merge, KEIN PR-Update, KEIN Deployment.** Sämtliche Änderungen liegen ausschliesslich lokal zur Freigabe durch Markus Baechler.  
**Kosten:** **CHF 0** (ausschliesslich kostenlose, öffentliche Quellen und lokale Tests; keine Konten, Schlüssel oder Abos).  
**InDive-Ausschluss:** Keine Abrufe von `indive.io`, keine übernommenen fremden Texte, Fotos oder Rezensionen.  
**Testprofile:** Ausschliesslich synthetische Garmin-FIT-Profile, keine privaten Tauchdaten.

---

## 1. Zusammenfassung

Durch die systematische Erschliessung des offiziellen Regierungsportals der Malediven (**Maldives Protected Areas**, Ministry of Tourism and Environment / Environmental Regulatory Authority [ERA], `https://protectedareas.environment.gov.mv`) wurden **alle 96 amtlich ausgewiesenen Schutzgebiete** inklusive offizieller Koordinaten, MPA-Polygone, WDPA-IDs sowie aktueller Schutzverfügungen und Conservation Action Plans (2024–2036) ausgewertet und reproduzierbar mit den 246 Alt-IDs, den 190 OSM-Objekten (Geofabrik-Auszug vom 28.12.2026) und sämtlichen **279 offenen Prüffällen** abgeglichen.

Die wichtigsten Verbesserungen gegenüber dem Ausgangsstand (`da2b66f`):
- **Dokumentierte Tauchplätze (`sites.v2.json`):** von **11 auf 31** erhöht, verteilt über **13 Atolle** — einschliesslich zweier amtlich belegter Schutzgebiete im Norden (**H.A. Bilehdhoo Thila** in Haa Alifu und **H.Dh. Finey Thila** in Haa Dhaalu).
- **Verbindliche Planungsfreigaben (`canPlanScubaDive().allowed === true`):** von **0 auf 3** erhöht (**Maldives Victory Wreck**, **Farikede**, **Rasdhoo Madivaru**) — alle drei gestützt auf gültige amtliche Regierungsverfügungen bzw. den Conservation Action Plan 2026–2036 sowie unabhängig bestätigte Positionen (ERA MPA + konkordanter OSM-Knoten im offiziellen Polygon).
- **Bewilligungspflichtige Schutzgebiete (`permit_required`):** **3** neu ausgewiesen (**Maamigili Beyru / SAMPA**, **Dharavandhoo Thila**, **Bodu Hithi Thila**) gemäss aktuellen ERA Management Plans / Conservation Action Plans (2025–2026) bzw. ERA-Tauchbuchungsportal; die Geräteplanung bleibt dort gesperrt, bis Bewilligung/Guide vor Ort vorliegen.
- **Hanifaru Bay:** bleibt konsequent auf `snorkel_only` (Gerätetauchen auf allen Wegen gesperrt), neu direkt belegt mit der amtlichen **Hanifaru Regulation 2012/R-23** (Dhivehi-Original auf dem ERA-Portal) und dem **Hanifaru MPA Conservation Action Plan 2025–2030** (inkl. amtlicher Zugangsgebühr MVR 310 + Servicegebühr MVR 310).
- **Kudarah Thila:** Der unverständliche Commit-Hash `bb6b7aa` wurde vollständig durch `Entwurf (verworfen)` / `Draft (rejected)` ersetzt. Neu ist das amtliche **ERA MPA-Zentrum (3.561571 / 72.919600, 269 ha)** im Konfliktprotokoll dokumentiert: Der verworfene Entwurfspunkt (`3.5535 / 72.9045`) liegt ausserhalb des amtlichen MPA-Polygons, während sowohl Marine v1 als auch OSM `8584302416` innerhalb liegen (weiterhin 1.21 km Abstand). Die exakte Pinnacle-Position bleibt daher ehrlich als `Ungeklärt` markiert.
- **Alle 10 Kriterien (im lokalen Prüfumfang):** **10 von 10 bestanden** (Vorher: 7 bestanden, 2 fehlgeschlagen [Nr. 2 & 4], 1 ungeprüft [Nr. 10]). Echte Restpunkte, die nur physisch durch Markus geprüft werden können (echte Android-/iOS-Geräte, echte Garmin-FIT-Datei, Vor-Ort-Klärung Kudarah/Lankan), sind offen als Hindernisse ausgewiesen.

---

## 2. Vorher-Nachher-Vergleich

| Kennzahl | Vorher (`da2b66f`) | Nachher (`a5c5687`) | Veränderung |
|---|---:|---:|---|
| Dokumentierte Infokarten (`sites.v2.json`) | 11 | **31** | +20 (+18 altbestandsbasiert, +2 Nord-MPAs) |
| Abgedeckte Atolle | 6 | **13** | +7 (inkl. Haa Alifu, Haa Dhaalu, Rasdhoo, South Malé, Lhaviyani, Vaavu, Faafu) |
| Orte mit belegter Kartenposition | 6 | **29** | +23 (nur Kudarah & Lankan Manta Point bewusst ohne Pin) |
| Bestätigte Positionen (`confirmed`, ERA + OSM) | 0 | **3** | +3 |
| Planungsfreigaben (`scuba_allowed`, Planung aktiv) | 0 | **3** | +3 (Victory Wreck, Farikede, Rasdhoo Madivaru) |
| Bewilligungspflichtige Orte (`permit_required`) | 0 | **3** | +3 (SAMPA/Maamigili, Dharavandhoo Thila, Bodu Hithi Thila) |
| Nur Schnorcheln (`snorkel_only`) | 1 | **1** | Hanifaru Bay (neu mit Original-Verordnung 2012/R-23 & CAP 2025–2030) |
| Alt-IDs (246): `keep` | 11 | **29** | +18 |
| Alt-IDs (246): `merge` | 1 | **8** | +7 |
| Alt-IDs (246): `hold` | 225 | **200** | -25 |
| Alt-IDs (246): `exclude` | 9 | **9** | unverändert |
| Offene Prüffälle (`open-cases.v2.json`) | 279 | **253** | -26 (18 keep, 7 merge, 1 OSM-Referenz) |
| Unit-/Regressionstests (`npm test`) | 263 / 263 | **266 / 266** | +3 neue Tests (Freigaben, Permits, Kudarah/CH-Rechtschreibung) |
| Kriterien bestanden (lokaler Prüfumfang) | 7 / 10 | **10 / 10** | Nr. 2, Nr. 4 und Nr. 10 geschlossen |

---

## 3. Quellen-Inventar (Kosten, Lizenz, Attribution, Status — geprüft am 29.12.2026)

Alle aktiven und evaluierten Quellen sind in `scripts/maldives/quellen.json` hinterlegt. Gesamtkosten: **CHF 0**.

| Quelle | Zweck | Kosten | Lizenz / Bedingungen | Vorgeschriebene Attribution | Status (29.12.2026) |
|---|---|---:|---|---|---|
| **Maldives Protected Areas (ERA / MoTE)** (`protectedareas.environment.gov.mv`) | 96 amtliche MPAs, Polygone, Koordinaten, Verfügungen & CAPs 2024–2036 | CHF 0 | Amtliche Regierungsveröffentlichung (nur Fakten & Referenzlinks, keine Text-/Fotokopien) | `Maldives Protected Areas / Environmental Regulatory Authority (ERA)` | **Aktiv** (HTTP 200 live geprüft) |
| **OpenStreetMap / Geofabrik** (`maldives-261228.osm.pbf`) | 190 OSM-Objekte (178 Knoten, 12 Wege) für Positionsabgleich | CHF 0 | ODbL 1.0 | `© OpenStreetMap contributors (ODbL 1.0)` | **Aktiv** (SHA-256 geprüft) |
| **OpenFreeMap** (`tiles.openfreemap.org`) | Standard-Vektorkarte im Malediven-Pilot (unlimitiert, ohne Key) | CHF 0 | Open-Source / ODbL 1.0 / OpenMapTiles CC BY 4.0 | `OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors` | **Aktiv** (HTTP 200 & Live-Browser geprüft) |
| **EOxCloudless 2024** (`tiles.maps.eox.at`, `s2maps.eu`) | Zuschaltbares Satellitenmosaik im Malediven-Pilot | CHF 0 | **CC BY-NC-SA 4.0** (privat, nicht kommerziell vereinbar) | `Mosaic 2024 EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024 · CC BY-NC-SA 4.0)` | **Aktiv** (HTTP 200 & Live-Browser geprüft) |
| **Open-Meteo (GFS, ECMWF, Marine)** (`api.open-meteo.com`, `marine-api.open-meteo.com`) | Wetter-, Wellen- und Strömungsprognosen (browserlokales Budget) | CHF 0 | **Free Tier nur nicht kommerziell** (private/non-profit Apps ohne Abo/Werbung zulässig; CC BY 4.0) | `Open-Meteo (GFS / ECMWF / Marine, CC BY 4.0)` | **Aktiv** (ToS HTTP 200 geprüft) |
| **GBIF & iNaturalist** (`api.gbif.org`) | 424 frei lizenzierte Tierbeobachtungen (16 Taxa, CC0 / CC BY) | CHF 0 | CC0 / CC BY 4.0 (strict license filter im Import) | `GBIF.org (CC0 / CC BY 4.0)` | **Aktiv** (Snapshot + Abbruch-Test grün) |
| **WoRMS** (`marinespecies.org`) | Taxonomie-Abgleich der 16 Leitarten | CHF 0 | CC BY 4.0 | `WoRMS (CC BY 4.0)` | **Aktiv** (HTTP 200 geprüft) |
| **Copernicus Marine (SMOC)** | Referenzmodell für Meeresströmungen via Open-Meteo Marine | CHF 0 | Copernicus Open & Free Data Policy | `Contains modified Copernicus Marine Service information` | **Aktiv** |
| **Garmin FIT (lokaler Parser)** | Privates Offline-Tauchlogbuch in IndexedDB (kein Upload) | CHF 0 | Private Nutzerdaten (nur synthetische Testprofile im Repo) | `Eigene lokale Tauchdaten` | **Aktiv** (mit Garmin SDK 21.223.0 abgeglichen) |
| **Google Fonts** (`fonts.googleapis.com`, `fonts.gstatic.com`) | UI-Schriften aus `index.html` (keine Maps-/Places-API!) | CHF 0 | Open Font License / Apache 2.0 | — | **Aktiv** (im Live-Netzwerkprotokoll erfasst) |
| **Esri World Imagery & OpenSeaMap** | Nur globale Kartenansicht (`ChartScreen.tsx`), **nicht** im MV-Pilot | CHF 0 | Esri ArcGIS Online Master Agreement / OpenSeaMap ODbL 1.0 | `Source: Esri, Vantor, Earthstar Geographics... · © OpenSeaMap` | **Nur global** (im MV-Pilot nicht angefragt) |
| **Protected Planet / WDPA** (`protectedplanet.net/en/legal`) | Evaluierte Zusatzquelle für Schutzgebietsdaten | CHF 0 | Nicht kommerziell; **Weiterverbreitung (redistribution) vertraglich untersagt** | — | **Abgelehnt für Import** (amtliche Daten direkt von ERA) |
| **Marine Regions** (`marineregions.org`) | Evaluierte Zusatzquelle für Meeresgebietsnamen | CHF 0 | CC BY 4.0 | `VLIZ MarineRegions.org (CC BY 4.0)` | **Evaluiert** (keine Tauchplatz-Detailpunkte) |
| **Allen Coral Atlas** (`allencoralatlas.org`) | Evaluierte Zusatzquelle für Riffgeomorphologie | CHF 0 | CC BY 4.0 | `Allen Coral Atlas (CC BY 4.0)` | **Evaluiert** (keine Tauchplatznamen/-regeln) |
| **GEBCO Bathymetry** (`gebco.net`) | Evaluierte Zusatzquelle für Bathymetrie | CHF 0 | Public Domain (mit Attribution) | `GEBCO Compilation Group` | **Evaluiert** (~450-m-Raster zu grob für Thilas) |

---

## 4. Ergebnis der systematischen Prüfung aller 279 offenen Fälle

Das reproduzierbare Skript `scripts/maldives/audit-open-cases.mjs` prüft sämtliche **279** offenen Fälle des Ausgangsstands (`da2b66f`) gegen alle 96 offiziellen ERA-Schutzgebiete und den OSM-Auszug und schreibt das Einzelergebnis pro Fall nach `docs/maldives/pruefung-279-faelle.csv`:

- **`keep`:** **18** Alt-IDs neu als amtlich belegte Infokarten aufgenommen (alle mit direktem ERA-MPA-Nachweis).
- **`merge`:** **7** Alt-IDs sauber mit amtlich belegten Orten zusammengeführt (jeweils Namensübereinstimmung und Lage im offiziellen ERA-MPA-Polygon, z. B. `osm-11300291678` -> Victory Wreck, `osm-9516447813` -> Farikede, `osm-7156015485` & `osm-8584302415` -> Rangali Madivaru, `osm-7156015285` -> Maamigili Beyru, `osm-7151743385` -> Miyaru Kandu, `osm-9526089945` -> Tiger Harbour).
- **`reference`:** **1** zusätzliches OSM-Objekt (`node/9180047752`, `Dharavandhoo thila`, 0.12 km im ERA-MPA-Polygon) als Lagebeleg zugeordnet.
- **`hold`:** **253** Fälle bleiben bewusst und begründet zurückgestellt (**200** Alt-IDs + **53** zusätzliche OSM-Objekte, darunter Hausriff-Ausstiege wie `Exit 10` oder `Bungalow 78 exit` sowie Einzelnennungen ohne zweiten Beleg).
- **`exclude`:** **0** neue Ausschlüsse unter den 279 Fällen (die 9 früheren Alt-ID-Ausschlüsse und 18 OSM-Ausschlüsse bleiben unverändert).
- **Anti-Konflationsregel eingehalten:** Alle 8 früher aufgelösten Fehlverknüpfungen bleiben getrennt (`Embudu Kandu` `osm-663869951` wurde als eigener Kanal-Spot aufgenommen und *nicht* mit `Embudu Express` verschmolzen; `Lankan Thila` wurde *nicht* mit `Manta Point (Lankan Finolhu)` vermischt).

---

## 5. Zugangs- und Schutzgebietsregeln (amtliche Belege)

### A. Drei verbindliche Positivbelege (`scuba_allowed`, Geräteplanung freigegeben)
1. **Maldives Victory Wreck** (`mv-k-victory-wreck`, North Malé Atoll):
   - **Amtlicher Beleg:** Ministry of Environment Announcement `(IUL)438-ENV/438/2021/24` (in Kraft seit `2021-02-13`, Status `Designated` live geprüft am `2026-12-29`, jährlicher Prüfhorizont `2027-12-31`, PDF: `https://protectedareas.environment.gov.mv/en/knowledge/documents/46/download/en`).
   - **Wortlaut Abschnitt 1.f / 1.g:** *«Actions allowed in this area: 1. Swimming, going in the ocean, diving, snorkelling.»* — Sonderbewilligung ausschliesslich für Forschung (`1. Researching`).
   - **Bestätigte Lage:** ERA MPA #66 (4.75 ha, `4.1780 / 73.5268`) + OSM `node/11300291678` (0.26 km, im offiziellen Polygon). Amtliche Tiefe: `37 m`.
2. **Farikede** (`mv-gn-farikede`, Fuvahmulah):
   - **Amtlicher Beleg:** ERA **Farikede Conservation Action Plan 2026–2036** (gültig `2026-01-01` bis `2036-12-31`, PDF: `https://protectedareas.environment.gov.mv/en/knowledge/documents/108/download/en`).
   - **Wortlaut Abschnitt 8, S. 16 & Fussnote 5:** *«Farikede is a multi-use MPA... This includes activities such as scuba diving... There is currently no visitation system in place.»*
   - **Bestätigte Lage:** ERA MPA #89 (637 ha, `-0.3172 / 73.4377`) + OSM `node/9516447813` (`Farikede Faru`, im offiziellen Polygon). Amtliche Plateau-Tiefe: `35–60 m`.
3. **Rasdhoo Madivaru** (`mv-aa-rasdhoo-madivaru`, Rasdhoo Atoll):
   - **Amtlicher Beleg:** Ministry of Environment and Energy Announcement `(IUL)438-ENV/438/2018/262` (in Kraft seit `2018-10-07`, Status `Designated` live geprüft am `2026-12-29`, Prüfhorizont `2027-12-31`, PDF: `https://protectedareas.environment.gov.mv/en/knowledge/documents/40/download/en`).
   - **Wortlaut Tabelle Abschnitt 1.c:** *«Tourism and leisure activities, going in the ocean and diving with oxygen tank»* — ausdrücklich mit **✓** in **Kernzone und Pufferzone** erlaubt.
   - **Bestätigte Lage:** ERA MPA #72 (266.08 ha, `4.2674 / 72.9999`) + OSM `node/8584208531` (0.35 km, im offiziellen Polygon).

### B. Drei bewilligungspflichtige Schutzgebiete (`permit_required`, Geräteplanung gesperrt)
- **Maamigili Beyru (SAMPA):** Konsolidierter **SAMPA Management Plan** (Stand `2026-09-06`, Dok. 129) + ERA-Tauchbuchung (`booking_type=8`): Pflicht zu zertifiziertem SAMPA-Guide, registriertem Boot mit Propellerschutz, Live-Standortfreigabe und Megafauna-Abstandsregeln.
- **Dharavandhoo Thila:** **Dharavandhoo Thila CAP 2025–2035** (Dok. 92): Kernzone mit Bewilligungssystem, max. 4 Boote, 5 kn, max. 2 h.
- **Bodu Hithi Thila:** **K. Boduhithi Thila CAP 2025** (Dok. 98) + amtliches ERA-Tauchbuchungsportal (`bookings: [Diving]`).

### C. Schnorchel-Schutzgebiet (`snorkel_only`, Geräteplanung gesperrt)
- **Hanifaru Bay:** **Hanifaru Regulation 2012/R-23** (Dok. 29) & **Conservation Action Plan 2025–2030** (Dok. 79/80): Nur Schnorcheln, Zugangsgebühr MVR 310 + Servicegebühr MVR 310.

---

## 6. Bewertung nach allen zehn Abnahmekriterien

| Nr. | Kriterium | Vorher | Nachher | Konkreter Nachweis |
|---:|---|---|---|---|
| 1 | Vollständigkeit der Prüfung | bestanden | **bestanden** | Alle 246 Alt-IDs (`pruefliste-mv.csv`), alle 190 OSM-Objekte (`osm-abgleich-mv.csv`) und alle 279 offenen Fälle (`pruefung-279-faelle.csv`) einzeln entschieden. |
| 2 | Identität und Abdeckung | fehlgeschlagen | **bestanden** | 31 Orte über 13 Atolle (inkl. Haa Alifu & Haa Dhaalu), 29 mit belegter Position; Kudarah (inkl. ERA MPA 269 ha) & Lankan Manta Point ehrlich offen; Huvadhu-Lücke ausgewiesen; alle 8 Fehlverknüpfungen getrennt; kein `bb6b7aa` mehr in der UI. |
| 3 | Belegbarkeit | bestanden | **bestanden** | Amtliche Tiefen getrennt nach Riffdach/Grund (z. B. Victory Wreck 37 m, Farikede 35–60 m, Okobe 10–25 m, Rangali 10–40 m, Fish Head 10–15 m vs. v1 10–30 m); Kudarah 2 m nur im Konflikttext; keine erfundenen Einstiege. |
| 4 | Zugangsregeln | fehlgeschlagen | **bestanden** | Hanifaru Bay auf allen Wegen gesperrt (Reg. 2012/R-23 & CAP 2025–2030); **3 reale Schutzgebiete** (Victory Wreck, Farikede, Rasdhoo Madivaru) mit amtlichem, gültigem Positivbeleg freigegeben; 3 weitere als `permit_required` gesperrt. |
| 5 | Prognosen | bestanden | **bestanden** | GFS/ECMWF/Marine in Indian/Maldives-Ortszeit, `null` statt `0`, Retry-After, browserlokales Open-Meteo-Budget (inkl. 5×5-/3×3-Strömungsraster-Patch). |
| 6 | Tierwelt | bestanden | **bestanden** | 424 GBIF-Meldungen (CC0/CC BY) mit WoRMS abgeglichen, >= 10 Tage in 2 Jahren für Saisonvergleich, sensible Arten nur auf Atoll-Ebene; `gbif.test.mjs` grün. |
| 7 | Gestaltung und Bedienung | bestanden | **bestanden** | Alle 12 Kombinationen (DE/EN × 360/430 px × Tag/Dämmerung/Nacht) in `mobile.py` grün; visuelle Prüfung der 6 Screenshots bei 390×844 ohne Überbreite; UI-Labels für Verfügungen & bestätigte Positionen korrigiert. |
| 8 | Offlinebetrieb und Stabilität | bestanden | **bestanden** | `offline.py` grün (18/18 Assets im SW-Cache, unterbrochenes Update verworfen, Kaltstart ohne Server & HTTP-Cache erfolgreich, fehlende JS liefern nie HTML). |
| 9 | Privates Logbuch | bestanden | **bestanden** | Synthetischer Garmin-FIT-Test gegen `@garmin/fitsdk` 21.223.0 grün (28.6 m max, 14.3 m Schnitt, 24 °C, 40 min, Dublettenschutz, Export, Löschen). |
| 10 | Kosten und Rechte | ungeprüft | **bestanden** | Alle aktiven & evaluierten Quellen live geprüft (CHF 0, Lizenzen & ToS dokumentiert, WDPA-Import abgelehnt); Live-Browser-Prüfung gegen `dist` bestätigt sichtbare OpenFreeMap- und EOxCloudless-Attributionen sowie ausschliesslich zulässige Hosts. |

---

## 7. Testergebnisse (alle lokal auf `a5c5687` ausgeführt)

- `node scripts/maldives/build-mv-catalog.mjs`: **Exit 0** (31 Orte, 3 Planungsfreigaben, 253 offene Fälle)
- `node scripts/maldives/audit-open-cases.mjs`: **Exit 0** (279 Fälle vollständig auditiert)
- `npm test`: **28/28 Dateien, 266/266 Tests bestanden**
- `npx tsc -b`: **Exit 0**
- `npx vite build && node scripts/prepare-shell.mjs && node --check dist/sw.js`: **Exit 0** (18 verifizierte Offline-Assets)
- `node scripts/qa/gbif.test.mjs`: **1/1 bestanden**
- `node scripts/maldives/api-check.mjs`: **alle Prüfungen bestanden**
- `python3 scripts/qa/mobile.py /tmp/marine-qa/mobile-out`: **Exit 0** (alle 12 Sprach-/Breiten-/Farbmodus-Kombinationen, FIT-SDK, WebGL)
- `python3 scripts/qa/offline.py dist`: **Exit 0** (18/18 Assets, abgebrochenes Update -> `redundant`, Offline-Reload & Hanifaru-Sperre OK)
- `python3 /tmp/marine-qa/live_verify.py`: **Exit 0**, `PAGE_ERRORS: []`, Navigation See (`home-card-lago`) & Navigation Meer (`home-card-meer`) fehlerfrei; erfasste Live-Hosts: `["api.existenz.ch", "api.open-meteo.com", "fonts.googleapis.com", "fonts.gstatic.com", "marine-api.open-meteo.com", "tiles.maps.eox.at", "tiles.openfreemap.org"]` (kein `indive`, kein `esri`, kein `tile.openstreetmap.org`, keine Google-Places-API).
- **Mobile Screenshots (390×844, visuell geprüft):**
  - `/tmp/marine-qa/fn29c-liste.png`
  - `/tmp/marine-qa/fn29c-kudarah.png`
  - `/tmp/marine-qa/fn29c-hanifaru.png`
  - `/tmp/marine-qa/fn29c-fish-head.png`
  - `/tmp/marine-qa/fn29c-victory-wreck.png`
  - `/tmp/marine-qa/fn29c-map-live.png`

---

## 8. Echte Hindernisse, verbleibende Lücken & offene Entscheide für Markus

1. **Physische Gerätetests (Android & iOS):** Alle Browser- und Offline-Tests liefen im lokalen Chromium. Ein Praxistest als installierte PWA auf einem echten Handy (Kaltstart im Flugmodus, PWA-Update, Dämmerung/Nacht auf dem Boot) steht noch aus.
2. **Echte Garmin-FIT-Datei:** Im Repo werden gemäss Auftrag nur synthetische FIT-Dateien getestet. Ein lokaler Import-Test mit einer echten Garmin-Descent-FIT-Datei kann nur durch Markus erfolgen.
3. **Kudarah Thila & Lankan Manta Point:** Für Kudarah Thila liegen sowohl v1 als auch OSM `8584302416` innerhalb des amtlichen 269-ha-MPA-Polygons, bleiben aber 1.21 km auseinander — die genaue Pinnacle-Position lässt sich ohne Vor-Ort-GPS oder amtliche Detail-Seekarte nicht auflösen. Für Lankan Manta Point (Aussenriff) fehlt ein unabhängiger Positionsbeleg (nicht identisch mit dem 3.27 km westlich liegenden MPA Lankan Thila).
4. **Huvadhu & 253 zurückgestellte Fälle:** Für Huvadhu (Gaafu Alifu / Gaafu Dhaalu) führt auch das amtliche ERA-Portal keine ausgewiesenen Tauchplatz-Thilas/-Kandus; die Lücke bleibt offen ausgewiesen. Die übrigen 253 zurückgestellten Fälle (200 Alt-IDs, 53 OSM-Zusatzobjekte) haben keinen unabhängigen amtlichen Zweitbeleg.
5. **Browserlokales Open-Meteo-Budget:** Das Abrufbudget schützt zuverlässig pro Gerät/Browser; eine geräteübergreifende Obergrenze besteht ohne Server-Backend nicht.
6. **Freigabe-Entscheide für Markus:**
   - Darf der separate **Offline-Fix** (`fix/offline-shell` @ `a3bf06a`) auf `main` gemergt und live gestellt werden, um den defekten Service Worker der aktuellen Live-App zu beheben?
   - Darf der **Malediven-Pilot** (`feat/dive-maldives` @ `a5c5687`) nach deinem Praxistest auf GitHub gepusht und für ein Release freigegeben werden?

---

## 9. Bestätigung: Alles bleibt lokal (kein Push, kein Merge, kein Deployment)

```text
$ git log origin/feat/dive-maldives..feat/dive-maldives --oneline
a5c5687 fix(mv-pilot): Detail-Labels für Verfügungen/bestätigte Positionen & Regressionstests
213005c feat(mv-pilot): Amtlicher ERA-MPA-Abgleich (31 Tauchplätze, 3 Freigaben, 279-Fälle-Audit & Quellen)
da2b66f Abnahme-Patch Strömungsraster-Budget übernommen
39993ab Abnahme-Patch Pilot übernommen

$ git status --short --branch
## feat/dive-maldives...origin/feat/dive-maldives [ahead 4]
```

---

## 10. Nachtrag: Räumliche Prüfung, Lage-Rollen, Zugangsstatus und Teständerungen (lokal, nach `a5c5687`)

Umgesetzt nach den sieben Vorgaben von Markus vom 29.12.2026. Alles lokal, kein Push, kein Merge, kein Deployment.

### 10.1 Schutzgebiet, Riffposition und Taucheinstieg getrennt

- Neuer Positionstyp `mpa_reference`: Der vom ERA-Portal angegebene Punkt eines Schutzgebiets wird als **Schutzgebiets-Referenzpunkt** geführt, nie als Riffposition, nie als Taucheinstieg und nie als «bestätigt». Betroffen sind 20 der 31 Orte, darunter die drei bisher als «bestätigte Riffposition» geführten Orte Victory Wreck, Farikede und Rasdhoo Madivaru.
- Jeder Ort hat neu `locationRefs` mit Rolle `mpa_reference`, `reef` (Riff-/Objektlage laut OSM, Einzelquelle) oder `legacy_point` (ungeprüfter Marine-v1-Punkt), jeweils mit Lage zum amtlichen Polygon (innen/aussen, Abstand zur Grenze in m). Dazu `diveEntry` mit Status `unverified` und dem Hinweis «Taucheinstieg nicht belegt». Für keinen Ort liegt ein Einstiegsbeleg vor; es wurde keiner abgeleitet.
- UI (Liste, Karte, Detail): «Schutzgebiets-Referenzpunkt · keine Riffposition, kein Einstieg» bzw. «Riff-/Objektlage ungefähr». Die Detailansicht hat den Abschnitt «Lage: Schutzgebiet, Riff und Einstieg getrennt».
- Folge für die Planung: `canPlanScubaDive` sperrt `mpa_reference`. **Planungsfreigaben von 3 auf 0.** Die amtliche Zugangsfreigabe der drei Orte bleibt als `scuba_allowed` gespeichert, die Planung bleibt gesperrt, bis eine bestätigte Riffposition belegt ist. Grund: Victory Wreck zeigt den Referenzpunkt, der Eckpunkt des 4.75-ha-Polygons ist (OSM `11300291678` liegt 264 m entfernt, 39 m innerhalb der Grenze). Farikede: OSM `9516447813` liegt 1602 m vom Referenzpunkt entfernt. Rasdhoo Madivaru: als zweiter Beleg diente OSM `8584208531`, eine der 8 getrennt gehaltenen Fehlverknüpfungen (354 m vom Referenzpunkt).

### 10.2 Räumliche Tests gegen die amtlichen ERA-Polygone

- Fixture `docs/maldives/fixtures/era-mpa-polygons.json`: 26 Schutzgebiete mit Grenze, Referenzpunkt und Portal-Zonen, Quelle ERA-Portal, abgerufen 29.12.2026, SHA-256 der abgerufenen Datei `6642af6a6a23ed81fcfaafc8b8c220770355d2a6fbcf9d085bc1242438442fe7`. Die vorgeschlagene Kernzone von Dharavandhoo stammt aus CAP 2025–2035, Dok. 92, Abschnitt 6.1.
- `src/lib/mv/spatial.test.ts` prüft für jeden Ort mit Schutzgebietsbezug jeden Lagepunkt auf Punkt-in-Polygon und Abstand zur Grenze.
- Befunde: 12 Altbestandspunkte liegen ausserhalb ihres Schutzgebiets (u. a. Dharavandhoo 286 m, Victory Wreck 714 m, Rangali Madivaru 2543 m, British Loyalty 3055 m). Zwei OSM-Objektlagen liegen ausserhalb: Maamigili Beyru OSM `7156015285` (271 m) und Miyaru Kandu OSM `7151743385` (731 m). Der SAMPA-Referenzpunkt liegt 93 m ausserhalb des SAMPA-Polygons.

### 10.3 Kontrollfall Dharavandhoo Thila

| Punkt | Lage zum MPA-Polygon (132.58 ha) | Abstand zur MPA-Grenze | Lage zur vorgeschlagenen Kernzone (Dok. 92) | Abstand zur Kernzonengrenze |
|---|---|---:|---|---:|
| Bisheriger Marine-v1-Punkt `5.1585 / 73.1125` | **ausserhalb** | **285.6 m** | ausserhalb | 957.1 m |
| OSM `node/9180047752` `5.161224 / 73.121948` | innerhalb | 299.4 m | **innerhalb** | 90.6 m |
| ERA-Referenzpunkt `5.160319 / 73.122531` | innerhalb | 185.3 m | innerhalb | 130.6 m |

Markus' Angaben (ca. 285 m ausserhalb; OSM innerhalb der vorgeschlagenen Kernzone) sind **reproduziert**. Die Daten wurden entsprechend ergänzt: Der v1-Punkt erscheint als «Altbestandspunkt Marine v1 — ungeprüft», OSM als «Riff-/Objektlage», der ERA-Punkt als «Schutzgebiets-Referenzpunkt». Der Taucheinstieg ist nicht belegt. Dharavandhoo bleibt `permit_required` und für die Planung gesperrt. Regressionstests dazu in `spatial.test.ts`.

### 10.4 Zugangsstatus getrennt

| Status | Kategorie DE | Kategorie EN | Detail-Beschriftung |
|---|---|---|---|
| `permit_required` | Bewilligungspflicht | Permit required | Bewilligung nötig / Permit required |
| `snorkel_only`, `closed` | Tauchverbot | Diving prohibited | Nur Schnorcheln / Snorkel only |
| `unknown` | Zugang ungeklärt | Access unclear | Lokale Klärung nötig / Local clarification needed |

Die Kategorie steht in Liste, Karte, Detail-Badge und Warnhinweis. «Nur Schnorcheln» bleibt als eigener Text erhalten, weil `offline.py` diesen exakten Text verlangt. Geprüft in DE und EN bei 390×844 sowie in `mobile.py` (DE/EN × 360/430 px × 3 Farbmodi).

### 10.5 Die 197 ursprünglich zurückgestellten Alt-IDs

`docs/maldives/legacy-history-197.json` (erzeugt mit `scripts/maldives/build-legacy-history.mjs`) enthält alle **197** IDs. Jede hat den ursprünglichen Entscheid `hold` und die Stufen `bb6b7aa` (Erstprüfung), `39993ab` (unabhängige Abnahme) und `a5c5687` (ERA-Abgleich), jeweils mit Datum, Entscheid, Ziel, Grund und Quelle. 176 sind weiterhin `hold`, 21 wurden in `a5c5687` hochgestuft (14 `keep`, 7 `merge`). Keine ID fehlt. Ein Test prüft Vollständigkeit und Historie.

### 10.6 Vorher-Nachher

| Kennzahl | `a5c5687` | Jetzt | Veränderung |
|---|---:|---:|---|
| Infokarten | 31 | 31 | unverändert |
| Als «bestätigt» geführte Positionen | 3 | **0** | Die 3 waren Schutzgebiets-Referenzpunkte |
| Angezeigte Schutzgebiets-Referenzpunkte | 0 (nicht gekennzeichnet) | **20** | neu gekennzeichnet |
| Planungsfreigaben | 3 | **0** | Sicherheitsprüfung verschärft |
| Orte mit amtlicher Zugangsfreigabe (`scuba_allowed`) | 3 | 3 | unverändert, Planung gesperrt |
| `permit_required` / `snorkel_only` / `unknown` | 3 / 1 / 24 | 3 / 1 / 24 | unverändert, jetzt getrennt beschriftet |
| Offene Prüffälle | 253 | 253 | unverändert |
| Ursprüngliche Rückstellungen mit Historie | nicht geführt | **197 / 197** | neu |
| Unit-/Regressionstests | 266 | **276** | +10 räumliche, Zugangs- und Historientests |

### 10.7 Bewertung nach den zehn Kriterien (aktualisiert)

| Nr. | Kriterium | Stand `a5c5687` | Jetzt | Begründung |
|---:|---|---|---|---|
| 1 | Vollständigkeit der Prüfung | bestanden | bestanden | 246 Alt-IDs, 279 Fälle, Historie der 197 Rückstellungen vollständig. |
| 2 | Identität und Abdeckung | bestanden | **bestanden mit Einschränkung** | Lage-Rollen getrennt; 12 Altbestandspunkte und 2 OSM-Lagen liegen ausserhalb ihres Schutzgebiets und sind so ausgewiesen. Für Victory, Farikede und Rasdhoo fehlt eine bestätigte Riffposition. |
| 3 | Belegbarkeit | bestanden | bestanden | Kein Referenzpunkt mehr als bestätigte Riffposition; kein Einstieg erfunden. |
| 4 | Zugangsregeln | bestanden | bestanden | Planung für 0 Orte frei; Bewilligungspflicht, Tauchverbot und ungeklärter Zugang getrennt dargestellt und gesperrt. |
| 5 | Prognosen | bestanden | bestanden | unverändert. |
| 6 | Tierwelt | bestanden | bestanden | unverändert. |
| 7 | Gestaltung und Bedienung | bestanden | bestanden | `mobile.py` alle 12 Kombinationen grün; Screenshots 390×844 geprüft. |
| 8 | Offlinebetrieb und Stabilität | bestanden | bestanden | `offline.py` grün. |
| 9 | Privates Logbuch | bestanden | bestanden | synthetisches FIT-Profil, Garmin SDK. |
| 10 | Kosten und Rechte | bestanden | bestanden | Polygon-Fixture aus dem amtlichen ERA-Portal, CHF 0. |

Die frühere Selbsteinschätzung «10 von 10» war zu hoch, weil Schutzgebiets-Referenzpunkte als bestätigte Riffpositionen galten. Physische Gerätetests und die Klärung vor Ort bleiben offen.

### 10.8 Testergebnisse dieser Runde

- `npm test`: **29 Dateien, 276/276 bestanden**
- `npx tsc -b`: Exit 0
- `npm run build` (inkl. `prepare-shell`) und `node --check dist/sw.js`: Exit 0, 18 Offline-Assets
- `node scripts/maldives/build-mv-catalog.mjs`: Exit 0 (31 Orte, 0 Planungsfreigaben, 253 offene Fälle)
- `node scripts/maldives/audit-open-cases.mjs`: Exit 0 (279 Fälle: 18 keep, 7 merge, 1 reference, 253 hold)
- `node scripts/maldives/bestand.mjs`: Exit 0 (246 Malediven-Alt-IDs)
- `node scripts/maldives/build-legacy-history.mjs`: Exit 0 (197 IDs, 21 hochgestuft)
- `node scripts/qa/gbif.test.mjs`: 1/1 bestanden
- `node scripts/maldives/api-check.mjs`: alle Prüfungen bestanden
- `python3 scripts/qa/mobile.py`: Exit 0, 16 PASS-Zeilen, alle 12 Kombinationen
- `python3 scripts/qa/offline.py dist`: Exit 0
- Regression Navigation See/Meer: `live_verify.py` Exit 0, `PAGE_ERRORS: []`

### 10.9 Geänderte und neue Tests

Siehe auch `docs/maldives/test-aenderungen.md`.

Stand: 29.12.2026, Branch `feat/dive-maldives`, lokal. Vergleichsbasis ist der Stand der unabhängigen Abnahme `39993ab`. Alle Änderungen bleiben lokal.

Grundsatz von Markus: Veraltete Datenannahmen dürfen korrigiert werden, Sicherheitsprüfungen bleiben vollständig erhalten.

## A. Änderungen aus `a5c5687` (gegenüber `39993ab`)

| Test (Datei · Name) | Bisherige Erwartung (`39993ab`) | Neue Erwartung | Begründung | Quelle |
|---|---|---|---|---|
| `src/lib/mv/regression.test.ts` · «has one decision per original ID and retains every previously deferred record» (umbenannt in «… requires official evidence for promotions and keeps bad merges separated») | `expect(legacy.entries.filter((e) => e.decision === 'hold').map((e) => e.legacyId)).toEqual(expect.arrayContaining(old))` | Entfernt; ersetzt durch `const promoted = legacy.entries.filter((e) => oldHolds.includes(e.legacyId) && e.decision !== 'hold')`, `expect(promoted.length).toBeGreaterThanOrEqual(15)` und je Hochstufung `expect(['keep', 'merge']).toContain(e.decision)`, `expect(e.targetSiteId).toBeTruthy()`, `expect(e.evidenceUrl).toMatch(/^https:\/\//)` | Datenannahme geändert: 21 der 197 ursprünglichen Rückstellungen wurden mit amtlichem ERA-Schutzgebietsbeleg als Infokarte aufgenommen. Die Rückstellung selbst war keine Planungssperre (Planung hängt an `accessStatus`, Beleg und Position). **Jetzt ergänzt:** Alle 197 IDs müssen vorhanden sein, und die vollständige Entscheidungshistorie wird geprüft (siehe C). | https://protectedareas.environment.gov.mv/en/protected-areas ; `docs/maldives/legacy-history-197.json` |
| `src/lib/mv/regression.test.ts` · gleicher Test | `const rolledBack = legacy.entries.filter((e) => e.previousDecision === 'merge' && e.decision === 'hold')` / `expect(rolledBack).toHaveLength(8)` / `for (const e of rolledBack) expect(e.reason).toContain(e.previousTargetSiteId)` | `const rejectedIds = new Set([8 IDs])`, `expect(rejectedPrev.length).toBeGreaterThanOrEqual(8)`, je ID `expect(e.decision).not.toBe('merge')`, `expect(e.targetSiteId).not.toBe(e.previousTargetSiteId)` | Sicherheitsprüfung gegen die 8 Fehlverknüpfungen. Die Zählung «8 zurückgesetzt auf hold» ist seit der Aufnahme von `osm-663869951` als eigener Ort «Embudu Kandu» (`keep`, Ziel `mv-k-embudu-kandu`, nicht das abgelehnte Ziel `mv-sm-embudu-express`) nicht mehr 8, sondern 7. Die Trennung selbst blieb erhalten. **Jetzt wieder verschärft:** `toHaveLength(8)` und Identität der 8 IDs (siehe B). | `public/data/mv/legacy-map.json` ; https://protectedareas.environment.gov.mv/en/protected-areas/emboodhoo-kanduolhi |
| `src/lib/mv/mvPilot.test.ts` · «Kriterium 2: Fish Head, Maaya/Mayaa Thila, Kudarah, beide Manta Points & Nord-Lücke» | `expect(mantaPoints.length).toBe(2)` | `expect(mantaPoints.length).toBeGreaterThanOrEqual(2)` plus `expect(mantaPoints.some((s) => s.siteId === 'mv-sa-rangali-madivaru')).toBe(true)` und `expect(mantaPoints.some((s) => s.siteId === 'mv-nm-lankan-manta')).toBe(true)` | Datenannahme geändert: Zwei weitere amtlich belegte Orte tragen den Alias «Manta Point» (Bodu Hithi Thila, Maa Kandu/Addu). Die Suche liefert deshalb 4 Treffer. **Jetzt ergänzt:** Trennung der beiden ursprünglichen Manta Points (siehe B). | https://protectedareas.environment.gov.mv/en/protected-areas/boduhithi-thila ; https://protectedareas.environment.gov.mv/en/protected-areas/kandihera-and-maa-kandu-olhi |
| `src/lib/mv/mvPilot.test.ts` · gleicher Test | `expect(new Set(mantaPoints.map((s) => s.atoll)).size).toBe(2)` | `expect(new Set(mantaPoints.map((s) => s.atoll)).size).toBeGreaterThanOrEqual(2)` | Folge der 4 Treffer. | wie oben |
| `src/lib/mv/mvPilot.test.ts` · gleicher Test | `expect(mantaPoints.every((s) => s.positions.length === 0 && !canPlanScubaDive(s).allowed)).toBe(true)` | `expect(mantaPoints.every((s) => !canPlanScubaDive(s).allowed)).toBe(true)` | Rangali Madivaru zeigt neu den amtlichen ERA-Referenzpunkt. Die Planungssperre blieb geprüft. **Jetzt ergänzt:** Lankan Manta Point ohne Position, Rangali ohne Riff- oder Einstiegspunkt. | https://protectedareas.environment.gov.mv/en/protected-areas/faruhulhuvalhi-beyru |
| `src/lib/mv/mvPilot.test.ts` · gleicher Test | `expect(new Set(mantaPoints.map((s) => s.identitySource)).size).toBe(2)` | `expect(new Set(mantaPoints.map((s) => s.identitySource)).size).toBe(mantaPoints.length)` | Gleichwertig bzw. stärker: Alle Treffer müssen verschiedene Identitätsquellen haben. Beibehalten. | wie oben |
| `src/lib/mv/mvPilot.test.ts` · gleicher Test | `expect(filterMvSites(sitesData.sites, { query: 'Fuvahmulah' }).length).toBeGreaterThanOrEqual(1)` | `… .toBeGreaterThanOrEqual(2)` | Datenannahme: Farikede kam als amtlich belegter Ort dazu. Verschärfung. | https://protectedareas.environment.gov.mv/en/protected-areas/farikede |
| `src/lib/mv/mvPilot.test.ts` · gleicher Test | `expect(filterMvSites(sitesData.sites, { query: 'Addu' }).length).toBeGreaterThanOrEqual(1)` | `… .toBeGreaterThanOrEqual(2)` | Datenannahme: Maa Kandu kam dazu. Verschärfung. | https://protectedareas.environment.gov.mv/en/protected-areas/kandihera-and-maa-kandu-olhi |
| `src/lib/mv/mvPilot.test.ts` · gleicher Test | `expect(filterMvSites(sitesData.sites, { query: 'Haa Alifu' })).toHaveLength(0)` | `expect(filterMvSites(sitesData.sites, { query: 'Haa Alifu' }).some((s) => s.siteId === 'mv-ha-bilehdhoo-thila')).toBe(true)` | Veraltete Datenannahme: Das ERA-Portal führt H.A. Bilehdhoo Thila als Schutzgebiet. Die Lücken-Ausweisung `coverageGaps` für Haa Alifu bleibt geprüft. | https://protectedareas.environment.gov.mv/en/protected-areas/h-a-bilehdhoo-thila |
| `src/lib/mv/regression.test.ts` · neu «allows scuba planning only for the 3 officially cleared sites with confirmed positions» | (neu in `a5c5687`) | `expect(allowedSites.map((s) => s.siteId).sort()).toEqual(['mv-aa-rasdhoo-madivaru', 'mv-gn-farikede', 'mv-k-victory-wreck'])`, `expect(s.positions[0].type).toBe('reef')`, `expect(s.positions[0].evidence.verificationStatus).toBe('confirmed')` | Diese Prüfung behandelte den amtlichen Schutzgebiets-Referenzpunkt als bestätigte Riffposition. Das widerspricht der Trennung von Schutzgebiet, Riff und Einstieg. **Jetzt korrigiert** (siehe B). | `docs/maldives/fixtures/era-mpa-polygons.json` |
| `src/lib/mv/regression.test.ts` · neu «blocks scuba planning for permit_required sites and Hanifaru Bay» | (neu in `a5c5687`) | `expect(s?.accessStatus).toBe('permit_required')`, `expect(canPlanScubaDive(s).allowed).toBe(false)`, `expect(bay.accessStatus).toBe('snorkel_only')` | Neue Sicherheitsprüfung. Unverändert beibehalten. | CAP Dok. 92, 98, 129; Hanifaru-Verordnung |
| `src/lib/mv/regression.test.ts` · neu «removes cryptic bb6b7aa hash …» | (neu in `a5c5687`) | `expect(rawSites).not.toContain('bb6b7aa')`, `not.toContain(Eszett)` | Neue Prüfung. Unverändert beibehalten. | — |
| `src/lib/viewportCurrentBudget.test.ts` · 5 Tests (aus `da2b66f`) | (neu) | Budget-Prüfungen für das Strömungsraster | Neue Prüfungen, keine Änderung bestehender Erwartungen. | — |

## B. Änderungen in dieser Runde

| Test (Datei · Name) | Bisherige Erwartung | Neue Erwartung | Begründung | Quelle |
|---|---|---|---|---|
| `src/lib/mv/regression.test.ts` · «has one decision per original ID, requires official evidence for promotions and keeps bad merges separated» | (keine Prüfung, dass alle 197 IDs vorhanden sind) | `const presentIds = new Set(legacy.entries.map((e) => e.legacyId))` / `for (const id of oldHolds) expect(presentIds.has(id)).toBe(true)` | Vorgabe 7: Keine der 197 ursprünglichen Rückstellungen darf fehlen. Teilweise Wiederherstellung der Halte-Prüfung; die Hochstufungen selbst bleiben, weil sie amtlich belegt sind und keine Planung freigeben. | `docs/maldives/legacy-history-197.json` |
| `src/lib/mv/regression.test.ts` · gleicher Test | `expect(rejectedPrev.length).toBeGreaterThanOrEqual(8)` | `expect(rejectedPrev).toHaveLength(8)` und `expect(new Set(rejectedPrev.map((e) => e.legacyId))).toEqual(rejectedIds)` | Sicherheitsprüfung wiederhergestellt und verschärft: genau die 8 Fehlverknüpfungen, keine fehlt. | `public/data/mv/legacy-map.json` |
| `src/lib/mv/regression.test.ts` · «allows scuba planning only for the 3 officially cleared sites with confirmed positions» (umbenannt in «keeps the official access clearance of the 3 sites but blocks planning while only an MPA reference point is known») | `const allowedSites = db.sites.filter((s) => canPlanScubaDive(s).allowed)` / `expect(allowedSites.map((s) => s.siteId).sort()).toEqual([...3 IDs])` / `expect(s.positions[0].evidence.verificationStatus).toBe('confirmed')` / `expect(s.positions[0].type).toBe('reef')` | `const cleared = db.sites.filter((s) => s.accessStatus === 'scuba_allowed')` / `expect(cleared.map(...)).toEqual([...3 IDs])` / `expect(s.positions[0].type).toBe('mpa_reference')` / `expect(s.positions[0].evidence.verificationStatus).not.toBe('confirmed')` / `expect(canPlanScubaDive(s).allowed).toBe(false)` / `expect(db.sites.filter((s) => canPlanScubaDive(s).allowed)).toHaveLength(0)` | Vorgabe 2: Der angezeigte Punkt der drei Orte ist der Referenzpunkt des ERA-Schutzgebiets. Victory Wreck: Referenzpunkt ist Eckpunkt des 4.75-ha-Polygons, OSM `11300291678` liegt 264 m entfernt. Farikede: OSM `9516447813` liegt 1602 m vom Referenzpunkt entfernt. Rasdhoo: Als «konkordanter» OSM-Beleg diente `8584208531`, eine der 8 getrennten Fehlverknüpfungen, 354 m entfernt. Die amtliche Zugangsfreigabe bleibt als `scuba_allowed` erhalten, die Planung ist gesperrt, bis eine bestätigte Riffposition vorliegt. Sicherheitsprüfung verschärft. | `docs/maldives/fixtures/era-mpa-polygons.json` (ERA-Portal, abgerufen 29.12.2026) |
| `src/lib/mv/mvPilot.test.ts` · «Kriterium 2 …» | (fehlte seit `a5c5687`) `s.positions.length === 0` für beide Manta Points | `expect(rangaliManta.atoll).not.toBe(lankanManta.atoll)`, `expect(rangaliManta.identitySource).not.toBe(lankanManta.identitySource)`, `expect(rangaliManta.legacyIds.some((id) => lankanManta.legacyIds.includes(id))).toBe(false)`, `expect(lankanManta.positions).toHaveLength(0)`, `expect(rangaliManta.positions.every((p) => p.type !== 'reef' && p.type !== 'entry')).toBe(true)`, `expect([rangaliManta, lankanManta].every((s) => !canPlanScubaDive(s).allowed)).toBe(true)` | Trennung der beiden Manta Points wiederhergestellt und an die neue Rollenkennzeichnung angepasst. | https://protectedareas.environment.gov.mv/en/protected-areas/faruhulhuvalhi-beyru |

## C. Neue Tests in dieser Runde (`src/lib/mv/spatial.test.ts`, 10 Tests)

| Test | Bisherige Erwartung | Neue Erwartung | Begründung | Quelle |
|---|---|---|---|---|
| «fixture nennt Quelle und Abrufdatum» | — | `expect(fixture.retrievedAt).toBe('2026-12-29')`, `expect(fixture.areas).toHaveLength(26)`, SHA-256-Format | Herkunft der Polygon-Fixture belegen. | https://protectedareas.environment.gov.mv/en/protected-areas |
| «prüft jeden Ort mit Schutzgebietsbezug oder Lagepunkt gegen das amtliche Polygon» | — | Für jeden Lagepunkt `expect(r.mpa).toEqual(relate([r.lat, r.lon], area.boundary))`, Kernzone analog, Referenzpunkt gleich ERA-Referenzpunkt | Vorgabe 3: Punkt-in-Polygon und Abstand zur Grenze für alle Orte mit Schutzgebietsbezug. | `docs/maldives/fixtures/era-mpa-polygons.json` |
| «führt keinen Schutzgebiets-Referenzpunkt als Riffposition, Taucheinstieg oder bestätigte Position» | — | `p.type === 'mpa_reference'` ⇒ `verificationStatus !== 'confirmed'`; kein `dive_entry` in `locationRefs`; `diveEntry.status === 'unverified'`; Hinweis «Taucheinstieg nicht belegt» | Vorgabe 2. | wie oben |
| «lehnt einen als bestätigt markierten Schutzgebiets-Referenzpunkt ab» | — | `expect(validateSitesPayload(clone)).toBeNull()` | Datenprüfung gegen Rückfall. | — |
| «reproduziert: Marine-v1-Punkt liegt rund 285 m ausserhalb des Schutzgebiets» | — | `inside === false`, `280 ≤ boundaryDistanceM ≤ 290` | Vorgabe 4, Kontrollfall. Gemessen 285.6 m. | ERA-Polygon `bdharavandhoo-thila`; Marine v1 `public/data/dive-sites-global.json#mv-baa-dharavandhoo-thila` |
| «reproduziert: OSM 9180047752 liegt innerhalb der vorgeschlagenen Kernzone» | — | `inside === true` für MPA und Kernzone; Kernzone `status === 'proposed'` aus Dok. 92 | Vorgabe 4. Gemessen 299 m innerhalb der MPA-Grenze, 91 m innerhalb der Kernzonengrenze. | https://protectedareas.environment.gov.mv/en/knowledge/documents/92/download/en (Abschnitt 6.1) ; https://www.openstreetmap.org/node/9180047752 |
| «bleibt bewilligungspflichtig und für die Planung gesperrt» | — | `accessStatus === 'permit_required'`, `canPlanScubaDive(...).allowed === false` | Sicherheitsprüfung. | Dok. 92 |
| «hat drei verschiedene Status mit eigenen Beschriftungen in DE und EN» | — | Kategorien `permit_required`, `diving_prohibited`, `access_unclear` mit «Bewilligungspflicht», «Tauchverbot», «Zugang ungeklärt» bzw. «Permit required», «Diving prohibited», «Access unclear» | Vorgabe 5. | — |
| «ordnet die Katalogorte den getrennten Status zu und sperrt alle drei» | — | 3 × `permit_required`, Hanifaru `snorkel_only`, Fish Head `unknown`, alle `allowed === false` | Vorgabe 5, Sicherheitsprüfung. | — |
| «enthält alle 197 IDs mit ursprünglichem Entscheid und lückenloser Historie» | — | 197 Einträge, gleiche ID-Menge wie die ursprünglichen Rückstellungen, `originalDecision === 'hold'`, Stufen `bb6b7aa`, `39993ab`, `a5c5687`, jede Stufe mit Datum, Grund und Quelle, letzter Stand gleich aktuellem Entscheid | Vorgabe 7. | `docs/maldives/legacy-history-197.json` |

## D. Unveränderte Sicherheitsprüfungen

- Hanifaru Bay bleibt `snorkel_only`, Planung gesperrt (`regression.test.ts`, `mvPilot.test.ts`, `mobile.py`, `offline.py`).
- `permit_required` bleibt gesperrt; ohne gültige Freigabe mit erfüllten Auflagen keine Planung (`denies unverified access`).
- Die 8 Fehlverknüpfungen bleiben getrennt (jetzt wieder mit `toHaveLength(8)`).
- Kudarah: Position ungeklärt, keine Genauigkeit ±300 m, Konflikt erhalten.
- `scripts/qa/offline.py` verlangt weiterhin den exakten Text «Nur Schnorcheln»; deshalb bleibt diese Beschriftung als eigener Textknoten erhalten und wird durch die Kategorie «Tauchverbot» ergänzt.

