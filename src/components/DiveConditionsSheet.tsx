import { Component, type ReactNode, useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Calendar, Check, CheckCircle2, Compass, Copy, MapPin, Navigation, Pencil, RefreshCw, ShieldAlert, Sparkles, Thermometer, Waves } from 'lucide-react'
import { BottomSheet } from './BottomSheet'
import { ReefSplitDiagram } from './ReefSplitDiagram'
import { entryText, siteCurrentText, siteDepthText, siteDifficultyText, siteTypeText } from '../lib/diveLabels'
import { distNm, formatDistance, type LatLon } from '../lib/geo'
import type { Lang } from '../lib/i18n'
import { bestMonthsForSite, findNearbyDiveSites, getCachedGlobalDiveSites, sourceLabel, type DiveSite } from '../lib/diveSites'
import {
  buildDivePlan,
  cardinalDirection,
  classifyAtollFlow,
  currentConfidence,
  fetchSiteCurrentForecast,
  getCurrentReport,
  saveCurrentReport,
  strengthMeta,
  type CurrentStrength,
  type SiteCurrentForecast,
  type SkipperCurrentReport,
  type VisibilityBand,
} from '../lib/oceanCurrents'

interface DiveConditionsSheetProps {
  site: DiveSite | null
  onClose: () => void
  onAddToRoute: (site: DiveSite) => void
  onSelectSite?: (site: DiveSite) => void
  allSites?: DiveSite[]
  userPos?: LatLon | null
  lang: Lang
}

const REPORT_DIRS: { labelDe: string; labelEn: string; deg: number }[] = [
  { labelDe: 'N', labelEn: 'N', deg: 0 },
  { labelDe: 'NO', labelEn: 'NE', deg: 45 },
  { labelDe: 'O', labelEn: 'E', deg: 90 },
  { labelDe: 'SO', labelEn: 'SE', deg: 135 },
  { labelDe: 'S', labelEn: 'S', deg: 180 },
  { labelDe: 'SW', labelEn: 'SW', deg: 225 },
  { labelDe: 'W', labelEn: 'W', deg: 270 },
  { labelDe: 'NW', labelEn: 'NW', deg: 315 },
]

const REPORT_STRENGTHS: CurrentStrength[] = ['weak', 'moderate', 'strong', 'very_strong']

const VISIBILITY_OPTS: { key: VisibilityBand; label: string }[] = [
  { key: 'gt20', label: '> 20 m' },
  { key: '10to20', label: '10–20 m' },
  { key: 'lt10', label: '< 10 m' },
]

function visLabel(v?: VisibilityBand): string {
  if (v === 'gt20') return '> 20 m'
  if (v === '10to20') return '10–20 m'
  if (v === 'lt10') return '< 10 m'
  return ''
}

function formatDayPill(isoDate: string, idx: number, lang: Lang): { top: string; num: string } {
  const safe = typeof isoDate === 'string' ? isoDate : ''
  const num = safe.slice(8, 10) || '–'
  if (idx === 0) return { top: lang === 'de' ? 'Heute' : 'Today', num }
  const d = new Date(safe + 'T12:00:00')
  const top = Number.isNaN(d.getTime())
    ? safe.slice(5, 7) || '–'
    : d.toLocaleDateString(lang === 'de' ? 'de-CH' : 'en-GB', { weekday: 'short' }).replace('.', '')
  return { top, num }
}

function formatAge(ts: number, lang: Lang): string {
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000))
  if (mins < 2) return lang === 'de' ? 'gerade eben' : 'just now'
  if (mins < 60) return lang === 'de' ? 'vor ' + mins + ' Min.' : mins + ' min ago'
  const hrs = Math.round(mins / 60)
  return lang === 'de' ? 'vor ' + hrs + ' Std.' : hrs + ' h ago'
}


function finiteNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

function safeFixed(v: unknown, digits: number, fallback = '–'): string {
  if (v == null) return fallback
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n.toFixed(digits) : fallback
}

