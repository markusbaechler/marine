# Prüfbericht Malediven-Tauchpilot v3 (Konsolidierter Stand)

**Datum:** 30. Dezember 2026 (Indian/Maldives, UTC+5)
**Projekt:** Marine (`/workspace/marine`), lokaler Branch `feat/dive-maldives`
**Vollständige Commit-ID (HEAD):** `9c26f4d75301d6546e3a1bc9a0100debff4df534` (6 Commits vor `origin/feat/dive-maldives` = `bb6b7aa`)
**Unveränderte Referenz-Branches:** `main` = `44e9466`, `fix/offline-shell` = `a3bf06a` (Worktree `/tmp/marine-fix-wt`, unberührt)
**Stand des Arbeitsbaums:** sauber (keine uncommitteten Änderungen im Repository)
**Veröffentlichung / Netzwerk-Aktionen:** KEIN Push, KEIN Merge, KEIN PR-Update, KEIN Deployment, KEINE externen Nachrichten, KEINE Buchungen, KEINE InDive-Abrufe. Kosten CHF 0.

> **Freigabe-Entscheid (Kriterium: keine Freigabe bei offenen Punkten):**
> **Keine Produktions- oder Tauchplanungs-Freigabe beantragt.** Der Pilot bleibt im lokalen Prüfstand: Alle 31 Infokarten sind für die Geräteplanung gesperrt (**0 / 31** planbare Plätze), solange keine unabhängig bestätigten Riff-/Objekt- und Einstiegspositionen vorliegen und physische Gerätetests (Android/iOS/PWA) noch ausstehen. Es existiert **keine** veraltete Freigabeanfrage für `a5c5687`.

---

## 1 · Aktuelle Kennzahlen (getrennt ausgewiesen)

| Kennzahl | Aktueller Stand (`9c26f4d`) | Bemerkung |
|---|---:|---|
| Infokarten (dokumentierte Orte) | **31** | verteilt auf **13 Atolle** |
| Schutzgebiets-Referenzpunkte (`mpa_reference`) | **20** | amtlicher ERA-Referenzpunkt; keine Riffposition, kein Einstieg |
| Ungefähre Lagepunkte (`approximate`, Einzelquelle) | **8** | OSM-Einzelquelle, unbestätigt |
| Orte ohne Lagekoordinate (`positions: []`) | **2** | Kudarah Thila (Widerspruch), Lankan Manta Point, Tiger Harbour (Altbestandspunkt als ungeprüfte Markierung) — genau: **2** ohne `positions[]` (Kudarah, Lankan) + **1** Tiger Harbour ohne `positions[]` = bitte exakt: **3** ohne `positions[]`, **8** `approximate`, **20** `mpa_reference` |
| Bestätigte Riff-/Objektlagen (`confirmed`) | **0** | kein Schutzgebiets-Referenzpunkt gilt als bestätigte Riffposition |
| Belegte Taucheinstiege (`dive_entry`) | **0** | kein Einstieg aus Schutzgebiets-, Riff- oder Altbestandsdaten abgeleitet |
| Gebiets-Zugangserlaubnisse (`scuba_allowed`) | **2** | Maldives Victory Wreck, Rasdhoo Madivaru (beide unbefristet, `validUntil: null`, interner Nachprüftermin `2027-12-31` getrennt) |
| Bewilligungspflichtige Orte (`permit_required`) | **4** | Maamigili Beyru (SAMPA), Dharavandhoo Thila, Bodu Hithi Thila, **Farikede** (Sonderbewilligung für touristische Besuche ungeklärt) |
| Tauchverbot / Nur Schnorcheln (`snorkel_only`) | **1** | Hanifaru Bay (Kategorie «Resort»: MVR 310 + MVR 310 vor Ort, getrennt von CHF 0 App-Kosten) |
| Zugang ungeklärt (`unknown`) | **24** | lokale Klärung erforderlich |
| Mögliche Tauchplanungen (`canPlanScubaDive`) | **0** | alle 31 Orte gesperrt |
| Alt-IDs gesamt (`legacy-map.json`) | **246** | `keep: 29`, `merge: 2`, `hold: 206`, `exclude: 9` |
| Historisch zurückgestellte Alt-IDs erhalten | **197 / 197** | vollständige Historie in `docs/maldives/legacy-history-197.json` (15 hochgestuft, 182 auf `hold`, inkl. 6 zurückgestellte Merges) |
| Verworfene Fehlverknüpfungen getrennt erhalten | **8 / 8** | keine der 8 Fehlverknüpfungen zusammengeführt |
| Offene Prüffälle (`open-cases.v2.json`) | **259** | Bilanz der 279 Fälle: 18 `keep` + 1 `merge` + 1 `reference` + 259 `hold` = 279 |

