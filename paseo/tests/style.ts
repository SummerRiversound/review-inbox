import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createStyle } from '../server/style'
import type { Gh } from '../shared/fetch'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'
import { learnedStyle, STYLE_MS, STYLE_RETRY_MS, STYLE_RULES, type StyleFile } from '../shared/style'

const NOW = Date.parse('2026-12-07T09:00:00Z')
const comments = (n: number) => Array.from({ length: n }, (_, i) => ({ body: `Why a new cache here? ${i}` }))
// GitHub's answer to the style search: one PR I reviewed, with `n` comments of mine on it.
const reviewed = (n: number) => JSON.stringify({ viewer: { login: 'me' }, search: { pageInfo: { hasNextPage: false }, nodes: [{ reviews: { nodes: [{ author: { login: 'me' }, body: '', comments: { nodes: comments(n) } }] } }] } })

function setup(over: { file?: StyleFile; comments?: number; reply?: string | null; config?: Partial<InboxConfig> } = {}) {
  const searches: string[][] = []
  const asked: string[] = []
  let file = over.file
  const gh: Gh = async args => (searches.push(args), reviewed(over.comments ?? 6))
  const learn = createStyle({
    gh,
    ask: async (system, prompt) => (asked.push(`${system}\n${prompt}`), over.reply === undefined ? 'Short and direct; checks the tests first.' : over.reply),
    load: async () => file,
    save: async (_, next) => void (file = next),
    now: () => NOW,
    language: () => 'en',
  })
  return { run: () => learn({ ...DEFAULT_CONFIG, autoReview: true, scope: 'org:acme', ...over.config }, {}), searches, asked, file: () => file }
}

test('my review style is learned from my own comments on the PRs I reviewed, within the scope, and kept for the reviewer', async () => {
  const s = setup()
  await s.run()
  assert.equal(s.searches.length, 1)
  assert.ok(s.searches[0]!.includes('q=is:pr reviewed-by:@me -author:@me sort:updated-desc org:acme'))
  assert.equal(s.asked.length, 1)
  assert.match(s.asked[0]!, /Why a new cache here\? 5/)
  assert.deepEqual(s.file(), { profile: 'Short and direct; checks the tests first.', rules: STYLE_RULES, checkedAt: NOW, samples: 6 })
  assert.equal(learnedStyle(s.file()), 'Short and direct; checks the tests first.')
})

test('nothing is read or sent while auto review is off, and a style learned this week is not learned again', async () => {
  const off = setup({ config: { autoReview: false } })
  await off.run()
  assert.equal(off.searches.length + off.asked.length, 0)

  const fresh = setup({ file: { profile: 'p', rules: STYLE_RULES, checkedAt: NOW - STYLE_MS + 1 } })
  await fresh.run()
  assert.equal(fresh.searches.length, 0)

  const old = setup({ file: { profile: 'p', rules: STYLE_RULES, checkedAt: NOW - STYLE_MS } })
  await old.run()
  assert.equal(old.asked.length, 1)
})

test('with fewer than five comments no style is asked for or kept, and a failure keeps the last one and tries a day later', async () => {
  const few = setup({ comments: 4, file: { profile: 'old', rules: STYLE_RULES, checkedAt: NOW - STYLE_MS } })
  await few.run()
  assert.equal(few.asked.length, 0)
  assert.deepEqual(few.file(), { rules: STYLE_RULES, checkedAt: NOW, samples: 4 })
  assert.equal(learnedStyle(few.file()), undefined)

  const failed = setup({ reply: null, file: { profile: 'old', rules: STYLE_RULES, checkedAt: NOW - STYLE_MS } })
  await failed.run()
  assert.deepEqual(failed.file(), { profile: 'old', rules: STYLE_RULES, checkedAt: NOW - STYLE_MS, retryAt: NOW + STYLE_RETRY_MS })
  assert.equal(learnedStyle(failed.file()), 'old')
})

test('a style file of another shape reads as only its fields of the right type', async () => {
  const home = mkdtempSync(join(tmpdir(), 'review-inbox-style-'))
  process.env.PASEO_HOME = home
  const { loadStyle, saveStyle } = await import('../server/store')
  await saveStyle(DEFAULT_CONFIG, { profile: 'p', rules: STYLE_RULES, checkedAt: NOW })
  assert.deepEqual(await loadStyle(DEFAULT_CONFIG), { profile: 'p', rules: STYLE_RULES, checkedAt: NOW })
  const dir = join(home, 'plugin-data', 'review-inbox')
  const name = readdirSync(dir).find(f => f.startsWith('style-'))!
  writeFileSync(join(dir, name), JSON.stringify({ profile: 3, rules: 'x', checkedAt: NOW }))
  assert.deepEqual(await loadStyle(DEFAULT_CONFIG), { checkedAt: NOW })
  writeFileSync(join(dir, name), JSON.stringify(['an', 'array']))
  assert.equal(await loadStyle(DEFAULT_CONFIG), undefined)
})
