import { useEffect, useState } from 'react'

export function useWakeLock(active: boolean) {
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) {
      setLocked(false)
      return
    }
    let sentinel: WakeLockSentinel | null = null
    let cancelled = false

    const acquire = async () => {
      try {
        sentinel = await navigator.wakeLock.request('screen')
        if (!cancelled) setLocked(true)
        sentinel.addEventListener('release', () => {
          if (!cancelled) setLocked(false)
        })
      } catch {
        if (!cancelled) setLocked(false)
      }
    }

    acquire()
    const onVis = () => {
      if (document.visibilityState === 'visible' && !cancelled) acquire()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVis)
      sentinel?.release().catch(() => {})
    }
  }, [active])

  return locked
}
