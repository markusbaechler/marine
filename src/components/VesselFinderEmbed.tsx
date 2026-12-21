import { useMemo, useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'

export interface VesselFinderView {
  lat: number
  lon: number
  zoom: number
}

/** Offizielle VesselFinder-Einbettung: https://www.vesselfinder.com/embed */
export const VESSELFINDER_EMBED_BASE = 'https://www.vesselfinder.com/aismap'
export const VESSELFINDER_REF = 'https://marine.mb73.ch/'

export function clampVfZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 9
  return Math.min(15, Math.max(3, Math.round(zoom)))
}

function wrapLon(lon: number): number {
  if (!Number.isFinite(lon)) return 0
  let l = lon
  while (l > 180) l -= 360
  while (l < -180) l += 360
  return l
}

export function buildVesselFinderEmbedUrl(view: VesselFinderView): string {
  const params = new URLSearchParams()
  params.set('zoom', String(clampVfZoom(view.zoom)))
  params.set('lat', view.lat.toFixed(4))
  params.set('lon', wrapLon(view.lon).toFixed(4))
  params.set('width', '100%')
  params.set('height', '100%')
  params.set('names', 'true')
  params.set('mmsi', 'undefined')
  params.set('imo', 'undefined')
  params.set('track', 'false')
  params.set('fleet', 'false')
  params.set('fleet_name', 'false')
  params.set('fleet_hide_old_positions', 'false')
  params.set('clicktoact', 'false')
  params.set('store_pos', 'false')
  params.set('ra', VESSELFINDER_REF)
  return `${VESSELFINDER_EMBED_BASE}?${params.toString()}`
}

export function buildVesselFinderLink(view: VesselFinderView): string {
  return `https://www.vesselfinder.com/?lat=${view.lat.toFixed(4)}&lon=${wrapLon(view.lon).toFixed(4)}&zoom=${clampVfZoom(view.zoom)}`
}

function fmtLat(lat: number): string {
  return `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}`
}
function fmtLon(lon: number): string {
  const l = wrapLon(lon)
  return `${Math.abs(l).toFixed(4)}° ${l >= 0 ? 'E' : 'W'}`
}

interface VesselFinderEmbedProps {
  /** Aktuelle Kartenmitte/Zoom unserer Seekarte (für die Synchronisierung) */
  getView: () => VesselFinderView
  /** Startansicht; Standard: getView() beim ersten Rendern */
  initialView?: VesselFinderView
  className?: string
}

/**
 * Offizielle, kostenlose VesselFinder-Live-AIS-Karte als iframe.
 * Das VesselFinder-Branding bleibt vollständig sichtbar (Nutzungsbedingungen der Einbettung).
 */
export function VesselFinderEmbed({ getView, initialView, className }: VesselFinderEmbedProps) {
  const [view, setView] = useState<VesselFinderView>(() => initialView ?? getView())
  const [reloadKey, setReloadKey] = useState(0)
  const src = useMemo(() => buildVesselFinderEmbedUrl(view), [view])

  const sync = () => {
    setView(getView())
    setReloadKey((k) => k + 1)
  }

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-md ${className ?? ''}`}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-ink">VesselFinder Live-AIS (weltweit)</div>
          <div className="truncate font-mono-num text-[11px] font-medium text-muted">
            {fmtLat(view.lat)} · {fmtLon(view.lon)} · Zoom {clampVfZoom(view.zoom)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={sync}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-accent px-2.5 text-xs font-semibold"
          >
            <RefreshCw className="size-3.5" />
            Auf Kartenmitte synchronisieren
          </button>
          <a
            href={buildVesselFinderLink(view)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-2.5 text-xs font-semibold text-ink"
          >
            <ExternalLink className="size-3.5" />
            In VesselFinder öffnen
          </a>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 bg-surface">
        <iframe
          key={`${src}#${reloadKey}`}
          title="VesselFinder Live-AIS-Karte"
          src={src}
          className="absolute inset-0 h-full w-full border-0"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="fullscreen"
        />
      </div>
      <div className="shrink-0 border-t border-line bg-surface px-3 py-1 text-[10px] font-medium text-muted">
        Daten und Karte: VesselFinder.com (offizielle Einbettung, kostenlos). Nur zur Information.
      </div>
    </div>
  )
}
