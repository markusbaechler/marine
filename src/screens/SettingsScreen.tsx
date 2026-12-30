import { useState } from 'react'
import { Check, Database, Globe, Moon, Radio, Sun, Sunrise, Trash2 } from 'lucide-react'
import type { DisplayMode } from '../hooks/useThemeMode'
import { getEnv, getRuntimeConfig, saveRuntimeConfig } from '../lib/env'
import type { CoordFmt } from '../lib/geo'
import { I18N, type Lang } from '../lib/i18n'

interface SettingsScreenProps {
  lang: Lang
  onLangChange: (l: Lang) => void
  mode: DisplayMode
  onModeChange: (m: DisplayMode) => void
  coordFmt: CoordFmt
  onCoordFmtChange: (f: CoordFmt) => void
  onApiConfigSaved: () => void
}

export function SettingsScreen({
  lang,
  onLangChange,
  mode,
  onModeChange,
  coordFmt,
  onCoordFmtChange,
  onApiConfigSaved,
}: SettingsScreenProps) {
  const t = I18N[lang]
  const rt = getRuntimeConfig()
  const env = getEnv()

  const [aisRelayUrl, setAisRelayUrl] = useState(rt.aisRelayUrl ?? '')
  const [apiUrl, setApiUrl] = useState(rt.apiUrl ?? '')
  const [apiToken, setApiToken] = useState(rt.apiToken ?? '')
  const [waterTempUrl, setWaterTempUrl] = useState(rt.waterTempUrl ?? '')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const handleSave = () => {
    saveRuntimeConfig({
      aisRelayUrl: aisRelayUrl.trim(),
      apiUrl: apiUrl.trim(),
      apiToken: apiToken.trim(),
      waterTempUrl: waterTempUrl.trim(),
    })
    onApiConfigSaved()
    setStatusMsg('Einstellungen lokal gespeichert.')
    setTimeout(() => setStatusMsg(null), 3000)
  }

  const clearOfflineCharts = async () => {
    try {
      if ('caches' in window) {
        await caches.delete('marine-tiles-v1')
      }
      navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_TILES' })
      setStatusMsg(t.cacheCleared)
      setTimeout(() => setStatusMsg(null), 3000)
    } catch {
      setStatusMsg('Cache konnte nicht geleert werden.')
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 pb-24 lg:pb-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">marine.mb73.ch</p>
        <h2 className="font-display text-2xl font-bold">{t.navSettings}</h2>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-good">
          <Check className="size-4" /> {statusMsg}
        </div>
      )}

      {/* Darstellung & Sprache */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t.displayMode}</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['day', t.modeDay, Sun],
                ['dusk', t.modeDusk, Sunrise],
                ['night', t.modeNight, Moon],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => onModeChange(id)}
                className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium ${
                  mode === id ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2'
                }`}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted">Nacht-Modus nutzt reines Rot auf Schwarz zum Schutz der Dunkeladaption.</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Globe className="size-4" /> {t.language} &amp; {t.coordFormat}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['de', 'en'] as Lang[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onLangChange(l)}
                className={`min-h-10 rounded-xl border text-sm font-medium ${
                  lang === l ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2'
                }`}
              >
                {l === 'de' ? 'Deutsch (CH)' : 'English'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['dm', 'Grad Minuten (°′)'],
                ['dd', 'Dezimal (DD)'],
              ] as [CoordFmt, string][]
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                onClick={() => onCoordFmtChange(f)}
                className={`min-h-10 rounded-xl border text-xs font-medium ${
                  coordFmt === f ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Offline Seekarten */}
      <div className="rounded-2xl border border-line bg-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">{t.offlineCharts}</div>
          <p className="text-xs text-muted">
            Service Worker speichert bis zu 4&apos;000 besuchte Seekarten-Kacheln automatisch für Offline-Betrieb.
          </p>
        </div>
        <button
          type="button"
          onClick={clearOfflineCharts}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3.5 text-sm font-medium"
        >
          <Trash2 className="size-4" /> {t.clearOfflineCache}
        </button>
      </div>

      {/* AIS Relay & Bordbuch Google Sheet API */}
      <div className="rounded-2xl border border-line bg-surface p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Database className="size-4 text-teal" /> {t.sheetApiTitle}
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              env.isConfigured ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-black'
            }`}
          >
            {env.isConfigured ? t.sheetApiConfigured : t.sheetApiMissing}
          </span>
        </div>

        <p className="text-xs text-muted">
          Standardmässig werden <code>VITE_API_URL</code>, <code>VITE_API_TOKEN</code> und{' '}
          <code>VITE_WATERTEMP_URL</code> über GitHub Actions Secrets eingebacken. Optional kannst du sie hier lokal im Browser überschreiben.
        </p>

        <div className="space-y-3">
          <label className="block text-xs font-semibold text-muted">
            <span className="inline-flex items-center gap-1">
              <Radio className="size-3.5" /> {t.aisRelayLabel}
            </span>
            <input
              type="url"
              placeholder="https://fahrwasser-ais.markus-baechler.workers.dev"
              value={aisRelayUrl}
              onChange={(e) => setAisRelayUrl(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
            />
          </label>

          <label className="block text-xs font-semibold text-muted">
            Bordbuch Apps-Script URL (optionaler Override)
            <input
              type="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-muted">
              Bordbuch API Token (optionaler Override)
              <input
                type="password"
                placeholder="Shared Secret"
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Wassertemp-Proxy URL (optionaler Override)
              <input
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={waterTempUrl}
                onChange={(e) => setWaterTempUrl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              className="min-h-10 rounded-xl bg-accent px-5 text-sm font-semibold"
            >
              {t.save}
            </button>
          </div>
        </div>
      </div>

      {/* Quellen & Hinweis */}
      <div className="rounded-2xl border border-line bg-surface p-4 text-xs text-muted space-y-1">
        <div className="font-semibold text-ink">Datenquellen &amp; Hinweis</div>
        <p>Seekarte: Open Waters Seamap &amp; Seascape (CC BY 4.0), © OpenStreetMap-Mitwirkende.</p>
        <p>Live-AIS: Open Waters AIS (aiscast). Gezeiten: Open Waters Tides / Neaps &amp; Open-Meteo Marine.</p>
        <p>Wetter: Open-Meteo (MeteoSwiss ICON-CH2, DWD ICON, ECMWF, GFS, Météo-France, UKMO). Regenradar: RainViewer.</p>
        <p>Tauchplätze: OpenStreetMap (ODbL), Wikidata (CC0); <a href="https://indive.io" target="_blank" rel="noopener noreferrer" className="font-semibold text-teal hover:underline">Daten: InDive</a>, <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer" className="underline">CC BY-NC-SA</a>.</p>
        <p>Lago Maggiore Pegel: BAFU via existenz.ch (Station 2022). Wassertemperatur: Alplakes / Eawag.</p>
        <p className="pt-1 font-medium text-ink">
          Nicht zur amtlichen Navigation. Für die Fahrt gelten amtliche Seekarten und lokale Vorschriften.
        </p>
      </div>
    </div>
  )
}
