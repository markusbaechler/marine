// Hilfsfunktionen fuer 1-Tipp «Fahrt starten / beenden» -> Logbuch
import type { TripSummary } from '../hooks/useTripRecorder'
import type { LogbookPrefill } from '../screens/LogbuchScreen'
import type { WindNow } from './liveData'
import { cardinal } from './liveData'

export function formatElapsed(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`
}

export function buildTripLogbookPrefill(input: {
  summary: TripSummary
  elapsedSec: number
  windSnapshot?: WindNow | null
  pointCount: number
}): LogbookPrefill {
  const { summary, elapsedSec, windSnapshot, pointCount } = input
  const durationMin = Math.max(1, summary.durationMin || Math.round(elapsedSec / 60))
  const parts: string[] = []
  if (summary.distanceKm >= 0.1) {
    parts.push(`Distanz ${summary.distanceKm.toFixed(1).replace('.', ',')} km (${summary.distanceNm.toFixed(1).replace('.', ',')} sm)`)
  }
  parts.push(`Dauer ${durationMin} min`)
  if (summary.avgSpeedKn > 0.2) {
    parts.push(`Ø ${summary.avgSpeedKn.toFixed(1).replace('.', ',')} kn`)
  }
  if (windSnapshot) {
    parts.push(`Wind ${windSnapshot.windKn} kn ${cardinal(windSnapshot.directionDeg)} (Böen ${windSnapshot.gustKn} kn)`)
  }
  if (pointCount === 0) {
    parts.push('ohne GPS-Track')
  }
  return {
    harborFrom: summary.startHarbor || 'Ascona, Porto Patriziale',
    harborTo: summary.endHarbor || '',
    notes: parts.join(' · '),
  }
}
