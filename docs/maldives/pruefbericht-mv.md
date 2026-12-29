# Prüfbericht Malediven-Datenbestand (Arbeitspaket A)

**Datum:** 2026-12-29 · **Referenzstand:** `main @ 44e9466` · **Branch:** `feat/dive-maldives`

**Hinweis zum ZIP-Kit:** Das im Auftrag genannte ZIP-Kit lag bei Übergabe nicht vor (nur die Markdown-Datei). Alle Prüfwerkzeuge wurden anhand der eigenständig lesbaren Spezifikation unter `scripts/maldives/` nachgebaut und gegen den datierten Geofabrik-Auszug `maldives-261228.osm.pbf` (SHA-256 exakt bestätigt: `5ae20be9a5dedcab4a41867e441983058e6942ba00e84f94b2a56e9c8f0b41fe`) neu berechnet.

## 1. Abgleich der Ausgangszahlen

| Kennzahl | Auftrag (Stand 44e9466) | Eigene Nachrechnung | Abweichung / Erklärung |
|---|---|---|---|
| Globale Einträge (`dive-sites-global.json`) | 5'361 | 5'361 | Identisch (SHA-256: `3c90ac97fce4…`) |
| MV-Altbestand gesamt | 246 (131 kuratiert, 115 OSM, 0 Wikidata) | 246 (131 kuratiert, 115 OSM, 0 Wikidata) | Identisch; kein Wikidata-Import für MV |
| OSM-Tiefenspannen (115 Alt-IDs) | 107 mit 6–25 m (102 ohne Feld, 5 Einzelwert), 8 mit 7–28 m | 107 mit 6–25 m (102 ohne Feld, 5 Einzelwert), 8 mit 7–28 m (1 Einzelwert: Fesdhoo 30 m) | Identisch; 0 von 115 besitzen zwei strukturierte Tiefenfelder |
| Namensgruppen (> 1 Eintrag) | 10 Gruppen, 6 mit abweichenden Regionen | 10 Gruppen, 6 mit abweichenden Regionen | Identisch (Fish Head 2,28 km; Maaya Thila 3,37 km) |
| Nördlichster Altbestand-Punkt | < 5,85° N | 5,838° N (Orimas Thila, Noonu) | Identisch; Norden bis Haa Alifu / Haa Dhaalu als Lücke ausgewiesen |
| OSM-Kandidaten im PBF (`261228`) | 188 (115 Alt-IDs + 73 zusätzliche, 38 benannt, 12 Namensgleichheiten) | 190 (115 Alt-IDs + 75 zusätzliche, 46 benannt, 16 Namensgleichheiten) | +2 unbenannte Schnorchel-Linien (`way/679477256`, `way/679477257`), die `pyosmium` als offene Ways mitliest (GDAL-Punkt/Polygon-Layer liefert 188). Beide als `anderes`/`exclude` dokumentiert. |

## 2. Entscheidungsbilanz für alle 246 Alt-IDs (`docs/maldives/pruefliste-mv.csv`)

- **`keep` (übernehmen):** 30
- **`merge` (zusammenführen mit Ziel-ID):** 10
- **`hold` (ungeklärt, im separaten Prüfbericht geführt):** 197
- **`exclude` (ungeeignet: Betrieb/Teilpunkt/nur `sport=scuba_diving`):** 9
- **`pending` (offen):** **0**

Freigegebene Plätze im Malediven-Katalog (`public/data/mv/sites.v2.json`): **31**

## 3. Bilanz nach Atoll und ausgewiesene Lücken

| Geographisches Atoll | Freigegebene Plätze |
|---|---:|
| South Ari Atoll | 8 |
| South Malé Atoll | 7 |
| North Ari Atoll | 6 |
| Maalhosmadulu (Süd) / Baa | 3 |
| Felidhu / Vaavu Atoll | 3 |
| North Malé Atoll | 1 |
| Rasdhoo Atoll | 1 |
| Fuvahmulah | 1 |
| Addu Atoll | 1 |

**Ausgewiesene Abdeckungslücken (keine künstlichen Treffer):**
- **Thiladhunmathi (Nord) — Haa Alifu** (Haa Alifu (HA)): 0 freigegebene Plätze — Kein freigegebener Tauchplatz im Bestand (im Geofabrik-PBF liegen nur unbenannte Wracks ohne Tauchplatz-Beleg). Lücke offen ausgewiesen.
- **Thiladhunmathi (Süd) — Haa Dhaalu** (Haa Dhaalu (HDh)): 0 freigegebene Plätze — Kein freigegebener Tauchplatz im Bestand. Lokale Tauchbasen vor Ort konsultieren.
- **Gaafu Alifu / Gaafu Dhaalu (Huvadhu)** (Gaafu Alifu / Gaafu Dhaalu): 0 freigegebene Plätze — Keine belegten Tauchplätze im aktuellen Open-Data-Bestand. Lücke offen ausgewiesen.

## 4. Kontrollfälle und Namensgruppen

1. **Fish Head / Mushimasmigili Thila (`mv-aa-fish-head`):** Amtlich Alifu Alifu / North Ari (Altbestand South Ari korrigiert). `mv-sa-fish-head` und `osm-8584458547` (~300 m) zusammengeführt; `osm-663869884` (2,28 km) ohne Mittelung auf `hold`.
2. **Maaya Thila / Mayaa Thila (`mv-aa-maaya-thila`):** Amtlich Alifu Alifu / North Ari. `osm-8584458555` als kanonische Position übernommen; `mv-sa-maaya-thila` (3,37 km, falsches Atoll) auf `hold`. Suchvarianten `Maaya` und `Mayaa` aktiv.
3. **Kudarah Thila (`mv-ad-kudarah-thila`):** Amtlich Alifu Dhaalu / South Ari. Höchster Punkt **2 m** amtlich belegt; Altspanne `14–30 m` als ungeprüfte Altangabe getrennt dokumentiert. Zusätzlicher OSM-Punkt `node/8584302416` (1,21 km) getrennt auf `hold`.
4. **Hanifaru Bay (`mv-b-hanifaru-bay`):** Baa Atoll Biosphere Reserve Kernzone -> `snorkel_only` (Nur Schnorcheln). Gerätetauchplanung in allen Einstiegen gesperrt. Keine unbelegte Tauchtiefe.
5. **Manta Points getrennt:** `mv-sa-rangali-madivaru` (South Ari) und `mv-nm-lankan-manta` (North Malé, 120,14 km) bleiben strikt getrennt.

## 5. Zusätzliche OSM-Objekte (`docs/maldives/osm-abgleich-mv.csv`)

Alle 75 zusätzlichen OSM-Objekte sind klassifiziert und entschieden (`exclude`: 18, `hold`: 57, `pending`: 0).