class DiveSheetErrorBoundary extends Component<
  { siteKey: string; lang: Lang; onClose: () => void; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  componentDidUpdate(prev: { siteKey: string }) {
    if (prev.siteKey !== this.props.siteKey && this.state.hasError) {
      this.setState({ hasError: false })
    }
  }
  render() {
    if (this.state.hasError) {
      const de = this.props.lang === 'de'
      return (
        <BottomSheet open onClose={this.props.onClose} title={de ? 'Tauchplatz' : 'Dive site'}>
          <div className="space-y-3 rounded-3xl border border-[var(--bad-line)] bg-[var(--bad-bg)] p-4 text-sm text-[var(--bad-ink)]">
            <p className="font-semibold">
              {de ? 'Detailansicht konnte momentan nicht geladen werden.' : 'Could not render dive site details right now.'}
            </p>
            <button
              type="button"
              onClick={this.props.onClose}
              className="min-h-10 rounded-xl bg-surface px-4 text-xs font-bold text-ink"
            >
              {de ? 'Zurück zur Karte' : 'Back to chart'}
            </button>
          </div>
        </BottomSheet>
      )
    }
    return this.props.children
  }
}

// v53: Bedingungen/Briefing-Textblöcke im weltweiten Detail ausgeblendet, nicht gelöscht.
const SHOW_TEXT_SECTIONS = false

export function DiveConditionsSheet(props: DiveConditionsSheetProps) {
  if (!props.site) return null
  return (
    <DiveSheetErrorBoundary siteKey={props.site.id} lang={props.lang} onClose={props.onClose}>
      <DiveConditionsSheetInner {...props} site={props.site} />
    </DiveSheetErrorBoundary>
  )
}