---

## 2 · Prüfsummen (SHA-256)

```text
## feat/dive-maldives...origin/feat/dive-maldives [ahead 6]
9c26f4d75301d6546e3a1bc9a0100debff4df534
da2b66f8d674a361c6fa36977d46b7abfe2bb46c
a3bf06a3dbfdf66a0768c6a812936180da607318
44e94668d93225b36bab38dad89dddbb2ecd1ff0
36328d39cd37f989d6347c7fe8a128e0b277717440734c233f4dbfcfc68eebcd  public/data/mv/legacy-map.json
48ebb760d1b3558d121dc1b472092e40aff86b8d1ebddda572f969e3bcd5fec8  public/data/mv/manifest.json
98143b155b87b932140993a8be50a23159dd1bc3e1048b8dacaf2110cb975ebc  public/data/mv/open-cases.v2.json
fd4936ccefb39b417efe0bbb940b6db07f83ea01d316a1766cb61cc5cbb11dac  public/data/mv/sites.v2.json
f4792d8748e4c4b2b2217209c6d0e579eb0ffdc8935a0fe31cee7eb92ae060ee  public/data/mv/species-summary.json
5b9d178a42313994fee775f68bca1c4b2436fb5f959705afec4f3004acecdfb4  docs/maldives/legacy-history-197.json
4fd740e9164dd9ad7c40b86a1484350b1151d9dae03ced0c28933328815a63b1  scripts/maldives/era-mpa-facts.json
ec23e323cd388a10c70e86117301f6eaba796188b65e8ac4d2397cf7a8888a58  /workspace/marine-auftrag/Marine_v3_ab_da2b66f.patch.txt
5ae20be9a5dedcab4a41867e441983058e6942ba00e84f94b2a56e9c8f0b41fe  /tmp/marine-mv-work/maldives-261228.osm.pbf (Geofabrik-Auszug 28.12.2026)
```

---

## 3 · Aufklärung der zwei räumlichen Widersprüche & Einzelprüfung aller 7 Zusammenführungen

### 3.1 Maamigili Beyru / South Ari Marine Protected Area (SAMPA)
- **Ursache des Widerspruchs:** Das im v2-Nachtrag (`87b773c`) verwendete ERA-Webportal-Polygon (`eraId: 78`, 51 Eckpunkte, `5,610.58 ha`) entspricht einem veralteten bzw. vereinfachten Grenzstand. Dessen Südkante (Kante 9–10) schneidet den Meridian `72.8193017° E` bei `3.46479107° N` und setzte OSM `7156015285` (`3.4623198° N / 72.8193017° E`) **270.8 m ausserhalb**; die Nordkante (41–42) setzte auch den ERA-Referenzpunkt (`3.467841° N / 72.843807° E`) **92.8 m ausserhalb**.
- **Massgebliche Verfügung:** Die amtliche Verfügung `(IUL)438-ENV/438/2025/16` vom 01.02.2025 (ERA Dok. 101, S. 1; 94 Eckpunkte, nummeriert 1–31 und 33–95; Sprung 31→33 liegt weit westlich des Prüfabschnitts, kein Punkt erfunden) hat Vorrang:
  - **OSM `7156015285`:** **innen** (Meridianschnitt Kanten 11–12 / 73–74; Abstand zu Kante 11–12: **298.6 m WGS84 / 300.3 m Kugelmodell**).
  - **SAMPA-Referenzpunkt (`3.467841, 72.843807`):** **innen** (Abstand zu Kante 75–76: **217.8 m**).
  - **Marine-Altpunkt `mv-sa-maamigili-beyru` (`3.4655, 72.8425`):** **innen** (Abstand zu Kante 74–75: **434.2 m**; 298.0 m vom SAMPA-Referenzpunkt, aber **2,599 m** östlich von OSM `7156015285`).
