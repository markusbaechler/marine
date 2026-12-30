# Prüfbericht: Übernahme der zwei Abnahme-Patches (lokal)

**Datum:** 29. Dezember 2026, Prüfung ca. 21:55–22:05 Uhr (Malediven-Zeit, UTC+5)
**Projekt:** Marine, `/workspace/marine` (GitHub `markusbaechler/marine`, App marine.mb73.ch)
**Auftrag von Markus:** «Beide Patches auf ihren jeweiligen Branches getrennt übernehmen und vollständig testen. Keine Änderungen veröffentlichen. Kein Push, kein Merge, kein Deployment. Anschliessend einen Prüfbericht mit sämtlichen Testergebnissen und verbleibenden offenen Punkten erstellen. Die Freigabe erfolgt ausschliesslich durch mich.»

## 1 · Kurzfazit

- Beide Patches sind lokal übernommen und je als ein lokaler Commit festgehalten. Der Commit-Inhalt ist identisch mit dem jeweiligen Patch (verglichen ohne `index`-Zeilen).
- **Pilot** (`feat/dive-maldives` @ `39993ab`): 258 von 258 Vitest-Tests bestanden, Build erfolgreich, alle QA-Skripte der Gegenseite bestanden.
- **Offline-Fix** (`fix/offline-shell` @ `a3bf06a`): 221 von 221 Vitest-Tests bestanden, Build erfolgreich, `offline-test.py` bestanden, Offline-Start funktioniert.
- **Keine Abweichung** zu den Testzahlen und Bestandszahlen des Abnahmeberichts der Gegenseite.
- **Bewertung der zehn Kriterien:** 7 bestanden, 2 fehlgeschlagen (Nr. 2 Identität und Abdeckung, Nr. 4 Zugangsregeln), 1 ungeprüft (Nr. 10 Kosten und Rechte). Das deckt sich mit dem Urteil der Gegenseite: **Der Pilot bleibt ein Entwurf und ist nicht freigabereif.**
- **Nichts veröffentlicht:** kein Push, kein Merge, kein PR, kein Deployment, keine Workflow-Auslösung. Draft-PR #1 wurde nicht angefasst. `main` ist unverändert.

## 2 · Ausgangsstände und angewendete Patches

| Patch | Datei (SHA-256) | Basis | Ziel-Branch | Lokaler Commit |
|---|---|---|---|---|
| Pilot-Patch (46 Dateien, +8528/−4485) | `5035abdf…c6f0.txt` (`755d7a0d…a601fb`) | `feat/dive-maldives` @ `bb6b7aa9c34070debfeba4fea91fc67dbfb681fb` | `feat/dive-maldives` | `39993ab6bad02748554c5555ab49685c7c11a18b` «Abnahme-Patch Pilot übernommen» |
| Offline-Fix (4 Dateien: `package.json`, `public/sw.js`, `scripts/prepare-shell.mjs`, `scripts/offline-test.py`; +133/−22) | `00490f44…25d.txt` (`01da08cf…d6da`) | `main` @ `44e94668d93225b36bab38dad89dddbb2ecd1ff0` | neuer lokaler Branch `fix/offline-shell` | `a3bf06a3dbfdf66a0768c6a812936180da607318` «Abnahme-Patch Offline-Fix übernommen» |

Hinweise zur Anwendung:
- Der Pilot-Patch wurde mit `git apply --index` auf `feat/dive-maldives` angewendet und lokal committet.
- Der Offline-Fix wurde in einem separaten Git-Worktree `/tmp/marine-fix-wt` auf dem neuen Branch `fix/offline-shell` (ab `main`) angewendet. So blieben beide Branches getrennt und gleichzeitig prüfbar. Ein erster `git apply --check` auf dem damals ausgecheckten `feat/dive-maldives` schlug erwartungsgemäss fehl, weil der Pilot dort ein anderes `sw.js` hat (`marine-shell-v47-pilot`). Auf `main` war die Prüfung sauber.
- `main` wurde nicht ausgecheckt und nicht verändert.

### Nachweis: nichts gepusht, gemergt oder deployt

