// Env-Handling (Build-Zeit VITE_* Secrets + optionaler localStorage-Override)

const RUNTIME_KEY = 'marine:apiConfig'

interface RuntimeApiConfig {
  apiUrl?: string
  apiToken?: string
  waterTempUrl?: string
  aisRelayUrl?: string
}

export function getRuntimeConfig(): RuntimeApiConfig {
  try {
    const raw = localStorage.getItem(RUNTIME_KEY)
    return raw ? (JSON.parse(raw) as RuntimeApiConfig) : {}
  } catch {
    return {}
  }
}

export function saveRuntimeConfig(cfg: RuntimeApiConfig): void {
  try {
    localStorage.setItem(RUNTIME_KEY, JSON.stringify(cfg))
  } catch {
    // ignore storage errors
  }
}

export function getEnv() {
  const rt = typeof localStorage !== 'undefined' ? getRuntimeConfig() : {}
  const apiUrl = (rt.apiUrl?.trim() || import.meta.env.VITE_API_URL?.trim() || '')
  const apiToken = (rt.apiToken?.trim() || import.meta.env.VITE_API_TOKEN?.trim() || '')
  const waterTempUrl = (rt.waterTempUrl?.trim() || import.meta.env.VITE_WATERTEMP_URL?.trim() || '')
  const aisRelayUrl = (rt.aisRelayUrl?.trim() || '')
  return {
    apiUrl,
    apiToken,
    waterTempUrl,
    aisRelayUrl,
    isConfigured: Boolean(apiUrl && apiToken),
  }
}