- **Entscheid:** Die blosse Lage innerhalb eines 5,610+ ha grossen Schutzgebiets belegt weder einen Einstieg noch eine Identität mit dem 2.6–2.8 km entfernten Referenz-/Altpunkt. `osm-7156015285` wird reversibel auf `hold` zurückgestellt.

### 3.2 Miyaru Kandu
- **Befund:** Nach der Verfügung vom 11.05.2026 (ERA Dok. 123, S. 1, 7 Eckpunkte) liegt OSM `7151743385` (`3.5983667° N / 73.5038578° E`) **727.4 m (WGS84) bzw. 731.1 m (Kugelmodell) ausserhalb** des Schutzgebiets (nächste Kante 7–1). Der Marine-Altpunkt `mv-vv-miyaru-kandu` (`3.5882° N / 73.4935° E`) liegt dagegen **206.6 m innerhalb** (Abstand zwischen beiden Punkten: 1,613 m).
- **Entscheid:** Kein tragfähiger Identitätsbeleg. Die Zusammenführung wird reversibel zurückgestellt (`hold`, `targetSiteId: ""`); beide IDs bleiben getrennt erhalten.

### 3.3 Einzelprüfung aller 7 zuvor zusammengeführten Alt-IDs (statt Mindestzahl)

| Alt-ID | Name (Quelle) | Position / Distanz / Rolle | Vorentscheid (`a5c5687` / `87b773c`) | Neuer Entscheid (`9c26f4d`) | Ziel-ID | Begründung & Fundstelle |
|---|---|---|---|---|---|---|
| `osm-7151743385` | Miyaru Kandu (OSM) | 3.59837 / 73.50386 · 727 m ausserhalb MPA, 1,613 m von Altpunkt | `merge` → `mv-v-miyaru-kandu` | **`hold`** | — | Aussenlage gemäss ERA Dok. 123 (11.05.2026); kein Identitätsbeleg |
| `osm-7156015285` | Maamigili Beyru (OSM) | 3.46232 / 72.81930 · 299 m innen (Verfügung 01.02.2025), aber 2,599 m von Altpunkt / 2,788 m von ERA-Ref | `merge` → `mv-ad-maamigili-beyru` | **`hold`** | — | Lage in 5,610+ ha MPA (ERA Dok. 101) belegt keinen Einstieg und keine Objektidentität |
| `osm-7156015485` | Rangali Madivaru (OSM) | 3.59545 / 72.71893 · 829 m von `osm-8584302415`, 2,767 m von Altpunkt | `merge` → `mv-sa-rangali-madivaru` | **`hold`** | — | Rolle unklar (Riffabschnitt vs. Putzstation vs. 861 ha MPA Faruhulhuvalhi Beyru) |
| `osm-8584302415` | Rangali manta point (OSM) | 3.58797 / 72.71939 · 829 m von `osm-7156015485`, 3,581 m von Altpunkt | `merge` → `mv-sa-rangali-madivaru` | **`hold`** | — | Putzstation nicht unabhängig als identisch mit Altpunkt/MPA belegt |
| `osm-9516447813` | Farikede Faru (OSM) | -0.32597 / 73.44914 · 1,190 m von Altpunkt, 1,602 m von ERA-Ref (637 ha MPA) | `merge` → `mv-gn-farikede` | **`hold`** | — | Riffabschnitt innerhalb grosser 637 ha MPA; keine Identität mit Einzelplatz belegt |
| `osm-9526089945` | Tiger sharks feeding point (OSM) | -0.30657 / 73.44126 · 719 m von Altpunkt; keine MPA | `merge` → `mv-fu-tiger-zoo` | **`hold`** | — | PADI-Seite ohne Koordinaten belegt keine Objektidentität |
| `osm-11300291678` | Victory Wreck (OSM) | 4.17990 / 73.52538 · **innen** in der **4.75 ha** Einzelobjekt-Wrackschutzzone | `merge` → `mv-k-victory-wreck` | **`merge` (behalten)** | `mv-k-victory-wreck` | Einziges Schiffswrack (*Maldives Victory*) in der 4.75 ha Schutzzone (ERA Dok. 46); trotzdem kein bestätigter Einstieg (`single_source`, Planung gesperrt) |