function DiveConditionsSheetInner({
  site,
  onClose,
  onAddToRoute,
  onSelectSite,
  allSites,
  userPos,
  lang,
}: Omit<DiveConditionsSheetProps, 'site'> & { site: DiveSite }) {
  const [copiedGps, setCopiedGps] = useState(false)
  const [forecast, setForecast] = useState<SiteCurrentForecast | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [selectedDayIdx, setSelectedDayIdx] = useState(0)
  const [selectedHourOfDay, setSelectedHourOfDay] = useState<number | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportStrength, setReportStrength] = useState<CurrentStrength>('moderate')
  const [reportDir, setReportDir] = useState<number>(270)
  const [reportVis, setReportVis] = useState<VisibilityBand>('gt20')
  const [ownReport, setOwnReport] = useState<SkipperCurrentReport | null>(null)

  const load = (target: DiveSite, force = false) => {
    setLoading(true)
    setErr(null)
    fetchSiteCurrentForecast(target.lat, target.lon, { force })
      .then((data) => {
        setForecast(data)
        setSelectedDayIdx(0)
        const curTimeStr = typeof data?.current?.time === 'string' ? data.current.time : ''
        const curHour = Number(curTimeStr.slice(11, 13))
        setSelectedHourOfDay(Number.isFinite(curHour) ? curHour : 12)
      })
      .catch(() => {
        setErr(lang === 'de' ? 'Meeresdaten momentan nicht erreichbar.' : 'Ocean data currently unavailable.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (!site) {
      setForecast(null)
      setReportOpen(false)
      return
    }
    setOwnReport(getCurrentReport(site.id))
    setReportOpen(false)
    load(site, false)
  }, [site?.id])

  const daysList = Array.isArray(forecast?.days) ? forecast.days : []
  const selectedDay = daysList[selectedDayIdx] ?? daysList[0] ?? ''

  const dayHours = useMemo(() => {
    if (!forecast || !Array.isArray(forecast.hourly) || !selectedDay) return []
    return forecast.hourly.filter((p) => typeof p?.time === 'string' && p.time.startsWith(selectedDay)).slice(0, 24)
  }, [forecast, selectedDay])

  const activeHourIdx = useMemo(() => {
    if (!dayHours.length) return 0
    if (selectedHourOfDay != null && selectedHourOfDay < dayHours.length) return selectedHourOfDay
    return Math.min(12, dayHours.length - 1)
  }, [dayHours, selectedHourOfDay])

  const activePoint = useMemo(() => {
    if (selectedDayIdx === 0 && selectedHourOfDay == null && forecast) {
      return {
        velocityKn: forecast.current.velocityKn,
        velocityMs: forecast.current.velocityMs,
        directionDeg: forecast.current.directionDeg,
        strength: forecast.current.strength,
        waveHeightM: forecast.waveHeightM,
        sstC: forecast.sstC,
        time: forecast.current.time,
      }
    }
    const p = dayHours[activeHourIdx]
    if (p) return p
    if (forecast) {
      return {
        velocityKn: forecast.current.velocityKn,
        velocityMs: forecast.current.velocityMs,
        directionDeg: forecast.current.directionDeg,
        strength: forecast.current.strength,
        waveHeightM: forecast.waveHeightM,
        sstC: forecast.sstC,
        time: forecast.current.time,
      }
    }
    return null
  }, [forecast, dayHours, activeHourIdx, selectedDayIdx, selectedHourOfDay])

  const dayExtrema = useMemo(() => {
    if (!forecast?.tide?.extremaByDay || !selectedDay) return []
    return Array.isArray(forecast.tide.extremaByDay[selectedDay]) ? forecast.tide.extremaByDay[selectedDay] : []
  }, [forecast, selectedDay])

  const distLabel = useMemo(() => {
    if (!site || !userPos) return ''
    const nm = distNm(userPos, { lat: site.lat, lon: site.lon })
    return ' · ' + formatDistance(nm, 'sea')
  }, [site, userPos])

  if (!site) return null

  const meta = activePoint ? strengthMeta(activePoint.strength, lang) : strengthMeta('weak', lang)
  const dirCard = activePoint ? cardinalDirection(activePoint.directionDeg, lang) : '–'
  const atollFlow = activePoint && forecast?.tide ? classifyAtollFlow(finiteNum(activePoint.directionDeg), site.atollSide, forecast.tide.state, lang) : null
  const divePlan = activePoint ? buildDivePlan(site, finiteNum(activePoint.directionDeg), finiteNum(activePoint.velocityKn), lang) : null
  const conf = currentConfidence(site, lang)
  const rawHighlights = lang === 'de' ? site.highlightsDe : site.highlightsEn
  const highlights = Array.isArray(rawHighlights) ? rawHighlights : []

  const trendLabel =
    forecast?.flowTrend === 'increasing'
      ? lang === 'de' ? 'Nimmt zu' : 'Increasing'
      : forecast?.flowTrend === 'decreasing'
        ? lang === 'de' ? 'Lässt nach' : 'Easing'
        : lang === 'de' ? 'Hält an' : 'Holds'

  const tideStateLabel =
    forecast?.tide.state === 'rising'
      ? lang === 'de' ? 'Steigend' : 'Rising'
      : forecast?.tide.state === 'falling'
        ? lang === 'de' ? 'Fallend' : 'Falling'
        : lang === 'de' ? 'Stillwasser' : 'Slack'

  // SVG Chart Geometrie
  const W = 336
  const H = 124
  const PAD_X = 6
  const PAD_TOP = 22
  const PAD_BOT = 16
  const plotW = W - PAD_X * 2
  const plotH = H - PAD_TOP - PAD_BOT
  const maxKn = Math.max(1.5, ...dayHours.map((p) => p.velocityKn))
  const mslVals = dayHours.map((p) => p.seaLevelM).filter((v): v is number => v != null)
  const minMsl = mslVals.length ? Math.min(...mslVals) : 0
  const maxMsl = mslVals.length ? Math.max(...mslVals) : 1
  const mslSpan = Math.max(0.1, maxMsl - minMsl)
  const barStep = dayHours.length ? plotW / dayHours.length : plotW / 24
  const barW = Math.max(4, barStep - 3)

  const tideCurvePath = (() => {
    const pts: { x: number; y: number }[] = []
    dayHours.forEach((p, i) => {
      if (p.seaLevelM == null) return
      const x = PAD_X + i * barStep + barStep / 2
      const y = PAD_TOP + plotH - ((p.seaLevelM - minMsl) / mslSpan) * (plotH - 8) - 4
      pts.push({ x, y })
    })
    if (pts.length < 2) return ''
    return pts.map((pt, idx) => (idx === 0 ? 'M ' : 'L ') + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1)).join(' ')
  })()

  const handleSaveReport = () => {
    const saved = saveCurrentReport(site.id, reportStrength, reportDir, reportVis)
    setOwnReport(saved)
    setReportOpen(false)
  }

  const flowToneStyle =
    atollFlow?.tone === 'good'
      ? 'border-[var(--good-line)] bg-[var(--good-bg)] text-[var(--good-ink)]'
      : atollFlow?.tone === 'warn'
        ? 'border-[var(--warn-line)] bg-[var(--warn-bg)] text-[var(--warn-ink)]'
        : 'border-[var(--info-line)] bg-[var(--info-bg)] text-[var(--info-ink)]'

  const planToneStyle =
    divePlan?.level === 'good'
      ? 'border-[var(--good-line)] bg-[var(--good-bg)] text-[var(--good-ink)]'
      : divePlan?.level === 'warn'
        ? 'border-[var(--warn-line)] bg-[var(--warn-bg)] text-[var(--warn-ink)]'
        : 'border-[var(--bad-line)] bg-[var(--bad-bg)] text-[var(--bad-ink)]'

  return (
    <BottomSheet
      open={!!site}
      onClose={onClose}
      title={site.name}
      subtitle={site.region + distLabel}
      headerAction={
        <button
          type="button"
          onClick={() => load(site, true)}
          aria-label={lang === 'de' ? 'Aktualisieren' : 'Refresh'}
          className="grid size-10 place-items-center rounded-full border border-line bg-surface-2 text-ink"
        >
          <RefreshCw className={'size-4' + (loading ? ' animate-spin' : '')} />
        </button>
      }
    >
      <div className="space-y-3.5" data-testid="dive-conditions-sheet">
        {/* InDive-Stil: Typ-, Tiefen-, Level-, Strömungs-Badges & kopierbare GPS-Koordinaten */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-teal/30 bg-teal/10 px-2.5 py-1 text-[11px] font-bold text-teal">
              {siteTypeText(site, lang)}
            </span>
            <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 font-mono-num text-[11px] font-bold text-ink">
              {siteDepthText(site, lang)}
            </span>
            <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-ink">
              {siteDifficultyText(site, lang)}
            </span>
            <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-muted">
              {siteCurrentText(site, lang)}
            </span>
            {site.entry && (
              <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-muted">
                {entryText(site.entry, lang)}
              </span>
            )}
          </div>
          {site.indiveData && (
            <p className="text-[11px] text-muted" data-testid="indive-attribution">
              <a href={site.indiveUrl ?? 'https://indive.io'} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal hover:underline">
                Daten: InDive
              </a>
              {', '}
              <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer" className="underline">
                CC BY-NC-SA
              </a>
            </p>
          )}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-1.5">
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[11.5px] font-semibold text-ink">
              <MapPin className="size-3.5 text-teal" />
              {Math.abs(site.lat).toFixed(4)}° {site.lat >= 0 ? 'N' : 'S'}, {Math.abs(site.lon).toFixed(4)}° {site.lon >= 0 ? 'E' : 'W'}
              {site.country ? ` · ${site.country}` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                const txt = `${site.lat.toFixed(5)}, ${site.lon.toFixed(5)}`
                navigator.clipboard?.writeText(txt).catch(() => undefined)
                setCopiedGps(true)
                window.setTimeout(() => setCopiedGps(false), 1800)
              }}
              data-testid="dive-copy-gps"
              className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-[10.5px] font-bold text-teal active:scale-95"
            >
              {copiedGps ? <Check className="size-3" /> : <Copy className="size-3" />}
              <span>{copiedGps ? (lang === 'de' ? 'Kopiert' : 'Copied') : 'GPS'}</span>
            </button>
          </div>
        </div>

        {loading && !forecast && (
          <div className="rounded-3xl border border-line bg-surface-2 p-6 text-center text-sm text-muted">
            {lang === 'de' ? 'Lade Unterwasserströmungen & Gezeiten…' : 'Loading ocean currents & tides…'}
          </div>
        )}

        {err && !forecast && (
          <div className="rounded-3xl border border-[var(--bad-line)] bg-[var(--bad-bg)] p-4 text-sm font-medium text-[var(--bad-ink)]">
            {err}
          </div>
        )}

        {forecast && activePoint && (
          <>
            {/* Hero Current Card: Kompass + Staerke + Ein-/Ausstroemend + Konfidenz */}
            <div className="rounded-3xl border border-line bg-surface-2 p-4 shadow-xs">
              <div className="flex items-center gap-4">
                <div className="relative grid size-24 shrink-0 place-items-center">
                  <svg viewBox="0 0 100 100" className="size-24" aria-hidden="true">
                    <circle cx="50" cy="50" r="45" fill="var(--surface)" stroke="var(--line)" strokeWidth="2" />
                    <circle cx="50" cy="50" r="36" fill="none" stroke="var(--line)" strokeWidth="1" strokeDasharray="2 3" opacity="0.7" />
                    <text x="50" y="15" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--muted)">N</text>
                    <text x="88" y="53" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--muted)">{lang === 'de' ? 'O' : 'E'}</text>
                    <text x="50" y="92" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--muted)">S</text>
                    <text x="12" y="53" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--muted)">W</text>
                    <g transform={'rotate(' + Math.round(activePoint.directionDeg) + ' 50 50)'}>
                      <path
                        d="M50 22 L62 46 L54 46 L54 74 L46 74 L46 46 L38 46 Z"
                        fill={meta.color}
                        stroke="var(--ink)"
                        strokeOpacity="0.18"
                        strokeWidth="1"
                      />
                    </g>
                  </svg>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-2xl font-bold leading-none" style={{ color: meta.color }}>
                      {meta.label}
                    </span>
                    <span className="rounded-full bg-surface px-2 py-0.5 font-mono-num text-[11px] font-semibold text-muted">
                      {typeof activePoint.time === 'string' ? activePoint.time.slice(11, 16) : '–'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-ink">
                    {lang === 'de' ? 'Richtung ' : 'Toward '}
                    <span className="font-bold">{dirCard}</span>
                    <span className="font-mono-num text-muted"> ({Math.round(activePoint.directionDeg)}°)</span>
                  </div>
                  <div className="mt-0.5 font-mono-num text-xs font-semibold text-muted">
                    {safeFixed(activePoint.velocityKn, 1)} kn · {safeFixed(activePoint.velocityMs, 2)} m/s
                  </div>

                  {/* 4-Segment Konfidenz-Balken */}
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex items-center gap-1" aria-hidden="true">
                      {[1, 2, 3, 4].map((seg) => (
                        <span
                          key={seg}
                          className={'h-1.5 w-4 rounded-full ' + (seg <= conf.segments ? 'bg-teal' : 'bg-line')}
                        />
                      ))}
                    </div>
                    <span className="text-[10.5px] font-semibold text-muted">
                      {lang === 'de' ? 'Konfidenz: ' : 'Confidence: '}{conf.label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Ein-/Ausstroemend Badge */}
              {atollFlow && (
                <div className={'mt-3 rounded-2xl border px-3 py-2 text-xs ' + flowToneStyle}>
                  <span className="font-bold">{atollFlow.label}</span>
                  <span className="opacity-90"> · {atollFlow.detail}</span>
                </div>
              )}

              <div className="mt-2 text-[10px] leading-snug text-muted">
                {conf.note} ({forecast.source} · {formatAge(forecast.fetchedAt, lang)})
              </div>
            </div>

            {/* Splits am Riff (Nord-oben SVG-Diagramm, rotiert live mit gewaehlter Stunde) */}
            <ReefSplitDiagram
              site={site}
              directionDeg={activePoint.directionDeg}
              velocityKn={activePoint.velocityKn}
              strength={activePoint.strength}
              lang={lang}
            />

            {/* Dynamischer Tauchplan & Einstiegsempfehlung */}
            {/* v53: Textblöcke im Detail ausgeblendet (Wunsch Markus: nur grafisch); Code bleibt erhalten. */}
            {SHOW_TEXT_SECTIONS && divePlan && (              <div className="rounded-3xl border border-line bg-surface-2 p-4 shadow-xs" data-testid="dive-plan-card">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    {lang === 'de' ? 'Tauchplan für jetzt' : 'Dive plan for now'}
                  </span>
                  <span className={'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ' + planToneStyle}>
                    {divePlan.level === 'good' ? <CheckCircle2 className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                    {divePlan.badge}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed font-medium text-ink">
                  {divePlan.entryAdvice}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted">
                    {lang === 'de' ? 'Empfohlen:' : 'Gear:'}
                  </span>
                  {divePlan.recommendedGear.map((g) => (
                    <span key={g} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Spot-Briefing & Highlights */}
            {SHOW_TEXT_SECTIONS && (<div className="rounded-3xl border border-line bg-surface-2 p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                <Sparkles className="size-3.5 text-teal" />
                <span>{lang === 'de' ? 'Spot-Briefing & Highlights' : 'Site briefing & highlights'}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink">
                {lang === 'de' ? site.noteDe : site.noteEn}
              </p>
              {highlights.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {highlights.map((h) => (
                    <span key={h} className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink">
                      {h}
                    </span>
                  ))}
                </div>
              )}
            </div>)}


            {/* 2x2 Live-Bedingungen */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-line bg-surface-2 px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  {lang === 'de' ? 'Gezeiten' : 'Tide'}
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-sm font-bold text-ink">
                  <span>{tideStateLabel}</span>
                  {forecast.tide?.state === 'rising' && <ArrowUpRight className="size-4 text-teal" />}
                  {forecast.tide?.state === 'falling' && <ArrowDownRight className="size-4 text-warn" />}
                </div>
                <div className="mt-0.5 font-mono-num text-[11px] text-muted">
                  {forecast.tide?.state === 'rising' && forecast.tide?.nextHigh
                    ? (lang === 'de' ? 'Hoch ' : 'High ') + forecast.tide.nextHigh.hourLabel
                    : forecast.tide?.nextLow
                      ? (lang === 'de' ? 'Tief ' : 'Low ') + forecast.tide.nextLow.hourLabel
                      : '–'}
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-surface-2 px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  {lang === 'de' ? 'Verlauf' : 'Flow next'}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-ink">
                  <Compass className="size-4 text-accent" />
                  <span>{trendLabel}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-muted">
                  {lang === 'de' ? 'Nächste 6–9 Std.' : 'Next 6–9 hrs'}
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-surface-2 px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  {lang === 'de' ? 'Wassertemp.' : 'Water temp'}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-sm font-bold text-ink">
                  <Thermometer className="size-4 text-teal" />
                  <span>{activePoint.sstC != null ? safeFixed(activePoint.sstC, 1) + ' °C' : '–'}</span>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-surface-2 px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  {lang === 'de' ? 'Welle' : 'Waves'}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-sm font-bold text-ink">
                  <Waves className="size-4 text-accent" />
                  <span>{activePoint.waveHeightM != null ? safeFixed(activePoint.waveHeightM, 1) + ' m' : '–'}</span>
                </div>
              </div>
            </div>

            {/* 5-Tage-Auswahl + Gezeitenkurve & 24h-Stroemungsbalken */}
            <div className="rounded-3xl border border-line bg-surface-2 p-3.5">
              <div className="grid grid-cols-5 gap-1.5" role="tablist" aria-label={lang === 'de' ? '5-Tage-Vorschau' : '5-day forecast'}>
                {daysList.map((day, idx) => {
                  const pill = formatDayPill(day, idx, lang)
                  const active = idx === selectedDayIdx
                  return (
                    <button
                      key={day}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedDayIdx(idx)
                        const h0 = Number((typeof forecast.current?.time === 'string' ? forecast.current.time : '').slice(11, 13)); setSelectedHourOfDay(idx === 0 && Number.isFinite(h0) ? h0 : 12)
                      }}
                      className={
                        'flex flex-col items-center rounded-2xl py-1.5 text-center transition-colors ' +
                        (active ? 'bg-accent text-[var(--accent-fg)] shadow-xs' : 'bg-surface text-ink')
                      }
                    >
                      <span className="text-[10px] font-semibold leading-tight">{pill.top}</span>
                      <span className="font-mono-num text-xs font-bold">{pill.num}</span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-3">
                <svg viewBox={'0 0 ' + W + ' ' + H} className="h-32 w-full select-none" role="img" aria-label={lang === 'de' ? 'Gezeiten- und Strömungsverlauf' : 'Tide and current chart'}>
                  {dayHours.map((p, i) => {
                    const x = PAD_X + i * barStep + (barStep - barW) / 2
                    const barH = Math.max(8, (p.velocityKn / maxKn) * (plotH - 6))
                    const y = PAD_TOP + plotH - barH
                    const isSel = i === activeHourIdx
                    const bm = strengthMeta(p.strength, lang)
                    return (
                      <g key={p.time} onClick={() => setSelectedHourOfDay(i)} style={{ cursor: 'pointer' }}>
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx="3"
                          fill={bm.color}
                          fillOpacity={isSel ? 0.95 : 0.42}
                          stroke={isSel ? 'var(--ink)' : 'none'}
                          strokeWidth={isSel ? 1.5 : 0}
                        />
                      </g>
                    )
                  })}

                  {tideCurvePath && (
                    <path
                      d={tideCurvePath}
                      fill="none"
                      stroke="var(--ink)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.85"
                    />
                  )}

                  {dayHours[activeHourIdx]?.seaLevelM != null && (
                    <circle
                      cx={PAD_X + activeHourIdx * barStep + barStep / 2}
                      cy={PAD_TOP + plotH - ((dayHours[activeHourIdx].seaLevelM! - minMsl) / mslSpan) * (plotH - 8) - 4}
                      r="4"
                      fill="var(--surface)"
                      stroke="var(--ink)"
                      strokeWidth="2"
                    />
                  )}

                  {dayExtrema.slice(0, 4).map((ex) => {
                    const hr = Number((typeof ex.hourLabel === 'string' ? ex.hourLabel : '').slice(0, 2)); if (!Number.isFinite(hr)) return null
                    const x = Math.max(26, Math.min(W - 26, PAD_X + hr * barStep + barStep / 2))
                    const y = ex.type === 'H' ? 12 : H - 3
                    return (
                      <text
                        key={ex.time}
                        x={x}
                        y={y}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="700"
                        fill="var(--ink)"
                      >
                        {ex.type + ' ' + ex.hourLabel}
                      </text>
                    )
                  })}
                </svg>
                <div className="mt-1 flex items-center justify-between text-[10px] text-muted">
                  <span>{lang === 'de' ? 'Balken: Strömung · Linie: Gezeiten' : 'Bars: current · Line: tide'}</span>
                  <span>{lang === 'de' ? 'Balken antippen für Tauchplan' : 'Tap bar to update dive plan'}</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Eigene lokale Skipper-Meldung */}
        {ownReport && (
          <div className="rounded-2xl border border-[var(--info-line)] bg-[var(--info-bg)] px-3.5 py-2.5 text-xs text-[var(--info-ink)]">
            <span className="font-bold">{lang === 'de' ? 'Eigene Meldung: ' : 'Your report: '}</span>
            {strengthMeta(ownReport.strength, lang).label} · {lang === 'de' ? 'Richtung ' : 'toward '}
            {cardinalDirection(ownReport.directionDeg, lang)}
            {ownReport.visibility ? ' · ' + (lang === 'de' ? 'Sicht ' : 'Vis ') + visLabel(ownReport.visibility) : ''}
            {' (' + formatAge(ownReport.reportedAt, lang) + ')'}
          </div>
        )}

        {/* Inline-Formular fuer eigene Stroemungs- & Sichtmeldung */}
        {reportOpen && (
          <div className="space-y-3 rounded-3xl border border-line bg-surface-2 p-3.5">
            <div className="text-xs font-bold uppercase tracking-wider text-muted">
              {lang === 'de' ? 'Aktuelle Strömung & Sicht vor Ort melden' : 'Report live current & visibility'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {REPORT_STRENGTHS.map((st) => {
                const sm = strengthMeta(st, lang)
                const on = reportStrength === st
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReportStrength(st)}
                    className={'min-h-9 rounded-xl border px-2.5 text-xs font-bold ' + (on ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface text-ink')}
                  >
                    {sm.label}
                  </button>
                )
              })}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {REPORT_DIRS.map((d) => {
                const on = reportDir === d.deg
                return (
                  <button
                    key={d.deg}
                    type="button"
                    onClick={() => setReportDir(d.deg)}
                    className={'min-h-9 rounded-xl border text-xs font-bold ' + (on ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface text-ink')}
                  >
                    {lang === 'de' ? d.labelDe : d.labelEn}
                  </button>
                )
              })}
            </div>
            <div>
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                {lang === 'de' ? 'Sichtweite' : 'Visibility'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {VISIBILITY_OPTS.map((v) => {
                  const on = reportVis === v.key
                  return (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => setReportVis(v.key)}
                      className={'min-h-9 rounded-xl border text-xs font-bold ' + (on ? 'border-[var(--accent)] bg-accent text-[var(--accent-fg)]' : 'border-line bg-surface text-ink')}
                    >
                      {v.label}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSaveReport}
                className="min-h-10 flex-1 rounded-xl bg-accent px-4 text-xs font-bold text-[var(--accent-fg)]"
              >
                {lang === 'de' ? 'Meldung speichern' : 'Save report'}
              </button>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="min-h-10 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink"
              >
                {lang === 'de' ? 'Abbrechen' : 'Cancel'}
              </button>
            </div>
          </div>
        )}


        {/* Beste Saison (Jan–Dez) */}
        {(() => {
          const months = bestMonthsForSite(site)
          const labels = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
          if (!months.length) return null
          return (
            <div className="rounded-3xl border border-line bg-surface-2 p-3.5" data-testid="dive-season-bar">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                  <Calendar className="size-3.5 text-teal" />
                  {lang === 'de' ? 'Beste Saison (Jan–Dez)' : 'Best Season (Jan–Dec)'}
                </span>
                <span className="text-[11px] font-semibold text-teal">
                  {months.length === 12 ? (lang === 'de' ? 'Ganzjährig' : 'Year-round') : `${months.length} ${lang === 'de' ? 'Monate' : 'months'}`}
                </span>
              </div>
              <div className="grid grid-cols-12 gap-1">
                {labels.map((m, idx) => {
                  const peak = months.includes(idx + 1)
                  return (
                    <div
                      key={idx}
                      className={
                        'flex h-7 items-center justify-center rounded-lg text-[11px] font-bold ' +
                        (peak ? 'bg-teal text-white' : 'bg-surface text-muted/65')
                      }
                    >
                      {m}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })()}

        {/* v49: Abschnitt «Tierwelt & Highlights» entfernt (Wunsch Markus); Highlights und Notiz stehen weiter unter «Spot-Briefing & Highlights». */}

        {/* Tauchplätze in der Nähe */}
        {(() => {
          const cachedPool = getCachedGlobalDiveSites()
          const pool = allSites && allSites.length >= cachedPool.length && allSites.length > 0 ? allSites : cachedPool
          const nearby = findNearbyDiveSites(site, pool, 4)
          if (!nearby.length) return null
          return (
            <div className="rounded-3xl border border-line bg-surface-2 p-3.5" data-testid="dive-nearby-sites">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                {lang === 'de' ? 'Tauchplätze in der Nähe' : 'Nearby Dive Sites'}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {nearby.map(({ site: nb, distNm: dNm }) => (
                  <button
                    key={nb.id}
                    type="button"
                    onClick={() => onSelectSite?.(nb)}
                    className="flex flex-col items-start rounded-2xl border border-line bg-surface px-3 py-2 text-left transition-transform active:scale-[0.98]"
                  >
                    <span className="line-clamp-1 text-xs font-bold text-ink">{nb.name}</span>
                    <span className="mt-0.5 font-mono-num text-[10.5px] text-muted">
                      {dNm < 10 ? dNm.toFixed(1) : Math.round(dNm)} nm · {siteDepthText(nb, lang)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )
        })()}

        {/* Datenquelle */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-2 text-[11px]">
          <span className="font-semibold text-muted">
            {lang === 'de' ? 'Quelle: ' : 'Source: '}
            <strong className="text-ink">{sourceLabel(site.source, lang)}</strong>
          </span>

        </div>

        {/* Aktions-Buttons unten */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setReportOpen((v) => !v)}
            data-testid="dive-report-current"
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2 px-3 text-xs font-bold text-ink transition-transform active:scale-[0.98]"
          >
            <Pencil className="size-4 text-teal" />
            <span>{lang === 'de' ? 'Strömung melden' : 'Report current'}</span>
          </button>
          <button
            type="button"
            onClick={() => onAddToRoute(site)}
            data-testid="dive-add-to-route"
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-3 text-xs font-bold text-[var(--accent-fg)] shadow-xs transition-transform active:scale-[0.98]"
          >
            <Navigation className="size-4" />
            <span>{lang === 'de' ? 'Als Ziel zur Route' : 'Boat route'}</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
