import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DEFAULT_CONFIG } from '../shared/settings'

test('two saves of the same file at once both succeed and leave no temporary file behind', async () => {
  const home = await mkdtemp(join(tmpdir(), 'review-inbox-store-'))
  const before = process.env.PASEO_HOME
  process.env.PASEO_HOME = home
  try {
    const { loadShown, saveShown } = await import('../server/store')
    await Promise.all([saveShown(DEFAULT_CONFIG, { reviews: ['acme/web#1'] }), saveShown(DEFAULT_CONFIG, { reviews: ['acme/web#2'] })])
    assert.ok(['acme/web#1', 'acme/web#2'].includes((await loadShown(DEFAULT_CONFIG))?.reviews?.[0] ?? ''))
    const left = await readdir(join(home, 'plugin-data', 'review-inbox'))
    assert.deepEqual(left.filter(f => f.endsWith('.tmp')), [])
  } finally {
    if (before === undefined) delete process.env.PASEO_HOME
    else process.env.PASEO_HOME = before
    await rm(home, { recursive: true, force: true })
  }
})

test('notes are kept beside the lists, start empty, and a file that cannot be read is reported rather than taken as empty', async () => {
  const home = await mkdtemp(join(tmpdir(), 'review-inbox-store-'))
  const before = process.env.PASEO_HOME
  process.env.PASEO_HOME = home
  try {
    const { loadNotes, saveNotes } = await import('../server/store')
    assert.deepEqual(await loadNotes(DEFAULT_CONFIG), {})
    await saveNotes(DEFAULT_CONFIG, { 'o/r#1': { text: 'ask Ann', savedAt: 1, until: 2, mark: 'h1' } })
    assert.deepEqual(await loadNotes(DEFAULT_CONFIG), { 'o/r#1': { text: 'ask Ann', savedAt: 1, until: 2, mark: 'h1' } })
    const [file] = (await readdir(join(home, 'plugin-data', 'review-inbox'))).filter(f => f.startsWith('notes-'))
    await writeFile(join(home, 'plugin-data', 'review-inbox', file!), '{"o/r#1": ')
    assert.equal(await loadNotes(DEFAULT_CONFIG), undefined)
  } finally {
    if (before === undefined) delete process.env.PASEO_HOME
    else process.env.PASEO_HOME = before
    await rm(home, { recursive: true, force: true })
  }
})

test('my buttons are read from actions.json beside the lists: none without the file, its text once written, and empty text when it cannot be read', async () => {
  const home = await mkdtemp(join(tmpdir(), 'review-inbox-store-'))
  const before = process.env.PASEO_HOME
  process.env.PASEO_HOME = home
  try {
    const { actionsPath, loadActions } = await import('../server/store')
    assert.equal(actionsPath(), join(home, 'plugin-data', 'review-inbox', 'actions.json'))
    assert.equal(await loadActions(), undefined)
    await mkdir(join(home, 'plugin-data', 'review-inbox'), { recursive: true })
    await writeFile(actionsPath(), '{"buttons": []}')
    assert.equal(await loadActions(), '{"buttons": []}')
    // A folder in its place cannot be read: the panel then warns about the file rather than showing nothing.
    await rm(actionsPath())
    await mkdir(actionsPath())
    assert.equal(await loadActions(), '')
  } finally {
    if (before === undefined) delete process.env.PASEO_HOME
    else process.env.PASEO_HOME = before
    await rm(home, { recursive: true, force: true })
  }
})

test('the last close of the inbox is kept per account and scope, and reads as 0 before the first', async () => {
  const home = await mkdtemp(join(tmpdir(), 'review-inbox-store-'))
  const before = process.env.PASEO_HOME
  process.env.PASEO_HOME = home
  try {
    const { loadSeen, saveSeen } = await import('../server/store')
    assert.equal(await loadSeen(DEFAULT_CONFIG), 0)
    await saveSeen(DEFAULT_CONFIG, 1_700_000_000_000)
    assert.equal(await loadSeen(DEFAULT_CONFIG), 1_700_000_000_000)
    assert.equal(await loadSeen({ ...DEFAULT_CONFIG, scope: 'org:other' }), 0)
    // The notifier before 0.6 kept an array of seen keys under a seen-*.json name; an array's own `at` is a function,
    // which crashed the plugin when the inbox view carried it to the app.
    const dir = join(home, 'plugin-data', 'review-inbox')
    for (const f of (await readdir(dir)).filter(f => f.startsWith('seen-'))) await writeFile(join(dir, f), '["acme/web#1"]')
    assert.equal(await loadSeen(DEFAULT_CONFIG), 0)
  } finally {
    if (before === undefined) delete process.env.PASEO_HOME
    else process.env.PASEO_HOME = before
    await rm(home, { recursive: true, force: true })
  }
})

test('the language setting picks what summaries and reviews are written in, and each language keeps its own lists', async () => {
  const home = await mkdtemp(join(tmpdir(), 'review-inbox-store-'))
  const before = process.env.PASEO_HOME
  process.env.PASEO_HOME = home
  try {
    const { languageOf, loadInbox, saveInbox } = await import('../server/store')
    assert.equal(languageOf({ language: 'ja' }), 'ja')
    assert.equal(languageOf({ language: 'pt-BR' }), 'pt-BR')
    await saveInbox({ ...DEFAULT_CONFIG, language: 'ko' }, { items: [], fetchedAt: 1 })
    assert.equal((await loadInbox({ ...DEFAULT_CONFIG, language: 'ko' }))?.fetchedAt, 1)
    assert.equal(await loadInbox({ ...DEFAULT_CONFIG, language: 'de' }), undefined)
  } finally {
    if (before === undefined) delete process.env.PASEO_HOME
    else process.env.PASEO_HOME = before
    await rm(home, { recursive: true, force: true })
  }
})
