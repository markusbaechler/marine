// Wassertemperatur Lago Maggiore via Apps-Script-Proxy (Alplakes) + Saison-Schätzung
import { getEnv } from './env'
import { estimateWaterTemp } from './liveData'

export async function fetchWaterTempViaProxy(): Promise<number | null> {
  const url = getEnv().waterTempUrl
  if (!url) return null
  try {
    const res = await fetch(`${url}?type=watertemp`)
    if (!res.ok) return null
    const d = (await res.json()) as { ok?: boolean; value?: number }
    return d.ok && typeof d.value === 'number' ? d.value : null
  } catch {
    return null
  }
}

export async function getWaterTemp(): Promise<{ value: number; source: 'alplakes' | 'estimate' }> {
  const live = await fetchWaterTempViaProxy()
  return live != null
    ? { value: live, source: 'alplakes' }
    : { value: estimateWaterTemp(), source: 'estimate' }
}
