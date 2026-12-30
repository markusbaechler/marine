# InDive weltweit – Datenbasis

Quelle: InDive (indive.io), CC BY-NC-SA 4.0, abgerufen am 30.12.2026, einmaliger Import.

- \`sites.json\`: öffentliche InDive-Platzseiten aus der Sitemap sowie weitere Tauchplätze, die in den Karten der zwischengespeicherten Seiten stehen. Plätze ohne zwischengespeicherte eigene Seite (\`hasSitePage: false\`) enthalten nur die dort vorhandenen Angaben und werden beim erneuten Lauf durch die vollständigen Angaben ersetzt, sobald ihre Seite vorliegt.
- \`merge-report.json\`: Zählung und Treffer mit bestehenden Plätzen.
- \`public/data/world-dives/\`: kompakte regionale Dateien, die die App erst bei Bedarf lädt. Sie sind nicht im Precache des Service Workers; bereits geladene Regionen bleiben in der Cache Storage offline verfügbar.
- \`src/lib/worldDivesManifest.json\`: Verzeichnis dieser Regionaldateien.
- \`public/data/dive-sites-global.json\` bleibt unverändert und ist die Ausgangsbasis jeder Zusammenführung.
- Die Malediven bleiben unverändert im separaten Malediven-Katalog.

## Erneut ausführen

Im Wurzelverzeichnis des Repositories:

\`\`\`sh
sh scripts/refresh-indive-world.sh
\`\`\`

Oder einzeln:

\`\`\`sh
python3 scripts/parse-indive-world.py --out data/indive-world/sites.json
node scripts/merge-indive-world.mjs
\`\`\`

Der Parser liest nur den lokalen Zwischenspeicher \`/workspace/mv-sources/indive-world-raw/\` und führt keine Netzwerkabrufe aus. Alternative Orte: \`--raw <Ordner>\` und \`--sitemap <Datei>\`. Ohne Rohspeicher kann \`node scripts/merge-indive-world.mjs\` allein aus der gespeicherten Datenbasis laufen.

## Zusammenführung

- Treffer: gleicher oder ähnlicher Name innerhalb von etwa 2 km, sonst ein Platz innerhalb von 50 m. Jeder bestehende Platz wird höchstens einem InDive-Platz zugeordnet.
- Bestehende Plätze behalten ID, Name und Position. Ergänzt werden leere Felder und Standardwerte des Datenbank-Builders.
- Kein Treffer: neuer Platz mit Quelle InDive. Fehlende Angaben werden in der App als unbekannt angezeigt.
- Tauchbasen werden nicht übernommen.

Lizenz: siehe [LICENSE.md](LICENSE.md).
