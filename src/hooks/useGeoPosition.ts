import { useEffect, useRef, useState } from 'react'
import { INITIAL_MOTION, updateMotion, type MotionState } from '../lib/gpsMotion'

export interface GeoFix {
  lat: number
  lon: number
  accuracy: number
  speedKn: number | null
  speedKmh: number | null
  /** Kurs über Grund (COG) in Grad */
  heading: number | null
  timestamp: number
}

export type GeoStatus = 'idle' | 'watching' | 'denied' | 'unsupported' | 'error' | 'timeout'

export function useGeoPosition(enabled: boolean, keepAlive = false) {
  const [fix, setFix] = useState<GeoFix | null>(null)
  const [status, setStatus] = useState<GeoStatus>(enabled ? 'watching' : 'idle')
  const motionRef = useRef<MotionState>(INITIAL_MOTION)

  useEffect(() => {
    if (!enabled) {
      setStatus('idle')
      return
    }
    if (!('geolocation' in navigator)) {
      setStatus('unsupported')
      return
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      // Browser blockieren navigator.geolocation ausserhalb von HTTPS
      setStatus('unsupported')
      return
    }

    let watchId: number | null = null

    const start = () => {
      if (watchId != null) return
      setStatus((s) => (s === 'denied' ? s : 'watching'))
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude: lat, longitude: lon, accuracy, speed, heading } = pos.coords
          const ts = pos.timestamp || Date.now()
          const m = updateMotion(motionRef.current, { lat, lon, ts, accuracy, speedMs: speed, heading })
          motionRef.current = m
          setFix({
            lat,
            lon,
            accuracy: Math.round(accuracy),
            speedKn: m.speedKn,
            speedKmh: m.speedKmh,
            heading: m.cog,
            timestamp: ts,
          })
          setStatus('watching')
        },
        (err) => {
          if (err.code === 1) setStatus('denied')
          else if (err.code === 3) setStatus('timeout')
          else setStatus('error')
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
