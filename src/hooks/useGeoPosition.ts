import { useEffect, useRef, useState } from 'react'
import { MS_TO_KMH, MS_TO_KN, haversineM } from '../lib/geo'

export interface GeoFix {
  lat: number
  lon: number
  accuracy: number
  speedKn: number | null
  speedKmh: number | null
  heading: number | null
  timestamp: number
}

export type GeoStatus = 'idle' | 'watching' | 'denied' | 'unsupported' | 'error'

export function useGeoPosition(enabled: boolean, keepAlive = false) {
  const [fix, setFix] = useState<GeoFix | null>(null)
  const [status, setStatus] = useState<GeoStatus>(enabled ? 'watching' : 'idle')
  const prevRef = useRef<{ lat: number; lon: number; ts: number } | null>(null)

  useEffect(() => {
    if (!enabled) {
      setStatus('idle')
      return
    }
    if (!('geolocation' in navigator)) {
      setStatus('unsupported')
      return
    }

    let watchId: number | null = null

    const start = () => {
      if (watchId != null) return
      setStatus('watching')
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude: lat, longitude: lon, accuracy, speed, heading } = pos.coords
          const ts = pos.timestamp || Date.now()
          let speedMs = speed != null && Number.isFinite(speed) && speed >= 0 ? speed : null
          if (speedMs == null && prevRef.current) {
            const dt = (ts - prevRef.current.ts) / 1000
            if (dt > 0.5 && dt < 30) {
              const d = haversineM(prevRef.current.lat, prevRef.current.lon, lat, lon)
              if (d > 2) speedMs = d / dt
              else speedMs = 0
            }
          }
          prevRef.current = { lat, lon, ts }
          setFix({
            lat,
            lon,
            accuracy: Math.round(accuracy),
            speedKn: speedMs != null ? speedMs * MS_TO_KN : null,
            speedKmh: speedMs != null ? speedMs * MS_TO_KMH : null,
            heading: heading != null && Number.isFinite(heading) ? heading : null,
            timestamp: ts,
          })
          setStatus('watching')
        },
        (err) => {
          setStatus(err.code === 1 ? 'denied' : 'error')
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
      )
    }

    const stop = () => {
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId)
        watchId = null
      }
    }

    start()
    const onVis = () => {
      if (keepAlive) return
      if (document.visibilityState === 'hidden') stop()
      else start()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      stop()
    }
  }, [enabled, keepAlive])

  return { fix, status }
}
