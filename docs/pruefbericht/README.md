# Prüfberichte (nur im Repo)

Auf Wunsch von Markus («Prüfbericht raus … nur im Repo dokumentieren») zeigt die App seit v48 keine Prüfbericht-Ansicht mehr.
Die Inhalte liegen hier:

- `offene-faelle-app-ansicht.md`: Inhalt der bisherigen Ansicht «Prüfbericht» im Malediven-Piloten (ungeklärte Fälle, hold), Stand 2026-12-30.
- `Pruefbericht_Malediven_v2_2026-12-29.md`, `Pruefbericht_Malediven_v3_2026-12-30.md`, `Pruefbericht_Patches_2026-12-29.md`: bisherige Prüfberichte.
- Weitere Prüfunterlagen: `docs/maldives/`.

Die Ansicht «Quellen & Stand» (Quellenangaben und Lizenzen, u. a. InDive CC BY-NC-SA) bleibt in der App.

## v48 · Geänderte Testerwartungen

| Test | Bisher | Neu | Grund |
|---|---|---|---|
| `regression.test.ts` · ungültige Updates «missing»/«checksum» | `offlineFallback === true` | `false` | Netzabruf erfolgreich, nur Prüfung gescheitert: kein Offline-Banner. «partial» (HTTP 502) bleibt `true`. |
| `regression.test.ts` · Schema-/Linkfehler mit gültigen Prüfsummen | `offlineFallback === true` | `false` | wie oben |
| `spatial.test.ts` · Tiefen 37 m / 35–60 m | enthält «keine empfohlene Tauchtiefe» | enthält den Zusatz nicht | Zusatz auf Wunsch entfernt |
| `chartStyle.test.ts`, `diveDb.test.ts` · Standard-Basiskarte | Meer `ocean`, Lago `vector` | alle `satellite` | Satellit als Standardansicht |

Neu: `regression.test.ts` · «v48 Offline-Banner nur bei echtem Netzfehler» (QuotaExceededError, offline mit Speicher, offline über force-cache, Netzfehler, neuerer gespeicherter Stand).
