import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  BarChart3,
  Download,
  Fuel,
  Gauge,
  Moon,
  Settings,
  Sun,
  Sunrise,
  Trash2,
  Wrench,
} from 'lucide-react'
import { OfflinePackCard } from '../components/OfflinePackCard'
import type { DisplayMode } from '../hooks/useThemeMode'
import {
  BOAT_PROFILE,
  formatMonthYY,
  maintenanceReport,
  maintenanceSummary,
  tankRange,
  type MaintOverrides,
} from '../lib/boat'
import { totalStats, yearStatsAll } from '../lib/calc'
import { fmt } from '../lib/format'
import { exportEntriesCsv, exportEntriesJson, triggerDownload } from '../lib/gpx'
import { I18N, type Lang } from '../lib/i18n'
import type { Entry } from '../lib/types'

interface BordbuchScreenProps {
  entries: Entry[]
  lang: Lang
  onLangChange: (l: Lang) => void
  mode: DisplayMode
  onModeChange: (m: DisplayMode) => void
  maintenanceLog: MaintOverrides
  onSetMaintenanceDate: (key: string, ym: string) => void
  configured: boolean
  onGoHome?: () => void
}

type BootTab = 'tank' | 'wartung' | 'statistik' | 'einstellungen'
type ChartMetric = 'hours' | 'entries' | 'cost'