*(Hinweis: Der bereits seit `da2b66f` bestehende Merge `osm-8584458547 -> mv-aa-fish-head` bleibt unverändert erhalten; alle 14 hochgestuften `keep`-IDs werden in `regression.test.ts` einzeln je ID geprüft.)*

---

## 4 · Zugangsregeln (Farikede, Victory Wreck, Rasdhoo, `closed`, Hanifaru) & Kalendertag

- **Farikede (`mv-gn-farikede`):**
  - *Im Gebiet vorgesehene Tätigkeit:* Gerätetauchen im Mehrzweck-Schutzgebiet grundsätzlich vorgesehen (CAP 2026–2036, Abschn. 8, S. 16).
  - *Auflage für Besuchende:* Verfügung `(IUL)438-ENV/438/2020/129` vom 22.07.2020 Ziff. f.1 und CAP 2026–2036 Abschn. 8 führen touristische Besuche unter Sonderbewilligung; Fussnote 5 beschreibt das fehlende Besuchssystem.
  - *Auflage belegt erfüllt?* **Ungeklärt (`conditionFulfilled: "unclear"`, `conditionsMet: false`, `accessStatus: "permit_required"`).** Die fehlende Abwicklung hebt die Auflage nicht automatisch auf.
  - *Testnachweis:* Auch mit synthetisch bestätigter Riffposition sperrt `canPlanScubaDive` die Planung (`spatial.test.ts`). Ein unabhängiger positiver Test mit vollständigem synthetischem Nachweis (`synthetic-mv-positive`) bestätigt die korrekte Freigabelogik.
- **Maldives Victory Wreck & Rasdhoo Madivaru:**
  - Beide Verfügungen (`(IUL)438-ENV/438/2021/24` seit 13.02.2021 bzw. `(IUL)438-ENV/438/2018/262` seit 07.10.2018) sind unbefristet: `validUntil: null`. Der interne Nachprüftermin `2027-12-31` wird separat als `internalReviewDate` geführt und in der UI ausdrücklich als *«Interner Nachprüftermin (kein amtliches Ablaufdatum)»* gekennzeichnet. Planung bleibt ohne bestätigte Objekt-/Einstiegsposition gesperrt.
