# Malediven-Pilot · Abnahme vom 29. Dezember 2026

**Entwurf behalten. Keine Freigabe.** Der lokale Arbeitsstand beruht auf `feat/dive-maldives` bei `bb6b7aa9c34070debfeba4fea91fc67dbfb681fb`. Der separate Offline-Fix beruht auf `main` bei `44e94668d93225b36bab38dad89dddbb2ecd1ff0`. Beide Änderungen wurden nur lokal erstellt. Keine Veröffentlichung.

## Zehn Kriterien des Erstauftrags

| Nr. | Kriterium | Soll | Ist | Beleg | Ergebnis |
|---|---|---|---|---|---|
| 1 | Vollständigkeit der Prüfung | Jede der 246 Alt-IDs und jedes OSM-Objekt mit Entscheidung und Herkunft führen. | 11 keep, 1 merge, 225 hold, 9 exclude. Alle 188 ursprünglichen OSM-Schlüssel und 2 zusätzliche Wege vorhanden. Keine offenen Entscheide. | pruefliste-mv.csv, osm-abgleich-mv.csv, Vergleich der Schlüssel in build-mv-catalog.mjs | bestanden |
| 2 | Identität und Abdeckung | Referenzorte eindeutig auseinanderhalten und ihre Lage belegen. Lücken sichtbar lassen. | Acht Verknüpfungen gelöst. Zwei Manta Points getrennt. Suche nach Norden, Ari, Baa, Fuvahmulah und Addu geprüft. Kudarah und die vier früher fest übernommenen Orte haben weiterhin keine belegte Kartenposition. | pruefbericht-mv.md, review-input.json, mobile.py | fehlgeschlagen |
| 3 | Belegbarkeit | Riffdach, Einzelangabe und fehlende Tiefe trennen. Keine erfundenen Einstiege. | Fish Head zeigt 10–15 m als Riffdach und 10–30 m separat als ungeprüften Altwert. Kudarah hat keine Tauchtiefe. Die 2 m sind nur im Konflikttext erklärt. Keine Genauigkeit von ±300 m. | sites.v2.json, mvPilot.test.ts, regression.test.ts, Ansicht Kudarah | bestanden |
| 4 | Zugangsregeln | Hanifaru auf allen Wegen sperren. Ein reales Schutzgebiet mit belegtem, gültigem Zugang positiv nachweisen. | Sperre über Liste, Suche, Direktlink, Favorit, Karte und Rückkehr zur Weltansicht geprüft. Die positive Kontrolle gelang nur synthetisch. 10 Zugänge ungeklärt, 1 nur Schnorcheln. Kein Platz für Geräteplanung freigegeben. | mobile.py, offline.py, mvPilot.test.ts, regression.test.ts | fehlgeschlagen |
| 5 | Prognosen | Einheiten, Richtung, Ortszeit, Modelle, fehlende Daten, Alter, Wechsel und Abrufsperre prüfen. | 1,852 km/h ergibt 1 kn nach Osten bei 90°. 19 Uhr UTC wird zu Mitternacht des Folgetags. 0 bleibt 0. Unbekannte Einheiten liefern keine Werte. GFS und ECMWF getrennt getestet. Sperrfrist je Dienst und gemeinsames Gerätebudget geprüft. | conditions.ts, mvPilot.test.ts, regression.test.ts, mobile.py mit simulierten Antworten | bestanden |
| 6 | Tierwelt | Echte Tage je Gebiet, mindestens 10 Tage in 2 Jahren, keine sensiblen Punkte. Abbruch bei Teilantwort. | Für 16 Taxa 4’174 Meldungen geprüft, 424 übernommen. Nationaler Vergleich separat. Neun Tage beim Grauen Riffhai reichen nicht. Leere Folgeseite bei ausstehenden Datensätzen stoppt den Import. | species-summary.json, species.ts, regression.test.ts, gbif.test.mjs | bestanden |
| 7 | Gestaltung und Bedienung | 360 und 430 px in DE und EN, drei Farbmodi. Filter und Suchbegriff erhalten. Zwei Berührungen bis zum Detailabschnitt. | Liste und Hanifaru in allen 12 Kombinationen im mobilen Chromium geprüft. Keine horizontale Seitenüberbreite. Zurück erhält Suche und Favoritenfilter. Die fünf Abschnitte sind sichtbar. Visuelle Stichprobe, keine vollständige Barrierefreiheitsprüfung. | mobile.py, Screenshots von Liste und Detail | bestanden |
| 8 | Offlinebetrieb und Stabilität | Ein Erstbesuch, danach Flugmodus ohne HTTP-Cache. Defektes Update verwerfen. | Pro Build sind drei JS-Dateien und eine CSS-Datei erfasst. Pilot mit 18 Ressourcen, separater Fix mit 13. Start, Favorit und Detail im Pilot erreichbar. Unterbrochene Installation verworfen. Beschädigte Prüfsumme und ungültige Querverweise abgewiesen. | offline.py, offline-test.py, regression.test.ts, WebGL-Ersatzansicht in mobile.py | bestanden |
| 9 | Privates Logbuch | Synthetische FIT-Dateien mit und ohne GPS prüfen. Doppelte, beschädigte und sachfremde Dateien ablehnen. Profil, Export, Löschen und Migration prüfen. | Ergebnis mit Garmin SDK verglichen. 28,6 m maximal, 14,3 m im Mittel, 24 °C und 40 min. Das Profil zeigt 3 Messpunkte mit 17,5 m Maximum. Exakt dieselbe Datei blieb einmal gespeichert. Offene Verknüpfungen erhalten. | @garmin/fitsdk 21.223.0, fixture.mjs, mobile.py, regression.test.ts | bestanden |
| 10 | Kosten und Rechte | Kostenfreie, zulässige Zugänge und korrekte Attribution für alle aktiven Ziele bestätigen. | Keine kostenpflichtige Integration hinzugefügt. Laufzeitziele protokolliert und im Browser abgefangen. OSM-Attribution sichtbar. Die vollständige Live-Prüfung aller Anbieterbedingungen und der realen Kartenebenen steht aus. | quellen.json, manifest.json, Netzwerkprotokoll und Kartenansicht mit Teststil | ungeprüft |