```
$ git status
On branch feat/dive-maldives
Your branch is ahead of 'origin/feat/dive-maldives' by 1 commit.
nothing to commit, working tree clean

$ git branch -vv
* feat/dive-maldives 39993ab [origin/feat/dive-maldives: ahead 1] Abnahme-Patch Pilot übernommen
+ fix/offline-shell  a3bf06a (/tmp/marine-fix-wt) Abnahme-Patch Offline-Fix übernommen
  main               44e9466 [origin/main] fix(sea): stop current overlay blinking on GPS-follow camera moves (v46)

$ git log --oneline origin/feat/dive-maldives..feat/dive-maldives
39993ab Abnahme-Patch Pilot übernommen

$ git log --oneline origin/main..main
(leer)

$ git log --oneline main..fix/offline-shell
a3bf06a Abnahme-Patch Offline-Fix übernommen

$ git ls-remote --heads origin
bb6b7aa9c34070debfeba4fea91fc67dbfb681fb  refs/heads/feat/dive-maldives
44e94668d93225b36bab38dad89dddbb2ecd1ff0  refs/heads/main
```

GitHub zeigt weiterhin `bb6b7aa` auf `feat/dive-maldives` und `44e9466` auf `main`. Der Branch `fix/offline-shell` existiert nur lokal. Der Deploy-Workflow läuft nur bei Push auf `main` (oder manuell), und es gab keinen Push.

Nebenbefund: `public/sw.js` auf `main` @ `44e9466` ist syntaktisch unvollständig (`node --check`: «SyntaxError: Unexpected end of input», die Datei endet mitten im `activate`-Handler). Das bestätigt den früher gemeldeten Offline-Fehler der Live-App. Der Fix-Branch behebt das.

## 3 · Testergebnisse Pilot (`feat/dive-maldives` @ `39993ab`)

Umgebung: Node v24.24.0, npm 11.21.2, Python 3.13.5, Python-Playwright mit Chromium `/home/box/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`.

| # | Befehl | Ergebnis | Anzahl | Dauer | Auffälligkeiten |
|---|---|---|---|---|---|
| 1 | `npm ci --no-audit --no-fund` | OK | – | 2,5 s | `@garmin/fitsdk` 21.223.0 als Dev-Dependency installiert. Hinweis von npm zu Installationsskripten, ohne Folgen. |
| 2 | `node --check public/sw.js` | OK | – | < 1 s | – |
| 3 | `node scripts/maldives/build-mv-catalog.mjs` | OK | keep 11, merge 1, hold 225, exclude 9; 279 offene Fälle | 0,1 s | Arbeitsbaum danach unverändert, der Katalogbau ist reproduzierbar. |
| 4 | `node --test scripts/qa/gbif.test.mjs` | bestanden | 1 von 1 | 0,1 s | Eine unvollständige GBIF-Antwort ersetzt den gespeicherten Stand nicht. |
| 5 | `npm test` (Vitest) | bestanden | 258 von 258 in 27 Dateien | 1,8 s (Vitest), 2,3 s gesamt | – |
| 6 | `npm run build` (`tsc -b && vite build && node scripts/prepare-shell.mjs`) | OK | «Offline shell … 18 verified assets» | 28,9 s | Das `prebuild`-Skript lud die drei Lago-Dateien (`lago-pegel-history`, `lago-watertemp`, `lago-wind-history`) neu und änderte sie. Diese fremden Änderungen wurden mit `git checkout --` zurückgesetzt und nicht committet. |
| 7 | `node --check dist/sw.js` | OK | – | < 1 s | – |
| 8 | `npx tsc -b` | OK | – | wenige s | – |
| 9 | `SHOTS=… python3 scripts/qa/offline.py` | PASS | Shell 18 Ressourcen, fehlende JS/CSS: keine | 5,4 s | Unterbrochene Installation wurde verworfen («redundant»). Server gestoppt, HTTP-Cache geleert, Offline-Neuladen: Start, Hanifaru und Favoriten erreichbar. |
| 10 | `python3 scripts/qa/mobile.py …` | PASS | 12 Kombinationen (DE/EN × 360/430 px × Tag/Dämmerung/Nacht) sowie Modellwechsel, Suche, FIT, WebGL-Ersatz | 17,1 s | Garmin SDK: «SDK diving 28.6 14.3 24 2400». Alle PASS-Zeilen vorhanden, keine Seitenüberbreite. |
| 11 | `node scripts/maldives/bestand.mjs` | OK | global 5361, Malediven 246 | < 0,1 s | SHA-256 der v1-Datei `3c90ac97…b5c11`, unverändert. |
| 12 | `node scripts/maldives/api-check.mjs` | bestanden | 8 von 8 Prüfungen | < 0,1 s | 1,852 km/h = 1 kn, `null` bleibt `null`, 19:00 UTC = 00:00 Folgetag Malediven-Zeit, 12 Quellen, Budget CHF 0. Ohne `--online`. |
| 13 | `osm-abgleich.py /tmp/marine-mv-work/maldives-261228.osm.pbf public/data/dive-sites-global.json --json …` | OK | 190 OSM-Kandidaten | 6,9 s | PBF-SHA-256 `5ae20be9…b41fe` stimmt mit `review-input.json` überein. pyosmium war nur im vorhandenen venv `/tmp/marine-mv-work/venv` verfügbar; systemweit fehlt es, und `pip` ist nicht installiert. |
| 14 | Regression Navigation See, Navigation Meer, Tauchen (Playwright, 390×844, `vite preview`) | keine Seitenfehler | 3 Bereiche | – | Siehe Abschnitt 5. |
| 15 | Regeln (Eszett, `dark:`, «Seeluft», Secrets) | OK | – | – | Siehe Abschnitt 6. |

