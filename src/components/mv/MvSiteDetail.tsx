// Arbeitspakete B, C, D, E · Detailansicht eines Malediven-Orts
// Von der Liste in 1 Berührung offen; alle 4 Taucherfragen in höchstens 2 Berührungen erreichbar.
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Star,
  Compass,
  Waves,
  BookOpen,
  Upload,
  Download,
  Trash2,
  CheckCircle2,
} from 'lucide-react'
import {
  formatPosition,
  formatMvDepthSummary,
  haversineKm,
  primaryPosition,
  siteKnownIds,
  qualityLabel,
  profileChips,
  profileDepthRange,
} from '../../lib/mv/catalog'
import {
  fetchMvConditions,
  formatCurrentDescription,
  formatMaldivesDateTime,
  formatWindDescription,
  type MvConditionsBundle,
} from '../../lib/mv/conditions'
import { MvSiteSatellite } from './MvSiteSatellite'
import { AppErrorBoundary } from '../AppErrorBoundary'
import { MvSiteCurrentBox } from './MvSiteCurrentBox'
import { MvSiteGraphics } from './MvSiteGraphics'
import { parseGarminFitFile, type ParsedFitDive } from '../../lib/mv/fitParser'
import {
  deleteLocalDive,
  deleteLocalObservation,
  exportPrivateMvData,
  listLocalDives,
  listLocalObservations,
  saveLocalDive,
  saveLocalObservation,
} from '../../lib/mv/diveLogDb'
import type { MvLocalDive, MvLocalObservation, MvSite } from '../../lib/mv/types'
import type { Lang } from '../../lib/i18n'

type DetailTab = 'site' | 'conditions' | 'briefing' | 'logbook'

interface MvSiteDetailProps {
  site: MvSite
  allSites: MvSite[]
  isFavorite: boolean
  onToggleFavorite: (siteId: string) => void
  onBack: () => void
  /** v49: Tippen auf die Satelliten-Nahaufnahme öffnet die grosse Karte am Platz. */
  onOpenMap?: (site: MvSite) => void
  lang: Lang
}

