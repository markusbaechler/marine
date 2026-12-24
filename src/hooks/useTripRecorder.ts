import { useCallback, useEffect, useState } from 'react'
import { haversineM, KM_TO_NM } from '../lib/geo'
import type { TrackPoint } from '../lib/gpx'
import { nearestHarborName } from '../lib/mapData'
import type { GeoFix } from './useGeoPosition'

const TRACK_KEY = 'marine:track-v1'
const STARTED_KEY = 'marine:track-started-v1'

export interface TripSummary {
  distanceM: number
  distanceKm: number
  distanceNm: number
  durationMin: number
  avgSpeedKn: number
  maxSpeedKn: number
  startHarbor: string | null
  endHarbor: string | null
}

function loadTrack(): TrackPoint[] {
  try {
    const raw = localStorage.getItem(TRACK_KEY)
    return raw ? (JSON.parse(raw) as TrackPoint[]) : []
  } catch {
    return []
  }
}

function loadStartedAt(): number | null {
  try {
    const raw = localStorage.getItem(STARTED_KEY)
    const n = raw ? Number(raw) : NaN
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

export function useTripRecorder(fix: GeoFix | null) {
  const [startedAt, setStartedAt] = useState<number | null>(loadStartedAt)
  const [recording, setRecording] = useState<boolean>(() => loadStartedAt() != null)
  const [points, setPoints] = useState<TrackPoint[]>(loadTrack)
  const [nowTs, setNowTs] = useState<number>(() => Date.now())

  useEffect(() => {
    try {
      localStorage.setItem(TRACK_KEY, JSON.stringify(points.slice(-1500)))
    } catch {}
  }, [points])

  useEffect(() => {
    try {
      if (startedAt != null) localStorage.setItem(STARTED_KEY, String(startedAt))
      else localStorage.removeItem(STARTED_KEY)
    } catch {}
  }, [startedAt])

  // Live-Sekundentakt waehrend aktiver Fahrt
  useEffect(() => {
    if (!recording) return
    setNowTs(Date.now())
    const id = window.setInterval(() => setNowTs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [recording])

  useEffect(() => {
    if (!recording || !fix) return
    setPoints((prev) => {
      const last = prev[prev.length - 1]
      if (last && haversineM(last.lat, last.lon, fix.lat, fix.lon) < 5) return prev
      return [...prev, { lat: fix.lat, lon: fix.lon, ts: fix.timestamp, speedKn: fix.speedKn }]
    })
  }, [recording, fix])

  const start = useCallback(() => {
    setPoints([])
    const ts = Date.now()
    setStartedAt(ts)
    setNowTs(ts)
    setRecording(true)
  }, [])

  const stop = useCallback(() => {
    setRecording(false)
    setStartedAt(null)
  }, [])

  const clear = useCallback(() => {
    setRecording(false)
    setStartedAt(null)
    setPoints([])
  }, [])

  let distanceM = 0
  let maxSpeedKn = 0
  for (let i = 1; i < points.length; i++) {
    distanceM += haversineM(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon)
    if (points[i].speedKn && (points[i].speedKn ?? 0) > maxSpeedKn) {
      maxSpeedKn = points[i].speedKn ?? 0
    }
  }
  const elapsedSec =
    recording && startedAt != null
      ? Math.max(0, Math.floor((nowTs - startedAt) / 1000))
      : points.length >= 2
        ? Math.max(0, Math.floor((points[points.length - 1].ts - points[0].ts) / 1000))
        : 0
  const durationMin = elapsedSec > 0 ? Math.max(1, Math.round(elapsedSec / 60)) : 0
  const distanceKm = distanceM / 1000
  const distanceNm = distanceKm * KM_TO_NM
  const avgSpeedKn = durationMin > 0 ? distanceNm / (durationMin / 60) : 0

  const summary: TripSummary = {
    distanceM,
    distanceKm,
    distanceNm,
    durationMin,
    avgSpeedKn,
    maxSpeedKn,
    startHarbor: points.length ? nearestHarborName(points[0].lat, points[0].lon) : null,
    endHarbor: points.length ? nearestHarborName(points[points.length - 1].lat, points[points.length - 1].lon) : null,
  }

  return { recording, points, summary, elapsedSec, startedAt, start, stop, clear }
}