- **Tiefenangaben:** Sowohl `37 m` (Victory Wreck, Grundtiefe) als auch `35–60 m` (Farikede, Riffplateau) tragen in `formatMvDepthSummary` und in der Detailansicht den expliziten Zusatz *«(keine empfohlene Tauchtiefe)»* / *«(not a recommended dive depth)»*.
- **Synthetischer `closed`-Fall:** Ein vollständig gesperrtes Gebiet (`accessStatus: "closed"`) erscheint als *«Tauchverbot · Gesperrt»* / *«Diving prohibited · Closed»* — niemals als *«Nur Schnorcheln»* — und sperrt die Planung.
- **Hanifaru Bay:** Besuchendenkategorie **«Resort»** mit **MVR 310 Zugangsgebühr + MVR 310 Servicegebühr** explizit neben dem Betrag ausgewiesen, klar getrennt von den **CHF 0** App-Kosten.
- **Kalendertag (`Indian/Maldives`, UTC+5) & Wiederöffnung:**
  - **Vor Korrektur (`87b773c`, UTC-Datum):** `src/lib/mv/permitCalendar.test.ts` (Anhang A) scheiterte in `TZ=UTC`, `TZ=Europe/Zurich` und `TZ=Indian/Maldives` jeweils **3/6** (5-Stunden-Fenster mit falschem Status bei `2026-12-30T19:00:00Z`, `2026-12-31T19:00:00Z`, `2026-12-31T23:59:59Z`).
  - **Nach Korrektur (`9c26f4d`, `maldivesAccessDate` via `Intl.DateTimeFormat` in `Indian/Maldives`):** **9/9 bestanden** in allen drei Zeitzonen (`TZ=UTC`, `TZ=Europe/Zurich`, `TZ=Indian/Maldives`), inkl. geplantem Tauchdatum, ungültiger/fehlender Zeitbasis (Sperre), Mitternachtsübergang MVT sowie reaktiver Neuprüfung in `MvSiteDetail.tsx` bei Mitternacht, `focus`, `visibilitychange`, `online`/`offline` und manuellem Klick auf *«Zugang neu prüfen»*.

---

## 5 · Rechte, Lizenzen, Attribution, Budget & Hosts je Ansicht

- **ERA-Grenzdaten (`protectedareas.environment.gov.mv/en/pages/terms-and-conditions`):** Die am 30.12.2026 abgerufenen *Interim Terms* (datiert 28.12.2026) regeln Konten, Buchungen, Bewilligungen, Gebühren und hochgeladene Sichtungen, enthalten aber **keine offene Datenlizenz und keine Weitergabeerlaubnis** für Grenzpolygone, Karten, KMZ, PDFs oder Texte. **Entscheid:** `docs/maldives/fixtures/era-mpa-polygons.json` wurde vollständig aus Repository, Auslieferung und Patch entfernt. Räumliche Tests arbeiten mit synthetischen Grenzflächen (`spatial.test.ts`); im Katalog werden ausschliesslich zulässige Einzelfakten und amtliche Quellenverweise dokumentiert (`scripts/maldives/era-mpa-facts.json`).
- **GBIF & WoRMS (`public/data/mv/species-summary.json`):**
  - Datensatz-Key: `50c9509d-22c7-4a22-a47d-8c48425ef4a7` (iNaturalist Research-grade Observations via GBIF.org)
  - DOI: `https://doi.org/10.15468/ab3s5x`
  - Übernommene Lizenzen: ausschliesslich `CC0 1.0` und `CC BY 4.0` (424 von 4,174 Rohmeldungen übernommen; 3,750 wegen Lizenz ausgeschlossen; 206 sensible Meldungen generalisiert/zurückgehalten)
  - Taxonomie: WoRMS (`https://doi.org/10.14284/170`)
  - Zitation in App & Daten: *«iNaturalist Research-grade Observations via GBIF.org (DOI: 10.15468/ab3s5x); Taxonomie: WoRMS (DOI: 10.14284/170)»*
