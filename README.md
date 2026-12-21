# Marine · Seekarte & Bordbuch (marine.mb73.ch)

Vereinheitlichte nautische Web-App (PWA) für **Meer** und **Lago Maggiore** — vereint Seekarte, Live-AIS, Wetter/Gezeiten, Ankerwache und das Motorboot-Bordbuch (MY «Seeluft»).

## Module
- **Revier-Umschalter (`Meer` | `Lago Maggiore`)** mit automatischer GPS-Erkennung für den Lago Maggiore und angepassten Einheiten (kn/sm bzw. km/h + kn).
- **Wetter («Vor der Abfahrt»):**
  - *Lago Maggiore:* Locarno Wind-Ampel (MeteoSwiss ICON-CH2, Böen-Schwellen 22/32 kn, Beaufort), BAFU-Pegel Station 2022 (HW 195.75 m ü.M.), Alplakes Wassertemperatur (Proxy + Saison-Schätzung), 6-Punkte-Seewetter, Stunden-/3-Tage-Prognose.
  - *Meer:* Wind/Böen/Wellen, 6 Open-Meteo Modelle, 72-h-Simulation mit Zeitregler & Play, Open Waters Gezeiten (24 h + Open-Meteo Marine Fallback), RainViewer Regenradar.
- **Seekarte & Navigation (MapLibre GL):** Open Waters Seamap/Seascape, Ebenen, Seezeichen-Inspektion, kuratierte Lago-Maggiore-POIs, 150-m-Uferzone & Bolle di Magadino, GPS-Tacho, manuelle Position («Hier»), Track-Aufzeichnung (GPX + Übernahme ins Logbuch), Messen (inkl. Wasser-Routing auf dem Lago), Route & aktive Navigation mit XTE, Wind entlang der Route, GPX/JSON Import & Export, Nominatim-Ortssuche.
- **Live-AIS:** Open Waters WebSocket-Stream mit automatischem Polling-Fallback + optionalem eigenem Relay.
- **Ankerwache:** Radius 15–120 m, 80%-Vorwarnung, Alarm nach 3 Fixes ausserhalb (Web-Audio-Sirene, Vibration, rotes Overlay), Drift-Spur, Wake Lock, persistiert bei Reload.
- **Bordbuch & Logbuch (MY «Seeluft»):** Volle Kompatibilität zum bestehenden Google-Sheet-Backend (15 Spalten, CRUD + Auto-Wetter), Tank-/Restreichweite, Volvo-Penta-Süsswasser-Wartungsplan, 3-stufige Jahresstatistik, CSV- & JSON-Export.
- **PWA & Offline:** Manifest, Icons, Service Worker mit Offline-Kachel-Cache (bis 4'000 Kacheln). Tag-, Dämmerungs- und echter Nachtsicht-Modus (Rot auf Schwarz). DE (Schweizer Rechtschreibung) & EN.

## Secrets für GitHub Actions
In **Settings → Secrets and variables → Actions** hinterlegen (identisch zu `bordbuch`):
- `VITE_API_URL`
- `VITE_API_TOKEN`
- `VITE_WATERTEMP_URL` (optional)
