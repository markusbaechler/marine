# Abnahme-Prüfliste & Freigabevorschlag — Malediven-Tauchpilot

**Datum:** 29. Dezember 2026 · **Branch:** `feat/dive-maldives` · **Referenzstand:** `main @ 44e9466`  
**Deployment-Status:** Kein produktives Deployment ausgelöst (`.github/workflows/deploy.yml` deployt ausschliesslich bei Push auf `main`).  
**Hinweis zum ZIP-Kit:** Das im Auftrag referenzierte ZIP-Kit lag bei Übergabe nicht vor; alle Werkzeuge (`bestand.mjs`, `osm-abgleich.py`, `api-check.mjs`, `quellen.json`, `maldives.overpassql`) wurden unter `scripts/maldives/` nachgebaut und gegen `maldives-261228.osm.pbf` (SHA-256 exakt bestätigt: `5ae20be9a5dedcab4a41867e441983058e6942ba00e84f94b2a56e9c8f0b41fe`) ausgewertet.

## Bewertung nach den zehn Abnahmekriterien (Abschnitt 4)

| Nr. | Kriterium | Status | Note (1–10) | Konkreter Nachweis & Befund |
|---:|---|---|---:|---|
| 1 | Vollständigkeit der Prüfung | bestanden | **9/10** | Alle 246 MV-Alt-IDs in `docs/maldives/pruefliste-mv.csv` & `public/data/mv/legacy-map.json` einzeln entschieden (`keep: 30`, `merge: 10`, `hold: 197`, `exclude: 9`, **`pending: 0`**). Alle 75 zusätzlichen OSM-Objekte (190 gesamt; +2 unbenannte Schnorchel-Linien `way/679477256`, `way/679477257` ggü. GDAL-188 erklärt) in `docs/maldives/osm-abgleich-mv.csv` klassifiziert und entschieden (`pending: 0`). Abzug 1 Pkt.: Einzelprüfung der 197 `hold`-Einträge mit zweiten Ortsbelegen bleibt für die nächste Ausbaustufe offen. |
| 2 | Identität und geografische Abdeckung | bestanden | **9/10** | Fish Head (`Alifu Alifu / North Ari`), Maaya/Mayaa Thila (Alias-Suche aktiv, 3,37-km-Alt-Konflikt auf `hold`), Kudarah Thila (`Alifu Dhaalu / South Ari`), beide Manta Points getrennt (120,14 km), Fuvahmulah & Addu auffindbar. Norden (Haa Alifu / Haa Dhaalu) & Huvadhu offen als 0-Plätze-Lücke ausgewiesen, keine künstlichen Treffer. Vitest + Playwright bestätigt. Abzug 1 Pkt.: Nordatolle mangels Open-Data-Belegen noch bei 0 freigegebenen Plätzen. |
| 3 | Belegbarkeit der Angaben | bestanden | **10/10** | Alle 115 OSM-Altspannen (`6–25 m` / `7–28 m`) geprüft und als ungeprüfte Standardwerte aus der Anzeige entfernt. Unbelegte Tiefen erscheinen als «Tiefe unbekannt» (z. B. Maaya Thila, Hanifaru Bay), Einzelwerte als «Einzelwert max.», Kudarah Thila zeigt amtliche 2 m (höchster Punkt) getrennt vom ungeprüften Altbestand 14–30 m im Widerspruchsblock. Vitest + Screenshot `fn29-kudarah-thila.png`. |
| 4 | Zugangsregeln | bestanden | **10/10** | Hanifaru Bay als `snorkel_only` («Nur Schnorcheln») geführt; prominenter Sperr-Hinweis ganz oben, `canPlanScubaDive` sperrt Planung über Karte, Liste, Suche, Direktlink (`?mvSite=mv-b-hanifaru-bay`) und Favorit. Geschützte Tauchplätze (Fish Head, Kudarah Thila) tragen MPA-Status getrennt von `scuba_allowed`. Vitest + Screenshot `fn29-hanifaru-bay.png`. |
| 5 | Prognosen | bestanden | **9/10** | `kmhToKn(1.852) === 1`, `90°` Strömung = «nach Osten», `19:00 UTC` = `30.12.2026, 00.00 Uhr (MVT, UTC+5)`, `null` bleibt `null` (nie `0 kn`), `0` = `0 kn`, GFS vs. ECMWF IFS live im Vergleich (`fn29-fish-head-conditions.png`), SMOC ~8-km-Hinweis, kein Sicherheitsurteil, HTTP 429 `Retry-After`, Datenalter (>1 h veraltet, >6 h historisch) & AbortController bei Platzwechsel getestet. Abzug 1 Pkt.: Live-Praxistest auf dem Boot noch ausstehend. |
| 6 | Tierwelt | bestanden | **9/10** | 4'174 GBIF-Rohmeldungen geprüft -> 3'750 wegen Lizenz ausgeschlossen, 424 CC0/CC-BY-Meldungen übernommen, 16 WoRMS-AphiaIDs eindeutig aufgelöst. Deduplizierung über `occurrenceID`, Radiusregel `4,9 km + 0,2 km > 5 km` ausgeschlossen, 9-Tage-Grenze (real belegt am Grauen Riffhai mit 9 Tagen -> kein Saisonvergleich), 0 Rohkoordinaten für sensible Arten (nur regionale Atoll-Aggregate). Abzug 1 Pkt.: Bisher 16 Leitarten statt Vollabruf aller MV-Arten. |
| 7 | Grafische Gestaltung und Bedienung | bestanden | **9/10** | Mobilansicht bei 390×844 visuell geprüft (`fn29-*.png`): klare Kontraste, keine abgeschnittenen Texte, DE/EN + Theme-Tokens ohne `dark:` und ohne `ß`. Von der Liste in 1 Berührung im Detail, jede der 4 Taucherfragen in max. 2 Berührungen. Zurück behält Suchbegriff (`SEARCH_PRESERVED: Kudarah`) und Filter. Abzug 1 Pkt.: Dämmerung/Nacht & 360/430 px noch manuell am echten Handy prüfen. |
| 8 | Offlinebetrieb und Stabilität | bestanden | **9/10** | `public/sw.js` Syntaxfehler aus v46 behoben (`node --check` grün, Cache `marine-shell-v47-pilot`, kein Vorladen von `tile.openstreetmap.org`). Playwright Flugmodus (`set_offline(True)`) öffnet Katalog, Favorit und Detail (`fn29-offline.png`). WebGL-Fallback in `MvMap` & `ChartErrorBoundary` in `App.tsx`. Beschädigte Datenversionen von `validateSitesPayload` abgewiesen. Abzug 1 Pkt.: PWA-Update von real installiertem v46-iOS/Android-Gerät noch von Markus zu testen. |
| 9 | Privates Logbuch | bestanden | **9/10** | Synthetisches Garmin-FIT mit & ohne GPS (`session`, `record`, `dive_summary`), Dublettenschutz per SHA-256, beschädigte Datei mit Fehlermeldung + manueller Erfassung, Export (JSON) & Löschen per Vitest nachgewiesen. Legacy-Favoriten-Migration (`mv-sa-fish-head` -> `mv-aa-fish-head`, `mv-sa-maaya-thila` -> manuelle Klärung) getestet. 100 % lokal in IndexedDB, kein Upload. Abzug 1 Pkt.: Echte Garmin-Descent-FIT-Datei von Markus noch gegenzutesten. |
| 10 | Kosten und Rechte | bestanden | **10/10** | Budget CHF 0, keine neuen Konten/Schlüssel/Abos. Playwright-Netzwerkprotokoll im MV-Piloten: 0 Aufrufe an InDive, Esri, Google Places oder `tile.openstreetmap.org`. Open-Meteo Pilotbudget (30/min, 150/h, 1'000/Tag, 25'000/Monat) aktiv & getestet. Sichtbare Attribution für OpenFreeMap, EOxCloudless Mosaik 2024 (CC BY-NC-SA 4.0), Copernicus DOIs, GBIF DOI & WoRMS DOI. |

