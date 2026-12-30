// v49 · Strömung am Tauchplatz: jetzt (kn + Richtungspfeil), Verlauf 24 h, Gezeiten.
import { useEffect, useMemo, useState } from 'react'
import { Waves } from 'lucide-react'
import { formatMaldivesDateTime, type MvConditionsBundle } from '../../lib/mv/conditions'
import {
  channelRuleOfThumb,
  dayPrefix,
  setsTowardLabel,
  shortTime,
  summarizeSiteCurrent,
  tidePhaseLabel,
} from '../../lib/mv/siteCurrent'
import type { Lang } from '../../lib/i18n'

interface Props {
  cond: MvConditionsBundle | null
  loading: boolean
  hasPosition: boolean
  lang: Lang
  /** v50: Stunde des Zeitreglers unter dem Satellitenbild (0 = jetzt). */
  highlightOffset?: number
}

function Arrow({ deg, size = 28 }: { deg: number | null; size?: number }) {
  if (deg === null) return <span className="inline-block text-muted">–</span>
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ transform: `rotate(${Math.round(deg)}deg)` }}
      className="inline-block shrink-0"
    >
      <path d="M12 2.5 18.5 14h-4.2v7.5H9.7V14H5.5z" fill="currentColor" />
    </svg>
  )
}