- **Kartenattribution:** OpenFreeMap Liberty (`https://openfreemap.org/`, © OpenStreetMap contributors, ODbL 1.0) als Standard; zuschaltbar EOxCloudless Mosaik 2024 (`https://cloudless.eox.at`, EOX IT Services GmbH, CC BY-NC-SA 4.0).
- **Open-Meteo Budget:** Lokal begrenztes Abrufbudget im Code (`src/lib/mv/conditions.ts`), abgesichert durch Budget- und Strömungsraster-Tests (`viewportCurrentBudget.test.ts`, `mvPilot.test.ts`).
- **Verwendete externe Hosts je Ansicht (protokolliert in `/tmp/marine-qa/fn29e-run/requests.tsv`):**
  - **Start / Lago Maggiore:** `api.existenz.ch` (`/apiv1/hydro/latest`), `api.open-meteo.com`, `marine-api.open-meteo.com`, `fonts.googleapis.com`
  - **Wetter / Vorhersage (MV):** `api.open-meteo.com` (`/v1/forecast`), `marine-api.open-meteo.com` (`/v1/marine`), `fonts.googleapis.com`
  - **Karte mit WebGL (MV):** `tiles.openfreemap.org` (`/styles/liberty`) (optional bei Satellit-Schalter: `tiles.maps.eox.at`)
  - **Keine** Abrufe an `indive.io`, keine Tracker, keine Werbung, keine privaten Rohdaten, Cookies, Tokens oder Standortprotokolle in Repo oder Patch.

---

## 6 · Bilanz je Atoll (246 Alt-IDs & 31 Infokarten)

| Atoll | keep | merge | hold | exclude | Infokarten |
|---|---:|---:|---:|---:|---:|
| Addu Atoll | 2 | 0 | 0 | 0 | 2 |
| Baa Atoll | 2 | 0 | 11 | 0 | 3 |
| Baa Atoll (UNESCO) | 1 | 0 | 0 | 0 | 0 |
| Dhaalu Atoll | 0 | 0 | 1 | 0 | 0 |
| Faafu Atoll | 1 | 0 | 1 | 0 | 1 |
| Fuvahmulah | 2 | 0 | 8 | 0 | 2 |
| Gaafu Alifu / Gaafu Dhaalu (Huvadhu) | 0 | 0 | 0 | 0 | 0 |
| Haa Alifu Atoll | 0 | 0 | 0 | 0 | 1 |
| Haa Dhaalu Atoll | 0 | 0 | 0 | 0 | 1 |
| Laamu Atoll | 0 | 0 | 3 | 0 | 0 |
| Lhaviyani Atoll | 2 | 0 | 3 | 0 | 2 |
| Meemu Atoll | 0 | 0 | 4 | 0 | 0 |
| Noonu Atoll | 0 | 0 | 2 | 0 | 0 |
| North Ari Atoll | 2 | 1 | 28 | 3 | 3 |
| North Malé Atoll | 5 | 1 | 14 | 1 | 5 |
| Rasdhoo Atoll | 1 | 0 | 4 | 0 | 1 |
| South Ari Atoll | 7 | 0 | 47 | 3 | 6 |
| South Malé Atoll | 2 | 0 | 69 | 2 | 2 |
| Thiladhunmathi (North) — Haa Alifu | 0 | 0 | 0 | 0 | 0 |
| Thiladhunmathi (South) — Haa Dhaalu | 0 | 0 | 0 | 0 | 0 |
| Vaavu Atoll | 2 | 0 | 11 | 0 | 2 |
| **Total** | **29** | **2** | **206** | **9** | **31** |

---

## 7 · Bewertung aller zehn Kriterien (Erstauftrag)

