// Arbeitspaket D · Tierwelt (GBIF / iNaturalist Research-grade + WoRMS)
import { haversineKm } from './catalog'
import type { MvSite, MvSpeciesEntry, MvSpeciesPayload } from './types'

export type MvSpeciesRadiusKm = 1 | 5 | 20

/** Prüft streng die lokale Radiusregel: Distanz + bekannte Ortsunsicherheit <= Radius. */
export function isWithinLocalRadius(
  distKm: number,
  uncertaintyM: number | null | undefined,
  radiusKm: number
): boolean {
  if (uncertaintyM === null || uncertaintyM === undefined || !Number.isFinite(uncertaintyM) || uncertaintyM < 0) {
    return false
  }
  return distKm + uncertaintyM / 1000 <= radiusKm
}

/** Prüft die Darstellungsregel für Saisonvergleiche: mind. 10 Beobachtungstage in mind. 2 Jahren. */
export function isSeasonComparisonAllowed(observationDays: number, yearsObserved: number): boolean {
  return observationDays >= 10 && yearsObserved >= 2
}

/** Dedupliziert Rohmeldungen über Herkunfts-ID / occurrenceID (kein Doppelzählen iNat + GBIF). */
export function deduplicateOccurrences<T extends { occurrenceID?: string; key?: string | number; originId?: string }>(
  rows: T[]
): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const r of rows) {
    const id = r.occurrenceID || r.originId || (r.key !== undefined ? `gbif:${r.key}` : '')
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(r)
  }
  return out
}

export interface EvaluatedSpeciesForSite {
  entry: MvSpeciesEntry
  scope: 'local' | 'regional' | 'national'
  scopeLabelDe: string
  scopeLabelEn: string
  matchedCount: number
  matchedDays: number
  lastMonth: string | null
  monthlyObservationDays: number[] | null
  seasonAllowed: boolean
  seasonNoteDe: string
  seasonNoteEn: string
}

function matchAtollKey(
  siteAtoll: string,
  regionalByAtoll: MvSpeciesEntry['regionalByAtoll']
): {
  yearsObserved: number
  monthlyObservationDays: number[] | null
  atollKey: string
  count: number
  observationDays: number
  lastMonth: string | null
} | null {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\batoll\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const target = norm(siteAtoll)
  const targetTokens = target.split(' ').filter((w) => w.length >= 3)
  for (const [key, val] of Object.entries(regionalByAtoll)) {
    const kl = norm(key)
    if (kl === target || target.includes(kl) || kl.includes(target)) {
      return { atollKey: key, ...val }
    }
    if (targetTokens.length > 0 && targetTokens.every((t) => kl.includes(t))) {
      return { atollKey: key, ...val }
    }
  }
  return null
}

export function evaluateSpeciesForSite(
  site: MvSite,
  payload: MvSpeciesPayload | null,
  radiusKm: MvSpeciesRadiusKm = 5,
  options?: { month?: number | null; group?: string | 'all' }
): EvaluatedSpeciesForSite[] {
  if (!payload || !Array.isArray(payload.species)) return []
  const pos = site.positions[0] ?? null
  const results: EvaluatedSpeciesForSite[] = []

  for (const entry of payload.species) {
    if (options?.group && options.group !== 'all' && entry.group !== options.group) continue
    if (entry.observationCount === 0) continue

    if (!entry.sensitive && pos && entry.localPoints.length > 0) {
      const localHits = entry.localPoints.filter(
        ([lat, lon, uncM, day]) =>
          /^\d{4}-\d{2}-\d{2}$/.test(day) &&
          isWithinLocalRadius(haversineKm(pos.lat, pos.lon, lat, lon), uncM, radiusKm)
      )
      if (localHits.length > 0) {
        const days = [...new Set(localHits.map((h) => h[3]))].sort()
        const seasonAllowed = isSeasonComparisonAllowed(days.length, new Set(days.map((day) => day.slice(0, 4))).size)
        const monthlyObservationDays = seasonAllowed
          ? Array.from({ length: 12 }, (_, i) => days.filter((day) => Number(day.slice(5, 7)) === i + 1).length)
          : null
        if (options?.month && !monthlyObservationDays?.[options.month - 1]) continue
        results.push({
          entry,
          scope: 'local',
          scopeLabelDe: `Umgebung ≤ ${radiusKm} km (inkl. Ortsunsicherheit)`,
          scopeLabelEn: `Within ≤ ${radiusKm} km (incl. uncertainty)`,
          matchedCount: localHits.length,
          matchedDays: days.length,
          monthlyObservationDays,
          lastMonth: days[days.length - 1].slice(0, 7),
          seasonAllowed,
          seasonNoteDe: seasonAllowed
            ? 'Darstellungsregel erfüllt (≥ 10 Beobachtungstage in ≥ 2 Jahren). Hängt von Beobachtungsaktivität ab.'
            : 'Zu wenige Beobachtungen für einen Saisonvergleich (Darstellungsregel: mind. 10 Tage in 2 Jahren).',
          seasonNoteEn: seasonAllowed
            ? 'Display rule met (≥ 10 observation days in ≥ 2 years). Depends on observer effort.'
            : 'Too few observations for seasonal comparison (display rule: ≥ 10 days in 2 years).',
        })
        continue
      }
    }

    const reg = matchAtollKey(site.atoll, entry.regionalByAtoll)
    if (reg && reg.count > 0) {
      const seasonAllowed =
        isSeasonComparisonAllowed(reg.observationDays, reg.yearsObserved) && !!reg.monthlyObservationDays
      const monthlyObservationDays = seasonAllowed ? reg.monthlyObservationDays : null
      if (options?.month && !monthlyObservationDays?.[options.month - 1]) continue
      results.push({
        entry,
        scope: 'regional',
        scopeLabelDe: entry.sensitive
          ? `Grobe Region (${reg.atollKey}, Schutz sensibler Art)`
          : `Grobe Region (${reg.atollKey}, nicht punktgenau am Platz)`,
        scopeLabelEn: entry.sensitive
          ? `Broad region (${reg.atollKey}, sensitive species protected)`
          : `Broad region (${reg.atollKey}, not site-pinpoint)`,
        matchedCount: reg.count,
        matchedDays: reg.observationDays,
        lastMonth: reg.lastMonth,
        monthlyObservationDays,
        seasonAllowed,
        seasonNoteDe: seasonAllowed
          ? 'Darstellungsregel erfüllt (≥ 10 Beobachtungstage in ≥ 2 Jahren). Keine Sichtungsgarantie.'
          : 'Zu wenige Beobachtungen für einen Saisonvergleich (Darstellungsregel: mind. 10 Tage in 2 Jahren).',
        seasonNoteEn: seasonAllowed
          ? 'Display rule met (≥ 10 observation days in ≥ 2 years). No sighting guarantee.'
          : 'Too few observations for seasonal comparison (display rule: ≥ 10 days in 2 years).',
      })
    }
  }

  return results.sort((a, b) => {
    if (a.scope !== b.scope) return a.scope === 'local' ? -1 : 1
    return b.matchedCount - a.matchedCount
  })
}
