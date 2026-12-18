import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DISPLAY_PARTS, labelled, parseHidden, plainLine, toggled } from '../shared/display'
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

test("a review's first line shows as plain text: a link's words, a short GitHub reference or host for a bare link, a table row's cells", () => {
  assert.equal(plainLine('🎉[`3c5fa0a`](https://github.com/acme/api/commit/3c5fa0ad7bf1c220c24354d0e1a2b3c4d5e6f7a8) 기준으로 지적할 항목이 없어 승인합니다.'), '🎉3c5fa0a 기준으로 지적할 항목이 없어 승인합니다.')
  assert.equal(plainLine('See https://github.com/acme/api/pull/12/files and https://github.com/acme/api/commit/abcdef1234567 then https://example.com/a/b?c=1.'), 'See acme/api#12 and abcdef1 then example.com.')
  assert.equal(plainLine('| 심각도 | 우선순위 | 건수 |'), '심각도 · 우선순위 · 건수')
  assert.equal(plainLine('|---|:---:|'), '')
  assert.equal(plainLine('## **Approving.** `main` is fine'), 'Approving. main is fine')
  assert.equal(plainLine('- one item with <https://github.com/acme/web/issues/3>'), 'one item with acme/web#3')
  assert.equal(plainLine('plain words, a | b (https://example.com/x)'), 'plain words, a | b (example.com)')
})

test('a label and its text are joined by the colon of the label\'s language', () => {
  assert.equal(labelled('Since my last review', 'two tests changed'), 'Since my last review: two tests changed')
  assert.equal(labelled('我上次审查后的变更', '两个测试有改动'), '我上次审查后的变更：两个测试有改动')
  assert.equal(labelled('前回の自分のレビュー以降', 'テスト'), '前回の自分のレビュー以降：テスト')
  assert.equal(labelled('지난 내 리뷰 이후', '테스트 두 개'), '지난 내 리뷰 이후: 테스트 두 개')
})
