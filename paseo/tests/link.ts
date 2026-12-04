import assert from 'node:assert/strict'
import { test } from 'node:test'
import { prOfWorkspace, reviewSignal } from '../shared/link'
import { type GqlMyPr, toMyPrs } from '../shared/tabs'
import type { MyPr } from '../shared/types'
import { axesFor } from './my-pr'

const pr = (over: Partial<MyPr>): MyPr => ({ repo: 'acme/web', number: 1, title: 't', url: 'u', createdAt: '2026-11-01T00:00:00Z', state: 'waiting', ciPending: false, newReviews: [], ...over, axes: axesFor(over.state ?? 'waiting') })

test('a workspace is linked to my PR by the branch it has checked out, and a shared branch name by the project folder', () => {
  const web = pr({ branch: 'fix/cart' })
  const api = pr({ repo: 'acme/api', number: 2, branch: 'fix/cart' })
  assert.equal(prOfWorkspace([web, pr({ number: 3, branch: 'other' })], 'fix/cart', '/x/anything'), web)
  assert.equal(prOfWorkspace([web, api], 'fix/cart', '/Users/me/Develop/api/'), api)
  assert.equal(prOfWorkspace([web, api], 'fix/cart', '/x/mobile'), undefined)
  assert.equal(prOfWorkspace([web], null, '/x/web'), undefined)
  assert.equal(prOfWorkspace([web], 'main', '/x/web'), undefined)
})

test('a workspace row says my turn or ready to merge first, then reviews not yet answered', () => {
  const reviews = [{ by: 'jun', at: '2', verdict: 'changes' as const }, { by: 'bot', at: '3', verdict: 'commented' as const }]
  assert.deepEqual(reviewSignal(pr({ state: 'changes', newReviews: reviews })), { kind: 'me', who: 'jun, bot', count: 2 })
  assert.deepEqual(reviewSignal(pr({ state: 'approved', newReviews: [{ by: 'sora', at: '1', verdict: 'approved' }] })), { kind: 'merge', who: 'sora', count: 1 })
  assert.deepEqual(reviewSignal(pr({ newReviews: reviews })), { kind: 'new', who: 'jun, bot', count: 2 })
  assert.deepEqual(reviewSignal(pr({ state: 'ci-failing' })), { kind: 'me', who: '', count: 0 })
  assert.equal(reviewSignal(pr({})), undefined)
  assert.equal(reviewSignal(undefined), undefined)
})

test("a new review keeps its verdict and the first line of what it says", () => {
  const gql = {
    repository: { nameWithOwner: 'acme/web' }, number: 1, title: 't', url: 'u', isDraft: false, createdAt: '2026-11-01T00:00:00Z', reviewDecision: 'CHANGES_REQUESTED', mergeable: 'MERGEABLE',
    commits: { nodes: [{ commit: { committedDate: '2026-11-02T00:00:00Z', statusCheckRollup: null } }] },
    reviews: { nodes: [{ state: 'CHANGES_REQUESTED', submittedAt: '2026-11-03T00:00:00Z', body: '  Negative quantities reach the server.\nDetails below', author: { login: 'jun' } }, { state: 'COMMENTED', submittedAt: '2026-11-04T00:00:00Z', body: '', author: { login: 'bot' } }] },
  } as unknown as GqlMyPr
  assert.deepEqual(toMyPrs([gql], 'me')[0]!.newReviews, [
    { by: 'jun', at: '2026-11-03T00:00:00Z', verdict: 'changes', body: 'Negative quantities reach the server.' },
    { by: 'bot', at: '2026-11-04T00:00:00Z', verdict: 'commented' },
  ])
})
