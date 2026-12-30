import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

test('Incomplete GBIF result does not replace a complete snapshot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'marine-gbif-'))
  try {
    mkdirSync(join(dir, 'public/data/mv'), { recursive: true })
    const dst = join(dir, 'public/data/mv/species-summary.json')
    writeFileSync(dst, 'original')
    const src = pathToFileURL(resolve('scripts/maldives/fetch-species-mv.mjs')).href
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
      globalThis.fetch=async url=>String(url).includes('gbif.org')
        ? (new URL(url).searchParams.get('offset')==='0'
          ? Response.json({count:301,offset:0,results:Array.from({length:300},(_,key)=>({key})),endOfRecords:false})
          : Response.json({count:301,offset:300,results:[],endOfRecords:false}))
        : new Response('',{status:503})
      await import('${src}')
    `,
      ],
      { cwd: dir, timeout: 10000 }
    )
    assert.notEqual(result.status, 0)
    assert.match(String(result.stderr), /GBIF incomplete: .*offset 300/)
    assert.equal(readFileSync(dst, 'utf8'), 'original')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