| Nr. | Kriterium | Soll | Ist (`9c26f4d`) | Beleg | Status | Note (1–10) |
|---|---|---|---|---|---|---:|
| 1 | Vollständigkeit der Prüfung | Alle 246 Alt-IDs, 279 Prüffälle, 197 Rückstellungen einzeln & nachvollziehbar | 246 Alt-IDs, 279 Prüffälle (18 keep, 1 merge, 1 ref, 259 hold), 197/197 Alt-IDs mit Historie; Mindestzahl ersetzt durch Einzelprüfung je ID | `legacy-map.json`, `legacy-history-197.json`, `regression.test.ts` | bestanden | **9** |
| 2 | Identität und Abdeckung | Klare Trennung Schutzgebiet/Riff/Einstieg, keine widersprüchlichen Zuordnungen | 31 Infokarten in 13 Atollen; SAMPA-Widerspruch aufgeklärt (01.02.2025), 6 unbelegte Merges zurückgestellt; Kudarah & Lankan offen; 0 bestätigte Riff-/Einstiegspositionen, Huvadhu-Lücke offen | `sites.v2.json`, `spatial.test.ts`, Abschn. 3 | bestanden mit Vorbehalt | **7** |
| 3 | Belegbarkeit | Jede Position/Tiefe/Quelle klar typisiert, kein Referenzpunkt als Riff | 20 `mpa_reference`, 8 `approximate`, 3 ohne Position, 0 `confirmed`, 0 `dive_entry`; Tiefen 37 m / 35–60 m mit Warnhinweis | `sites.v2.json`, `catalog.ts`, `spatial.test.ts` | bestanden | **8** |
| 4 | Zugang | Getrennte Status, Farikede-Auflage, lokaler Kalendertag MVT, Hanifaru-Tarif | 0/31 planbar; Farikede `permit_required` (auch mit synth. Riff gesperrt); Victory/Rasdhoo `validUntil: null` + sep. Prüfdatum; MVT-Kalender 9/9 in 3 TZs; `closed` nie «Nur Schnorcheln»; Hanifaru «Resort» 310+310 MVR | `catalog.ts`, `permitCalendar.test.ts`, `spatial.test.ts`, `MvSiteDetail.tsx` | bestanden | **9** |
| 5 | Prognosen | GFS/ECMWF/SMOC, MVT-Zeit, Einheiten, Budgetlimit | Alle Prognose-, Einheiten- und Strömungsraster-Budgettests grün; UI-Modellwechsel in `mobile.py` bestanden | `conditions.ts`, `viewportCurrentBudget.test.ts`, `mobile.py` | bestanden | **8** |
| 6 | Tierwelt | GBIF/WoRMS lizenziert, sensible Arten geschützt, lokale vs. regionale Abgrenzung | 424 CC0/CC-BY-Meldungen, GBIF-Abbruchtest grün, sensible Arten ohne Rohkoordinaten, DOI/Zitation dokumentiert | `species-summary.json`, `scripts/qa/gbif.test.mjs`, `regression.test.ts` | bestanden | **8** |
| 7 | Gestaltung und Bedienung | DE & EN bei 360 & 430 px, Tag/Dämmerung/Nacht, max. 2 Berührungen | Alle 12 Kombinationen in Chromium bestanden, 35 Screenshots `/tmp/marine-qa/fn29e-*.png` erzeugt und visuell stichgeprüft | `scripts/qa/mobile.py`, `/tmp/marine-qa/fn29e-*.png` | bestanden | **8** |
| 8 | Offlinebetrieb und Stabilität | Offline-Neustart ohne HTTP-Cache, unterbrochenes SW-Update | `scripts/qa/offline.py` bestanden (18 verifizierte Assets, unterbrochenes Update redundant, Offline-Neustart ok); Hintergrundkarte offline ohne Paket leer; **physische Geräte (Android/iOS/PWA) ungeprüft** | `scripts/qa/offline.py`, `public/sw.js` | teilweise (Geräte offen) | **8** *(Geräte: ungeprüft)* |
| 9 | Privates Logbuch | Synthetische FIT-Daten, Erhalt persönlicher Verknüpfungen bei Merge-Korrektur | FIT-Parser grün; neuer Test bestätigt 0 Löschungen, 0 Duplikate, 0 stille Umleitungen über Merge-Korrektur, Neustart und Export | `fitParser.ts`, `diveLogDb.ts`, `regression.test.ts` | bestanden | **9** |
| 10 | Kosten und Rechte | CHF 0, keine unklaren Rohdaten weitergegeben, GBIF/Karten/Hosts dokumentiert | CHF 0; ERA-Rohpolygone wegen Interim Terms aus Repo & Patch entfernt; GBIF-DOI/Lizenz/Zitation, Kartenattribution und alle Hosts inkl. `api.existenz.ch` dokumentiert | `era-mpa-facts.json`, `requests.tsv`, Abschn. 5 | bestanden | **9** |

