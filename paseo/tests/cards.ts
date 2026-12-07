import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agentIn, isRepoAt, placeFor, prOfWorkspace, shortPath, workspacesOn } from '../shared/link'
import { repoFolders } from '../shared/sessions'
import { sortOf } from '../shared/tabs'
import { MESSAGES } from '../shared/i18n'
import { detailsText } from '../shared/inbox'
import type { InboxItem, IssueItem, MyPr } from '../shared/types'
import { band, cardKey, focusTab, isUnread, needsNothing, reviewGroups, sidebarBadge, thisRepoFirst, workGroups } from '../shared/view'
import type { SearchGroup } from '../shared/types'
import { axesFor } from './my-pr'

const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  repo: 'acme/web', number: n, title: `PR ${n}`, url: `u${n}`, headSha: `h${n}`, author: 'ann', createdAt: '2026-11-01T00:00:00Z',
  requestedAt: '2026-11-01T00:00:00Z', isDraft: false, files: 1, additions: 1, deletions: 0, summary: `S${n}`, why: '', impact: [], isRerequest: false, ...over,
})
const pr = (n: number, over: Partial<MyPr> = {}): MyPr => ({ repo: 'acme/web', number: n, title: `Mine ${n}`, url: `m${n}`, createdAt: '2026-11-01T00:00:00Z', ciPending: false, newReviews: [], axes: axesFor('waiting'), ...over })
const issue = (n: number, over: Partial<IssueItem> = {}): IssueItem => ({ kind: 'assigned', repo: 'acme/web', number: n, title: `Issue ${n}`, url: `i${n}`, at: '2026-11-02T00:00:00Z', ...over })
const NONE = { hidden: {}, notes: {}, unchanged: 'show' as const }

test('a review request or my PR is in progress in each workspace that has its head branch checked out', () => {
  const asked = item(1, { headRef: 'feat/cart' })
  const mine = pr(2, { branch: 'fix/login' })
  const cards = [{ key: cardKey(asked), repo: asked.repo, branch: asked.headRef }, { key: cardKey(mine), repo: mine.repo, branch: mine.branch }]
  const names = workspacesOn(cards, [
    { name: 'cart review', branch: 'feat/cart', root: '/x/web' },
    { name: 'login fix', branch: 'fix/login', root: '/x/web' },
    { name: 'login again', branch: 'fix/login', root: '/x/web' },
    { name: 'main', branch: 'main', root: '/x/web' },
    { name: 'no branch', branch: null, root: '/x/web' },
  ])
  assert.deepEqual(names, { [cardKey(asked)]: ['cart review'], [cardKey(mine)]: ['login fix', 'login again'] })
  // The same branch name in two repositories goes to the one named like the project folder, as a workspace's badge links it.
  assert.equal(prOfWorkspace([pr(3, { branch: 'x' }), pr(4, { repo: 'acme/api', branch: 'x' })], 'x', '/code/api')?.number, 4)
})

test('in progress gathers above the other groups, drafts too, and the counts stay as they were', () => {
  const items = [item(1), item(2, { team: 'web' }), item(3, { isDraft: true }), item(4)]
  const busy = new Set(['acme/web#2', 'acme/web#3'])
  const g = reviewGroups({ items, ...NONE }, Date.now(), i => busy.has(cardKey(i)))
  assert.deepEqual([g.session, g.direct, g.team, g.drafts].map(list => list.map(i => i.number)), [[2, 3], [1, 4], [], []])
  const mine = [pr(1), pr(2)]
  const w = workGroups({ mine, issues: [], ...NONE }, Date.now(), p => p.number === 2)
  assert.deepEqual(w.session.map(p => p.number), [2])
  // My work still counts every PR of mine.
  assert.deepEqual(w.prs.map(p => p.number), [1, 2])
})

test("this repo comes first in every group, and narrowing leaves the others out only while the tabs mix repositories", () => {
  const items = [item(1, { repo: 'acme/api' }), item(2), item(3, { repo: 'acme/api', isRerequest: true, reviewedSha: 'h3' })]
  const lists = { items, mine: [pr(5, { repo: 'acme/api' }), pr(6)], issues: [issue(7, { repo: 'acme/api' })], ...NONE, unchanged: 'quiet' as const }
  const isHere = (repo: string) => repo === 'acme/web'
  const all = thisRepoFirst(lists, isHere, false)
  assert.equal(all.isMixed, true)
  // A request again on the commit I reviewed stays last, as it does without This repo.
  assert.deepEqual(all.review.direct.map(i => i.number), [2, 1, 3])
  assert.deepEqual(all.work.prs.map(p => p.number), [6, 5])
  assert.deepEqual(all.counts, { review: [1, 3], work: [1, 3] })
  const only = thisRepoFirst(lists, isHere, true)
  assert.deepEqual(only.review.direct.map(i => i.number), [2])
  assert.deepEqual(only.work.issues, [])
  // Every card from one repository: nothing to narrow, whatever was chosen.
  const one = thisRepoFirst({ ...lists, items: [item(2)], mine: [pr(6)], issues: [] }, isHere, true)
  assert.equal(one.isMixed, false)
  assert.deepEqual(one.review.direct.map(i => i.number), [2])
})

