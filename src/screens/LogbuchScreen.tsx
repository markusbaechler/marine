import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Download, Edit3, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { byDateDesc, consumptionPerEntry, hoursPerEntry, hoursSinceStart, maxEngineHours } from '../lib/calc'
import { fmt, formatDateLong, formatDateShort, formatWind } from '../lib/format'
import { exportEntriesCsv, exportEntriesJson, triggerDownload } from '../lib/gpx'
import { I18N, type Lang } from '../lib/i18n'
import type { Entry, EntryInput } from '../lib/types'

export interface LogbookPrefill {
  harborFrom?: string
  harborTo?: string
  notes?: string
}

interface LogbuchScreenProps {
  entries: Entry[]
  loading: boolean
  error: string | null
  configured: boolean
  lang: Lang
  prefill: LogbookPrefill | null
  onClearPrefill: () => void
  onReload: () => void
  onCreate: (input: EntryInput) => Promise<Entry>
  onUpdate: (id: string, changes: Partial<EntryInput>) => Promise<Entry>
  onDelete: (id: string) => Promise<void>
  onGoHome?: () => void
  openFormNonce?: number
}

type ViewMode = 'list' | 'detail' | 'form'

export function LogbuchScreen({
  entries,
  loading,
  error,
  configured,
  lang,
  prefill,
  onClearPrefill,
  onReload,
  onCreate,
  onUpdate,
  onDelete,
  onGoHome,
  openFormNonce,
}: LogbuchScreenProps) {
  const t = I18N[lang]
  const [view, setView] = useState<ViewMode>('list')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const [yearFilter, setYearFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const [formErr, setFormErr] = useState<string | null>(null)

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [harborFrom, setHarborFrom] = useState('Ascona, Porto Patriziale')
  const [harborTo, setHarborTo] = useState('')
  const [engineHours, setEngineHours] = useState('')
  const [fuelLiters, setFuelLiters] = useState('')
  const [fuelCostChf, setFuelCostChf] = useState('')
  const [paidBy, setPaidBy] = useState('')
  const [notes, setNotes] = useState('')

  const maxH = useMemo(() => maxEngineHours(entries), [entries])
  const hoursMap = useMemo(() => hoursPerEntry(entries), [entries])
  const consMap = useMemo(() => consumptionPerEntry(entries), [entries])

  const years = useMemo(() => {
    const s = new Set<string>()
    for (const e of entries) if (e.date.length >= 4) s.add(e.date.slice(0, 4))
    return [...s].sort().reverse()
  }, [entries])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...entries]
      .sort(byDateDesc)
      .filter((e) => (yearFilter === 'all' ? true : e.date.startsWith(yearFilter)))
      .filter((e) =>
        !q
          ? true
          : [e.harborFrom, e.harborTo, e.paidBy, e.notes, e.date].some((f) => f.toLowerCase().includes(q))
      )
  }, [entries, yearFilter, query])

  const openNew = (pf?: LogbookPrefill | null) => {
    setEditing(null)
    setFormErr(null)
    setDate(new Date().toISOString().slice(0, 10))
    setHarborFrom(pf?.harborFrom || 'Ascona, Porto Patriziale')
    setHarborTo(pf?.harborTo || '')
    setEngineHours(maxH != null ? String(maxH) : '')
    setFuelLiters('')
    setFuelCostChf('')
    setPaidBy('')
    setNotes(pf?.notes || '')
    setView('form')
  }

  useEffect(() => {
    if (prefill) {
      openNew(prefill)
      onClearPrefill()
    }
  }, [prefill])

  useEffect(() => {
    if (openFormNonce && openFormNonce > 0) {
      openNew(null)
    }
  }, [openFormNonce])

  const openEdit = (entry: Entry) => {
    setEditing(entry)
    setFormErr(null)
    setDate(entry.date)
    setHarborFrom(entry.harborFrom)
    setHarborTo(entry.harborTo)
    setEngineHours(entry.engineHours != null ? String(entry.engineHours) : '')
    setFuelLiters(entry.fuelLiters != null ? String(entry.fuelLiters) : '')
    setFuelCostChf(entry.fuelCostChf != null ? String(entry.fuelCostChf) : '')
    setPaidBy(entry.paidBy)
    setNotes(entry.notes)
    setView('form')
  }

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    const eh = Number(engineHours)
    if (!date || !harborFrom.trim() || !Number.isFinite(eh)) {
      setFormErr('Bitte Datum, Starthafen und gültige Betriebsstunden eingeben.')
      return
    }
    const payload: EntryInput = {
      date,
      harborFrom: harborFrom.trim(),
      harborTo: harborTo.trim(),
      engineHours: eh,
      fuelLiters: fuelLiters.trim() === '' ? '' : Number(fuelLiters),
      fuelCostChf: fuelCostChf.trim() === '' ? '' : Number(fuelCostChf),
      paidBy: paidBy.trim(),
      notes: notes.trim(),
    }
    setSaving(true)
    setFormErr(null)
    try {
      if (editing) {
        await onUpdate(editing.id, payload)
        setSelectedId(editing.id)
        setView('detail')
      } else {
        const created = await onCreate(payload)
        setSelectedId(created.id)
        setView('detail')
      }
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Speichern fehlgeschlagen')
    } finally {
      setSaving(false)
    }
  }

  const selected = entries.find((e) => e.id === selectedId) ?? null

  if (view === 'form') {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4 pb-24 lg:pb-8">
        <button
          type="button"
          onClick={() => setView(editing ? 'detail' : 'list')}
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" /> Zurück
        </button>
        <h2 className="font-display text-2xl font-bold">{editing ? t.editEntry : t.newEntry}</h2>
        {formErr && <div className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm text-bad">{formErr}</div>}

        <form onSubmit={submitForm} className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-muted">
              Datum *
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Betriebsstunden (Zählerstand) *
              <input
                type="number"
                step="0.1"
                required
                value={engineHours}
                onChange={(e) => setEngineHours(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 font-mono-num text-sm text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-muted">
              Von (Hafen) *
              <input
                type="text"
                required
                value={harborFrom}
                onChange={(e) => setHarborFrom(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Nach (Ziel / Route)
              <input
                type="text"
                value={harborTo}
                onChange={(e) => setHarborTo(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-muted">
              Tanken (Liter)
              <input
                type="number"
                step="0.1"
                value={fuelLiters}
                onChange={(e) => setFuelLiters(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 font-mono-num text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Kosten (CHF)
              <input
                type="number"
                step="0.05"
                value={fuelCostChf}
                onChange={(e) => setFuelCostChf(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 font-mono-num text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Bezahlt durch
              <input
                type="text"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink"
              />
            </label>
          </div>

          <label className="block text-xs font-semibold text-muted">
            Notizen / Benutzung
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setView('list')}
              className="min-h-11 rounded-xl border border-line px-4 text-sm"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || !configured}
              className="min-h-11 rounded-xl bg-accent px-5 text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Speichere …' : t.save}
            </button>
          </div>
        </form>
      </div>
    )
  }

  if (view === 'detail' && selected) {
    const hEntry = hoursMap[selected.id] ?? null
    const hStart = hoursSinceStart(selected, entries)
    const lh = consMap[selected.id] ?? null
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4 pb-24 lg:pb-8">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setView('list')}
            className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
          >
            <ArrowLeft className="size-4" /> Alle Einträge
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => openEdit(selected)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm"
            >
              <Edit3 className="size-4" /> {t.editEntry}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm('Diesen Eintrag wirklich löschen?')) return
                await onDelete(selected.id)
                setView('list')
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-500/40 px-3 text-sm text-bad"
            >
              <Trash2 className="size-4" /> {t.deleteEntry}
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5 space-y-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">{formatDateLong(selected.date)}</div>
            <h2 className="mt-1 font-display text-2xl font-bold">
              {selected.harborFrom}
              {selected.harborTo ? ` → ${selected.harborTo}` : ''}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono-num">
            <div className="rounded-xl bg-surface-2 p-3">
              <div className="text-[11px] text-muted">Zählerstand</div>
              <div className="text-lg font-bold">{fmt(selected.engineHours, 1)} h</div>
            </div>
            <div className="rounded-xl bg-surface-2 p-3">
              <div className="text-[11px] text-muted">Fahrt-Stunden</div>
              <div className="text-lg font-bold">{fmt(hEntry, 1)} h</div>
            </div>
            <div className="rounded-xl bg-surface-2 p-3">
              <div className="text-[11px] text-muted">h seit Start</div>
              <div className="text-lg font-bold">{fmt(hStart, 1)} h</div>
            </div>
            <div className="rounded-xl bg-surface-2 p-3">
              <div className="text-[11px] text-muted">Verbrauch</div>
              <div className="text-lg font-bold">{lh != null ? `≈ ${fmt(lh, 1)} l/h` : '–'}</div>
            </div>
          </div>

          {(selected.fuelLiters != null || selected.fuelCostChf != null) && (
            <div className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
              <strong>Tankstopp:</strong> {fmt(selected.fuelLiters, 1)} l · CHF {fmt(selected.fuelCostChf, 2)}{' '}
              {selected.paidBy ? `(${selected.paidBy})` : ''}
            </div>
          )}

          {(selected.weatherTempC != null || selected.weatherDesc) && (
            <div className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
              <strong>Wetter (auto):</strong> {selected.weatherTempC != null ? `${selected.weatherTempC}°C` : '–'} ·{' '}
              {formatWind(selected.weatherWindKn, selected.weatherWindDir)} · {selected.weatherDesc || '–'}
            </div>
          )}

          {selected.notes && (
            <div className="rounded-xl bg-surface-2 p-3 text-sm whitespace-pre-wrap">{selected.notes}</div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-3.5 px-4 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-28 lg:max-w-3xl" data-testid="logbuch-view">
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
            {t.navLogbuch}
          </h1>
          <p className="truncate text-[11px] font-medium leading-tight text-muted">
            Regal 2750 · {filtered.length} {lang === 'de' ? 'Einträge' : 'entries'}
          </p>
        </div>
        <button
          type="button"
          onClick={onReload}
          disabled={loading}
          aria-label={t.refresh}
          className="grid size-10 place-items-center rounded-full bg-surface text-ink shadow-xs transition-transform active:scale-95"
        >
          <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {/* Kompakte Aktionsleiste */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => openNew(null)}
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-accent px-4 text-xs font-bold text-[var(--accent-fg)] shadow-xs transition-transform active:scale-[0.98]"
        >
          <Plus className="size-4" /> {t.newEntry}
        </button>
        <button
          type="button"
          onClick={() => triggerDownload('marine-logbuch.csv', exportEntriesCsv(filtered), 'text/csv;charset=utf-8')}
          disabled={!filtered.length}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs disabled:opacity-40"
        >
          <Download className="size-3.5 text-muted" /> CSV
        </button>
        <button
          type="button"
          onClick={() => triggerDownload('marine-logbuch.json', exportEntriesJson(filtered), 'application/json')}
          disabled={!filtered.length}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs disabled:opacity-40"
        >
          <Download className="size-3.5 text-muted" /> JSON
        </button>
      </div>

      {!configured && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          Logbuch-Backend (Google Apps Script) ist noch nicht konfiguriert. Hinterlege <code>VITE_API_URL</code> und <code>VITE_API_TOKEN</code> in den GitHub Secrets oder unter Einstellungen.
        </div>
      )}
      {error && <div className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm text-bad">{error}</div>}

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-3 left-3.5 size-4 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Hafen, Person, Notiz suchen …"
            className="min-h-10 w-full rounded-2xl bg-surface pl-10 pr-3 text-sm text-ink shadow-xs"
          />
        </div>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="min-h-10 shrink-0 rounded-2xl bg-surface px-3 font-mono-num text-xs font-semibold text-ink shadow-xs"
        >
          <option value="all">Alle Jahre</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      <section className="overflow-hidden rounded-3xl bg-surface shadow-xs divide-y divide-line/50">
        {filtered.map((entry) => {
          const h = hoursMap[entry.id] ?? null
          const lh = consMap[entry.id] ?? null
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                setSelectedId(entry.id)
                setView('detail')
              }}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors active:bg-surface-2/70"
            >
              <div className="min-w-0 flex-1">
                <div className="font-mono-num text-xs text-muted">{formatDateShort(entry.date)}</div>
                <div className="truncate font-semibold">
                  {entry.harborFrom}
                  {entry.harborTo ? ` → ${entry.harborTo}` : ''}
                </div>
                {entry.notes && <div className="truncate text-xs text-muted">{entry.notes}</div>}
              </div>
              <div className="shrink-0 text-right font-mono-num text-xs">
                <div className="text-sm font-bold">{fmt(entry.engineHours, 1)} h</div>
                <div className="text-muted">
                  +{fmt(h, 1)} h {lh != null ? `· ≈ ${fmt(lh, 1)} l/h` : ''}
                </div>
                {entry.fuelLiters != null && <div className="text-teal">⛽ {fmt(entry.fuelLiters, 0)} l</div>}
              </div>
            </button>
          )
        })}
        {!loading && filtered.length === 0 && (
          <div className="p-6 text-center text-sm text-muted">
            Noch keine Einträge für diese Auswahl.
          </div>
        )}
      </section>
      {/* Thumb-zone + Fahrt FAB */}
      <button
        type="button"
        onClick={() => openNew(null)}
        className="fixed right-4 bottom-20 z-30 inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-5 text-sm font-bold shadow-xl transition-transform active:scale-95"
      >
        <Plus className="size-5" />
        Fahrt
      </button>
    </div>
  )
}