## 4 · Testergebnisse Offline-Fix (`fix/offline-shell` @ `a3bf06a`)

| # | Befehl | Ergebnis | Anzahl | Dauer | Auffälligkeiten |
|---|---|---|---|---|---|
| 1 | `npm ci --no-audit --no-fund` | OK | – | 2,1 s | – |
| 2 | `npm test -- --maxWorkers=2` | bestanden | 221 von 221 in 25 Dateien | 3,0 s (Vitest), 3,4 s gesamt | – |
| 3 | `npm --ignore-scripts run build` | OK | «Offline shell … 13 verified assets» | 10,0 s | Ohne `prebuild`, damit die Lago-Dateien unverändert bleiben. |
| 4 | `node --check public/sw.js` | OK | – | < 1 s | Vorher auf `main` syntaktisch fehlerhaft. |
| 5 | `node --check dist/sw.js` | OK | – | < 1 s | – |
| 6 | `npx tsc -b` | OK | – | wenige s | – |
| 7 | `python3 scripts/offline-test.py` | PASS | Shell 13 Ressourcen, fehlende JS/CSS: keine | 3,7 s | Unterbrochene Installation verworfen («redundant»). Offline-Neuladen nach geleertem HTTP-Cache: Startseite vorhanden, Speicher erhalten, fehlende JS-Datei liefert kein HTML. |
| 8 | Offline-Start 390×844 (eigener Playwright-Lauf) | OK | Cache `marine-shell-v48-…` mit 13 Einträgen | – | Startseite mit allen drei Karten offline sichtbar. Siehe Abschnitt 7. |
| 9 | Regression Navigation See, Navigation Meer, Tauchen | keine Seitenfehler | 3 Bereiche | – | Siehe Abschnitt 5. |
| 10 | Regeln | OK | – | – | Siehe Abschnitt 6. |

## 5 · Regression ausserhalb der Malediven

Playwright, mobil 390×844, gegen lokales `vite preview` (Pilot Port 4311, Fix Port 4312). Geprüft wurden: Startkarte öffnen, Karte laden, Verschieben und Zoomen, bei «Navigation Meer» zusätzlich die Strömungsebene und 12 simulierte GPS-Updates im Sekundentakt.

| Bereich | Pilot `39993ab` | Fix `a3bf06a` |
|---|---|---|
| Navigation See (Briefing und See-Karte) | Lädt, See-Karte mit 4 Canvas, keine Seitenfehler | Lädt, keine Seitenfehler |
| Navigation Meer | Seekarte lädt, Strömungslinien sichtbar, Strömungs-Scrubber vorhanden, keine Seitenfehler | Seekarte lädt, Strömung sichtbar, keine Seitenfehler |
| Strömung mit GPS-Follow (v46-Fix) | Deckkraft aller Canvas über 12 GPS-Updates durchgehend 1, kein Aussetzer | Deckkraft durchgehend 1, kein Aussetzer |
| Tauchen | Neuer Malediven-Pilot («11 von 11 Infokarten»), keine Seitenfehler | Bisherige Tauchen-Karte mit Satellit und Strömung, keine Seitenfehler |

