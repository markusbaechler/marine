import { useCallback, useEffect, useState } from 'react'

export type DisplayMode = 'day' | 'dusk' | 'night'
const KEY = 'marine:mode'

function readInitial(): DisplayMode {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'day' || v === 'dusk' || v === 'night') return v
  } catch {}
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dusk'
    : 'day'
}

export function useThemeMode() {
  const [mode, setModeState] = useState<DisplayMode>(readInitial)

  useEffect(() => {
    document.documentElement.dataset.mode = mode
    try {
      localStorage.setItem(KEY, mode)
    } catch {}
  }, [mode])

  const cycleMode = useCallback(() => {
    setModeState((m) => (m === 'day' ? 'dusk' : m === 'dusk' ? 'night' : 'day'))
  }, [])

  return { mode, setMode: setModeState, cycleMode }
}
