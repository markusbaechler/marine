// Arbeitspaket B · Malediven-Tauchpilot (Zwei Navigationsebenen: Liste/Karte + Detail)
// Konsistente Suche & Filter, separater Prüfbericht ohne Navigationsknopf, Quellen & Stand, Pilot-Schalter.
import { useEffect, useMemo, useState } from 'react'
import { Map as MapIcon, List, Search, Star, AlertTriangle, Info, Home, SlidersHorizontal, WifiOff } from 'lucide-react'
import {
  qualityLabel,
  profileChips,
  groupSitesByAtoll,
  siteKnownIds,
  findMvSiteById,
  formatPosition,
  filterMvSites,
  getSiteGap,
  formatMvDepthSummary,
  haversineKm,
  loadMvPilotBundle,
  primaryPosition,
  type MvBundleResult,
} from '../lib/mv/catalog'
import { getOpenMeteoBudgetUsage } from '../lib/mv/conditions'
import { startFavoriteMigration, loadMvFavorites, loadMvPendingFavoriteIds, saveMvFavorites, toggleMvFavorite } from '../lib/mv/diveLogDb'
import { MvMap } from '../components/mv/MvMap'
import { MvSiteDetail } from '../components/mv/MvSiteDetail'
import type { MvDifficulty, MvSite, MvSiteType } from '../lib/mv/types'
import type { Lang } from '../lib/i18n'

interface MvDivePilotScreenProps {
  lang: Lang
  userPos: { lat: number; lon: number } | null
  onGoHome: () => void
  onDisablePilot: () => void
}

type PilotView = 'list' | 'map' | 'audit' | 'sources'

