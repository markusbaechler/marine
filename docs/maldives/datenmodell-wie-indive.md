# Datenmodell wie InDive

Stand 30.12.2026, nur lokal. InDive wurde nur als Vorlage für die **Struktur** verwendet. Texte, Beschreibungen und Koordinaten von InDive wurden nicht übernommen.

## Aufbau bei InDive

Beobachtet auf den öffentlichen Seiten (Länderseite /maldives, Atollseiten, Platzseite z. B. Kandooma Thila):

- Gruppierung: Land → Atoll (z. B. Kaafu Atoll) → Gebiet (z. B. South Male Atoll) → Tauchplatz.
- Platzseite: Name, Atoll/Gebiet, Koordinaten (Karte), Tiefe von–bis, Level, Strömung, Taucharten (z. B. Pinnacle, Drift), Beschreibung, Zugang (im Text, z. B. «reached by boat»), beste Zeit/Sicht, Tierwelt, Tagesbewertung der Bedingungen, nahe Tauchbasen.
- Alternative Namen werden auf der Seite nicht als eigenes Feld gezeigt.

## Zuordnung

| InDive-Feld | Unser Feld | Unsere Quelle | Gefüllt bei |
|---|---|---|---|
| Name | name | Marine v1, OSM, ERA-Portal (bestehend) | 283 / 283 |
| Alternative Namen | aliases | Marine v1, OSM, Dubletten | wo vorhanden |
| Land | country | bestehend | 283 |
| Atoll | atoll, adminRegion | bestehend; Liste neu nach Atoll gruppiert | 283 |
| Gebiet im Atoll | profile.areaDe/areaEn | Marine v1 atollSide (Ost/West/Kanal/offen) | 131 |
| Koordinaten | positions | Marine v1, OSM (bestehend) | 283 |
| Platztyp (Thila, Kandu, Riff, Wrack …) | siteType | bestehend, aus Name/Kategorie | 283 |
| Tiefe von–bis | profile.depthMinM/depthMaxM | Marine v1 (kuratiert); OSM scuba_diving:depth/maxdepth | 139 |
| Strömung | profile.current | Marine v1 currentExposure | 131 |
| Level | profile.level | Marine v1 difficulty; OSM scuba_diving:difficulty | 133 |
| Taucharten | profile.diveTypes | OSM scuba_diving:type:* | 10 |
| Highlights / Tierwelt | profile.highlightsDe/En | Marine v1 highlightsDe/En | 131 |
| Beste Zeit | profile.bestMonths | Marine v1 bestMonths | 131 |
| Zugang Boot/Land | profile.entry | OSM scuba_diving:entry:boat, scuba_diving:entry | 136 |
| Bewertung | profile.rating | keine erlaubte Quelle | 0 (null) |
| Beschreibung | nicht übernommen | – | – |

Alle Profilfelder sind optional und null, wenn keine erlaubte Quelle einen Wert hat. Die Karte in der Liste und die Detailansicht zeigen nur vorhandene Werte.
