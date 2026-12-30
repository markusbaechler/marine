#!/usr/bin/env node
// Entscheidungshistorie der 197 ursprünglich zurückgestellten Alt-IDs.
// Liest die eingefrorenen Stände aus der lokalen Git-Historie (nur lesen) und den aktuellen Stand.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'

const review = JSON.parse(readFileSync('scripts/maldives/review-input.json', 'utf8'))
const originalHolds = Object.entries(review.history)
  .filter(([, v]) => v[0] === 'hold')
  .map(([id]) => id)
assert.equal(originalHolds.length, 197)

const stages = [
  ['bb6b7aa', 'Erstprüfung Pilot (Paket A)'],
  ['39993ab', 'Unabhängige Abnahme'],
  ['a5c5687', 'Amtlicher ERA-MPA-Abgleich'],
]
const fromGit = (commit) =>
  new Map(
    JSON.parse(execFileSync('git', ['show', commit + ':public/data/mv/legacy-map.json'], { encoding: 'utf8' })).entries.map(
      (e) => [e.legacyId, e]
    )
  )
const loaded = stages.map(([commit, label]) => ({ commit, label, entries: fromGit(commit) }))
const current = new Map(
  JSON.parse(readFileSync('public/data/mv/legacy-map.json', 'utf8')).entries.map((e) => [e.legacyId, e])
)

const step = (stage, label, e) => ({
  stage,
  stageLabel: label,
  reviewDate: e.reviewDate,
  decision: e.decision,
  targetSiteId: e.targetSiteId ?? '',
  reason: e.reason,
  source: e.evidenceUrl,
})

const entries = originalHolds.map((id) => {
  const history = loaded.map(({ commit, label, entries }) => {
    const e = entries.get(id)
    assert(e, id + ' fehlt in ' + commit)
    return step(commit, label, e)
  })
  assert.equal(history[0].decision, 'hold', id + ' war ursprünglich nicht hold')
  const now = current.get(id)
  assert(now, id + ' fehlt im aktuellen Stand')
  const last = history[history.length - 1]
  if (now.decision !== last.decision || now.targetSiteId !== last.targetSiteId || now.reason !== last.reason) {
    history.push(step('aktuell', 'Räumliche Prüfung Schutzgebiet / Riff / Einstieg', now))
  }
  return {
    legacyId: id,
    legacyName: now.legacyName,
    originalDecision: 'hold',
    currentDecision: now.decision,
    currentTargetSiteId: now.targetSiteId ?? '',
    history,
  }
})

const out = {
  v: 1,
  region: 'MV',
  reviewDate: review.reviewDate,
  note: 'Alle 197 ursprünglich zurückgestellten Alt-IDs mit ursprünglichem Entscheid und jeder späteren Änderung (Datum, Grund, Quelle). Keine ID entfernt.',
  count: entries.length,
  entries,
}
writeFileSync('docs/maldives/legacy-history-197.json', JSON.stringify(out, null, 2) + '\n')
console.log({ count: entries.length, promoted: entries.filter((e) => e.currentDecision !== 'hold').length })