## Was die Zahlen bedeuten

- 11 Ortskarten aus 12 Alt-IDs. Sechs haben einen ungefähren Lagehinweis. Kein Punkt ist als bestätigter Einstieg ausgewiesen.
- 131 redaktionelle Alt-IDs ergeben 10 keep und 121 hold. 115 OSM-Alt-IDs ergeben 1 keep, 1 merge, 104 hold und 9 exclude.
- 225 zurückgestellte Alt-IDs und 54 zusätzliche OSM-Objekte ergeben 279 offene Prüffälle. Die 197 bisherigen Rückstellungen bleiben vollständig erhalten. Die Gegenprüfung nutzt pro Datensatz Namen, Koordinaten, Rolle, OSM-ID und vorhandene Vergleichspunkte. Ein fehlender Zweitbeleg bleibt offen. Es gab keine unabhängige Feldprüfung aller Orte.
- Die 75 zusätzlichen OSM-Objekte umfassen 54 hold, 18 exclude und 3 Lagebelege. Die ergänzten Wege 679477256 und 679477257 bleiben ausgeschlossen. Die CSV und review-input.json bewahren frühere IDs. Die globale Quelldatei bleibt unverändert.
- Die gewählte Kartenposition für Hudhu Thila stammt aus dem gleichnamigen OSM-Knoten 9572676008. Five Rocks 10173028869 bleibt separat. Kudarah hat drei dokumentierte Bezugspunkte. Altpunkt zu OSM 1,21 km, verworfener Pilotpunkt zum Altpunkt 1,00 km, verworfener Pilotpunkt zu OSM 2,14 km.
- Ungeklärte oder widersprüchliche Freigaben, fehlende Gültigkeit und unerfüllte Auflagen sperren die Geräteplanung. Der Hanifaru-Beleg ist eine inoffizielle englische Übersetzung. Die Ausschreibung 43336 ist kein Erlaubnisnachweis.
- Die historische Weltansicht filtert alte Malediven-Datensätze. `Weltweite Tauchplätze` und `Malediven-Pilot öffnen` schalten zwischen den Ansichten um. Private Einträge bleiben im Browser. Die Migration erhält bestehende v1-Favoritenlisten und prüft die v2-Daten vor dem Schreiben.

