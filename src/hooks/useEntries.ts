import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { getEnv } from '../lib/env'
import type { Entry, EntryInput } from '../lib/types'

export function useEntries() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const configured = getEnv().isConfigured

  const reload = useCallback(async () => {
    if (!getEnv().isConfigured) {
      setEntries([])
      setError(null)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const list = await api.list()
      setEntries(list)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Laden')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const createEntry = useCallback(async (input: EntryInput) => {
    const created = await api.create(input)
    setEntries((prev) => [created, ...prev])
    return created
  }, [])

  const updateEntry = useCallback(async (id: string, changes: Partial<EntryInput>) => {
    const updated = await api.update(id, changes)
    setEntries((prev) => prev.map((e) => (e.id === id ? updated : e)))
    return updated
  }, [])

  const deleteEntry = useCallback(async (id: string) => {
    await api.remove(id)
    setEntries((prev) => prev.filter((e) => e.id !== id))
  }, [])

  return { entries, loading, error, configured, reload, createEntry, updateEntry, deleteEntry }
}
