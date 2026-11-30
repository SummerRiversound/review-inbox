import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DEFAULT_CONFIG } from '../shared/settings'

test('two saves of the same file at once both succeed and leave no temporary file behind', async () => {
  const home = await mkdtemp(join(tmpdir(), 'review-inbox-store-'))
  const before = process.env.PASEO_HOME
  process.env.PASEO_HOME = home
  try {
    const { loadSeen, saveSeen } = await import('../server/store')
    await Promise.all([saveSeen(DEFAULT_CONFIG, ['acme/web#1']), saveSeen(DEFAULT_CONFIG, ['acme/web#2'])])
    assert.ok(['acme/web#1', 'acme/web#2'].includes((await loadSeen(DEFAULT_CONFIG))?.[0] ?? ''))
    const left = await readdir(join(home, 'plugin-data', 'review-inbox'))
    assert.deepEqual(left.filter(f => f.endsWith('.tmp')), [])
  } finally {
    if (before === undefined) delete process.env.PASEO_HOME
    else process.env.PASEO_HOME = before
    await rm(home, { recursive: true, force: true })
  }
})