export function MvSiteDetail({
  site,
  allSites,
  isFavorite,
  onToggleFavorite,
  onBack,
  onOpenMap,
  lang,
}: MvSiteDetailProps) {
  const de = lang === 'de'
  const [tab, setTab] = useState<DetailTab>('site')
  // v53: rein grafisches Detail. Reiter und Ansichten «Bedingungen», «Briefing», «Meine Tauchgänge»
  // sowie Textblöcke sind ausgeblendet; Code und Daten bleiben erhalten (nichts gelöscht).
  const showLegacyDetail = false
  const [infoOpen, setInfoOpen] = useState(false)
  const pos = primaryPosition(site)
  // v49: Tier-Highlights (z. B. «Graue Riffhaie») im Detail nicht mehr anzeigen; die Daten bleiben im Katalog, die Liste unverändert.
  const wildlifeChips = new Set(
    [site.profile?.highlightsDe, site.profile?.highlightsEn]
      .filter((h): h is string[] => Array.isArray(h) && h.length > 0)
      .map((h) => h.slice(0, 3).join(", "))
  )
  const detailChips = profileChips(site, lang).filter((c) => !wildlifeChips.has(c))
  // Bedingungen (Arbeitspaket C)
  const [cond, setCond] = useState<MvConditionsBundle | null>(null)
  const [condLoading, setCondLoading] = useState(false)
  const [hourIdx, setHourIdx] = useState(0)
  const [weatherModel, setWeatherModel] = useState<'compare' | 'gfs' | 'ecmwf'>('compare')
  // v50: Reglerstunde der Strömungsanimation (0 = jetzt), auch für die Hervorhebung im 24-h-Diagramm.
  const [flowHour, setFlowHour] = useState(0)

  // Lokale Beobachtungen & Private Tauchgänge (Arbeitspaket E + Quelle 12)
  const [observations, setObservations] = useState<MvLocalObservation[]>([])
  const [obsOrigin, setObsOrigin] = useState<'self' | 'dive_centre'>('self')
  const [obsConditions, setObsConditions] = useState('')
  const [obsVis, setObsVis] = useState('')
  const [obsCurrent, setObsCurrent] = useState('')
  const [obsSpecies, setObsSpecies] = useState('')
  const [obsDepth, setObsDepth] = useState('')

  const [dives, setDives] = useState<MvLocalDive[]>([])
  const [fitPreview, setFitPreview] = useState<{
    fileName: string
    parsed: ParsedFitDive
    suggestedSites: { site: MvSite; distKm: number }[]
    selectedSiteId: string | null
  } | null>(null)
  const [fitError, setFitError] = useState<string | null>(null)
  const [fitStatus, setFitStatus] = useState<string | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualDepth, setManualDepth] = useState('')
  const [manualDurMin, setManualDurMin] = useState('')
  const [manualStart, setManualStart] = useState('')
  const [manualTemp, setManualTemp] = useState('')
  const [manualNotes, setManualNotes] = useState('')

  // Bedingungen laden mit AbortController bei Platzwechsel
  // v57: horizontale Verschiebung zuruecksetzen, falls ein Geraet den Container seitlich scrollt.
  useEffect(() => {
    const reset = () => {
      if (window.scrollX !== 0) window.scrollTo(0, window.scrollY)
      document.documentElement.scrollLeft = 0
      document.body.scrollLeft = 0
      document.querySelectorAll<HTMLElement>('[data-detail-scroll], [data-testid="mv-detail-root"]').forEach((el) => {
        if (el.scrollLeft !== 0) el.scrollLeft = 0
      })
    }
    reset()
    window.addEventListener('resize', reset)
    window.addEventListener('scroll', reset)
    window.visualViewport?.addEventListener('resize', reset)
    window.visualViewport?.addEventListener('scroll', reset)
    window.addEventListener('orientationchange', reset)
    return () => {
      window.removeEventListener('resize', reset)
      window.removeEventListener('scroll', reset)
      window.visualViewport?.removeEventListener('resize', reset)
      window.visualViewport?.removeEventListener('scroll', reset)
      window.removeEventListener('orientationchange', reset)
    }
  }, [])

  useEffect(() => {
    if (tab !== 'site' && tab !== 'conditions' && tab !== 'briefing') return
    const controller = new AbortController()
    setCondLoading(true)
    setCond(null)
    setHourIdx(0)
    setFlowHour(0)
    fetchMvConditions(site.siteId, pos?.lat ?? null, pos?.lon ?? null, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setCond(res)
          setCondLoading(false)
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError' && !controller.signal.aborted) {
          setCondLoading(false)
        }
      })
    return () => controller.abort()
  }, [site.siteId, pos?.lat, pos?.lon, tab])

  // Lokale Daten laden
  useEffect(() => {
    listLocalObservations()
      .then((rows) => rows.filter((o) => o.siteId === site.siteId || siteKnownIds(site).includes(o.siteId ?? '')))
      .then(setObservations)
      .catch(() => setObservations([]))
    listLocalDives()
      .then(setDives)
      .catch(() => setDives([]))
  }, [site.siteId])

  const siteDives = useMemo(
    () => dives.filter((d) => d.siteId === site.siteId || siteKnownIds(site).includes(d.siteId ?? '')),
    [dives, site]
  )

  const currentPoint = cond && cond.points.length > 0 ? cond.points[Math.min(hourIdx, cond.points.length - 1)] : null
  const currentTimeFmt = currentPoint ? formatMaldivesDateTime(currentPoint.utcMs, lang) : null

  async function handleSaveObservation(e: React.FormEvent) {
    e.preventDefault()
    if (!obsConditions.trim() && !obsCurrent.trim() && !obsSpecies.trim()) return
    const item: MvLocalObservation = {
      id: 'obs-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      siteId: site.siteId,
      origin: obsOrigin,
      observedAtUtc: new Date().toISOString(),
      depthM: obsDepth ? Number(obsDepth) : null,
      conditionsNote: obsConditions.trim(),
      visibilityM: obsVis ? Number(obsVis) : null,
      currentNote: obsCurrent.trim(),
      speciesNote: obsSpecies.trim(),
      createdAtUtc: new Date().toISOString(),
    }
    await saveLocalObservation(item)
    setObservations(
      await listLocalObservations().then((rows) =>
        rows.filter((o) => o.siteId === site.siteId || siteKnownIds(site).includes(o.siteId ?? ''))
      )
    )
    setObsConditions('')
    setObsVis('')
    setObsCurrent('')
    setObsSpecies('')
    setObsDepth('')
  }

  async function handleFitFile(file: File | null) {
    setFitError(null)
    setFitStatus(null)
    setFitPreview(null)
    if (!file) return
    try {
      const buf = await file.arrayBuffer()
      const parsed = await parseGarminFitFile(buf)
      const suggestedSites: { site: MvSite; distKm: number }[] = []
      if (parsed.startLat !== null && parsed.startLon !== null) {
        for (const s of allSites) {
          const p = primaryPosition(s)
          if (!p) continue
          const d = haversineKm(parsed.startLat, parsed.startLon, p.lat, p.lon)
          if (d <= 25) suggestedSites.push({ site: s, distKm: Number(d.toFixed(2)) })
        }
        suggestedSites.sort((a, b) => a.distKm - b.distKm)
      }
      setFitPreview({
        fileName: file.name,
        parsed,
        suggestedSites: suggestedSites.slice(0, 5),
        selectedSiteId: suggestedSites[0]?.site.siteId ?? site.siteId,
      })
    } catch (err) {
      setFitError(
        de
          ? err instanceof Error
            ? err.message
            : 'FIT-Datei konnte nicht gelesen werden.'
          : 'Import stopped. Select a complete, valid FIT file with one supported dive session and a start time.'
      )
      setManualOpen(true)
    }
  }

  async function confirmSaveFit() {
    if (!fitPreview) return
    const p = fitPreview.parsed
    const item: MvLocalDive = {
      id: 'dive-' + Date.now(),
      checksum: p.checksum,
      source: 'fit',
      fileName: fitPreview.fileName,
      siteId: fitPreview.selectedSiteId,
      siteConfirmed: Boolean(fitPreview.selectedSiteId),
      startedAtUtc: p.startedAtUtc,
      durationSec: p.durationSec,
      maxDepthM: p.maxDepthM,
      avgDepthM: p.avgDepthM,
      minTempC: p.minTempC,
      startLat: p.startLat,
      startLon: p.startLon,
      profileSamples: p.profileSamples,
      visibilityM: null,
      currentNote: '',
      speciesSeen: [],
      notes: '',
      createdAtUtc: new Date().toISOString(),
    }
    const res = await saveLocalDive(item)
    if (res.duplicate) {
      setFitError(
        de
          ? 'Dublette erkannt: Diese FIT-Datei wurde bereits lokal gespeichert.'
          : 'Duplicate detected: this FIT file is already saved locally.'
      )
    } else {
      setFitStatus(
        de ? 'Tauchgang lokal in IndexedDB gespeichert (kein Upload).' : 'Dive saved locally in IndexedDB (no upload).'
      )
      setFitPreview(null)
      setDives(await listLocalDives())
    }
  }

  async function handleManualDiveSave(e: React.FormEvent) {
    e.preventDefault()
    const item: MvLocalDive = {
      id: 'dive-manual-' + Date.now(),
      checksum: 'manual-' + Date.now(),
      source: 'manual',
      siteId: site.siteId,
      siteConfirmed: true,
      startedAtUtc: new Date(manualStart + ':00+05:00').toISOString(),
      durationSec: manualDurMin ? Math.round(Number(manualDurMin) * 60) : null,
      maxDepthM: manualDepth ? Number(manualDepth) : null,
      avgDepthM: null,
      minTempC: manualTemp ? Number(manualTemp) : null,
      startLat: null,
      startLon: null,
      profileSamples: [],
      visibilityM: null,
      currentNote: '',
      speciesSeen: [],
      notes: manualNotes.trim(),
      createdAtUtc: new Date().toISOString(),
    }
    await saveLocalDive(item)
    setDives(await listLocalDives())
    setManualStart('')
    setManualDepth('')
    setManualDurMin('')
    setManualTemp('')
    setManualNotes('')
    setManualOpen(false)
    setFitStatus(de ? 'Manueller Tauchgang lokal gespeichert.' : 'Manual dive saved locally.')
  }

  async function handleExportPrivate() {
    const json = await exportPrivateMvData()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'marine-mv-private-logbook.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const tabs: { id: DetailTab; label: string; icon: typeof Compass }[] = [
    { id: 'site', label: de ? 'Tauchplatz' : 'Site', icon: Compass },
    { id: 'conditions', label: de ? 'Bedingungen' : 'Conditions', icon: Waves },
    { id: 'briefing', label: 'Briefing', icon: BookOpen },
    { id: 'logbook', label: de ? 'Meine Tauchgänge' : 'My Dives', icon: Upload },
  ]

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-xl flex-col gap-1.5 overflow-x-hidden px-3 pb-1.5 pt-1.5" data-testid="mv-detail-root">
      {/* Kopfzeile mit Zurück & Favorit */}
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
        >
          <ArrowLeft className="size-4" />
          {de ? 'Zurück' : 'Back'}
        </button>
        <button
          type="button"
          onClick={() => onToggleFavorite(site.siteId)}
          aria-pressed={isFavorite}
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
        >
          <Star className={isFavorite ? 'size-4 fill-amber-500 text-amber-500' : 'size-4 text-muted'} />
          {isFavorite ? (de ? 'Favorit' : 'Saved') : de ? 'Merken' : 'Save'}
        </button>
      </div>

      {!showLegacyDetail && (
        <div className="flex shrink-0 items-center gap-2 px-0.5" data-testid="mv-detail-header">
          <h1 className="min-w-0 truncate text-lg font-bold leading-tight text-ink">{site.name}</h1>
          <span className="min-w-0 truncate text-xs text-muted">{site.atoll}</span>
          {qualityLabel(site, lang) && (
            <span className="ml-auto shrink-0 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-muted" data-testid="mv-quality">
              {qualityLabel(site, lang)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setInfoOpen((o) => !o)}
            aria-expanded={infoOpen}
            aria-label={de ? 'Quellen und Hinweise' : 'Sources and notes'}
            className={(qualityLabel(site, lang) ? '' : 'ml-auto ') + 'grid size-6 shrink-0 place-items-center rounded-full border border-line bg-surface text-[11px] font-bold text-muted'}
            data-testid="mv-detail-info"
          >
            i
          </button>
        </div>
      )}
      {!showLegacyDetail && infoOpen && (
        <div className="w-full shrink-0 rounded-xl border border-line bg-surface p-2.5 text-[10px] leading-snug text-muted" data-testid="mv-detail-info-panel">
          {site.indive && <p data-testid="mv-indive-attribution">Daten: InDive, CC BY-NC-SA</p>}
          <p>
            {de ? 'Satellit: ' : 'Satellite: '}Esri, Vantor, Earthstar Geographics · EOxCloudless (Sentinel-2, CC BY-NC-SA 4.0)
          </p>
          <p>{de ? 'Riffe: Allen Coral Atlas (CC BY 4.0) · Inseln: © OpenStreetMap-Mitwirkende (ODbL)' : 'Reefs: Allen Coral Atlas (CC BY 4.0) · Islands: © OpenStreetMap contributors (ODbL)'}</p>
          <p>
            {de
              ? 'Simulation: Modellströmung (Météo-France SMOC, Raster ~8 km) um kartierte Riffe und Inseln gerechnet. Keine Messung; lokal kann die Strömung stärker sein und anders laufen. Gezeiten aus dem Modell, ±1 h. Unten zeigen alle Pfeile (→), wohin Wind, Wellen und Strömung gehen; HW Hochwasser, NW Niedrigwasser.'
              : 'Simulation: model current (Météo-France SMOC, ~8 km grid) computed around mapped reefs and islands. Not a measurement; locally the current can be stronger and run differently. Tides from the model, ±1 h. All arrows (→) below show where wind, waves and current are going; HW high water, LW low water.'}
          </p>
          {pos && <p data-testid="mv-site-satellite-position">{formatPosition(pos.lat, pos.lon)}</p>}
        </div>
      )}
      {showLegacyDetail && (
        <>
      {/* Kennwerte: Name, Atoll, Position, Tiefe, Qualitätslabel */}
      <div className="rounded-2xl border border-line bg-surface p-3.5">
        {qualityLabel(site, lang) && (
          <span
            className="rounded-md border border-line bg-page px-2 py-0.5 text-[11px] font-semibold text-muted"
            data-testid="mv-quality"
          >
            {qualityLabel(site, lang)}
          </span>
        )}
        <h1 className="mt-2 text-lg font-bold leading-tight text-ink">{site.name}</h1>
        {site.indive && (
          <p className="mt-0.5 text-[10px] text-muted" data-testid="mv-indive-attribution">
            Daten: InDive, CC BY-NC-SA
          </p>
        )}
        {site.aliases.length > 0 && (
          <p className="text-xs text-muted">
            {de ? 'Auch bekannt als:' : 'Also known as:'} {site.aliases.join(' · ')}
          </p>
        )}
        {detailChips.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1" data-testid="mv-profile-chips">
            {detailChips.map((c) => (
              <span key={c} className="rounded-md border border-line bg-page px-1.5 py-0.5 text-[11px] text-muted">
                {c}
              </span>
            ))}
          </div>
        )}
        <p className="mt-1 text-xs text-muted">
          {site.atoll} · {site.adminRegion}
          {site.nearestIsland ? ` · ${de ? 'bei' : 'near'} ${site.nearestIsland}` : ''}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-line bg-page p-2">
            <div className="text-[10px] uppercase tracking-wide text-muted">{de ? 'Tiefe' : 'Depth'}</div>
            <div className="mt-0.5 font-semibold text-ink">{formatMvDepthSummary(site, lang)}</div>
          </div>
          <div className="rounded-xl border border-line bg-page p-2">
            <div className="text-[10px] uppercase tracking-wide text-muted">{de ? 'Position' : 'Position'}</div>
            <div className="mt-0.5 font-semibold text-ink" data-testid="mv-position-summary">
              {pos ? formatPosition(pos.lat, pos.lon) : de ? 'Keine Daten' : 'No data'}
            </div>
          </div>
        </div>
      </div>

      {/* 5 Detail-Abschnitte (max 2 Berührungen von der Liste zu jeder der 4 Fragen) */}
      <div className="flex flex-wrap gap-1.5 pb-1" role="tablist">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={[
                'inline-flex grow shrink-0 items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold',
                active ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-ink',
              ].join(' ')}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          )
        })}
      </div>

        </>
      )}

      {/* TAB 1: TAUCHPLATZ – v49: Satelliten-Nahaufnahme und Strömung zuoberst */}
      {tab === 'site' && (
        <div className={showLegacyDetail ? 'flex flex-col gap-3' : 'flex min-h-0 flex-1 flex-col gap-1.5'}>
          {pos && (
            <AppErrorBoundary scope="map" lang={lang} resetKey={site.siteId}>
              <MvSiteSatellite
              siteId={site.siteId}
              cond={cond}
              condLoading={condLoading}
              hourOffset={flowHour}
              onHourOffset={setFlowHour}
              lat={pos.lat}
              lon={pos.lon}
              name={site.name}
              positionText={formatPosition(pos.lat, pos.lon)}
              precisionNote={
                qualityLabel(site, lang) ??
                (pos.type === 'approximate' || pos.type === 'mpa_reference'
                  ? de
                    ? 'Lage ungefähr'
                    : 'Approximate location'
                  : null)
              }
              onOpenMap={onOpenMap ? () => onOpenMap(site) : undefined}
              lang={lang}
            />
            </AppErrorBoundary>
          )}
          <MvSiteGraphics cond={cond} loading={condLoading} hourOffset={flowHour} lang={lang} />
          {showLegacyDetail && (
            <MvSiteCurrentBox cond={cond} loading={condLoading} hasPosition={Boolean(pos)} lang={lang} highlightOffset={flowHour} />
          )}
          {showLegacyDetail && (
          <section className="rounded-2xl border border-line bg-surface p-3.5 text-xs">
            <h2 className="text-sm font-bold text-ink">{de ? 'Tiefe' : 'Depth'}</h2>
            <ul className="mt-2 space-y-1.5">
              <li>
                <strong>{de ? 'Riffoberkante:' : 'Reef top:'}</strong>{' '}
                {site.depths.reefTopM ? `${site.depths.reefTopM.value} ${site.depths.reefTopM.unit}` : de ? 'Keine Daten' : 'No data'}
              </li>
              <li>
                <strong>{de ? 'Grundtiefe:' : 'Bottom depth:'}</strong>{' '}
                {site.depths.bottomDepthM
                  ? `${site.depths.bottomDepthM.value} ${site.depths.bottomDepthM.unit}`
                  : de
                    ? 'Keine Daten'
                    : 'No data'}
              </li>
              <li>
                <strong>{de ? 'Max. Tiefe:' : 'Max depth:'}</strong>{' '}
                {site.depths.observedMaxDepthM
                  ? `${site.depths.observedMaxDepthM.value} ${site.depths.observedMaxDepthM.unit}`
                  : de
                    ? 'Keine Daten'
                    : 'No data'}
              </li>
              {!site.depths.legacyUnverifiedRange &&
                !site.depths.reefTopM &&
                !site.depths.bottomDepthM &&
                !site.depths.observedMaxDepthM &&
                profileDepthRange(site) && (
                  <li data-testid="mv-profile-depth">
                    <strong>{de ? 'Tiefenbereich:' : 'Depth range:'}</strong> {profileDepthRange(site)}
                    {site.profile?.depthSource?.includes('InDive') ? ' (InDive)' : ''}
                  </li>
                )}
              {site.depths.legacyUnverifiedRange && (
                <li>
                  <strong>{de ? 'Altbestand (ungeprüft):' : 'Legacy (unverified):'}</strong>{' '}
                  {site.depths.legacyUnverifiedRange.split(' · ')[0]}
                </li>
              )}
            </ul>
            <p className="mt-2 text-[11px] text-muted">
              {de ? 'Quelle:' : 'Source:'}{' '}
              {site.positions[0]?.evidence.source ??
                (site.locationRefs ?? []).find((r) => r.role === 'legacy_point')?.source ??
                (de ? 'Keine Daten' : 'No data')}
            </p>
          </section>
          )}
        </div>
      )}

      {/* TAB 2: BEDINGUNGEN (Arbeitspaket C) */}
      {showLegacyDetail && tab === 'conditions' && (
        <div className="flex flex-col gap-3 text-xs">
          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  {de ? 'Modellierte Bedingungen (48 h)' : 'Modelled conditions (48 h)'}
                </h2>
                <p className="text-[11px] text-muted">
                  {currentTimeFmt
                    ? currentTimeFmt.fullLabel
                    : de
                      ? 'Zeitzone: Indian/Maldives (UTC+5)'
                      : 'Timezone: Indian/Maldives (UTC+5)'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                <span className="rounded-md border border-line bg-page px-2 py-0.5 text-[10px] font-semibold">
                  {de ? 'Modell' : 'Model'}
                </span>
                {cond?.staleStatus === 'stale' && (
                  <span className="rounded-md border border-amber-600 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-950">
                    {de ? 'Veraltet (> 1 h)' : 'Stale (> 1 h)'}
                  </span>
                )}
                {cond?.staleStatus === 'historical' && (
                  <span className="rounded-md border border-red-600 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-950">
                    {de ? 'Historische Ansicht (> 6 h)' : 'Historical view (> 6 h)'}
                  </span>
                )}
              </div>
            </div>

            {cond?.errorNote && (
              <p className="mt-2 rounded-xl border border-amber-600 bg-amber-50 p-2 text-[11px] text-amber-950">
                {de
                  ? cond.errorNote
                  : cond.retryAfterSec
                    ? 'Service rate limit. Please wait before refreshing.'
                    : !pos
                      ? 'No verified location for this site.'
                      : 'Forecast unavailable or incomplete. Check the retrieval time.'}
                {cond.retryAfterSec ? ` (Retry-After: ${cond.retryAfterSec} s)` : ''}
              </p>
            )}

            {condLoading && (
              <p className="mt-3 text-muted">
                {de ? 'Lade Open-Meteo GFS, ECMWF IFS und SMOC…' : 'Loading Open-Meteo GFS, ECMWF IFS & SMOC…'}
              </p>
            )}

            {cond && cond.points.length > 0 && currentPoint && currentTimeFmt && (
              <>
                {/* 48h Zeit-Scrubber */}
                <div className="mt-3">
                  <label className="flex items-center justify-between text-[11px] font-semibold text-ink">
                    <span>
                      {de ? 'Gewählte Ortszeit (MVT):' : 'Selected local time (MVT):'} {currentTimeFmt.dateLabel},{' '}
                      {currentTimeFmt.timeLabel}
                    </span>
                    <span className="text-muted">+{hourIdx} h</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={cond.points.length - 1}
                    value={hourIdx}
                    onChange={(e) => setHourIdx(Number(e.target.value))}
                    aria-label={de ? 'Stunde wählen' : 'Select hour'}
                    className="mt-1 w-full accent-accent"
                  />
                </div>

                {/* Modell-Umschalter GFS vs ECMWF */}
                <div className="mt-2 flex gap-1.5">
                  {(['compare', 'gfs', 'ecmwf'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setWeatherModel(m)}
                      className={[
                        'rounded-lg border px-2.5 py-1 text-[11px] font-semibold',
                        weatherModel === m ? 'border-accent bg-accent text-white' : 'border-line bg-page text-ink',
                      ].join(' ')}
                    >
                      {m === 'compare'
                        ? de
                          ? 'GFS + ECMWF Vergleich'
                          : 'GFS + ECMWF Compare'
                        : m === 'gfs'
                          ? 'NOAA GFS'
                          : 'ECMWF IFS'}
                    </button>
                  ))}
                </div>

                {/* Kennwerte */}
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {/* Oberflächenströmung (SMOC ~8 km) */}
                  <div className="rounded-xl border border-line bg-page p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-muted">
                      {de ? 'Oberflächenströmung (SMOC ~8 km, NACH)' : 'Surface current (SMOC ~8 km, TOWARD)'}
                    </div>
                    <div className="mt-1 font-semibold text-ink">
                      {formatCurrentDescription(
                        currentPoint.currentKn,
                        currentPoint.currentDirToDeg,
                        currentTimeFmt.timeLabel,
                        lang
                      )}
                    </div>
                    <p className="mt-1 text-[10px] text-muted">
                      {de
                        ? 'Grobes Raster (~8 km): keine Aussage über lokale Kanal- oder Riffströmung in Tauchtiefe.'
                        : 'Coarse grid (~8 km): does not predict local channel or reef current at diving depth.'}
                    </p>
                  </div>

                  {/* Wind AUS (GFS vs ECMWF) */}
                  <div className="rounded-xl border border-line bg-page p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-muted">
                      {de ? 'Wind & Böen (AUS)' : 'Wind & gusts (FROM)'}
                    </div>
                    {(weatherModel === 'compare' || weatherModel === 'gfs') && (
                      <div className="mt-1">
                        <strong>NOAA GFS:</strong>{' '}
                        {formatWindDescription(currentPoint.windGfsKn, currentPoint.windDirGfsDeg, lang)}
                        {currentPoint.gustGfsKn !== null ? ` · Böen ${currentPoint.gustGfsKn.toFixed(1)} kn` : ''}
                      </div>
                    )}
                    {(weatherModel === 'compare' || weatherModel === 'ecmwf') && (
                      <div className="mt-1">
                        <strong>ECMWF IFS:</strong>{' '}
                        {formatWindDescription(currentPoint.windEcmwfKn, currentPoint.windDirEcmwfDeg, lang)}
                        {currentPoint.gustEcmwfKn !== null ? ` · Böen ${currentPoint.gustEcmwfKn.toFixed(1)} kn` : ''}
                      </div>
                    )}
                  </div>

                  {/* Wellen & Dünung */}
                  <div className="rounded-xl border border-line bg-page p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-muted">
                      {de ? 'Wellen & Dünung' : 'Waves & swell'}
                    </div>
                    <div className="mt-1 font-semibold text-ink">
                      {currentPoint.waveHeightM !== null
                        ? `${currentPoint.waveHeightM.toFixed(1)} m${currentPoint.wavePeriodS !== null ? ` · ${currentPoint.wavePeriodS.toFixed(0)} s` : ''}`
                        : de
                          ? 'Keine Daten'
                          : 'No data'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {de ? 'Dünung:' : 'Swell:'}{' '}
                      {currentPoint.swellHeightM !== null
                        ? `${currentPoint.swellHeightM.toFixed(1)} m${currentPoint.swellPeriodS !== null ? ` · ${currentPoint.swellPeriodS.toFixed(0)} s` : ''}`
                        : de
                          ? 'Keine Daten'
                          : 'No data'}
                    </div>
                  </div>

                  {/* SST & Meeresspiegel MSL */}
                  <div className="rounded-xl border border-line bg-page p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-muted">
                      {de ? 'Temperatur & Meeresspiegel (MSL)' : 'SST & Sea Level (MSL)'}
                    </div>
                    <div className="mt-1 font-semibold text-ink">
                      SST:{' '}
                      {currentPoint.sstC !== null
                        ? `${currentPoint.sstC.toFixed(1)} °C`
                        : de
                          ? 'Keine Daten'
                          : 'No data'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      MSL:{' '}
                      {currentPoint.seaLevelMslM !== null
                        ? `${currentPoint.seaLevelMslM >= 0 ? '+' : ''}${currentPoint.seaLevelMslM.toFixed(2)} m`
                        : de
                          ? 'Keine Daten'
                          : 'No data'}{' '}
                      ({de ? 'keine lokale Tiefenangabe' : 'not local water depth'})
                    </div>
                  </div>
                </div>

                {/* Klar beschriftetes Schema ohne gemessene Strömungsverteilung */}
                <div className="mt-3 rounded-xl border border-line bg-page p-2.5 text-[11px]">
                  <div className="font-semibold text-ink">
                    {de
                      ? 'Riff-Schema (rein schematisch — keine gemessene Strömungsverteilung)'
                      : 'Reef schema (schematic only — not measured flow)'}
                  </div>
                  <p className="mt-1 text-muted">
                    {de
                      ? 'Aus dem ~8-km-Modell werden weder Umkehrzeitpunkte im Kanal noch Einstiegskanten abgeleitet. Beschreibende Werte ersetzen jedes Sicherheitsurteil.'
                      : 'No channel turn times or entry edges are derived from the ~8 km model. Descriptive values only, no safety rating.'}
                  </p>
                </div>

                <div className="mt-2 text-[10px] text-muted">
                  {de ? 'Abgerufen:' : 'Fetched:'} {formatMaldivesDateTime(cond.fetchedAtUtcMs, lang).fullLabel} ·{' '}
                  {cond.attributions.join(' · ')}
                </div>
              </>
            )}
          </section>

          {/* Vor Ort beobachtet (getrennt vom Modell!) */}
          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <h3 className="text-sm font-bold text-ink">
              {de ? 'Tatsächlich vor Ort beobachtet (Lokal)' : 'Observed on site (Local)'}
            </h3>
            {observations.length === 0 ? (
              <p className="mt-1 text-muted">
                {de
                  ? 'Noch keine lokale Beobachtung oder Tauchbasis-Auskunft erfasst. Im Tab «Briefing» kannst du eine lokale Meldung speichern.'
                  : 'No local observation or dive-centre briefing logged yet. Add one under Briefing.'}
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {observations.map((o) => (
                  <li key={o.id} className="rounded-xl border border-line bg-page p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {o.origin === 'dive_centre'
                          ? de
                            ? 'Lokal bestätigt (Tauchbasis)'
                            : 'Local briefing (Dive centre)'
                          : de
                            ? 'Eigene Beobachtung'
                            : 'Own observation'}
                      </span>
                      <span className="text-[10px] text-muted">
                        {formatMaldivesDateTime(Date.parse(o.observedAtUtc), lang).fullLabel}
                      </span>
                    </div>
                    {o.currentNote && (
                      <p className="mt-1">
                        <strong>{de ? 'Strömung:' : 'Current:'}</strong> {o.currentNote}
                      </p>
                    )}
                    {o.visibilityM !== null && (
                      <p>
                        <strong>{de ? 'Sichtweite:' : 'Visibility:'}</strong> {o.visibilityM} m
                      </p>
                    )}
                    {o.conditionsNote && <p>{o.conditionsNote}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: BRIEFING & LOKALE BEOBACHTUNGEN */}
      {showLegacyDetail && tab === 'briefing' && (
        <div className="flex flex-col gap-3 text-xs">
          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <h2 className="text-sm font-bold text-ink">{de ? 'Belegte Hinweise' : 'Evidenced notes'}</h2>
            <p className="mt-1 text-ink">
              {site.catalogEntry === 'listed'
                ? de
                  ? site.briefingDe
                  : site.briefingEn
                : de
                  ? 'Position aus den vorhandenen Quellen. Lage ungefähr.'
                  : 'Position from the available sources. Approximate location.'}
            </p>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <h3 className="text-sm font-bold text-ink">
              {de ? 'Eigene Beobachtung / Tauchbasis-Auskunft erfassen' : 'Log own observation / dive-centre briefing'}
            </h3>
            <p className="mt-0.5 text-[11px] text-muted">
              {de
                ? 'Bleibt strikt lokal auf deinem Gerät (IndexedDB). Keine Veröffentlichung.'
                : 'Stored locally on your device only (IndexedDB). Never published.'}
            </p>
            <form onSubmit={handleSaveObservation} className="mt-2.5 flex flex-col gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setObsOrigin('self')}
                  className={[
                    'flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold',
                    obsOrigin === 'self' ? 'border-accent bg-accent text-white' : 'border-line bg-page text-ink',
                  ].join(' ')}
                >
                  {de ? 'Eigene Beobachtung' : 'Own observation'}
                </button>
                <button
                  type="button"
                  onClick={() => setObsOrigin('dive_centre')}
                  className={[
                    'flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold',
                    obsOrigin === 'dive_centre' ? 'border-accent bg-accent text-white' : 'border-line bg-page text-ink',
                  ].join(' ')}
                >
                  {de ? 'Auskunft Tauchbasis' : 'Dive-centre info'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.5"
                  placeholder={de ? 'Tiefe (m, opt.)' : 'Depth (m, opt.)'}
                  value={obsDepth}
                  onChange={(e) => setObsDepth(e.target.value)}
                  className="rounded-lg border border-line bg-page px-2.5 py-1.5 text-ink"
                />
                <input
                  type="number"
                  step="1"
                  placeholder={de ? 'Sichtweite (m)' : 'Visibility (m)'}
                  value={obsVis}
                  onChange={(e) => setObsVis(e.target.value)}
                  className="rounded-lg border border-line bg-page px-2.5 py-1.5 text-ink"
                />
              </div>
              <input
                type="text"
                placeholder={de ? 'Strömung vor Ort (z. B. einlaufend mittel)' : 'Local current'}
                value={obsCurrent}
                onChange={(e) => setObsCurrent(e.target.value)}
                className="rounded-lg border border-line bg-page px-2.5 py-1.5 text-ink"
              />
              <input
                type="text"
                placeholder={de ? 'Gesehene Arten (optional)' : 'Species seen (optional)'}
                value={obsSpecies}
                onChange={(e) => setObsSpecies(e.target.value)}
                className="rounded-lg border border-line bg-page px-2.5 py-1.5 text-ink"
              />
              <textarea
                rows={2}
                placeholder={de ? 'Weitere Hinweise / Bedingungen' : 'Notes / conditions'}
                value={obsConditions}
                onChange={(e) => setObsConditions(e.target.value)}
                className="rounded-lg border border-line bg-page px-2.5 py-1.5 text-ink"
              />
              <button type="submit" className="rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white">
                {de ? 'Lokal speichern' : 'Save locally'}
              </button>
            </form>

            {observations.length > 0 && (
              <ul className="mt-3 space-y-2">
                {observations.map((o) => (
                  <li
                    key={o.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-line bg-page p-2"
                  >
                    <div>
                      <div className="font-semibold text-ink">
                        {o.origin === 'dive_centre'
                          ? de
                            ? 'Tauchbasis'
                            : 'Dive centre'
                          : de
                            ? 'Eigene Beobachtung'
                            : 'Own observation'}
                      </div>
                      <div className="text-[11px] text-muted">
                        {[
                          o.currentNote,
                          o.visibilityM ? `Sicht ${o.visibilityM} m` : '',
                          o.speciesNote,
                          o.conditionsNote,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={de ? 'Beobachtung löschen' : 'Delete observation'}
                      onClick={async () => {
                        await deleteLocalObservation(o.id)
                        setObservations(
                          await listLocalObservations().then((rows) =>
                            rows.filter((o) => o.siteId === site.siteId || siteKnownIds(site).includes(o.siteId ?? ''))
                          )
                        )
                      }}
                      className="rounded-lg p-1 text-muted hover:text-ink"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: MEINE TAUCHGÄNGE (Arbeitspaket E) */}
      {showLegacyDetail && tab === 'logbook' && (
        <div className="flex flex-col gap-3 text-xs">
          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  {de ? 'Private Tauchgänge (Garmin FIT & Manuell)' : 'Private dives (Garmin FIT & Manual)'}
                </h2>
                <p className="text-[11px] text-muted">
                  {de
                    ? '100 % lokal in IndexedDB. Kein Upload, keine Änderung am öffentlichen Katalog.'
                    : '100% local in IndexedDB. No upload, no public catalog edits.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportPrivate}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-page px-2.5 py-1 text-[11px] font-semibold text-ink"
              >
                <Download className="size-3.5" />
                {de ? 'JSON-Export' : 'Export JSON'}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white">
                <Upload className="size-4" />
                {de ? 'Garmin .FIT importieren' : 'Import Garmin .FIT'}
                <input
                  type="file"
                  accept=".fit,.FIT"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null
                    e.target.value = ''
                    void handleFitFile(file)
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setManualOpen((v) => !v)}
                className="rounded-xl border border-line bg-page px-3 py-2 text-xs font-semibold text-ink"
              >
                {de ? 'Manuell erfassen' : 'Manual entry'}
              </button>
            </div>

            {fitError && (
              <p className="mt-2 rounded-xl border border-red-600 bg-red-50 p-2 text-[11px] text-red-950">{fitError}</p>
            )}
            {fitStatus && (
              <p className="mt-2 inline-flex items-center gap-1 rounded-xl border border-emerald-600 bg-emerald-50 p-2 text-[11px] text-emerald-950">
                <CheckCircle2 className="size-3.5" /> {fitStatus}
              </p>
            )}

            {/* Vorschau vor dem Speichern */}
            {fitPreview && (
              <div className="mt-3 rounded-xl border-2 border-accent bg-page p-3">
                <div className="font-bold text-ink">
                  {de ? 'Vorschau vor dem Speichern:' : 'Preview before saving:'} {fitPreview.fileName}
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1.5 text-[11px]">
                  <div>
                    {de ? 'Start:' : 'Start:'}{' '}
                    {formatMaldivesDateTime(Date.parse(fitPreview.parsed.startedAtUtc), lang).fullLabel}
                  </div>
                  <div>
                    {de ? 'Dauer:' : 'Duration:'}{' '}
                    {fitPreview.parsed.durationSec !== null
                      ? `${Math.round(fitPreview.parsed.durationSec / 60)} min`
                      : '—'}
                  </div>
                  <div>
                    {de ? 'Max. Tiefe:' : 'Max depth:'}{' '}
                    {fitPreview.parsed.maxDepthM !== null ? `${fitPreview.parsed.maxDepthM} m` : '—'}
                  </div>
                  <div>
                    {de ? 'Mittlere Tiefe' : 'Mean depth'}{' '}
                    {fitPreview.parsed.avgDepthM == null ? '—' : fitPreview.parsed.avgDepthM + ' m'}
                  </div>
                  <div>
                    {de ? 'Min. Temp:' : 'Min temp:'}{' '}
                    {fitPreview.parsed.minTempC !== null ? `${fitPreview.parsed.minTempC} °C` : '—'}
                  </div>
                </div>
                <div className="mt-2">
                  <label className="block text-[11px] font-semibold text-ink">
                    {de ? 'Platz zuordnen (Oberflächenpunkt kann abweichen):' : 'Assign site (surface GPS may differ):'}
                  </label>
                  <select
                    value={fitPreview.selectedSiteId ?? ''}
                    onChange={(e) => setFitPreview({ ...fitPreview, selectedSiteId: e.target.value || null })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                  >
                    <option value="">{de ? 'Offen lassen (keine Zuordnung)' : 'Leave unassigned'}</option>
                    {fitPreview.suggestedSites.map(({ site: s, distKm }) => (
                      <option key={s.siteId} value={s.siteId}>
                        {s.name} ({distKm} km)
                      </option>
                    ))}
                    <option value={site.siteId}>
                      {site.name} ({de ? 'aktueller Platz' : 'current site'})
                    </option>
                  </select>
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={confirmSaveFit}
                    className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-white"
                  >
                    {de ? 'Zuordnung bestätigen & speichern' : 'Confirm & save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFitPreview(null)}
                    className="rounded-lg border border-line bg-surface px-3 py-1.5 font-semibold text-ink"
                  >
                    {de ? 'Abbrechen' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}

            {manualOpen && (
              <form
                onSubmit={handleManualDiveSave}
                className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-page p-3"
              >
                <label>
                  {de ? 'Beginn auf den Malediven' : 'Start in Maldives time'} (UTC+5)
                  <input
                    type="datetime-local"
                    required
                    value={manualStart}
                    onChange={(e) => setManualStart(e.target.value)}
                    className="block w-full rounded-lg border border-line bg-surface p-2 text-ink"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2 [&>input]:min-w-0">
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Max m"
                    value={manualDepth}
                    onChange={(e) => setManualDepth(e.target.value)}
                    className="rounded-lg border border-line bg-surface px-2 py-1.5 text-ink"
                  />
                  <input
                    type="number"
                    placeholder="Min"
                    value={manualDurMin}
                    onChange={(e) => setManualDurMin(e.target.value)}
                    className="rounded-lg border border-line bg-surface px-2 py-1.5 text-ink"
                  />
                  <input
                    type="number"
                    step="0.5"
                    placeholder="°C"
                    value={manualTemp}
                    onChange={(e) => setManualTemp(e.target.value)}
                    className="rounded-lg border border-line bg-surface px-2 py-1.5 text-ink"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder={de ? 'Eigene Notizen' : 'Private notes'}
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  className="rounded-lg border border-line bg-surface px-2 py-1.5 text-ink"
                />
                <button type="submit" className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-white">
                  {de ? 'Manuellen Tauchgang speichern' : 'Save manual dive'}
                </button>
              </form>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <h3 className="text-sm font-bold text-ink">
              {de
                ? `Meine Tauchgänge an diesem Platz (${siteDives.length})`
                : `My dives at this site (${siteDives.length})`}
            </h3>
            {dives.some(
              (d) => !d.siteId || !allSites.some((s) => s.siteId === d.siteId || siteKnownIds(s).includes(d.siteId ?? ''))
            ) && (
              <details className="my-2 rounded border border-line p-2">
                <summary>{de ? 'Offene Zuordnungen' : 'Unresolved links'}</summary>
                {dives
                  .filter(
                    (d) =>
                      !d.siteId || !allSites.some((s) => s.siteId === d.siteId || siteKnownIds(s).includes(d.siteId ?? ''))
                  )
                  .map((d) => (
                    <div key={d.id}>
                      {d.startedAtUtc} · {d.siteId ?? '—'}
                      {d.profileSamples?.length > 0 && <DiveProfile samples={d.profileSamples} de={de} />}
                    </div>
                  ))}
              </details>
            )}
            {siteDives.length === 0 ? (
              <p className="mt-1 text-muted">
                {de ? 'Noch kein privater Tauchgang zugeordnet.' : 'No private dives logged here yet.'}
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {siteDives.map((d) => (
                  <li key={d.id} className="rounded-xl border border-line bg-page p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink">
                        {formatMaldivesDateTime(Date.parse(d.startedAtUtc), lang).fullLabel}
                      </span>
                      <button
                        type="button"
                        aria-label={de ? 'Tauchgang löschen' : 'Delete dive'}
                        onClick={async () => {
                          await deleteLocalDive(d.id)
                          setDives(await listLocalDives())
                        }}
                        className="rounded p-1 text-muted hover:text-ink"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <div className="mt-1 text-[11px] text-muted">
                      {d.source === 'fit' && (de ? 'FIT-Zusammenfassung · ' : 'FIT summary · ')}
                      {d.maxDepthM !== null ? `Max ${d.maxDepthM} m` : de ? 'Tiefe —' : 'Depth —'} ·{' '}
                      {d.durationSec !== null ? `${Math.round(d.durationSec / 60)} min` : de ? 'Dauer —' : 'Time —'} ·{' '}
                      {d.minTempC !== null ? `${d.minTempC} °C` : 'Temp —'} ·{' '}
                      {d.source === 'fit' ? 'Garmin FIT' : de ? 'Manuell' : 'Manual'}
                    </div>
                    {d.profileSamples?.length > 0 && <DiveProfile samples={d.profileSamples} de={de} />}
                    {d.notes && <p className="mt-1 text-ink">{d.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function DiveProfile({ samples, de }: { samples: { tSec: number; depthM: number }[]; de: boolean }) {
  const duration = Math.max(1, samples[samples.length - 1].tSec)
  const deepest = samples.reduce((max, p) => Math.max(max, p.depthM), 0)
  const path = samples
    .map((p) => `${((p.tSec * 260) / duration).toFixed(2)},${((p.depthM * 78) / Math.max(1, deepest)).toFixed(2)}`)
    .join(' ')
  const label = de ? 'Tiefenprofil der Messpunkte' : 'Depth profile from samples'
  return (
    <figure className="mt-2 rounded-lg border border-line bg-surface p-2" data-testid="saved-profile">
      <figcaption className="text-xs font-semibold">{label}</figcaption>
      <svg viewBox="-2 -4 264 86" role="img" aria-label={label} className="mt-2 w-full text-accent">
        <path d="M0 0H260M0 39H260M0 78H260" stroke="currentColor" opacity=".25" />
        <polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <p className="flex justify-between text-[11px] text-muted">
        <span>0–{(duration / 60).toFixed(1)} min</span>
        <span>
          {samples.length} {de ? 'Messpunkte' : 'samples'} · max. {deepest} m
        </span>
      </p>
      <p className="mt-1 text-[11px] text-muted">
        {de
          ? 'Messpunkte können das Maximum der Zusammenfassung verfehlen.'
          : 'Samples may miss the maximum depth in the summary.'}
      </p>
    </figure>
  )
}