**Gesamtdurchschnitt:** **9,3 / 10** (keine kritischen Blocker bei Zugang, Datenintegrität, Datenschutz oder Kosten).

## Ausgeführte Prüfungen (29. Dezember 2026)

```sh
node --check public/sw.js                      # bestanden (exit 0)
node scripts/maldives/bestand.mjs              # bestanden (5'361 global, 246 MV, 10 Gruppen)
node scripts/maldives/api-check.mjs --online   # bestanden (alle 6 Online-GETs HTTP 200)
npm test                                       # bestanden (26 Testdateien, 230 Tests grün)
npm run build                                  # bestanden (tsc -b && vite build grün)
python3 /tmp/marine-mv-work/qa.py              # bestanden (390x844, 0 Page-Errors, 0 verbotene Hosts)
```

## Deaktivierte / zurückgestellte Quellen

- **Wikidata (`Q1076486`):** Für MV vollständig deaktiviert (enthielt weltweit Sportstätten).
- **InDive (`indive.io`):** Suchabsprung im MV-Piloten entfernt; kein Abruf, kein Export.
- **Esri World Imagery / Google Places / `tile.openstreetmap.org` Vorladung:** Im MV-Pilot-Ablauf gesperrt.
- **Overpass (Quelle 02) & iNaturalist Direkt-API (Quelle 05):** Als Standby/Stichprobe dokumentiert, im App-Laufzeitbetrieb deaktiviert (Geofabrik-PBF und GBIF-Aggregat liefern den geprüften Stand).

## Freigabeempfehlung

**Empfehlung: Bedingte Freigabe für Test auf dem Handy (Branch `feat/dive-maldives`) — noch kein Merge auf `main` ohne deine Zustimmung.**  
Was du vor einem Merge auf `main` prüfen/entscheiden solltest:
1. **Rechts-/Zugangsprüfung Hanifaru Bay & MPA-Seiten:** Die vier amtlichen Seiten von `protectedareas.environment.gov.mv` sind SPAs (HTTP 200 bestätigt); aktuelle lokale Gültigkeit der Hanifaru-Regel vor dem Tauchurlaub kurz gegenchecken.
2. **Echte Garmin-FIT-Datei:** Einmal eine echte `.fit`-Datei deines Tauchcomputers lokal importieren und die Dekodierung prüfen.
3. **Katalog-Umfang (`31` freigegebene Plätze vs. `197` `hold`-Einträge):** Entscheiden, ob du mit den streng doppelt belegten 31 Plätzen in den Urlaub starten oder einzelne Wunschplätze (z. B. aus South Ari) anhand einer Tauchbasis-Bestätigung zusätzlich freigeben möchtest.
4. **Handy-Praxistest:** Ansicht in Hell / Dämmerung / Nacht, Karte (OpenFreeMap + EOxCloudless) und Flugmodus-Test auf deinem Telefon.
