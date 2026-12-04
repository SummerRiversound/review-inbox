import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DISPLAY_PARTS, parseHidden, toggled } from '../shared/display'
import { MESSAGES } from '../shared/i18n'
import { prChips } from '../shared/tabs'
import type { MyPr } from '../shared/types'
import { axesOf } from './my-pr'

test('a stored list keeps only the parts this release knows, in their own order', () => {
  assert.deepEqual(parseHidden(['why', 'later-part', 'summary']), ['summary', 'why'])
  assert.deepEqual(parseHidden(undefined), [])
  assert.deepEqual(parseHidden('summary'), [])
})

test('a switch hides a shown part and shows a hidden one, keeping the parts in order', () => {
  assert.deepEqual(toggled([], 'checks'), ['checks'])
  assert.deepEqual(toggled(['checks'], 'summary'), ['summary', 'checks'])
  assert.deepEqual(toggled(['summary', 'checks'], 'summary'), ['checks'])
  assert.deepEqual(toggled([...DISPLAY_PARTS], 'author').includes('author'), false)
})

test('with CI and threads hidden, a PR card keeps its approvals, conflict and door chips', () => {
  const m = MESSAGES.en
  const axes = axesOf({ kind: 'conflict' }, {
    reviewers: [{ login: 'peer', mark: 'approved' }], threads: { blocking: 1, minor: 1, bot: 0, resolveLeft: 0 }, ci: 'fail', door: 'one',
  })
  const pr = { repo: 'o/r', number: 1, title: 't', url: 'u', createdAt: '2026-11-01T00:00:00Z', ciPending: false, newReviews: [], axes } as MyPr
  const all = prChips(pr, m).map(c => c.text)
  const kept = prChips(pr, m, ['checks']).map(c => c.text)
  assert.ok(all.length > kept.length)
  assert.deepEqual(kept, [m.myPr.approvals(1, 1), m.myPr.chip.conflict, m.myPr.chip.oneDoor])
})