Der v46-Fix in `ChartScreen.tsx` (`onMoveStart` ignoriert programmatische Kamerabewegungen ohne `originalEvent`) ist in beiden Branches vorhanden. Der Pilot-Patch ändert in `ChartScreen.tsx` nur die Umbenennung `CURATED_DIVE_SITES` → `WORLD_DIVE_SITES`.

Auffälligkeit, keine Regression durch die Patches: In der Konsole erschienen vereinzelt HTTP 404, 429 und 504 von externen Kachel- und Wetterdiensten (Ratenbegrenzung bzw. Zeitüberschreitung beim Anbieter). Die App blieb dabei bedienbar.

## 6 · Regelprüfung

| Regel | Pilot-Diff | Fix-Diff | Bestand `src/` |
|---|---|---|---|
| Kein Eszett | 0 hinzugefügte Zeilen | 0 | Pilot: nur im Test `mvPilot.test.ts`, der das Eszett verbietet. Fix: 0 |
| Keine `dark:`-Klassen | 0 | 0 | Nur ein Kommentar in `index.css` und derselbe Test |
| Kein «Seeluft» | 0 | 0 | 0 |
| Keine Secrets oder privaten Daten | keine Treffer für Schlüssel, Tokens, Passwörter oder private Schlüssel, keine E-Mail-Adressen | keine Treffer | – |
| Kein InDive-Inhalt | nur Kommentare und der Hinweis «Kein InDive» | – | – |

## 7 · Screenshots (mobil 390×844, selbst visuell geprüft)

| Datei | Inhalt | Befund |
|---|---|---|
| `/tmp/marine-qa/fn29b-pilot-liste.png` | Pilot-Liste «11 von 11 Infokarten» | Sauber. Fish Head und Maaya Thila mit Riffdach, Kudarah mit «Widerspruch» und «Lage offen», Hanifaru «Nur Schnorcheln». Alle übrigen «Lokale Klärung nötig». |
| `/tmp/marine-qa/fn29b-pilot-kudarah.png` | Kudarah Thila | «Geräteplanung gesperrt», Tiefe unbekannt, Position «Ungeklärt», drei Bezugspunkte mit 1,21 / 1,00 / 2,14 km. Keine ±300 m, die 2 m erscheinen nicht als Tauchtiefe. |
| `/tmp/marine-qa/fn29b-pilot-hanifaru.png` | Hanifaru Bay | «Nur Schnorcheln – Gerätetauchen ist in diesem Gebiet untersagt. Keine Tauchplanung möglich.» Tiefe unbekannt. |
| `/tmp/marine-qa/fn29b-pilot-fish-head.png` | Fish Head | North Ari Atoll, Riffdach 10–15 m, Altwert 10–30 m getrennt als «ungeprüft». «Die Ausschreibung 43336 belegt nur das Untersuchungsgebiet.» |
| `/tmp/marine-qa/fn29b-fix-offline-start.png` | Offline-Start Fix-Branch | Startseite lädt offline vollständig mit allen drei Karten und Bildern. Wetterwerte zeigen «…», weil offline keine Daten kommen. |
| `/tmp/marine-qa/fn29b-fix-offline-meer.png` | Zusatz: Navigation Meer offline | Die App-Hülle lädt, die Karte bleibt aber leer (helles Raster), weil keine Kartenkacheln im Cache sind und im Test keine Standortfreigabe vorlag. Die Offline-Hülle enthält keine Kartenkacheln; Karten offline brauchen weiterhin das Offline-Paket. |

Weitere Aufnahmen der Regression liegen unter `/tmp/marine-qa/*-regress-*.png`, die Aufnahmen von `mobile.py` und `offline.py` unter `/tmp/marine-qa/pilot-evidence/screens/`. Die Protokolle liegen unter `/tmp/marine-qa/*.log`.

Kleine Darstellungsnotiz: Im Kudarah-Detail bricht die Zeile «Position offen. v1 ↔ OSM 1.21 km · bb6b7aa ↔ v1 1.00 km · bb6b7aa ↔ OSM 2.14 km» um. Sie ist lesbar, aber «bb6b7aa» als Bezeichnung eines verworfenen Punkts ist für Nutzer schwer verständlich.

