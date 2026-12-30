import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Compass, Gauge, MapPin, Search, Waves, X } from 'lucide-react'
import {
  bestMonthsForSite,
  WORLD_DIVE_SITES,
  distanceMeters,
  filterDiveSites,
  getCachedGlobalDiveSites,
  loadCombinedDiveSites,
  sourceLabel,
  type DiveDifficulty,
  type DiveSite,
  type DiveSiteType,
} from '../lib/diveSites'
import type { LatLon } from '../lib/geo'
import { getWorldDivesStatus, loadAllWorldDives, retryFailedWorldDives, subscribeWorldDives, type WorldDivesStatus } from '../lib/worldDives'
import { siteDepthText, siteDifficultyText, siteTypeText } from '../lib/diveLabels'
import type { Lang } from '../lib/i18n'

interface Props {
  lang: Lang
  referencePos: LatLon
  onSelectSite: (site: DiveSite) => void
  onJumpToSite: (site: DiveSite) => void
  onGoHome: () => void
}

const TYPE_FILTERS: { id: DiveSiteType | 'all'; de: string; en: string }[] = [
  { id: 'all', de: 'Alle', en: 'All' },
  { id: 'thila', de: 'Thila', en: 'Thila' },
  { id: 'channel', de: 'Kandu', en: 'Kandu' },
  { id: 'wreck', de: 'Wrack', en: 'Wreck' },
  { id: 'wall', de: 'Steilwand', en: 'Wall' },
  { id: 'reef', de: 'Riff', en: 'Reef' },
  { id: 'manta', de: 'Manta', en: 'Manta' },
  { id: 'cave', de: 'Höhle', en: 'Cave' },
]

const DIFF_FILTERS: { id: DiveDifficulty | 'all'; de: string; en: string }[] = [
  { id: 'all', de: 'Alle Level', en: 'All levels' },
  { id: 'beginner', de: 'Anfänger', en: 'Beginner' },
  { id: 'intermediate', de: 'Mittel', en: 'Intermediate' },
  { id: 'advanced', de: 'Fortgeschritten', en: 'Advanced' },
]

const MONTH_LETTERS_DE = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_LETTERS_EN = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

function fmtDist(meters: number, lang: Lang): string {
  const nm = meters / 1852
  if (nm < 10) return `${nm.toFixed(1).replace('.', lang === 'de' ? ',' : '.')} nm`
  if (nm < 250) return `${Math.round(nm)} nm`
  const km = meters / 1000
  return `${Math.round(km).toLocaleString(lang === 'de' ? 'de-CH' : 'en-GB')} km`
}