// Worktrees named after their branch, as Paseo makes them, and a main checkout with a fork's upstream as a second remote.
const PLACES = {
  '/wt/17351-name-label-limits': { repos: ['acme/web'], main: '/code/web' },
  '/code/web': { repos: ['acme/web', 'upstream/web'], main: '/code/web' },
  '/wt/fix-login': { repos: ['acme/api'], main: '/code/api' },
}

test("a workspace's repository is the one repoPaths sends to its folder or main checkout, else the one its git remotes name, never one named like its folder", () => {
  assert.equal(isRepoAt('acme/web', '/wt/17351-name-label-limits', {}, PLACES), true)
  assert.equal(isRepoAt('Acme/Web', '/wt/17351-name-label-limits/', {}, PLACES), true)
  assert.equal(isRepoAt('upstream/web', '/code/web', {}, PLACES), true)
  assert.equal(isRepoAt('acme/api', '/code/web', {}, PLACES), false)
  // Named like the repository, with no remote read: not that repository.
  assert.equal(isRepoAt('acme/web', '/other/web', {}, PLACES), false)
  assert.equal(isRepoAt('acme/web', '/wt/17351-name-label-limits', { 'acme/web': '/code/web' }, PLACES), true)
  assert.equal(isRepoAt('acme/web', '/src/frontend', { 'acme/web': '/src/frontend' }, {}), true)
  assert.equal(isRepoAt('acme/web', '/code/web', { 'acme/web': '/src/frontend' }, PLACES), false)
  // Named, but the folder is not there: no workspace is that repository.
  assert.equal(isRepoAt('acme/web', '/code/web', { 'acme/web': null }, PLACES), false)
})

test('repoPaths gives each repository its folder on the daemon machine, and says when the folder named is not there', () => {
  const there = new Set(['/home/me/code/web', '/srv/api'])
  const folders = repoFolders(['acme/web', 'acme/api', 'acme/docs', 'other/x'], 'acme/*=~/code/*, acme/api=/srv/api', '/home/me', p => there.has(p))
  assert.deepEqual(folders, { 'acme/web': '/home/me/code/web', 'acme/api': '/srv/api', 'acme/docs': null })
  assert.deepEqual(repoFolders(['acme/web'], '', '/home/me', () => true), {})
})

test("a next step is worked on in this workspace, the folder repoPaths names, or the main checkout of a Paseo workspace holding the repository, else no local clone", () => {
  const folders = { 'acme/web': '/srv/web', 'acme/docs': null }
  const dirs = ['/wt/fix-login', '/code/site']
  assert.deepEqual(placeFor('acme/web', folders, '/srv/web', dirs, PLACES), { kind: 'here' })
  assert.deepEqual(placeFor('acme/web', folders, '/wt/fix-login', dirs, PLACES), { kind: 'folder', path: '/srv/web' })
  // repoPaths names a folder that is not there: no clone, even with a workspace that holds it.
  assert.deepEqual(placeFor('acme/docs', folders, undefined, ['/code/docs'], { '/code/docs': { repos: ['acme/docs'], main: '/code/docs' } }), { kind: 'unknown' })
  assert.deepEqual(placeFor('acme/api', folders, '/wt/fix-login/', dirs, PLACES), { kind: 'here' })
  // The screen has no workspace of its own: the main checkout of the worktree that holds the repository.
  assert.deepEqual(placeFor('acme/api', folders, undefined, dirs, PLACES), { kind: 'folder', path: '/code/api' })
  assert.deepEqual(placeFor('acme/cli', folders, '/wt/fix-login', dirs, PLACES), { kind: 'unknown' })
  // Before the remotes are read, nothing is guessed from a folder's name.
  assert.deepEqual(placeFor('acme/api', {}, undefined, ['/code/api'], {}), { kind: 'unknown' })
  assert.equal(shortPath('/home/me/code/api', '/home/me'), '~/code/api')
  assert.equal(shortPath('/srv/web', '/home/me'), '/srv/web')
})

