import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BREACH_FIXES,
  DEFAULT_RADIUS_M,
  clampRadius,
  evalAnchor,
  nextBreachCount,
  type AnchorEval,
  type AnchorPoint,
  type AnchorStatus,
} from '../lib/anchor'
import { startAlarm, stopAlarm, unlockAlarm } from '../lib/alarmSound'
import type { GeoFix } from './useGeoPosition'

const STORAGE_KEY = 'marine:anchor-v1'

interface SavedAnchor {
  anchor: AnchorPoint | null
  radiusM: number
  watching: boolean
}

function loadSaved(): SavedAnchor {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { anchor: null, radiusM: DEFAULT_RADIUS_M, watching: false }
    const p = JSON.parse(raw) as Partial<SavedAnchor>
    const validAnchor =
      p.anchor && typeof p.anchor.lat === 'number' && typeof p.anchor.lon === 'number'
        ? { lat: p.anchor.lat, lon: p.anchor.lon, setAt: typeof p.anchor.setAt === 'number' ? p.anchor.setAt : Date.now() }
        : null
    return {
      anchor: validAnchor,
      radiusM: clampRadius(Number(p.radiusM ?? DEFAULT_RADIUS_M)),
      watching: Boolean(p.watching && validAnchor),
    }
  } catch {
    return { anchor: null, radiusM: DEFAULT_RADIUS_M, watching: false }
  }
}

export function useAnchorWatch(fix: GeoFix | null) {
  const init = loadSaved()
  const [anchor, setAnchor] = useState<AnchorPoint | null>(init.anchor)
  const [radiusM, setRadiusState] = useState<number>(init.radiusM)
  const [watching, setWatching] = useState<boolean>(init.watching)
  const [alarmActive, setAlarmActive] = useState<boolean>(false)
  const [acknowledged, setAcknowledged] = useState<boolean>(false)
  const [maxDistM, setMaxDistM] = useState<number>(0)
  const [driftTrail, setDriftTrail] = useState<[number, number][]>([])
  const [currentEval, setCurrentEval] = useState<AnchorEval | null>(null)
  const breachRef = useRef<number>(0)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ anchor, radiusM, watching }))
    } catch {}
  }, [anchor, radiusM, watching])

  useEffect(() => {
    if (!watching || !anchor || !fix) return
    const ev = evalAnchor(anchor, fix.lat, fix.lon, radiusM)
    setCurrentEval(ev)
    setMaxDistM((m) => Math.max(m, ev.distanceM))
    setDriftTrail((prev) => {
      const next: [number, number][] = [...prev, [fix.lon, fix.lat]]
      return next.length > 240 ? next.slice(next.length - 240) : next
    })

    const nextBreach = nextBreachCount(breachRef.current, ev.status === 'breach')
    breachRef.current = nextBreach

    if (ev.status !== 'breach') {
      if (acknowledged) setAcknowledged(false)
      if (alarmActive) {
        setAlarmActive(false)
        stopAlarm()
      }
    } else if (nextBreach >= BREACH_FIXES && !acknowledged && !alarmActive) {
      setAlarmActive(true)
      startAlarm()
      if ('vibrate' in navigator) {
        try {
          navigator.vibrate([400, 200, 400, 200, 600])
        } catch {}
      }
    }
  }, [watching, anchor, fix, radiusM, acknowledged, alarmActive])

  const drop = useCallback((lat: number, lon: number) => {
    unlockAlarm()
    breachRef.current = 0
    setAnchor({ lat, lon, setAt: Date.now() })
    setWatching(true)
    setAlarmActive(false)
    setAcknowledged(false)
    setMaxDistM(0)
    setDriftTrail([[lon, lat]])
  }, [])

  const lift = useCallback(() => {
    stopAlarm()
    breachRef.current = 0
    setWatching(false)
    setAnchor(null)
    setAlarmActive(false)
    setAcknowledged(false)
    setMaxDistM(0)
    setDriftTrail([])
    setCurrentEval(null)
  }, [])

  const acknowledge = useCallback(() => {
    stopAlarm()
    setAlarmActive(false)
    setAcknowledged(true)
  }, [])

  const setRadius = useCallback((m: number) => {
    setRadiusState(clampRadius(m))
  }, [])

  const status: AnchorStatus | 'idle' = !watching ? 'idle' : (currentEval?.status ?? 'ok')

  return {
    anchor,
    radiusM,
    watching,
    status,
    distanceM: currentEval?.distanceM ?? 0,
    maxDistM,
    driftTrail,
    alarmActive,
    drop,
    lift,
    setRadius,
    acknowledge,
  }
}