export function DiveSpotsScreen({ lang, referencePos, onSelectSite, onJumpToSite, onGoHome }: Props) {
  const de = lang === 'de'
  const [sites, setSites] = useState<DiveSite[]>(() => getCachedGlobalDiveSites())
  const [loading, setLoading] = useState(() => getCachedGlobalDiveSites().length <= WORLD_DIVE_SITES.length)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<DiveSiteType | 'all'>('all')
  const [diffFilter, setDiffFilter] = useState<DiveDifficulty | 'all'>('all')
  const [limit, setLimit] = useState(50)

  const [status, setStatus] = useState<WorldDivesStatus>(() => getWorldDivesStatus())
  const startPos = useRef(referencePos)

  useEffect(() => {
    let active = true
    const sync = () => {
      if (!active) return
      const all = getCachedGlobalDiveSites()
      setSites((prev) => (all.length >= prev.length ? all : prev))
      setStatus(getWorldDivesStatus())
    }
    const unsubscribe = subscribeWorldDives(sync)
    loadCombinedDiveSites()
      .then((all) => {
        if (!active) return
        setSites(all)
        setLoading(false)
        void loadAllWorldDives(startPos.current)
        sync()
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const filteredWithDist = useMemo(() => {
    const filtered = filterDiveSites(sites, {
      type: typeFilter,
      difficulty: diffFilter,
      query,
    })
    return filtered
      .map((site) => ({
        site,
        distM: distanceMeters(referencePos.lat, referencePos.lon, site.lat, site.lon),
      }))
      .sort((a, b) => a.distM - b.distM)
  }, [sites, typeFilter, diffFilter, query, referencePos.lat, referencePos.lon])

  const shown = filteredWithDist.slice(0, limit)
  const monthLetters = de ? MONTH_LETTERS_DE : MONTH_LETTERS_EN

  return (
    <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col bg-app px-4 pt-[max(0.85rem,env(safe-area-inset-top,0px))] pb-8 text-ink" data-testid="dive-spots-screen">
      {/* Header */}
      <header className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-teal">
            {de ? 'Tauchen · Globale Datenbank' : 'Diving · Global Database'}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            {de ? 'Tauchplätze' : 'Dive Sites'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs active:scale-95"
        >
          <Compass className="size-3.5 text-teal" />
          <span>{de ? 'Start' : 'Home'}</span>
        </button>
      </header>

      {/* Suchfeld */}
      <div className="relative mb-2.5">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(50)
          }}
          placeholder={de ? 'Spot, Atoll, Land oder Tierwelt suchen…' : 'Search site, atoll, country or wildlife…'}
          data-testid="dive-spots-search"
          className="h-11 w-full rounded-2xl border border-line bg-surface pr-9 pl-10 text-sm text-ink placeholder:text-muted focus:border-[var(--accent)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={de ? 'Suche leeren' : 'Clear search'}
            className="absolute top-1/2 right-2.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* Typ-Filter Chips */}
      <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label={de ? 'Tauchplatz-Typ' : 'Site type'}>
        {TYPE_FILTERS.map((f) => {
          const active = typeFilter === f.id
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setTypeFilter(f.id)
                setLimit(50)
              }}
              data-testid={`spots-filter-type-${f.id}`}
              className={
                'min-h-8 shrink-0 rounded-full border px-3 text-xs font-bold transition-colors ' +
                (active
                  ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]'
                  : 'border-line bg-surface text-ink')
              }
            >
              {de ? f.de : f.en}
            </button>
          )
        })}
      </div>

      {/* Schwierigkeitsgrad-Filter */}
      <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label={de ? 'Schwierigkeit' : 'Difficulty'}>
        {DIFF_FILTERS.map((f) => {
          const active = diffFilter === f.id
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setDiffFilter(f.id)
                setLimit(50)
              }}
              data-testid={`spots-filter-diff-${f.id}`}
              className={
                'min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors ' +
                (active
                  ? 'border-teal bg-teal/15 text-teal'
                  : 'border-line bg-surface-2 text-muted')
              }
            >
              {de ? f.de : f.en}
            </button>
          )
        })}
      </div>

      {/* Treffer-Zeile */}
      <div className="mb-2.5 flex items-center justify-between text-xs text-muted">
        <span>
          <strong className="font-mono-num text-ink">
            {filteredWithDist.length.toLocaleString(de ? 'de-CH' : 'en-GB')}
          </strong>{' '}
          {de ? 'Tauchplätze nach Distanz sortiert' : 'dive sites sorted by distance'}
        </span>
        {(loading || status.pendingRegions > 0) && (
          <span className="text-[11px] text-teal" data-testid="world-dives-loading">
            {loading
              ? (de ? 'Lade Welt-DB…' : 'Loading global DB…')
              : (de ? 'Lade Regionen ' : 'Loading regions ') + status.loadedRegions + '/' + status.totalRegions}
          </span>
        )}
      </div>
      {!loading && status.failedRegions > 0 && status.pendingRegions === 0 && (
        <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-3 py-2 text-xs text-muted" data-testid="world-dives-incomplete">
          <span>
            {typeof navigator !== 'undefined' && !navigator.onLine
              ? (de ? 'Offline: Einige Regionen wurden noch nicht gespeichert.' : 'Offline: Some regions have not been saved yet.')
              : (de ? 'Einige Regionen konnten nicht geladen werden.' : 'Some regions could not be loaded.')}
          </span>
          <button type="button" onClick={() => { void retryFailedWorldDives(); setStatus(getWorldDivesStatus()) }} className="ml-2 shrink-0 font-bold text-teal">
            {de ? 'Erneut laden' : 'Retry'}
          </button>
        </div>
      )}

      {/* Karten-Liste im InDive-Stil */}
      <div className="space-y-2.5">
        {shown.map(({ site, distM }) => {
          const months = bestMonthsForSite(site)
          const hl = (de ? site.highlightsDe : site.highlightsEn).slice(0, 3)
          return (
            <div
              key={site.id}
              data-testid="dive-spot-card"
              className="rounded-3xl border border-line bg-surface p-3.5 shadow-xs transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSite(site)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <h2 className="truncate font-display text-[16px] font-bold text-ink">{site.name}</h2>
                    {site.source === 'curated' && (
                      <span className="shrink-0 rounded-full bg-teal/15 px-1.5 py-0.5 text-[10px] font-bold text-teal">
                        Top
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {site.region}
                    {site.country && site.country !== site.region ? ` · ${site.country}` : ''} ·{' '}
                    <span className="font-mono-num font-semibold text-ink">{fmtDist(distM, lang)}</span>
                  </p>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onJumpToSite(site)}
                    aria-label={de ? 'Auf Karte zeigen' : 'Show on map'}
                    title={de ? 'Auf Karte zeigen' : 'Show on map'}
                    className="grid size-9 place-items-center rounded-xl border border-line bg-surface-2 text-teal active:scale-95"
                  >
                    <MapPin className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSite(site)}
                    aria-label={de ? 'Details öffnen' : 'Open details'}
                    className="grid size-9 place-items-center rounded-xl bg-accent/10 text-ink active:scale-95"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>

              {/* Strukturierte Badges (Tiefe, Typ, Level, Strömung) */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 font-mono-num text-[11px] font-bold text-ink">
                  <Gauge className="size-3 text-teal" />
                  {siteDepthText(site, lang)}
                </span>
                <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                  {siteTypeText(site, lang)}
                </span>
                <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                  {siteDifficultyText(site, lang)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                  <Waves className="size-3 text-teal" />
                  {site.currentKnown === false ? (de ? 'Strömung unbekannt' : 'Current unknown') : site.currentExposure === 'high' ? (de ? 'Stark' : 'Strong') : site.currentExposure === 'low' ? (de ? 'Schwach' : 'Mild') : de ? 'Mittel' : 'Moderate'}
                </span>
              </div>

              {/* Highlights + kompakte Saison-Leiste */}
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {Array.from(new Set(hl)).map((chip) => (
                    <span key={chip} className="rounded-lg bg-teal/10 px-2 py-0.5 text-[10.5px] font-medium text-teal">
                      {chip}
                    </span>
                  ))}
                  {hl.length === 0 && (
                    <span className="text-[10.5px] text-muted">{sourceLabel(site.source, lang)}</span>
                  )}
                </div>
                {months.length > 0 && (
                  <div className="flex shrink-0 items-center gap-[2px]" title={de ? 'Beste Saison (Jan–Dez)' : 'Best season (Jan–Dec)'}>
                    {monthLetters.map((ltr, idx) => {
                      const peak = months.includes(idx + 1)
                      return (
                        <span
                          key={idx}
                          className={
                            'grid size-3.5 place-items-center rounded-[3px] text-[8px] font-bold ' +
                            (peak ? 'bg-teal text-white' : 'bg-surface-2 text-muted/60')
                          }
                        >
                          {ltr}
                        </span>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )
        })}

        {shown.length === 0 && (
          <div className="rounded-3xl border border-line bg-surface p-6 text-center text-sm text-muted">
            {de ? 'Keine Tauchplätze für diesen Filter gefunden.' : 'No dive sites match this filter.'}
          </div>
        )}

        {filteredWithDist.length > limit && (
          <button
            type="button"
            onClick={() => setLimit((l) => l + 50)}
            className="min-h-11 w-full rounded-2xl border border-line bg-surface text-xs font-bold text-ink active:scale-[0.99]"
          >
            {de
              ? `Weitere 50 anzeigen (${shown.length} von ${filteredWithDist.length.toLocaleString('de-CH')})`
              : `Show 50 more (${shown.length} of ${filteredWithDist.length.toLocaleString('en-GB')})`}
          </button>
        )}
      </div>
      <p className="mt-4 text-center text-[11px] text-muted" data-testid="world-indive-attribution">
        <a href="https://indive.io" target="_blank" rel="noopener noreferrer" className="font-semibold text-teal hover:underline">Daten: InDive</a>
        {', '}
        <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer" className="underline">CC BY-NC-SA</a>
        {' · © OpenStreetMap (ODbL) · Wikidata (CC0)'}
      </p>
    </div>
  )
}
