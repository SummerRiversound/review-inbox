import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MESSAGES } from '../shared/i18n'
import { byTurn, nextText, nextTone, prChips, reviewerLines, ruleLines } from '../shared/tabs'
import type { MyPr, MyPrAxes } from '../shared/types'

const m = MESSAGES.ko
const axes = (over: Partial<MyPrAxes>): MyPrAxes => ({
  reviewers: [], threads: { blocking: 0, minor: 0, bot: 0, resolveLeft: 0 }, ci: 'pass', failing: [], merge: 'clean', door: 'two', ruleMet: true, turn: 'merge', next: { kind: 'merge' }, ...over,
})
const pr = (number: number, a: MyPrAxes | undefined, createdAt = '2026-10-01T00:00:00Z'): MyPr =>
  ({ repo: 'o/r', number, title: 't', url: `u${number}`, createdAt, state: 'waiting', ciPending: false, newReviews: [], ...(a ? { axes: a } : {}) })

test('my PRs group by whose turn it is, each group in the order of its next step and then oldest first', () => {
  const groups = byTurn([
    pr(1, axes({ turn: 'reviewer', next: { kind: 'wait', who: ['lead'] } })),
    pr(2, axes({ turn: 'me', next: { kind: 'answer-minor', n: 2 } })),
    pr(3, axes({ turn: 'me', next: { kind: 'conflict' } }), '2026-10-05T00:00:00Z'),
    pr(4, axes({ turn: 'draft', next: { kind: 'draft' } })),
    pr(5, axes({ turn: 'merge', next: { kind: 'merge' } })),
    pr(6, axes({ turn: 'me', next: { kind: 'conflict' } }), '2026-09-01T00:00:00Z'),
  ])
  assert.deepEqual(groups.map(g => [g.turn, g.prs.map(p => p.number)]), [['me', [6, 3, 2]], ['merge', [5]], ['reviewer', [1]], ['draft', [4]]])
})

test('a PR from a file an older release wrote is not judged: it says so and claims no approval', () => {
  const old = pr(1, undefined)
  assert.deepEqual(byTurn([old]).map(g => g.turn), ['unknown'])
  assert.equal(nextText(old, m), '다음 갱신 뒤 보여요')
  assert.equal(nextTone(old), 'subtle')
  assert.deepEqual(prChips(old, m), [])
})

test('the next step names who to ask or wait for, and only steps that block take a warning or danger colour', () => {
  assert.equal(nextText(pr(1, axes({ next: { kind: 'rerequest', who: ['peer2'] } })), m), 'peer2에게 재리뷰 요청')
  assert.equal(nextText(pr(1, axes({ next: { kind: 'wait', who: ['lead', 'peer'] } })), m), 'lead, peer 기다리기')
  assert.equal(nextText(pr(1, axes({ next: { kind: 'wait', who: [] } })), m), '승인 기다리기')
  assert.deepEqual(
    (['conflict', 'fix-ci', 'merge', 'draft'] as const).map(kind => nextTone(pr(1, axes({ next: { kind } }))) ),
    ['warning', 'error', 'success', 'subtle'],
  )
})

test('chips show approvals counted, each reviewer, then the threads, CI and branch, coloured only where something blocks', () => {
  const a = axes({
    reviewers: [{ login: 'peer', mark: 'approved' }, { login: 'lead', mark: 'rerequested', severity: 'P2' }, { login: 'peer2', mark: 'fixed-not-asked', severity: 'changes' }],
    threads: { blocking: 1, minor: 0, bot: 2, resolveLeft: 0 }, ci: 'fail-known', merge: 'behind', door: 'one',
  })
  assert.deepEqual(prChips(pr(1, a), m).map(c => `${c.text}:${c.tone}`), [
    '승인 1/3:text', '✓ peer:success', '↻ lead:text', '변경 요청 고침 · peer2:warning', 'P0–P2 1:error', '봇 2:text', 'CI 실패 · 기존:warning', '뒤처짐:warning', 'one door:subtle',
  ])
})

test('the open row lists each reviewer and the merge rule, the approver and each re-approval it still waits for', () => {
  const a = axes({ door: 'one', approver: 'lead', ruleMet: false, reviewers: [{ login: 'peer', mark: 'approved' }, { login: 'lead', mark: 'rerequested', severity: 'P2' }] })
  assert.deepEqual(reviewerLines(a, m).map(l => `${l.mark} ${l.login} · ${l.text}`), ['✓ peer · 승인', '↻ lead · P2 지적 → 고쳐서 재요청함 · 기다리는 중'])
  assert.deepEqual(ruleLines(a, m).map(l => `${l.ok ? '✓' : '✗'} ${l.text}`), ['✗ one door: lead 승인', '✗ P2를 남긴 lead의 다시 승인'])
})