test("a next step's request goes to an agent in that folder, the one on the card's branch first, never one in another repository's folder", () => {
  const agents = [
    { id: 'site', root: '/code/site', directory: '/code/site', branch: 'main' },
    { id: 'api-main', root: '/code/api', directory: '/code/api', branch: 'main' },
    { id: 'api-fix', root: '/code/api', directory: '/wt/api-fix', branch: 'fix/login' },
  ]
  assert.equal(agentIn('/code/api', agents, 'fix/login', {}), 'api-fix')
  assert.equal(agentIn('/code/api/', agents, undefined, {}), 'api-main')
  assert.equal(agentIn('/srv/web', agents, undefined, {}), undefined)
  // A Paseo worktree is its own project: its agent works on the main checkout's repository, and the web checkout's worktree does not.
  const worktrees = [
    { id: 'web-wt', root: '/wt/17351-name-label-limits', directory: '/wt/17351-name-label-limits', branch: 'feat/limits' },
    { id: 'api-wt', root: '/wt/fix-login', directory: '/wt/fix-login', branch: 'fix/login' },
  ]
  assert.equal(agentIn('/code/api', worktrees, undefined, PLACES), 'api-wt')
  assert.equal(agentIn('/code/web', worktrees, 'fix/login', PLACES), 'web-wt')
  assert.equal(agentIn('/code/site', worktrees, undefined, PLACES), undefined)
})

test('the sidebar counts what the band counts, names auto-reviewed N without adding it, and shows nothing while the band would be hidden', () => {
  const m = MESSAGES.en
  const team: SearchGroup = { id: 'team', name: 'Team', scope: 'prs', query: 'org:acme', countInBand: true }
  const other: SearchGroup = { id: 'other', name: 'Other', scope: 'prs', query: 'org:other' }
  const view = {
    items: [item(1), item(2, { isDraft: true }), item(3)],
    mine: [pr(5, { axes: axesFor('changes') }), pr(6), pr(7, { axes: axesFor('changes') })],
    issues: [issue(8), issue(9, { kind: 'reference' })],
    groups: { team: { query: 'org:acme is:pr sort:updated-desc', count: 4, hits: [] }, other: { query: 'org:other is:pr sort:updated-desc', count: 9, hits: [] } },
    ...NONE,
    // My PR hidden until its next step changes is not counted.
    hidden: { 'pr:m7': `answer-blocking@${Date.now()}` },
  }
  const counts = band(view, [team, other])
  assert.equal(counts.reviews, 2)
  assert.equal(counts.searches, 4)
  assert.equal(counts.issues, 1)
  assert.equal(counts.prTodo, 1)
  // Auto-reviewed 2 is said after the counts, not added to the number, as the band counts only what needs me.
  const badge = sidebarBadge(counts, 2, {}, m)
  assert.equal(badge?.count, '7')
  assert.equal(badge?.label, `${m.band.reviews('2')} · ${m.band.prTodo('1')} · ${m.band.searches('4')}${m.band.autoDone(2)}`)
  assert.equal(sidebarBadge(counts, 0, { review: true }, m)?.count.endsWith('+'), true)
  // Auto-reviewed N alone does not show the band.
  assert.equal(sidebarBadge({ reviews: 0, prTodo: 0, issues: 1, searches: 0 }, 3, {}, m), undefined)
})

test('nothing needs me once the lists are read and the band counts nothing, issues included', () => {
  const zero = { reviews: 0, prTodo: 0, issues: 0, searches: 0 }
  assert.equal(needsNothing({ status: 'ready', fetchedAt: 1 }, zero), true)
  assert.equal(needsNothing({ status: 'ready', fetchedAt: 1 }, { ...zero, issues: 1 }), false)
  assert.equal(needsNothing({ status: 'loading', fetchedAt: 1 }, zero), false)
  assert.equal(needsNothing({ status: 'empty', fetchedAt: null }, zero), false)
})

test('smallest first sorts review requests only; the other tabs keep their own order under it', () => {
  assert.equal(sortOf('size', 'review'), 'size')
  assert.equal(sortOf('size', 'work'), 'default')
  assert.equal(sortOf('updated', 'browse'), 'updated')
})

test('a card is unread when it changed after the inbox was last closed, and nothing is before the first close', () => {
  const seen = Date.parse('2026-10-15T00:00:00Z')
  assert.equal(isUnread('2026-10-20T00:00:00Z', seen), true)
  assert.equal(isUnread('2026-10-10T00:00:00Z', seen), false)
  assert.equal(isUnread(undefined, seen), false)
  assert.equal(isUnread('2026-10-20T00:00:00Z', 0), false)
})

test('a card shows two labels and how many more, its comments, and the base a PR targets when it is not the default branch', () => {
  assert.equal(detailsText({ labels: ['bug', 'ui', 'p1'], comments: 3, offBase: 'release/2' }, MESSAGES.en), '→ release/2 · bug, ui +1 · 3 comments')
  assert.equal(detailsText({}, MESSAGES.en), '')
})

test('a notice for a card in progress unfolds the group that holds it', () => {
  assert.ok(focusTab('acme/web#1').holds('session'))
  assert.ok(focusTab('pr:acme/web#1').holds('pr:session'))
  assert.ok(focusTab('mention:acme/web#1').holds('issues:mention'))
  assert.ok(focusTab('reference:acme/web#1').holds('references'))
})