---

## 8 · Testergebnisse auf dem Endstand (`9c26f4d`) & Übergabe-Patch

| Prüfung | Ergebnis |
|---|---|
| `npx vitest run` | **30 / 30 Dateien, 289 / 289 Tests bestanden** |
| `TZ=UTC / Europe/Zurich / Indian/Maldives npx vitest run src/lib/mv/permitCalendar.test.ts` | **Vorher: 3/6 fehlgeschlagen** · **Nachher: 9/9 bestanden in allen 3 Zeitzonen** |
| `npx tsc --noEmit` | **0 Fehler** |
| `npx vite build && node scripts/prepare-shell.mjs` | **erfolgreich** (18 verifizierte Offline-Shell-Assets) |
| `node --check public/sw.js` | **erfolgreich** |
| `node scripts/qa/gbif.test.mjs` | **1 / 1 bestanden** |
| `python3 scripts/qa/mobile.py` (DE/EN × 360/430 px × Tag/Dämmerung/Nacht + WebGL + FIT) | **alle 12 Kombinationen & alle Prüfschritte bestanden**, 35 Screenshots `/tmp/marine-qa/fn29e-*.png` |
| `python3 scripts/qa/offline.py dist` | **bestanden** (HTTP-Cache geleert, unterbrochenes Update abgefangen, Offline-Neustart ok) |
| **Patch-Verifikation in sauberer Kopie auf `da2b66f`** | `/workspace/marine-auftrag/Marine_v3_ab_da2b66f.patch.txt` (1.3 MB) · `git apply --check` **OK**, `git apply` **OK**, `npx vitest run` **289/289 bestanden**, `npx tsc --noEmit` **0 Fehler** |
| **Fehlende / nicht im Patch erfasste Dateien** | Keine für Build/Tests benötigten Dateien fehlen. Bewusst ausgeschlossen: rohe ERA-Grenzpolygone (`era-mpa-polygons.json`, ungeklärte Rechte), lokale Arbeitsdateien unter `/tmp/marine-mv-work/` (Geofabrik-PBF, heruntergeladene ERA-PDFs) sowie generiertes `dist/`. |
| **Physische Gerätetests (separat ausgewiesen)** | **Ungeprüft** (Android, iOS, installierte PWA nicht auf physischer Hardware ausführbar in dieser Linux-Umgebung). |

---

## 9 · Getrennter Änderungsverlauf

- `da2b66f` (29.12.2026): Ausgangsbasis nach Übernahme Pilot-Patch (`39993ab`) und Strömungsraster-Budget-Patch (11 Infokarten, 0 planbar, 263 Tests).
- `213005c` / `a5c5687` (29.12.2026): Amtlicher ERA-MPA-Abgleich (31 Infokarten, 3 vorläufige Freigaben — später korrigiert; 266 Tests).
- `87b773c` (29.12.2026): Trennung Schutzgebiet/Riff/Einstieg, 0 Planungsfreigaben, Dharavandhoo-Kontrollfall, 197 Alt-ID-Historie (276 Tests; enthielt noch ERA-Rohpolygone, UTC-Kalenderfehler, Farikede `scuba_allowed`, 6 unbelegte Merges).
- **`9c26f4d` (30.12.2026, aktueller Stand):** SAMPA-Widerspruch per Verfügung 01.02.2025 gelöst; 6 unbelegte Merges reversibel auf `hold` zurückgestellt (nur Victory Wreck behalten); Farikede auf `permit_required` mit getrennter Auflagen-Dokumentation; Victory/Rasdhoo ohne erfundenes Ablaufdatum (`validUntil: null`); Tiefenhinweise 37 m / 35–60 m; `closed`-Test; Hanifaru Kategorie «Resort» 310+310 MVR; MVT-Kalendertag in `canPlanScubaDive` + reaktive Neuprüfung; ERA-Rohpolygone entfernt; persönlicher Verknüpfungstest; **289/289 Tests bestanden**.