export function MvDivePilotScreen({ lang, userPos, onGoHome, onDisablePilot }: MvDivePilotScreenProps) {
  const de = lang === 'de'
  const [bundle, setBundle] = useState<MvBundleResult | null>(null)
  const [loading, setLoading] = useState(true)

  // Ebene 1 State (bleibt beim Zurückkehren aus Ebene 2 erhalten!)
  const [view, setView] = useState<PilotView>('list')
  const [query, setQuery] = useState('')
  const [atoll, setAtoll] = useState<string>('all')
  const [siteType, setSiteType] = useState<MvSiteType | 'all'>('all')
  const [difficulty, setDifficulty] = useState<MvDifficulty | 'all'>('all')
  const [speciesQuery, setSpeciesQuery] = useState<string>('')
  const [maxDistKm, setMaxDistKm] = useState<number | null>(null)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [favorites, setFavorites] = useState<Set<string>>(() => loadMvFavorites())

  // Ebene 2: Ausgewählter Platz
  const [selectedSite, setSelectedSite] = useState<MvSite | null>(null)

  useEffect(() => {
    let active = true
    loadMvPilotBundle().then((res) => {
      if (!active) return
      if (res.legacyMap && res.sites) {
        startFavoriteMigration(res.legacyMap)
        setFavorites(new Set([...loadMvFavorites(), ...loadMvPendingFavoriteIds()]))
      }
      setBundle(res)
      setLoading(false)
      // Direktlink ?mvSite=<siteId> unterstützen (inkl. Hanifaru Bay Zugangssperre)
      try {
        const params = new URLSearchParams(window.location.search)
        const directId = params.get('mvSite')
        if (directId && res.sites) {
          const hit = findMvSiteById(res.sites.sites, directId)
          if (hit) setSelectedSite(hit)
        }
      } catch {}
    })
    return () => {
      active = false
    }
  }, [])

  const allSites = bundle?.sites?.sites ?? []
  const atolls = useMemo(() => {
    const s = new Set(allSites.map((x) => x.atoll))
    return [...s].sort()
  }, [allSites])

  // Index Art -> Atolle aus GBIF-Aggregat für Tierart-Filter
  const speciesAtollsByTaxon = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const sp of bundle?.species?.species ?? []) {
      const atollSet = new Set(Object.keys(sp.regionalByAtoll))
      for (const key of [sp.commonDe, sp.commonEn, sp.scientificName, sp.group]) {
        const k = key
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, ' ')
          .trim()
        if (!map.has(k)) map.set(k, new Set())
        atollSet.forEach((a) => map.get(k)!.add(a))
      }
    }
    return map
  }, [bundle?.species])

  const filteredSites = useMemo(() => {
    const list = filterMvSites(allSites, {
      query,
      atoll,
      siteType,
      difficulty,
      speciesQuery,
      maxDistKm,
      refPos: userPos,
      favoritesOnly,
      favoriteIds: favorites,
      speciesAtollsByTaxon,
    })
    if (userPos) {
      return [...list].sort((a, b) => {
        const pa = primaryPosition(a)
        const pb = primaryPosition(b)
        const da = pa ? haversineKm(userPos.lat, userPos.lon, pa.lat, pa.lon) : 99999
        const db = pb ? haversineKm(userPos.lat, userPos.lon, pb.lat, pb.lon) : 99999
        return da - db
      })
    }
    return list
  }, [
    allSites,
    query,
    atoll,
    siteType,
    difficulty,
    speciesQuery,
    maxDistKm,
    userPos,
    favoritesOnly,
    favorites,
    speciesAtollsByTaxon,
  ])

  const groupedSites = useMemo(() => groupSitesByAtoll(filteredSites), [filteredSites])

  // Prüfen ob Suchbegriff eine bekannte Abdeckungslücke (z. B. Haa Alifu / Haa Dhaalu) betrifft
  const matchedGap = getSiteGap(bundle?.sites?.coverageGaps ?? [], query)

  const handleToggleFavorite = (siteId: string) => {
    const site = allSites.find((x) => x.siteId === siteId)
    const ids = site ? siteKnownIds(site) : [siteId]
    const pending = loadMvPendingFavoriteIds()
    const stored = loadMvFavorites()
    if (ids.some((id) => stored.has(id) || pending.has(id))) {
      // Nur die eigene Site-ID entfernen; zurückgestellte Alt-Favoriten bleiben unverändert gespeichert.
      stored.delete(siteId)
      saveMvFavorites(stored)
      setFavorites(new Set([...stored, ...pending]))
      return
    }
    setFavorites(new Set([...toggleMvFavorite(siteId), ...pending]))
  }

  // EBENE 2: Detailansicht
  if (selectedSite) {
    return (
      <div className="h-full overflow-y-auto bg-page">
        <MvSiteDetail
          site={selectedSite}
          allSites={allSites}
          speciesPayload={bundle?.species ?? null}
          isFavorite={siteKnownIds(selectedSite).some((id) => favorites.has(id))}
          onToggleFavorite={handleToggleFavorite}
          onBack={() => setSelectedSite(null)}
          lang={lang}
        />
      </div>
    )
  }

  const budget = getOpenMeteoBudgetUsage()

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-page">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-3 pb-6 pt-3">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoHome}
              aria-label={de ? 'Startbildschirm' : 'Home'}
              className="grid size-9 place-items-center rounded-xl border border-line bg-surface text-ink"
            >
              <Home className="size-4" />
            </button>
            <div>
              <h1 className="text-base font-bold leading-tight text-ink">
                {de ? 'Malediven · Pilot' : 'Maldives · Pilot'}
              </h1>
              <p className="text-[11px] text-muted">
                {loading
                  ? de
                    ? 'Lade Katalog…'
                    : 'Loading catalogue…'
                  : de
                    ? `${filteredSites.length} von ${allSites.length} Tauchplätzen`
                    : `${filteredSites.length} of ${allSites.length} dive sites`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setView(view === 'sources' ? 'list' : 'sources')}
            className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink"
          >
            <Info className="size-3.5" />
            {de ? 'Quellen & Stand' : 'Sources'}
          </button>
        </div>

        <button
          type="button"
          data-testid="open-world"
          onClick={onDisablePilot}
          className="text-left text-xs font-semibold text-accent underline"
        >
          {de ? 'Weltweite Tauchplätze' : 'Worldwide dive sites'} →
        </button>
        {/* Offline / Fehler-Banner */}
        {bundle?.offlineFallback && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-600 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <WifiOff className="size-4 shrink-0" />
            <span>
              {de
                ? `Gespeicherter Stand (${bundle.manifest?.reviewDate || 'unbekannt'}). Live-Wetter erfordert Netz.`
                : `Saved copy (as of ${bundle.manifest?.reviewDate || 'unknown'}). Live weather requires network.`}
            </span>
          </div>
        )}
        {bundle?.error && !bundle.sites && (
          <div className="rounded-xl border border-red-600 bg-red-50 p-3 text-xs text-red-950">
            <strong>{de ? 'Datenbestand nicht geladen:' : 'Catalog failed to load:'}</strong> {bundle.error}
          </div>
        )}

        {/* Ansichts-Umschalter: Liste / Karte / Prüfbericht */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setView('list')}
            className={[
              'inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold',
              view === 'list' ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-ink',
            ].join(' ')}
          >
            <List className="size-4" />
            {de ? 'Liste' : 'List'} ({filteredSites.length})
          </button>
          <button
            type="button"
            onClick={() => setView('map')}
            className={[
              'inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold',
              view === 'map' ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-ink',
            ].join(' ')}
          >
            <MapIcon className="size-4" />
            {de ? 'Karte' : 'Map'}
          </button>
          <button
            type="button"
            onClick={() => setView('audit')}
            className={[
              'inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold',
              view === 'audit' ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-ink',
            ].join(' ')}
          >
            <AlertTriangle className="size-4" />
            {de ? 'Prüfbericht' : 'Audit'} ({bundle?.openCases?.count ?? 0})
          </button>
        </div>

        {/* Gemeinsame Suche & Filter (für Liste & Karte synchron) */}
        {(view === 'list' || view === 'map') && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={de ? 'Platz, Alias oder Atoll' : 'Site, alias or atoll'}
                  aria-label={de ? 'Tauchplätze durchsuchen' : 'Search dive sites'}
                  className="w-full rounded-xl border border-line bg-surface py-2 pl-8 pr-3 text-xs text-ink"
                />
              </div>
              <button
                type="button"
                onClick={() => setFavoritesOnly((v) => !v)}
                aria-pressed={favoritesOnly}
                title={de ? 'Nur Favoriten' : 'Favorites only'}
                className={[
                  'grid size-9 shrink-0 place-items-center rounded-xl border',
                  favoritesOnly ? 'border-amber-500 bg-amber-50 text-amber-700' : 'border-line bg-surface text-ink',
                ].join(' ')}
              >
                <Star className={favoritesOnly ? 'size-4 fill-amber-500' : 'size-4'} />
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                aria-label={de ? 'Filter öffnen' : 'Toggle filters'}
                className={[
                  'grid size-9 shrink-0 place-items-center rounded-xl border',
                  filtersOpen ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-ink',
                ].join(' ')}
              >
                <SlidersHorizontal className="size-4" />
              </button>
            </div>

            {filtersOpen && (
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface p-3 text-xs">
                <select
                  value={atoll}
                  onChange={(e) => setAtoll(e.target.value)}
                  aria-label="Atoll"
                  className="rounded-lg border border-line bg-page px-2 py-1.5 text-ink"
                >
                  <option value="all">{de ? 'Alle Atolle' : 'All atolls'}</option>
                  {atolls.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <select
                  value={siteType}
                  onChange={(e) => setSiteType(e.target.value as MvSiteType | 'all')}
                  aria-label={de ? 'Typ' : 'Type'}
                  className="rounded-lg border border-line bg-page px-2 py-1.5 text-ink"
                >
                  <option value="all">{de ? 'Alle Platztypen' : 'All site types'}</option>
                  <option value="thila">Thila</option>
                  <option value="channel">{de ? 'Kandu / Kanal' : 'Kandu / channel'}</option>
                  <option value="reef">{de ? 'Riff' : 'Reef'}</option>
                  <option value="wall">{de ? 'Steilwand' : 'Wall'}</option>
                  <option value="manta">Manta-Point</option>
                  <option value="wreck">{de ? 'Wrack' : 'Wreck'}</option>
                </select>
                <select
                  value={speciesQuery}
                  onChange={(e) => setSpeciesQuery(e.target.value)}
                  aria-label={de ? 'Tierart' : 'Species'}
                  className="rounded-lg border border-line bg-page px-2 py-1.5 text-ink"
                >
                  <option value="">{de ? 'Alle Tierarten' : 'All species'}</option>
                  <option value="riffmanta">{de ? 'Riffmanta (Mobula alfredi)' : 'Reef manta (Mobula alfredi)'}</option>
                  <option value="walhai">{de ? 'Walhai (Rhincodon typus)' : 'Whale shark (Rhincodon typus)'}</option>
                  <option value="grauer riffhai">{de ? 'Grauer Riffhai' : 'Grey reef shark'}</option>
                  <option value="echte karettschildkrote">{de ? 'Karettschildkröte' : 'Hawksbill turtle'}</option>
                  <option value="gefleckter adlerrochen">{de ? 'Adlerrochen' : 'Eagle ray'}</option>
                </select>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as MvDifficulty | 'all')}
                  aria-label={de ? 'Schwierigkeit' : 'Difficulty'}
                  className="rounded-lg border border-line bg-page px-2 py-1.5 text-ink"
                >
                  <option value="all">{de ? 'Alle Schwierigkeitsgrade' : 'All difficulty'}</option>
                  <option value="unknown">{de ? 'Nicht belegt (unbekannt)' : 'Unverified (unknown)'}</option>
                  <option value="beginner">{de ? 'Anfänger' : 'Beginner'}</option>
                  <option value="intermediate">{de ? 'Mittel' : 'Intermediate'}</option>
                  <option value="advanced">{de ? 'Fortgeschritten' : 'Advanced'}</option>
                </select>
                <select
                  value={maxDistKm ?? ''}
                  onChange={(e) => setMaxDistKm(e.target.value ? Number(e.target.value) : null)}
                  aria-label={de ? 'Entfernung' : 'Distance'}
                  disabled={!userPos}
                  className="rounded-lg border border-line bg-page px-2 py-1.5 text-ink disabled:opacity-50"
                >
                  <option value="">
                    {userPos
                      ? de
                        ? 'Alle Distanzen'
                        : 'Any distance'
                      : de
                        ? 'Distanz (GPS aus)'
                        : 'Distance (no GPS)'}
                  </option>
                  <option value="10">≤ 10 km</option>
                  <option value="25">≤ 25 km</option>
                  <option value="50">≤ 50 km</option>
                </select>
              </div>
            )}
          </div>
        )}

        {/* ANSICHT: LISTE */}
        {view === 'list' && (
          <div className="flex flex-col gap-2">
            {matchedGap && (
              <div className="rounded-2xl border border-amber-600 bg-amber-50 p-3 text-xs text-amber-950">
                <strong>{de ? 'Ausgewiesene Datenlücke:' : 'Documented coverage gap:'}</strong> {matchedGap.atoll} (
                {matchedGap.adminRegion}) — {de ? matchedGap.noteDe : matchedGap.noteEn}
              </div>
            )}

            {!loading && filteredSites.length === 0 && (
              <div className="rounded-2xl border border-line bg-surface p-4 text-xs text-muted">
                <p className="font-semibold text-ink">
                  {de ? 'Keine Infokarten für diese Auswahl.' : 'No site records match this filter.'}
                </p>
                <p className="mt-1">
                  {de
                    ? 'Es werden keine künstlichen Treffer erzeugt. Prüfe ggf. den Prüfbericht für noch ungeklärte Alt-Einträge.'
                    : 'No artificial matches are generated. Check the Audit tab for unverified legacy entries.'}
                </p>
              </div>
            )}

            {groupedSites.map((group) => (
              <section key={group.atoll} className="flex flex-col gap-2" data-testid="mv-atoll-group">
                <h2 className="mt-2 flex items-baseline justify-between px-1 text-xs font-bold uppercase tracking-wide text-muted">
                  <span>{group.atoll}</span>
                  <span className="font-semibold normal-case">{group.sites.length}</span>
                </h2>
                {group.sites.map((site) => {
              const pos = primaryPosition(site)
              const distKm = userPos && pos ? haversineKm(userPos.lat, userPos.lon, pos.lat, pos.lon) : null
              const quality = qualityLabel(site, lang)
              const chips = profileChips(site, lang)
              const isFav = siteKnownIds(site).some((id) => favorites.has(id))
              return (
                <button
                  key={site.siteId}
                  type="button"
                  onClick={() => setSelectedSite(site)}
                  data-testid="mv-site-card"
                  className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-ink">{site.name}</div>
                      <div className="text-[11px] text-muted">
                        {site.atoll}
                        {distKm !== null ? ` · ${distKm.toFixed(1)} km` : ''}
                      </div>
                    </div>
                    {quality && (
                      <span
                        className="shrink-0 rounded-md border border-line bg-page px-2 py-0.5 text-[10px] font-semibold text-muted"
                        data-testid="mv-quality"
                      >
                        {quality}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <span>{formatMvDepthSummary(site, lang)}</span>
                    {pos && <span>· {formatPosition(pos.lat, pos.lon)}</span>}
                    {isFav && <span>· ★ {de ? 'Favorit' : 'Saved'}</span>}
                  </div>
                  {site.indive && (
                    <span className="text-[10px] text-muted" data-testid="mv-indive-attribution">
                      Daten: InDive, CC BY-NC-SA
                    </span>
                  )}
                  {chips.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5" data-testid="mv-profile-chips">
                      {chips.map((c) => (
                        <span key={c} className="rounded-md bg-page px-1.5 py-0.5 text-[10px] text-muted">
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              )
                })}
              </section>
            ))}
          </div>
        )}

        {/* ANSICHT: KARTE (Lazy MapLibre + WebGL-Fallback) */}
        {view === 'map' && (
          <MvMap
            sites={filteredSites}
            selectedSiteId={null}
            onSelectSite={(s) => setSelectedSite(s)}
            onFallbackToList={() => setView('list')}
            lang={lang}
          />
        )}

        {/* ANSICHT: SEPARATER PRÜFBERICHT / OFFENE FÄLLE (ohne Navigationsknopf!) */}
        {view === 'audit' && (
          <div className="flex flex-col gap-2.5 text-xs">
            <div className="rounded-2xl border border-line bg-surface p-3.5">
              <h2 className="text-sm font-bold text-ink">
                {de ? 'Prüfbericht · Ungeklärte Fälle (hold)' : 'Audit Report · Open Cases (hold)'}
              </h2>
              <p className="mt-1 text-muted">
                {de
                  ? 'Diese Einträge sind nicht in der Standardliste freigegeben und erhalten bewusst keinen Navigationsknopf, bis Identität und Position unabhängig belegt sind.'
                  : 'These entries are excluded from the approved catalog and intentionally have no navigation button until identity and position are verified.'}
              </p>
              {bundle?.manifest && (
                <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded bg-page px-2 py-0.5">
                    keep: {bundle.manifest.counts.legacyDecisions.keep}
                  </span>
                  <span className="rounded bg-page px-2 py-0.5">
                    merge: {bundle.manifest.counts.legacyDecisions.merge}
                  </span>
                  <span className="rounded bg-page px-2 py-0.5">
                    hold: {bundle.manifest.counts.legacyDecisions.hold}
                  </span>
                  <span className="rounded bg-page px-2 py-0.5">
                    exclude: {bundle.manifest.counts.legacyDecisions.exclude}
                  </span>
                  <span className="rounded bg-page px-2 py-0.5 font-semibold">pending: 0</span>
                </div>
              )}
            </div>

            {(bundle?.openCases?.cases ?? []).map((c) => (
              <div key={c.caseId} className="rounded-2xl border border-line bg-surface p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">{c.name}</span>
                  <span className="rounded border border-amber-600 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                    {de ? 'In Prüfung' : 'Under review'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-muted">
                  {c.region} · {c.legacyId || c.caseId}
                </div>
                <p className="mt-1 text-[11px] text-ink">{de ? c.missingEvidenceDe : c.missingEvidenceEn}</p>
                {c.evidenceUrl && c.evidenceUrl.startsWith('http') && (
                  <a
                    href={c.evidenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[11px] text-accent underline"
                  >
                    {de ? 'Quellobjekt prüfen' : 'Review source'}
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ANSICHT: QUELLEN, STAND & PILOT-SCHALTER */}
        {view === 'sources' && (
          <div className="flex flex-col gap-3 text-xs">
            <section className="rounded-2xl border border-line bg-surface p-3.5">
              <h2 className="text-sm font-bold text-ink">
                {de ? 'Quellen & Stand (CHF 0)' : 'Sources & Status (CHF 0)'}
              </h2>
              {bundle?.manifest && (
                <p className="mt-1 text-muted">
                  <code>{bundle.manifest.schema}</code> · <strong>{bundle.manifest.reviewDate}</strong> ·{' '}
                  {bundle.manifest.counts.approvedSites} {de ? 'Infokarten' : 'site records'}
                </p>
              )}
              <ul className="mt-2 space-y-1.5 text-[11px] text-ink">
                {Object.entries(bundle?.manifest?.licenses ?? {}).map(([k, v]) => (
                  <li key={k}>
                    • <strong>{k}:</strong> {v}
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-3.5">
              <h3 className="text-sm font-bold text-ink">{de ? 'Abdeckungslücken' : 'Coverage gaps'}</h3>
              <ul className="mt-1.5 space-y-1 text-[11px] text-muted">
                {(bundle?.manifest?.coverageGaps ?? []).map((g) => (
                  <li key={g.atoll}>
                    • <strong className="text-ink">{g.atoll}:</strong> {de ? g.noteDe : g.noteEn}
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-3.5">
              <h3 className="text-sm font-bold text-ink">
                {de ? 'Open-Meteo Pilot-Budget (lokal)' : 'Open-Meteo Pilot Budget (local)'}
              </h3>
              <p className="mt-1 text-[11px] text-muted">
                Minute: {budget.minute}/{budget.limits.perMinute} · {de ? 'Stunde' : 'Hour'} {budget.hour}/
                {budget.limits.perHour} · {de ? 'Tag' : 'Day'} {budget.day}/{budget.limits.perDay} ·{' '}
                {de ? 'Monat' : 'Month'} {budget.month}/{budget.limits.perMonth}
              </p>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-3.5">
              <h3 className="text-sm font-bold text-ink">{de ? 'Weltweite Plätze' : 'Worldwide sites'}</h3>
              <p className="mt-1 text-[11px] text-muted">
                {de
                  ? 'Du kannst den Malediven-Piloten jederzeit abschalten, ohne private Daten oder Navigation See/Meer zu beeinträchtigen.'
                  : 'You can disable the Maldives pilot anytime without affecting private data or Lake/Sea navigation.'}
              </p>
              <button
                type="button"
                onClick={onDisablePilot}
                className="mt-2 rounded-xl border border-line bg-page px-3 py-1.5 text-xs font-semibold text-ink"
              >
                {de ? 'Weltweite Plätze öffnen' : 'Open worldwide sites'}
              </button>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
