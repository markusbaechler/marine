import { afterEach, expect, it, vi } from 'vitest'
import { fetchViewportCurrentGrid } from './oceanCurrents'
import {
  consumeOpenMeteoBudget,
  getOpenMeteoBudgetUsage,
  resetOpenMeteoBudgetForTests,
} from './mv/conditions'

const bounds = (west: number) => ({ south: 2, north: 3, west, east: west + 1 })

function simulatedMarine() {
  const requests: number[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const u = new URL(url)
    expect(u.hostname).toBe('marine-api.open-meteo.com')
    const lat = u.searchParams.get('latitude')!.split(',')
    expect(u.searchParams.get('longitude')!.split(',')).toHaveLength(lat.length)
    requests.push(lat.length)
    return Response.json(lat.map(() => ({
      hourly_units: { ocean_current_velocity: 'km/h', ocean_current_direction: '°' },
      hourly: { time: ['2026-12-28T12:00'], ocean_current_velocity: [1.852], ocean_current_direction: [90] },
    })))
  })
  return requests
}

afterEach(() => {
  resetOpenMeteoBudgetForTests()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('loads the wide overview with a fresh budget and reuses it after the budget fills', async () => {
  const requests = simulatedMarine()
  const wide = await fetchViewportCurrentGrid(bounds(70), { zoom: 6 })
  expect(requests).toEqual([25])
  expect(wide.cells.filter(cell => cell.valid)).toHaveLength(25)
  expect(wide.cells[12]).toMatchObject({ lat: 2.5, lon: 70.5, velocityKn: 1 })
  expect(consumeOpenMeteoBudget(5).allowed).toBe(true)
  expect(await fetchViewportCurrentGrid(bounds(70), { zoom: 6 })).toBe(wide)
  expect(requests).toEqual([25])
  expect(getOpenMeteoBudgetUsage().minute).toBe(30)
})

it('uses the wide grid for large extents even at a higher zoom', async () => {
  const requests = simulatedMarine()
  await fetchViewportCurrentGrid({ ...bounds(71), north: 9 }, { zoom: 10 })
  expect(requests).toEqual([25])
})

it('keeps a regional view small and loads a wide view within the remaining allowance', async () => {
  const requests = simulatedMarine()
  await fetchViewportCurrentGrid(bounds(72), { zoom: 10 })
  await fetchViewportCurrentGrid(bounds(73), { zoom: 6 })
  expect(requests).toEqual([9, 9])
  expect(getOpenMeteoBudgetUsage().minute).toBe(18)
})

it('sends nothing when nine units no longer fit and recovers after one minute', async () => {
  vi.useFakeTimers()
  const requests = simulatedMarine()
  expect(consumeOpenMeteoBudget(22).allowed).toBe(true)
  await expect(fetchViewportCurrentGrid(bounds(74), { zoom: 5 })).rejects.toThrow(/429/)
  expect(requests).toEqual([])
  vi.advanceTimersByTime(60_001)
  await fetchViewportCurrentGrid(bounds(74), { zoom: 5 })
  expect(requests).toEqual([25])
})

it('honours a real service backoff on a different viewport even if a smaller grid fits', async () => {
  const service = vi.fn(async () => new Response(null, { status: 429, headers: { 'Retry-After': '120' } }))
  vi.stubGlobal('fetch', service)
  vi.useFakeTimers()
  await expect(fetchViewportCurrentGrid(bounds(75), { zoom: 10 })).rejects.toThrow(/429/)
  vi.advanceTimersByTime(61_000)
  await expect(fetchViewportCurrentGrid(bounds(76), { zoom: 5 })).rejects.toThrow(/429/)
  expect(service).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(60_000)
  await expect(fetchViewportCurrentGrid(bounds(76), { zoom: 5 })).rejects.toThrow(/429/)
  expect(service).toHaveBeenCalledTimes(2)
})