## 8 · Abgleich mit dem Abnahmebericht der Gegenseite

| Angabe der Gegenseite | Lokales Ergebnis | Abweichung |
|---|---|---|
| 258 Tests im Pilot bestanden (27 Dateien) | 258 von 258, 27 Dateien | keine |
| 221 Tests im Offline-Fix | 221 von 221, 25 Dateien | keine |
| GBIF-Abbruchtest bestanden | 1 von 1 | keine |
| 246 Alt-IDs geprüft | 246 Zeilen in `pruefliste-mv.csv` | keine |
| 11 keep / 1 merge / 225 hold / 9 exclude | 11 / 1 / 225 / 9 | keine |
| 131 redaktionelle Alt-IDs: 10 keep, 121 hold; 115 OSM-Alt-IDs: 1 keep, 1 merge, 104 hold, 9 exclude | aus der CSV nachgezählt: gleich | keine |
| 188 ursprüngliche OSM-Schlüssel + 2 zusätzliche Wege = 190 | 190 Kandidaten (178 Knoten, 12 Wege), davon 115 im Altbestand, 75 zusätzlich | keine |
| 75 zusätzliche OSM-Objekte: 54 hold, 18 exclude, 3 Lagebelege | 54 / 18 / 3 | keine |
| 279 offene Prüffälle (225 + 54) | 279 | keine |
| 11 Infokarten, 10 Zugang ungeklärt, 1 nur Schnorcheln, 0 Planungsfreigaben | 11 Karten, 10 × `unknown`, 1 × `snorkel_only` | keine |
| Tierwelt: 16 Taxa, 4174 Meldungen geprüft, 424 übernommen | 16 / 4174 / 424 | keine |
| Garmin SDK: 28,6 m max., 14,3 m Mittel, 24 °C, 2400 s | «SDK diving 28.6 14.3 24 2400» | keine |
| Offline: Pilot 18 Ressourcen, Fix 13 | 18 bzw. 13 | keine |
| Kriterien: 7 bestanden, 2 fehlgeschlagen (2 und 4), 10 ungeprüft | gleich (Abschnitt 9) | keine |
| `main`-Worker syntaktisch unvollständig | bestätigt (`node --check` schlägt fehl) | keine |

Es gibt keine inhaltliche Abweichung. Einziger Unterschied im Ablauf: Ich habe den Piloten mit `prebuild` gebaut und die drei dadurch geänderten Lago-Dateien danach zurückgesetzt; den Fix habe ich wie von der Gegenseite angegeben mit `--ignore-scripts` gebaut.

## 9 · Bewertung der zehn Kriterien aus Sicht der lokalen Tests

Massstab ist Abschnitt 4 des Entwicklungsauftrags. Status: bestanden, fehlgeschlagen oder ungeprüft.

