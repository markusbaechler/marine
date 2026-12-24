import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, CloudDownload, Trash2 } from 'lucide-react'
import type { LatLon, Revier } from '../lib/geo'
import type { Waypoint } from '../lib/gpx'
import type { Lang } from '../lib/i18n'
import {
  bboxForRouteOrView,
  clearOfflinePack,
  downloadOfflinePack,
  getOfflinePackMeta,
  LAGO_OFFLINE_BBOX,
  type OfflinePackMeta,
} from '../lib/offlinePack'

interface OfflinePackCardProps {
  revier: Revier
  lang: Lang
  center?: LatLon
  waypoints?: Waypoint[]
  compact?: boolean
}

export function OfflinePackCard({
  revier,
  lang,
  center = { lat: 42.814, lon: 10.331 },
  waypoints = [],
  compact = false,
}: OfflinePackCardProps) {
  const de = lang === 'de'
  const packId = revier === 'lago' ? 'lago' : 'sea'
  const [meta, setMeta] = useState<OfflinePackMeta | null>(() => getOfflinePackMeta(packId))
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    setMeta(getOfflinePackMeta(packId))
  }, [packId])

  useEffect(() => () => abortRef.current?.abort(), [])

  const handleSave = async () => {
    if (busy) return
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setBusy(true)
    setProgress({ done: 0, total: 1 })
    try {
      const bbox = revier === 'lago' ? LAGO_OFFLINE_BBOX : bboxForRouteOrView(waypoints, center)
      const label =
        revier === 'lago'
          ? 'Lago Maggiore'
          : waypoints.length >= 2
            ? de ? 'Aktive Route' : 'Active route'
            : de ? 'Aktuelles Revier' : 'Current area'
      const saved = await downloadOfflinePack({
        id: packId,
        label,
        bbox,
        minZoom: 10,
        maxZoom: 12,
        maxTilePairs: 55,
        onProgress: (done, total) => setProgress({ done, total }),
        signal: ctrl.signal,
      })
      setMeta(saved)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const handleClear = async () => {
    await clearOfflinePack()
    setMeta(null)
  }

  const savedDate = meta
    ? new Date(meta.savedAt).toLocaleString(de ? 'de-CH' : 'en-GB', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  return (
    <div
      className={compact ? 'space-y-2.5' : 'rounded-3xl bg-surface p-4 shadow-xs space-y-3'}
      data-testid="offline-pack-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold tracking-tight text-ink">
            {de ? 'Offline-Paket' : 'Offline Pack'}
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {revier === 'lago'
              ? de
                ? 'Karten & Seezeichen für den gesamten Lago Maggiore ohne Netz.'
                : 'Charts & seamarks for all of Lake Maggiore offline.'
              : de
                ? 'Karten & Seezeichen für aktive Route oder aktuelles Revier.'
                : 'Charts & seamarks for active route or current area.'}
          </p>
        </div>
        {meta && !busy && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-good">
            <CheckCircle2 className="size-3.5" />
            {de ? 'Gespeichert' : 'Saved'}
          </span>
        )}
      </div>

      {busy && progress && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between font-mono-num text-xs text-muted">
            <span>{de ? 'Lade Kacheln …' : 'Downloading tiles…'}</span>
            <span className="font-semibold text-ink">
              {progress.done} / {progress.total} {de ? 'Kacheln' : 'tiles'}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {meta && !busy && (
        <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-3 py-2 text-xs">
          <span className="font-medium text-ink">
            {meta.label} · <span className="font-mono-num font-bold">{meta.tileCount}</span> {de ? 'Kacheln' : 'tiles'}
          </span>
          <span className="font-mono-num text-[11px] text-muted">{savedDate}</span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={busy}
          data-testid="offline-pack-download"
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent px-3.5 text-xs font-bold text-[var(--accent-fg)] shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          <CloudDownload className="size-4" />
          {revier === 'lago'
            ? de ? 'Lago Maggiore offline speichern' : 'Save Lake Maggiore offline'
            : de ? 'Revier / Route offline speichern' : 'Save area / route offline'}
        </button>
        {meta && !busy && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={de ? 'Cache leeren' : 'Clear cache'}
            data-testid="offline-pack-clear"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-surface-2 px-3 text-xs font-semibold text-muted transition-colors active:scale-95"
          >
            <Trash2 className="size-4" />
            {de ? 'Leeren' : 'Clear'}
          </button>
        )}
      </div>
    </div>
  )
}
