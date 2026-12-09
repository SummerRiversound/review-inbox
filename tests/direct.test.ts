import { expect, test } from 'claude-code/testing'

import type { InboxItem, MyPr } from '../types'
import { autoPost, canMerge, issueActions, prActions, reviewActions, writeArgs } from '../paseo/shared/direct'
import { axesFor, axesOf } from '../paseo/tests/my-pr'

const pr = ({ as = 'waiting', ...more }: Partial<MyPr> & { as?: string }): MyPr =>
  ({ repo: 'o/r', number: 1, title: 't', url: 'u', createdAt: '2026-10-01T00:00:00Z', ciPending: false, newReviews: [], headSha: 'abc', ...more, axes: axesFor(as) })

test('a card offers only the writes its state makes useful', () => {
  expect(prActions(pr({ as: 'draft' }))).toEqual(['ready'])
  expect(prActions(pr({ isBehind: true }))).toEqual(['update-branch'])
  expect(prActions(pr({ as: 'ci-failing', isBehind: true }))).toEqual(['update-branch', 'rerun'])
  expect(prActions(pr({ as: 'ci-failing', headSha: undefined }))).toEqual([])
  expect(prActions(pr({}))).toEqual([])
  expect(reviewActions({ isDraft: true } as InboxItem)).toEqual([])
  expect(reviewActions({ isDraft: false } as InboxItem)).toEqual(['approve'])
  expect(issueActions({ kind: 'mention' } as never)).toEqual(['assign'])
  expect(issueActions({ kind: 'assigned' } as never)).toEqual([])
  expect(canMerge(pr({ as: 'approved' }))).toBe(true)
  expect(canMerge({ ...pr({ as: 'approved' }), axes: axesOf({ kind: 'merge-after-ci' }) })).toBe(false)
})

test('an approve is pinned to the commit I looked at, and Update branch merges rather than rebases', () => {
  const target = { repo: 'o/r', number: 7, title: 't', sha: 'abc' }
  expect(writeArgs('approve', target, 'me')).toEqual(['api', '-X', 'POST', 'repos/o/r/pulls/7/reviews', '-f', 'event=APPROVE', '-f', 'commit_id=abc'])
  expect(writeArgs('update-branch', target, 'me')).toEqual(['api', '-X', 'PUT', 'repos/o/r/pulls/7/update-branch', '-f', 'expected_head_sha=abc'])
  expect(writeArgs('assign', target, 'me', true)).toEqual(['api', '-X', 'DELETE', 'repos/o/r/issues/7/assignees', '-f', 'assignees[]=me'])
})

test('autoReviewPost decides what a stored auto review is posted as: nothing when pending, a comment, or the verdict it suggests', () => {
  expect(autoPost('pending', { verdict: 'approve', summary: '', findings: [] })).toBeUndefined()
  expect(autoPost(undefined, { verdict: 'approve', summary: '', findings: [] })).toBeUndefined()
  expect(autoPost('comment', { verdict: 'request-changes', summary: '', findings: [] })).toBe('post-comment')
  expect(autoPost('verdict', { verdict: 'comment', summary: '', findings: [] })).toBe('post-comment')
  expect(autoPost('verdict', { verdict: 'approve', summary: '', findings: [] })).toBe('post-approve')
  expect(autoPost('verdict', { verdict: 'request-changes', summary: '', findings: [] })).toBe('post-changes')
})