| Nr. | Kriterium | Status | Nachweis aus den lokalen Tests | Einschränkung |
|---|---|---|---|---|
| 1 | Vollständigkeit der Prüfung | bestanden | 246 Entscheide, keine offenen; 190 OSM-Objekte mit Kategorie und Entscheid; Katalogbau reproduzierbar | Die 225 Rückstellungen sind Entscheide «kein Zweitbeleg», aber keine Einzelprüfung vor Ort. |
| 2 | Identität und Abdeckung | **fehlgeschlagen** | Fish Head korrekt in North Ari, beide Manta Points getrennt, Suche nach Norden, Ari, Baa, Fuvahmulah und Addu in `mobile.py` bestanden; Lücken im Norden ausgewiesen | Kudarah hat drei Bezugspunkte mit bis zu 2,14 km Abstand, die Position ist ungeklärt. Weitere Infokarten haben nur eine ungefähre Lage. Keine Feldprüfung. |
| 3 | Belegbarkeit | bestanden | Kudarah «Tiefe unbekannt», Fish Head Riffdach 10–15 m getrennt vom ungeprüften Altwert 10–30 m, keine ±300 m | Die Quellenangaben (amtliche Seiten) wurden nicht unabhängig gegengeprüft. |
| 4 | Zugangsregeln | **fehlgeschlagen** | Hanifaru überall «Nur Schnorcheln»; alle anderen «Geräteplanung gesperrt»; Sperrwege in `mobile.py` und `offline.py` geprüft | Kein reales Schutzgebiet mit belegtem, gültigem Tauchzugang. Die positive Kontrolle war nur synthetisch. 0 Planungsfreigaben. |
| 5 | Prognosen | bestanden | `api-check.mjs` 8 von 8, Modellwechsel, Mitternacht und fehlende Werte in `mobile.py` und Vitest | Nur mit Testdaten bzw. abgefangenen Antworten; kein Praxistest. |
| 6 | Tierwelt | bestanden | GBIF-Abbruchtest, 16 Taxa, 424 übernommene Meldungen, Regeln in Vitest | Nur Leitarten. |
| 7 | Gestaltung und Bedienung | bestanden | 12 Kombinationen in `mobile.py` bestanden; eigene Sichtprüfung bei 390 px ohne Überbreite oder abgeschnittene Texte | Nur Chromium, kein echtes Gerät, keine vollständige Prüfung der Barrierefreiheit. Kleine Notiz zu «bb6b7aa» im Kudarah-Text. |
| 8 | Offlinebetrieb und Stabilität | bestanden | `offline.py` (Pilot) und `offline-test.py` (Fix) bestanden: Erstabruf, Server gestoppt, HTTP-Cache geleert, Offline-Neuladen, unterbrochenes Update verworfen; ohne WebGL kein leerer Bildschirm (`mobile.py`) | Nur Desktop-Chromium. Offline-Kaltstart, Update und Datenbestand nach Neustart auf echten Android-/iOS-Geräten und als installierte PWA nicht geprüft. Offline sind keine Kartenkacheln in der Hülle (Offline-Paket nötig). |
| 9 | Privates Logbuch | bestanden | Synthetische FIT-Datei, Abgleich mit Garmin SDK, Dublette, Export und Löschen in `mobile.py`; weitere Fälle in Vitest | Keine echte Garmin-FIT-Datei von Markus getestet. |
| 10 | Kosten und Rechte | ungeprüft | Keine kostenpflichtige Integration, keine Schlüssel; Netzwerkprotokoll von `mobile.py` zeigt nur OpenFreeMap, Open-Meteo, Google Fonts und existenz.ch, alle im Test abgefangen | Die echte Hintergrundkarte wurde im Test nicht geladen (einfarbiger Teststil). Nutzungsbedingungen und Attribution der realen Kartenebenen, insbesondere EOxCloudless (CC BY-NC-SA 4.0) und Open-Meteo (nicht kommerziell), sind nicht vollständig live geprüft. Das Budget ist browserlokal. |

**Gesamt:** 7 bestanden, 2 fehlgeschlagen, 1 ungeprüft. Nach dem Auftrag blockieren kritische Fehler bei Zugang die Freigabe. **Empfehlung: keine Freigabe des Piloten für die Nutzung oder Veröffentlichung.** Der Offline-Fix für `main` ist technisch in Ordnung, seine Veröffentlichung bleibt aber allein Markus' Entscheid.

## 10 · Verbleibende offene Punkte (priorisiert)

