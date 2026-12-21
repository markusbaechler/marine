// Exakter Google-Apps-Script-API-Client (kompatibel mit dem bestehenden bordbuch-Sheet)
import { getEnv } from './env'
import type { ApiEnvelope, Entry, EntryInput } from './types'

type WriteAction = 'create' | 'update' | 'delete'

function assertConfigured() {
  const cfg = getEnv()
  if (!cfg.isConfigured) {
    throw new Error('Logbuch-API nicht konfiguriert (VITE_API_URL und VITE_API_TOKEN fehlen).')
  }
  return cfg
}

async function parseEnvelope<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`Netzwerkfehler ${res.status} ${res.statusText}`)
  let body: ApiEnvelope<T>
  try {
    body = (await res.json()) as ApiEnvelope<T>
  } catch {
    throw new Error('Antwort konnte nicht gelesen werden (kein JSON).')
  }
  if (!body.ok) throw new Error(body.error || 'Unbekannter Fehler vom Server.')
  return body.data as T
}

const asString = (v: unknown) => String(v ?? '')
function asNumber(v: unknown): number | null {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function asDate(v: unknown): string {
  const s = String(v ?? '')
  if (!s) return ''
  if (!s.includes('T')) return s.slice(0, 10)
  const d = new Date(s)
  if (isNaN(d.getTime())) return s.slice(0, 10)
  const p = (n: number) => (n < 10 ? `0${n}` : String(n))
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function normalizeEntry(raw: Record<string, unknown>): Entry {
  return {
    id: asString(raw.id),
    createdAt: asString(raw.createdAt),
    updatedAt: asString(raw.updatedAt),
    date: asDate(raw.date),
    harborFrom: asString(raw.harborFrom),
    harborTo: asString(raw.harborTo),
    engineHours: asNumber(raw.engineHours),
    fuelLiters: asNumber(raw.fuelLiters),
    fuelCostChf: asNumber(raw.fuelCostChf),
    paidBy: asString(raw.paidBy),
    notes: asString(raw.notes),
    weatherTempC: asNumber(raw.weatherTempC),
    weatherWindKn: asNumber(raw.weatherWindKn),
    weatherWindDir: asNumber(raw.weatherWindDir),
    weatherDesc: asString(raw.weatherDesc),
  }
}

export async function list(): Promise<Entry[]> {
  const cfg = assertConfigured()
  const url = `${cfg.apiUrl}?action=list&token=${encodeURIComponent(cfg.apiToken)}`
  const res = await fetch(url, { method: 'GET' })
  const data = await parseEnvelope<Record<string, unknown>[]>(res)
  return data.map(normalizeEntry)
}

async function post<T>(action: WriteAction, payload: object): Promise<T> {
  const cfg = assertConfigured()
  const res = await fetch(cfg.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ token: cfg.apiToken, action, ...payload }),
  })
  return parseEnvelope<T>(res)
}

export async function create(input: EntryInput): Promise<Entry> {
  return normalizeEntry(await post<Record<string, unknown>>('create', input))
}

export async function update(id: string, changes: Partial<EntryInput>): Promise<Entry> {
  return normalizeEntry(await post<Record<string, unknown>>('update', { id, ...changes }))
}

export function remove(id: string): Promise<{ id: string; deleted: true }> {
  return post<{ id: string; deleted: true }>('delete', { id })
}

export const api = { list, create, update, remove }
