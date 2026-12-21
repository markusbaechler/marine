import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Fuel, Gauge, Wrench } from 'lucide-react'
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
import { I18N, type Lang } from '../lib/i18n'
import type { Entry } from '../lib/types'

interface BordbuchScreenProps {
  entries: Entry[]
  lang: Lang
  maintenanceLog: MaintOverrides
  onSetMaintenanceDate: (key: string, ym: string) => void
  configured: boolean
}

type ChartMetric = 'hours' | 'entries' | 'cost'

export function BordbuchScreen({
  entries,
  lang,
  maintenanceLog,
  onSetMaintenanceDate,
  configured,
}: BordbuchScreenProps) {
  const t = I18N[lang]
  const totals = useMemo(() => totalStats(entries), [entries])
  const years = useMemo(() => [...yearStatsAll(entries)].reverse(), [entries])
  const [selectedYear, setSelectedYear] = useState<number>(() => years[0]?.year ?? new Date().getFullYear())
  const [metric, setMetric] = useState<ChartMetric>('hours')
  const [maintOpen, setMaintOpen] = useState(false)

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

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24 lg:pb-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">
          MY «Seeluft» · {BOAT_PROFILE.name} ({BOAT_PROFILE.year})
        </p>
        <h2 className="font-display text-2xl font-bold">
          {t.navBordbuch} · {BOAT_PROFILE.engine} · Tank {BOAT_PROFILE.tankLiters} l
        </h2>
      </div>

      {!configured && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          Logbuch-API noch nicht verbunden. Hinterlege <code>VITE_API_URL</code> &amp; <code>VITE_API_TOKEN</code> als GitHub Secrets oder in den Einstellungen.
        </div>
      )}

      {/* Tank & Restreichweite */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Fuel className="size-4 text-teal" /> {t.tankAndRange}
          </div>
          {fillPct != null && <span className="font-mono-num text-sm font-bold text-teal">≈ {fillPct}%</span>}
        </div>

        <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${fillPct ?? 0}%`,
              background:
                fillPct != null && fillPct < 20 ? 'var(--bad)' : fillPct != null && fillPct < 40 ? 'var(--warn)' : 'var(--teal)',
            }}
          />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono-num">
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="text-[11px] text-muted">Volltank-Reichweite</div>
            <div className="mt-0.5 text-lg font-bold">{fmt(tank.fullTankHours, 1)} h</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="text-[11px] text-muted">Restreichweite</div>
            <div className="mt-0.5 text-lg font-bold">{fmt(tank.currentHours, 1)} h</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="text-[11px] text-muted">Restmenge</div>
            <div className="mt-0.5 text-lg font-bold">≈ {fmt(tank.currentLiters, 0)} l</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="text-[11px] text-muted">Seit Tankstopp</div>
            <div className="mt-0.5 text-lg font-bold">{fmt(tank.hoursSinceFill, 1)} h</div>
          </div>
        </div>
      </div>

      {/* Total über alle Jahre */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <Gauge className="size-4 text-teal" /> {t.statsTotal}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono-num">
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-xs text-muted">Betriebsstunden</div>
            <div className="mt-1 text-xl font-bold">{fmt(totals.totalOperatingHours, 1)} h</div>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-xs text-muted">Ø Verbrauch (exakt)</div>
            <div className="mt-1 text-xl font-bold">{fmt(totals.avgConsumptionLh, 1)} l/h</div>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-xs text-muted">Treibstoffkosten</div>
            <div className="mt-1 text-xl font-bold">CHF {fmt(totals.totalFuelCostChf, 0)}</div>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-xs text-muted">Einträge</div>
            <div className="mt-1 text-xl font-bold">{totals.entryCount}</div>
          </div>
        </div>

        {/* Ø pro Jahr */}
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-surface-2 p-3 text-center font-mono-num text-xs">
          <div>
            <div className="text-muted">Ø h / Jahr</div>
            <div className="mt-0.5 text-sm font-bold">{fmt(totals.avgHoursPerYear, 1)} h</div>
          </div>
          <div>
            <div className="text-muted">Ø Fahrten / Jahr</div>
            <div className="mt-0.5 text-sm font-bold">{fmt(totals.avgEntriesPerYear, 1)}</div>
          </div>
          <div>
            <div className="text-muted">Ø CHF / Jahr</div>
            <div className="mt-0.5 text-sm font-bold">CHF {fmt(totals.avgCostPerYear, 0)}</div>
          </div>
        </div>
      </div>

      {/* Balkenchart & Einzeljahr im Detail */}
      {years.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{t.statsYearDetail}</h3>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-line p-0.5 text-xs">
                {(['hours', 'entries', 'cost'] as ChartMetric[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetric(m)}
                    className={`rounded-md px-2.5 py-1 ${metric === m ? 'bg-accent font-semibold' : 'text-muted'}`}
                  >
                    {m === 'hours' ? 'Motor h' : m === 'entries' ? 'Fahrten' : 'CHF'}
                  </button>
                ))}
              </div>
              <select
                value={activeYear?.year ?? ''}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="min-h-9 rounded-lg border border-line bg-surface-2 px-2.5 font-mono-num text-sm font-semibold"
              >
                {years.map((y) => (
                  <option key={y.year} value={y.year}>
                    {y.year}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex h-36 items-end gap-2 pt-2">
            {[...years].reverse().map((y) => {
              const val = metric === 'hours' ? (y.operatingHours ?? 0) : metric === 'entries' ? y.entryCount : y.fuelCostChf
              const pct = Math.max(4, Math.round((val / maxBar) * 100))
              const isSel = y.year === activeYear?.year
              return (
                <button
                  key={y.year}
                  type="button"
                  onClick={() => setSelectedYear(y.year)}
                  className="flex flex-1 flex-col items-center gap-1"
                >
                  <div className="font-mono-num text-[10px] text-muted">{Math.round(val)}</div>
                  <div className="flex h-24 w-full items-end">
                    <div
                      className="w-full rounded-t-md transition-all"
                      style={{
                        height: `${pct}%`,
                        background: isSel ? 'var(--accent)' : 'var(--teal)',
                        opacity: isSel ? 1 : 0.45,
                      }}
                    />
                  </div>
                  <div className={`font-mono-num text-[11px] ${isSel ? 'font-bold text-ink' : 'text-muted'}`}>
                    {String(y.year).slice(2)}
                  </div>
                </button>
              )
            })}
          </div>

          {activeYear && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 rounded-xl bg-surface-2 p-3 font-mono-num text-xs">
              <div>
                <div className="text-muted">Stunden ({activeYear.year})</div>
                <div className="mt-0.5 text-base font-bold">{fmt(activeYear.operatingHours, 1)} h</div>
              </div>
              <div>
                <div className="text-muted">Einträge</div>
                <div className="mt-0.5 text-base font-bold">{activeYear.entryCount}</div>
              </div>
              <div>
                <div className="text-muted">Liter</div>
                <div className="mt-0.5 text-base font-bold">{fmt(activeYear.fuelLiters, 0)} l</div>
              </div>
              <div>
                <div className="text-muted">≈ l/h</div>
                <div className="mt-0.5 text-base font-bold">{fmt(activeYear.consumptionLh, 1)}</div>
              </div>
              <div>
                <div className="text-muted">CHF / h</div>
                <div className="mt-0.5 text-base font-bold">{fmt(activeYear.costPerHourChf, 1)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Wartung & Service (Volvo Penta, Süsswasser) */}
      <div className="rounded-2xl border border-line bg-surface">
        <button
          type="button"
          onClick={() => setMaintOpen((o) => !o)}
          className="flex w-full items-center justify-between p-4 text-left"
        >
          <div className="flex items-center gap-2">
            <Wrench className="size-4 text-teal" />
            <span className="text-sm font-semibold">{t.maintenance}</span>
            {maintSum.due > 0 && (
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                {maintSum.due} fällig
              </span>
            )}
            {maintSum.soon > 0 && (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-black">
                {maintSum.soon} bald
              </span>
            )}
          </div>
          {maintOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>

        {maintOpen && (
          <div className="border-t border-line p-4 space-y-2.5">
            <p className="text-xs text-muted">
              Süsswasser-Richtwerte ohne Gewähr. Erledigt-Datum (JJJJ-MM) lokal im Browser gespeichert.
            </p>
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`size-2.5 rounded-full ${dot}`} />
                      <span className="font-medium text-sm">{m.label}</span>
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
                    className="rounded-lg border border-line bg-surface px-2 py-1 font-mono-num text-xs"
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