1. **Zugangsbelege (Kriterium 4, blockierend):** Für mindestens ein reales Schutzgebiet braucht es einen aktuellen, zuständigen Positivbeleg mit Gültigkeit, Auflagen und bestätigtem Ort. Bis dahin bleibt die Geräteplanung gesperrt.
2. **Ortsbelege (Kriterium 2, blockierend):** Die Position von Kudarah Thila muss geklärt werden (drei Bezugspunkte bis 2,14 km). Für die nur ungefähr verorteten Infokarten und die fünf nicht kartierten Plätze fehlen unabhängige Ortsbelege.
3. **Kosten und Rechte (Kriterium 10):** Echte Kartenebenen (OpenFreeMap, EOxCloudless), Netzwerkziele, Nutzungsbedingungen, Attribution und Budget im vorgesehenen privaten Betrieb live prüfen.
4. **Gerätetests:** Auf echten Android- und iOS-Geräten im Browser und als installierte PWA wiederholen: Offline-Kaltstart, Update, Logbuch und Datenbestand nach Neustart, Dämmerung und Nacht.
5. **Echte Daten:** Test mit einer echten Garmin-FIT-Datei von Markus; Praxistest der Prognosen.
6. **Zurückgestellte Plätze:** 225 Alt-IDs und 54 zusätzliche OSM-Objekte (279 Prüffälle) sind zurückgestellt. Entscheid nötig, ob sie unsichtbar bleiben oder mit «ungeprüft» erscheinen sollen. Einzelprüfung nur mit zusätzlichen Belegen möglich.
7. **Quellen gegenlesen:** Amtliche Angaben (Fish Head Riffdach 10–15 m, Hanifaru-Regelung, nur als inoffizielle Übersetzung belegt) stichprobenartig durch Markus prüfen lassen.
8. **Offline-Fix separat:** Der Syntaxfehler in `sw.js` auf `main` besteht live weiter, bis Markus den Fix freigibt. Zu entscheiden ist auch, ob der Fix allein vor dem Piloten veröffentlicht werden soll.
9. **Darstellung:** Bezeichnung «bb6b7aa» im Kudarah-Widerspruchstext durch eine verständliche Bezeichnung ersetzen (kosmetisch).

## 11 · Was Markus für eine Freigabe entscheiden oder liefern muss

- Entscheid, ob die 225 zurückgestellten Alt-IDs unsichtbar bleiben oder als «ungeprüft» sichtbar werden.
- Lieferung oder Beschaffung von Orts- und Zugangsbelegen (Punkte 1 und 2), oder Entscheid, den Piloten bewusst nur als gesperrten Entwurf zu behalten.
- Stichprobenprüfung der amtlichen Quellenangaben.
- Entscheid, ob der Offline-Fix `fix/offline-shell` separat veröffentlicht werden darf.
- Test auf dem eigenen Handy (Android/iOS, Browser und PWA) und mit einer eigenen FIT-Datei.
- Ausdrückliche Freigabe vor jedem Push, Merge oder Deployment. Ohne diese Freigabe bleibt alles lokal.

## 12 · Lokaler Stand am Ende der Prüfung

- `/workspace/marine`: Branch `feat/dive-maldives` @ `39993ab`, Arbeitsbaum sauber, 1 Commit vor `origin/feat/dive-maldives`.
- `/tmp/marine-fix-wt`: Worktree mit Branch `fix/offline-shell` @ `a3bf06a`, Arbeitsbaum sauber.
- `main` @ `44e9466`, identisch mit `origin/main`.
- Lokale Vorschau-Server (`vite preview`, Ports 4311 und 4312) wurden für die Prüfung gestartet; sie veröffentlichen nichts.

## Nachtrag 29.12.2026, 22:15 (MVT): Patch Strömungsraster-Budget

- **Inhalt:** `src/lib/oceanCurrents.ts`. Die Weitsicht lädt ein 5×5-Raster statt 6×6, aber nur, wenn das Open-Meteo-Budget noch mindestens 25 Einheiten zulässt, sonst ein 3×3-Raster. Vorhandene 6×6-Einträge im Cache dienen weiter offline. Bei einer Sperre des Dienstes (HTTP 429) werden ältere Daten als Ersatz genutzt. Dazu kommt der neue Test `src/lib/viewportCurrentBudget.test.ts` mit 5 Fällen.
- **Basis:** Der Patch passt nur auf `feat/dive-maldives`, weil er das Pilot-Budget aus `src/lib/mv/conditions.ts` braucht. Auf `fix/offline-shell` lässt er sich nicht anwenden.
- **Lokaler Commit:** `da2b66f` auf `feat/dive-maldives`. Der Branch liegt jetzt 2 Commits vor `origin`, beide nur lokal.

| Befehl | Ergebnis |
|---|---|
| `vitest run src/lib/viewportCurrentBudget.test.ts` | 5 von 5 bestanden |
| `npm test` | 263 von 263 Tests in 28 Dateien bestanden (vorher 258 in 27) |
| `tsc -b` | in Ordnung |
| `vite build` | in Ordnung |
| Eszett-Prüfung im Diff | 0 Treffer |

Kein Push, kein Merge, kein Deployment. Die Kriterienbewertung bleibt unverändert: 7 bestanden, Nr. 2 und Nr. 4 fehlgeschlagen, Nr. 10 ungeprüft.
