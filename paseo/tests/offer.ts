import assert from 'node:assert/strict'
import { test } from 'node:test'
import { autoOffer } from '../shared/direct'

const result = (verdict: 'approve' | 'request-changes' | 'comment') => ({ verdict, summary: 's', findings: [] })

test('a finished review with my pending review offers the three posts and Discard, the suggested post first in colour', () => {
  assert.deepEqual(autoOffer({ kind: 'done', reviewId: 7, result: result('request-changes') }), { actions: ['post-comment', 'post-approve', 'post-changes', 'discard'], suggested: 'post-changes', refine: true })
  assert.equal(autoOffer({ kind: 'done', reviewId: 7, result: result('approve') }).suggested, 'post-approve')
  // A pending review that was there before the run has no verdict to suggest.
  assert.deepEqual(autoOffer({ kind: 'done', reviewId: 7 }), { actions: ['post-comment', 'post-approve', 'post-changes', 'discard'], refine: true })
})

test('a pending review on an older commit offers Review again and Discard, never a post', () => {
  assert.deepEqual(autoOffer({ kind: 'stale', reviewId: 7, from: 'abc' }), { actions: ['review-again', 'discard'], refine: false })
})

test('a failed run offers Try again, and a card auto review left alone offers a start by hand', () => {
  assert.deepEqual(autoOffer({ kind: 'failed', error: 'x' }), { actions: [], run: 'retry', refine: false })
  assert.deepEqual(autoOffer({ kind: 'manual', why: 'too-big' }), { actions: [], run: 'start', refine: false })
  assert.deepEqual(autoOffer({ kind: 'manual', why: 'before' }), { actions: [], run: 'start', refine: false })
})

test('a review already submitted, a running, waiting or capped one, and a card without auto review offer nothing', () => {
  for (const state of [{ kind: 'done' as const }, { kind: 'running' as const, since: 0 }, { kind: 'queued' as const, ahead: 0 }, { kind: 'settling' as const, startsAt: 0 }, { kind: 'capped' as const }, undefined])
    assert.deepEqual(autoOffer(state), { actions: [], refine: false })
})

test('a finished review whose blocker or major needs a run suggests posting it as a comment', () => {
  const unrun = { verdict: 'approve' as const, summary: 's', findings: [{ severity: 'major' as const, path: 'a.ts', line: 1, body: 'b', needsRun: true }] }
  assert.equal(autoOffer({ kind: 'done', reviewId: 7, result: unrun }).suggested, 'post-comment')
})
