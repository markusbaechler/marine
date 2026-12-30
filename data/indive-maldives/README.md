# InDive-Datenbasis Malediven

Quelle: InDive (indive.io), CC BY-NC-SA 4.0, abgerufen am 30.12.2026, einmaliger Import

Lizenz: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Diese Datendatei bleibt unter CC BY-NC-SA 4.0. Siehe [LICENSE.md](LICENSE.md).

## Inhalt

`sites.json` enthält die Tauchplätze der Malediven aus InDive:

- 325 Plätze mit eigener öffentlicher Platzseite (aus der Sitemap `sitemap-sites.xml`), mit Profilfeldern.
- 306 weitere benannte Punkte, die nur auf den Karten der öffentlichen Atoll- und Gebietsseiten stehen, mit Name, Koordinaten, Atoll und Gebiet.

Die vollständige Liste `/sites?region=maldives` ist laut robots.txt gesperrt und wurde nicht abgerufen. Es gab keine Anmeldung.

## Pipeline

```sh
node scripts/maldives/build-mv-catalog.mjs
node scripts/maldives/build-visible-sites.mjs
node scripts/maldives/enrich-profile.mjs
node scripts/maldives/merge-indive.mjs
```

`merge-indive.mjs` führt die Datenbasis mit dem sichtbaren Bestand zusammen:

- Dublette: gleicher oder ähnlicher Name innerhalb von ca. 2 km, identischer Name (inkl. Alternativnamen) bis 5 km, oder beliebiger Name innerhalb von 150 m. Der bestehende Platz erhält den InDive-Namen als Alternativnamen und nur leere Profilfelder werden gefüllt. Vorhandene Werte werden nie überschrieben.
- Kein Treffer: neuer Platz mit Qualitätslabel «Lage laut InDive».
- Der Schritt ist idempotent. Wird er erneut ausgeführt, nimmt er die vorherige Übernahme zurück und führt sie neu aus.
- Die Rohantworten des Abrufs liegen ausserhalb des Repos und werden nicht benötigt, um die Pipeline zu wiederholen.
