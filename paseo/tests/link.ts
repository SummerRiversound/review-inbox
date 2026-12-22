import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agentIn, byFolder, openFolder, placeFor, prOfWorkspace, reviewSignal, spaceOf } from '../shared/link'
import type { Place } from '../shared/sessions'
import { type GqlMyPr, toMyPrs } from '../shared/tabs'
import type { MyPr } from '../shared/types'
import { axesFor } from './my-pr'

const pr = ({ as = 'waiting', ...over }: Partial<MyPr> & { as?: string }): MyPr => ({ repo: 'acme/web', number: 1, title: 't', url: 'u', createdAt: '2026-11-01T00:00:00Z', ciPending: false, newReviews: [], ...over, axes: axesFor(as) })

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
  assert.deepEqual(reviewSignal(pr({ as: 'changes', newReviews: reviews })), { kind: 'me', who: 'jun, bot', count: 2 })
  assert.deepEqual(reviewSignal(pr({ as: 'approved', newReviews: [{ by: 'sora', at: '1', verdict: 'approved' }] })), { kind: 'merge', who: 'sora', count: 1 })
  assert.deepEqual(reviewSignal(pr({ newReviews: reviews })), { kind: 'new', who: 'jun, bot', count: 2 })
  assert.deepEqual(reviewSignal(pr({ as: 'ci-failing' })), { kind: 'me', who: '', count: 0 })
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

test("an agent for a request with no agent open opens in the card's folder, else the panel's workspace, else the home folder", () => {
  assert.equal(openFolder('/h/web', '/h/api', '/h'), '/h/web')
  assert.equal(openFolder(undefined, '/h/api', '/h'), '/h/api')
  assert.equal(openFolder(undefined, undefined, '/h'), '/h')
  // Before the inbox is read the home folder is unknown, and nothing is opened.
  assert.equal(openFolder(undefined, undefined, ''), undefined)
})

test('review requests sent from the screen are grouped by the folder each repository is worked in, those with no known folder last', () => {
  const places: Record<string, Place> = { 'acme/web': { kind: 'folder', path: '/x/web' }, 'acme/api': { kind: 'folder', path: '/x/api' }, 'acme/ops': { kind: 'unknown' }, 'acme/app': { kind: 'here' } }
  const card = (repo: string, number: number) => ({ repo, number })
  const [web1, ops, api, web2, app] = [card('acme/web', 1), card('acme/ops', 2), card('acme/api', 3), card('acme/web', 4), card('acme/app', 5)]
  assert.deepEqual(byFolder([web1, ops, api, web2, app], repo => places[repo]!), [
    { path: '/x/web', cards: [web1, web2] },
    { path: '/x/api', cards: [api] },
    { cards: [ops, app] },
  ])
  assert.deepEqual(byFolder([api], () => ({ kind: 'folder', path: '/x/api/' })), [{ path: '/x/api/', cards: [api] }])
  assert.deepEqual(byFolder([], () => ({ kind: 'unknown' })), [])
})

test('a workspace made outside any project, which Paseo sends with a null project root, is worked on in its own folder', () => {
  const memo = spaceOf(['w1', 'Notes', null, null, '/Users/me/.paseo/workspaces/w1'])
  assert.deepEqual(memo, { id: 'w1', name: 'Notes', branch: null, root: '/Users/me/.paseo/workspaces/w1', directory: '/Users/me/.paseo/workspaces/w1' })
  assert.equal(spaceOf(['w2', 'Lost', null, null, null]), undefined)
  // The panel looks up an agent and a folder for each card with every open workspace, this one included.
  const agents = [{ id: 'a1', root: memo!.root, directory: memo!.directory, branch: null }]
  assert.equal(agentIn('/Users/me/Develop/web', agents, 'fix/cart', {}), undefined)
  assert.deepEqual(placeFor('acme/web', {}, undefined, [memo!.directory], {}), { kind: 'unknown' })
})
