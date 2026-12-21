import { useCallback, useState } from 'react'
import type { MaintOverrides } from '../lib/boat'

const STORAGE_KEY = 'marine:maintenance-v1'

function loadLog(): MaintOverrides {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as MaintOverrides) : {}
  } catch {
    return {}
  }
}

export function useMaintenanceLog() {
  const [log, setLog] = useState<MaintOverrides>(loadLog)

  const setDoneDate = useCallback((key: string, ym: string) => {
    setLog((prev: MaintOverrides) => {
      const next: MaintOverrides = { ...prev }
      if (!ym) delete next[key]
      else next[key] = ym.slice(0, 7)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  return { log, setDoneDate }
}