export function BordbuchScreen({
  entries,
  lang,
  onLangChange,
  mode,
  onModeChange,
  maintenanceLog,
  onSetMaintenanceDate,
  configured,
  onGoHome,
}: BordbuchScreenProps) {
  const t = I18N[lang]
  const [subTab, setSubTab] = useState<BootTab>('tank')
  const totals = useMemo(() => totalStats(entries), [entries])
  const years = useMemo(() => [...yearStatsAll(entries)].reverse(), [entries])
  const [selectedYear, setSelectedYear] = useState<number>(() => years[0]?.year ?? new Date().getFullYear())
  const [metric, setMetric] = useState<ChartMetric>('hours')
  const [cacheNote, setCacheNote] = useState<string | null>(null)

  const activeYear = years.find((y) => y.year === selectedYear) ?? years[0] ?? null
  const tank = useMemo(() => tankRange(entries, totals.avgConsumptionLh), [entries, totals.avgConsumptionLh])
  const maintRep = useMemo(() => maintenanceReport(entries, new Date(), maintenanceLog), [entries, maintenanceLog])
  const maintSum = useMemo(() => maintenanceSummary(maintRep.items), [maintRep.items])

  const maxBar = useMemo(() => {
    if (!years.length) return 1
    return Math.max(
      1,
      ...years.map((y) => (metric === 'hours' ? (y.operatingHours ?? 0) : metric === 'entries' ? y.entryCount : y.fuelCostChf))
    )
  }, [years, metric])

  const fillPct = tank.currentPct != null ? Math.max(0, Math.min(100, Math.round(tank.currentPct))) : null

  const clearOfflineCache = () => {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage('CLEAR_TILES')
    }
    setCacheNote(lang === 'de' ? 'Offline-Karten-Cache geleert.' : 'Offline tile cache cleared.')
    window.setTimeout(() => setCacheNote(null), 2600)
  }

  return (
    <div className="mx-auto max-w-2xl space-y-3.5 px-4 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-24 lg:max-w-3xl" data-testid="boot-view">
      {/* Kompakte, zentrierte Kopfzeile */}
      <header className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2 py-0.5">
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            aria-label={lang === 'de' ? 'Zur Startseite' : 'Home'}
            className="grid size-10 place-items-center rounded-full bg-surface text-ink shadow-xs transition-transform active:scale-95"
          >
            <ArrowLeft className="size-[18px]" />
          </button>
        ) : (
          <div />
        )}
        <div className="min-w-0 text-center">
          <h1 className="truncate font-display text-[17px] font-bold leading-tight tracking-tight text-ink">
            {BOAT_PROFILE.name}
          </h1>
          <p className="truncate text-[11px] font-medium leading-tight text-muted">
            {BOAT_PROFILE.engine}
          </p>
        </div>
        <div />
      </header>

      {!configured && (
        <div className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-3.5 text-sm">
          Logbuch-API noch nicht verbunden. Hinterlege <code>VITE_API_URL</code> &amp; <code>VITE_API_TOKEN</code> als GitHub Secrets.
        </div>
      )}

      {/* 4 Clean Segmented Pill Tabs */}
      <div
        role="tablist"
        aria-label="Boot Bereiche"
        className="grid grid-cols-4 gap-1 rounded-3xl bg-surface p-1 text-[11px] font-semibold shadow-xs"
      >
        {(
          [
            ['tank', 'Tank', Fuel],
            ['wartung', 'Wartung', Wrench],
            ['statistik', 'Statistik', BarChart3],
            ['einstellungen', 'Setup', Settings],
          ] as [BootTab, string, typeof Fuel][]
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id)}
            className={`flex min-h-10 flex-col items-center justify-center gap-0.5 rounded-2xl px-1.5 transition-colors ${
              subTab === id ? 'bg-accent text-[var(--accent-fg)] shadow-xs' : 'text-muted'
            }`}
          >
            <Icon className="size-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {subTab === 'tank' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-surface p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                <Fuel className="size-4 text-teal" /> {t.tankAndRange} · {BOAT_PROFILE.tankLiters} L
              </div>
              {fillPct != null && <span className="font-mono-num text-lg font-bold text-teal">≈ {fillPct}%</span>}
            </div>

            <div className="mt-3 h-3.5 w-full overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${fillPct ?? 0}%`,
                  background:
                    fillPct != null && fillPct < 20
                      ? 'var(--bad)'
                      : fillPct != null && fillPct < 40
                        ? 'var(--warn)'
                        : 'var(--teal)',
                }}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 font-mono-num">
              <div className="rounded-2xl bg-surface-2 p-3.5">
                <div className="text-[11px] text-muted">Restmenge</div>
                <div className="mt-0.5 text-xl font-bold">≈ {fmt(tank.currentLiters, 0)} L</div>
              </div>
              <div className="rounded-2xl bg-surface-2 p-3.5">
                <div className="text-[11px] text-muted">Restreichweite</div>
                <div className="mt-0.5 text-xl font-bold">{fmt(tank.currentHours, 1)} h</div>
              </div>
              <div className="rounded-2xl bg-surface-2 p-3.5">
                <div className="text-[11px] text-muted">Volltank-Reichweite</div>
                <div className="mt-0.5 text-xl font-bold">{fmt(tank.fullTankHours, 1)} h</div>
              </div>
              <div className="rounded-2xl bg-surface-2 p-3.5">
                <div className="text-[11px] text-muted">Seit Tankstopp</div>
                <div className="mt-0.5 text-xl font-bold">{fmt(tank.hoursSinceFill, 1)} h</div>
              </div>
            </div>

            <p className="mt-3 text-xs text-muted">
              Basis: Ø Verbrauch {fmt(totals.avgConsumptionLh, 1)} l/h · Annahme: beim letzten Tankstopp vollgetankt.
            </p>
          </div>

          <OfflinePackCard revier="lago" lang={lang} />
        </div>
      )}

      {subTab === 'wartung' && (
        <div className="space-y-3 rounded-3xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
              <Wrench className="size-4 text-accent" /> Volvo Penta Wartungsplan
            </div>
            <div className="flex gap-1.5 text-xs font-bold">
              {maintSum.due > 0 && (
                <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-white">{maintSum.due} fällig</span>
              )}
              {maintSum.soon > 0 && (
                <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-black">{maintSum.soon} bald</span>
              )}
            </div>
          </div>

          <p className="text-xs text-muted">
            Süsswasser-Richtwerte ohne Gewähr. Erledigt-Datum (JJJJ-MM) wird lokal im Browser gespeichert.
          </p>

          <div className="space-y-2.5">
            {maintRep.items.map((m) => {
              const dot =
                m.status === 'due'
                  ? 'bg-red-500'
                  : m.status === 'soon'
                    ? 'bg-amber-500'
                    : m.status === 'ok'
                      ? 'bg-emerald-500'
                      : 'bg-slate-400'
              return (
                <div
                  key={m.key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`size-2.5 shrink-0 rounded-full ${dot}`} />
                      <span className="text-sm font-semibold">{m.label}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted">
                      {m.note} · Zuletzt: {m.lastDone ? formatMonthYY(m.lastDone) : 'unbekannt'}
                    </div>
                  </div>
                  <input
                    type="month"
                    aria-label={`Zuletzt erledigt: ${m.label}`}
                    value={(maintenanceLog[m.key] ?? '').slice(0, 7)}
                    onChange={(e) => onSetMaintenanceDate(m.key, e.target.value)}
                    className="min-h-10 rounded-xl border border-line bg-surface px-2.5 font-mono-num text-xs"
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}

      {subTab === 'statistik' && (
        <div className="space-y-4">
          {/* Total über alle Jahre */}
          <div className="rounded-3xl border border-line bg-surface p-4 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
              <Gauge className="size-4 text-teal" /> {t.statsTotal}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 font-mono-num">
              <div className="rounded-2xl border border-line bg-surface-2 p-3">
                <div className="text-xs text-muted">Betriebsstunden</div>
                <div className="mt-1 text-xl font-bold">{fmt(totals.totalOperatingHours, 1)} h</div>
              </div>
              <div className="rounded-2xl border border-line bg-surface-2 p-3">
                <div className="text-xs text-muted">Ø Verbrauch</div>
                <div className="mt-1 text-xl font-bold">{fmt(totals.avgConsumptionLh, 1)} l/h</div>
              </div>
              <div className="rounded-2xl border border-line bg-surface-2 p-3">
                <div className="text-xs text-muted">Treibstoffkosten</div>
                <div className="mt-1 text-xl font-bold">CHF {fmt(totals.totalFuelCostChf, 0)}</div>
              </div>
              <div className="rounded-2xl border border-line bg-surface-2 p-3">
                <div className="text-xs text-muted">Einträge</div>
                <div className="mt-1 text-xl font-bold">{totals.entryCount}</div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-surface-2 p-3 text-center font-mono-num text-xs">
              <div>
                <div className="text-muted">Ø h / Jahr</div>
                <div className="mt-0.5 text-sm font-bold">{fmt(totals.avgHoursPerYear, 1)} h</div>
              </div>
              <div>
                <div className="text-muted">Ø Fahrten</div>
                <div className="mt-0.5 text-sm font-bold">{fmt(totals.avgEntriesPerYear, 1)}</div>
              </div>
              <div>
                <div className="text-muted">Ø CHF / Jahr</div>
                <div className="mt-0.5 text-sm font-bold">CHF {fmt(totals.avgCostPerYear, 0)}</div>
              </div>
            </div>
          </div>

          {/* Balkenchart & Einzeljahr */}
          {years.length > 0 && (
            <div className="space-y-4 rounded-3xl border border-line bg-surface p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">{t.statsYearDetail}</h3>
                <div className="inline-flex rounded-xl border border-line p-0.5 text-xs">
                  {(['hours', 'entries', 'cost'] as ChartMetric[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMetric(m)}
                      className={`rounded-lg px-2.5 py-1 ${metric === m ? 'bg-accent font-bold' : 'text-muted'}`}
                    >
                      {m === 'hours' ? 'Motor h' : m === 'entries' ? 'Fahrten' : 'CHF'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-end gap-2 overflow-x-auto pb-1 pt-2">
                {years.map((y) => {
                  const val =
                    metric === 'hours' ? (y.operatingHours ?? 0) : metric === 'entries' ? y.entryCount : y.fuelCostChf
                  const pct = Math.max(8, Math.round((val / maxBar) * 100))
                  const active = activeYear?.year === y.year
                  return (
                    <button
                      key={y.year}
                      type="button"
                      onClick={() => setSelectedYear(y.year)}
                      className="flex min-w-[48px] flex-1 flex-col items-center gap-1.5"
                    >
                      <span className="font-mono-num text-[10px] text-muted">
                        {metric === 'cost' ? Math.round(val) : fmt(val, metric === 'hours' ? 1 : 0)}
                      </span>
                      <div className="flex h-24 w-full items-end rounded-xl bg-surface-2 p-1">
                        <div
                          className={`w-full rounded-lg transition-all ${active ? 'bg-accent' : 'bg-[var(--teal)]/75'}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className={`font-mono-num text-xs ${active ? 'font-bold text-accent' : 'text-muted'}`}>
                        {y.year}
                      </span>
                    </button>
                  )
                })}
              </div>

              {activeYear && (
                <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-surface-2 p-3.5 font-mono-num text-xs sm:grid-cols-4">
                  <div>
                    <div className="text-muted">Jahr</div>
                    <div className="text-base font-bold">{activeYear.year}</div>
                  </div>
                  <div>
                    <div className="text-muted">Betriebsstunden</div>
                    <div className="text-base font-bold">{fmt(activeYear.operatingHours, 1)} h</div>
                  </div>
                  <div>
                    <div className="text-muted">Fahrten / Tank</div>
                    <div className="text-base font-bold">
                      {activeYear.entryCount} / {fmt(activeYear.fuelLiters, 0)} L
                    </div>
                  </div>
                  <div>
                    <div className="text-muted">Kosten</div>
                    <div className="text-base font-bold">CHF {fmt(activeYear.fuelCostChf, 0)}</div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'einstellungen' && (
        <div className="space-y-4">
          {/* Darstellung */}
          <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Darstellung</h2>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['day', 'Hell', Sun],
                  ['dusk', 'Dämmerung', Sunrise],
                  ['night', 'Nacht', Moon],
                ] as [DisplayMode, string, typeof Sun][]
              ).map(([m, label, Icon]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onModeChange(m)}
                  className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl border text-xs font-bold ${
                    mode === m ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2 text-ink'
                  }`}
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Sprache */}
          <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Sprache</h2>
            <div className="grid grid-cols-2 gap-2">
              {(['de', 'en'] as Lang[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onLangChange(l)}
                  className={`min-h-11 rounded-2xl border text-xs font-bold uppercase ${
                    lang === l ? 'border-[var(--accent)] bg-accent' : 'border-line bg-surface-2 text-ink'
                  }`}
                >
                  {l === 'de' ? 'Deutsch (CH)' : 'English'}
                </button>
              ))}
            </div>
          </div>

          {/* Daten-Export & Cache */}
          <div className="space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Bordbuch Export &amp; Cache</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!entries.length}
                onClick={() => triggerDownload('regal-2750-logbuch.csv', exportEntriesCsv(entries), 'text/csv;charset=utf-8')}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-line bg-surface-2 px-4 text-xs font-semibold disabled:opacity-40"
              >
                <Download className="size-4" /> CSV Export
              </button>
              <button
                type="button"
                disabled={!entries.length}
                onClick={() => triggerDownload('regal-2750-logbuch.json', exportEntriesJson(entries), 'application/json')}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-line bg-surface-2 px-4 text-xs font-semibold disabled:opacity-40"
              >
                <Download className="size-4" /> JSON Export
              </button>
              <button
                type="button"
                onClick={clearOfflineCache}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-line bg-surface-2 px-4 text-xs font-semibold"
              >
                <Trash2 className="size-4 text-muted" /> Karten-Cache leeren
              </button>
            </div>
            {cacheNote && <div className="text-xs font-semibold text-good">{cacheNote}</div>}
          </div>
        </div>
      )}
    </div>
  )
}