## Reproduzieren

Im jeweiligen lokalen Projektstamm mit Node 24 und npm. Die Browserprüfungen benötigen Python 3, Playwright und ein lokales Chromium. `CHROMIUM` kann auf eine vorhandene ausführbare Datei zeigen. Die Browserprüfungen verwenden isolierte Kontexte, eine Adresse auf 127.0.0.1 und ausschliesslich synthetische Profile. Die simulierte Karte ist ein einfarbiger Teststil für WebGL und Markerauswahl.

```sh
npm ci --no-audit --no-fund
node --check public/sw.js
node scripts/maldives/build-mv-catalog.mjs
node --test scripts/qa/gbif.test.mjs
npm test
npm run build
node --check dist/sw.js
mkdir -p ../evidence/screens
SHOTS=../evidence/screens python3 scripts/qa/offline.py
python3 scripts/qa/mobile.py ../evidence
```

Der vollständige Build aktualisiert über das schon vorhandene prebuild-Skript drei Lago-Dateien. Diese fremden Änderungen gehören nicht zum Pilot-Patch. Für einen rein lokalen Wiederholungsbuild mit bestehenden Quelldaten ist `npm --ignore-scripts run build` möglich. Der Build versieht alle installierten Dateien mit Integritätswerten. Nach dem Schliessen der alten Tabs aktiviert sich ein vollständiges Update.

Der separate Zweig `fix/offline-shell` verwendet `npm --ignore-scripts run build`, `npm test -- --maxWorkers=2` und `python3 scripts/offline-test.py`. Beide Patches enthalten den Fix für die Offline-Installation. Der Pilot behandelt zusätzlich die Aktualisierung des Katalogs. Jeder Patch gehört nur auf seine eigene Basis.

## Prüfung vor und nach den Änderungen

Die erste Serie auf bb6b7aa hatte 21 Fehlschläge bei 22 Tests. Die Teilantwort von GBIF ersetzte im isolierten Test die alte Datei. Das Offlinefenster hatte nach dem Leeren des HTTP-Caches keinen Inhalt. Auf main war der Worker syntaktisch unvollständig. Die früheren Browserbefunde und die ursprünglichen Tests lieferten zusätzliche Ausgangsbefunde. Für einzelne Übersetzungen und visuelle Details liegt nur eine Nachprüfung vor.

Eine Erwartung im neu geschriebenen Zeitgebertest wurde korrigiert. Nach 122 Sekunden waren beide Sperren schon abgelaufen. Bei 120 Sekunden ist die zweite Sperre noch genau eine Sekunde aktiv. Die Prüfungen der früher vorausgesetzten Freigabe von Fish Head und der weltweiten v1-Treffer wurden an die belegten Regeln angepasst.

Der Pilot besteht 258 Tests in 27 Testdateien und den separaten GBIF-Abbruchtest. Auf dem eigenen Offline-Zweig bestehen 221 Tests. Jeweils lokaler Build und Chromium. Der Abgleich mit dem Garmin SDK betrifft ein synthetisches Standardprofil. Komprimierte Zeitstempel und Mehrfachaktivitäten werden abgewiesen.

## Vor einer erneuten Freigabe

1. Orts- und Rollenbelege für die fünf nicht kartierten Plätze sowie unabhängige Nachweise für offene Fälle ergänzen. Bei Kudarah die widersprüchlichen Positionen vor Ort klären.
2. Einen aktuellen, zuständigen Positivbeleg für ein Schutzgebiet einschliesslich Gültigkeit, Auflagen und bestätigtem Ort einholen. Bei fehlendem Nachweis bleibt die Sperre bestehen.
3. Die echten Kartenebenen, Netzwerkziele, Nutzungsbedingungen und Budgets im vorgesehenen privaten Betrieb prüfen. Das Budget ist browserlokal. Eine gemeinsame Obergrenze über mehrere Geräte ist damit nicht belegt.
4. Auf echten Android- und iOS-Geräten im normalen Browser und als installierte PWA wiederholen. Offline-Kaltstart, Update, Logbuch und Datenbestand nach Neustart gesondert nachweisen.

Kein InDive-Abruf, kein privates Echtprofil, kein automatisches Buchen. Kein Push, Merge, Deployment oder Versand an Dritte.