export function MvSiteCurrentBox({ cond, loading, hasPosition, lang, highlightOffset = 0 }: Props) {
  const de = lang === 'de'
  const summary = useMemo(() => summarizeSiteCurrent(cond), [cond])
  const now = summary?.now ?? null
  const fetched = cond ? formatMaldivesDateTime(cond.fetchedAtUtcMs, lang) : null
  // Offline ohne fehlgeschlagenen Abruf (frischer Cache): trotzdem ehrlich als gespeicherten Stand mit Zeit kennzeichnen.
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  const showStored = Boolean(cond && cond.points.length > 0 && (cond.errorNote || (!online && cond.fromCache)))

  // Alle 3 Stunden, damit die Zeitbeschriftung auf 390 px nicht umbricht.
  const cols = summary ? summary.window.filter((_, i) => i % 3 === 0) : []
  const maxKn = Math.max(0.5, summary?.maxKn ?? 0)
  const hi = summary && summary.window.length ? Math.max(0, Math.min(summary.window.length - 1, Math.round(highlightOffset))) : -1
  const hiPoint = hi >= 0 ? summary!.window[hi] : null

  return (
    <section className="rounded-2xl border border-line bg-surface p-3.5 text-xs" data-testid="mv-site-current">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
          <Waves className="size-4 text-accent" />
          {de ? 'Strömung am Tauchplatz' : 'Current at the dive site'}
        </h2>
        {now && (
          <span className="text-[11px] text-muted">
            {de ? 'Stand' : 'As of'} {shortTime(now.utcMs, lang)}
          </span>
        )}
      </div>

      {!hasPosition && (
        <p className="mt-2 text-muted">{de ? 'Keine Position für diesen Platz – keine Strömungsdaten.' : 'No position for this site – no current data.'}</p>
      )}
      {hasPosition && loading && !cond && <p className="mt-2 text-muted">{de ? 'Lade Strömung und Gezeiten…' : 'Loading current and tides…'}</p>}
      {hasPosition && cond && cond.points.length === 0 && (
        <p className="mt-2 rounded-xl border border-amber-600 bg-amber-50 p-2 text-[11px] text-amber-950">
          {de
            ? 'Strömungsdaten nicht verfügbar (kein Netz und kein gespeicherter Stand).'
            : 'Current data unavailable (no network and no saved data).'}
        </p>
      )}

      {summary && now && (
        <>
          {showStored && fetched && (
            <p className="mt-2 rounded-xl border border-amber-600 bg-amber-50 p-2 text-[11px] text-amber-950" data-testid="mv-site-current-stored">
              {de ? 'Gespeicherter Stand vom ' : 'Saved data from '} {fetched.fullLabel}
              {cond?.errorNote ? (de ? ' – Netzabruf fehlgeschlagen.' : ' – network request failed.') : de ? ' – offline, keine neuen Daten.' : ' – offline, no new data.'}
            </p>
          )}

          {/* Jetzt */}
          <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-line bg-page p-2.5" data-testid="mv-site-current-now">
            <div className="grid size-12 place-items-center rounded-full border border-line bg-surface text-accent">
              <Arrow deg={now.currentKn !== null && now.currentKn > 0 ? now.currentDirToDeg : null} size={32} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">{de ? 'Jetzt' : 'Now'}</div>
              <div className="text-xl font-bold leading-tight text-ink">
                {now.currentKn !== null ? `${now.currentKn.toFixed(1)} kn` : de ? 'Keine Daten' : 'No data'}
              </div>
              <div className="text-[12px] font-semibold text-ink">
                {now.currentKn !== null
                  ? setsTowardLabel(now.currentDirToDeg, lang) ?? ''
                  : de
                    ? 'Keine Strömungsdaten für diese Stunde'
                    : 'No current data for this hour'}
              </div>
            </div>
          </div>

          {/* Verlauf 24 h */}
          {cols.length > 0 && summary.hasCurrent && (
            <div className="mt-3" data-testid="mv-site-current-forecast">
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] font-semibold text-ink">{de ? 'Nächste 24 Stunden' : 'Next 24 hours'}</span>
                <span className="text-[10px] text-muted">{de ? 'Pfeil = Richtung, in die es setzt' : 'Arrow = direction it sets toward'}</span>
              </div>
              <div className="mt-1.5 flex items-end gap-[3px]" aria-hidden="true">
                {summary.window.map((p, i) => (
                  <div
                    key={p.utcMs}
                    data-testid={i === hi ? 'mv-site-current-bar-selected' : undefined}
                    className={`flex-1 rounded-t ${i === hi ? 'bg-amber-500 ring-1 ring-amber-700' : 'bg-accent/70'}`}
                    style={{ height: `${p.currentKn === null ? 2 : Math.max(3, (p.currentKn / maxKn) * 36)}px`, opacity: p.currentKn === null ? 0.25 : 1 }}
                  />
                ))}
              </div>
              <div className="mt-1 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
                {cols.map((p) => (
                  <div key={p.utcMs} className="flex flex-col items-center text-center">
                    <span className="text-accent">
                      <Arrow deg={p.currentKn !== null && p.currentKn > 0 ? p.currentDirToDeg : null} size={13} />
                    </span>
                    <span className="text-[10px] font-semibold text-ink">{p.currentKn !== null ? p.currentKn.toFixed(1) : '–'}</span>
                    <span className="whitespace-nowrap text-[9px] text-muted">{shortTime(p.utcMs, lang).replace(' Uhr', '').replace(':', '.')}</span>
                  </div>
                ))}
              </div>
              {hiPoint && hi > 0 && (
                <div className="mt-1 text-[10px] font-semibold text-amber-700" data-testid="mv-site-current-selected">
                  {de ? 'Regler: ' : 'Slider: '}
                  {dayPrefix(hiPoint.utcMs, summary.window[0].utcMs, lang)}
                  {shortTime(hiPoint.utcMs, lang)} · {hiPoint.currentKn !== null ? `${hiPoint.currentKn.toFixed(1)} kn` : de ? 'keine Daten' : 'no data'}
                  {hiPoint.currentKn ? ` · ${setsTowardLabel(hiPoint.currentDirToDeg, lang) ?? ''}` : ''}
                </div>
              )}
              <div className="mt-0.5 text-[10px] text-muted">{de ? 'Balken: stündlich · Zahlen und Pfeile: alle 3 Stunden (MVT)' : 'Bars: hourly · numbers and arrows: every 3 hours (MVT)'}</div>
            </div>
          )}

          {/* Gezeiten */}
          {summary.hasSeaLevel && (
            <div className="mt-3 rounded-xl border border-line bg-page p-2.5" data-testid="mv-site-tides">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">{de ? 'Gezeiten (Modell)' : 'Tides (model)'}</div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-semibold text-ink">
                <span>
                  {de ? 'Hochwasser' : 'High tide'}:{' '}
                  {summary.nextHigh
                    ? `${dayPrefix(summary.nextHigh.utcMs, now.utcMs, lang)}${shortTime(summary.nextHigh.utcMs, lang)}`
                    : '–'}
                </span>
                <span>
                  {de ? 'Niedrigwasser' : 'Low tide'}:{' '}
                  {summary.nextLow
                    ? `${dayPrefix(summary.nextLow.utcMs, now.utcMs, lang)}${shortTime(summary.nextLow.utcMs, lang)}`
                    : '–'}
                </span>
              </div>
              {tidePhaseLabel(summary.phase, lang) && <div className="mt-0.5 text-[11px] text-ink">{tidePhaseLabel(summary.phase, lang)}</div>}
              {channelRuleOfThumb(summary.phase, lang) && (
                <p className="mt-1 text-[11px] text-muted">{channelRuleOfThumb(summary.phase, lang)}</p>
              )}
              {summary.tides.filter((t) => t.utcMs >= now.utcMs).length > 2 && (
                <p className="mt-1 text-[10px] text-muted">
                  {de ? 'Danach: ' : 'Then: '}
                  {summary.tides
                    .filter((t) => t.utcMs >= now.utcMs)
                    .slice(2, 5)
                    .map(
                      (t) =>
                        `${t.kind === 'high' ? 'HW' : de ? 'NW' : 'LW'} ${dayPrefix(t.utcMs, now.utcMs, lang)}${shortTime(t.utcMs, lang)}`
                    )
                    .join(' · ')}
                </p>
              )}
            </div>
          )}

          <p className="mt-2 text-[10px] leading-snug text-muted">
            {de
              ? 'Modelldaten (Météo-France SMOC, Raster ~8 km) für die Meeresoberfläche. Lokale Strömungen an Riff und Kanal (Kandu) können deutlich stärker sein und anders laufen. Gezeitenzeiten aus dem Modell, ±1 h.'
              : 'Model data (Météo-France SMOC, ~8 km grid) for the sea surface. Local currents at reefs and channels (kandu) can be much stronger and run differently. Tide times from the model, ±1 h.'}
            {fetched && !showStored ? ` · ${de ? 'Abgerufen' : 'Fetched'} ${fetched.dateLabel}, ${fetched.timeLabel}` : ''}
          </p>
        </>
      )}
    </section>
  )
}
