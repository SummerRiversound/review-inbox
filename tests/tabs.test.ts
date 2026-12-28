import { expect, test } from 'claude-code/testing'

import type { IssueItem, MyPr } from '../types'
import type { GqlMyPr, GqlReferenced, GqlTouched } from '../paseo/shared/tabs'
import { MESSAGES } from '../paseo/shared/i18n'
import { INBOX_QUERY } from '../paseo/shared/inbox'
import { STYLE_QUERY } from '../paseo/shared/style'
import { axesFor, axesOf } from '../paseo/tests/my-pr'
import {
  awayText, bandCounts, bandLabels, droppedCounts, issueAlerts, issueHide, issueKey, isIssueHidden, isPrHidden, prAlertText, prHide, prAlerts, prSeenKeys, referencesQuery, REFERENCES_QUERY, TAB_QUERIES, tabQueries, taskOf, taskPrompts, toIssues, toMyPrs, toReferences,
  sortCards,
} from '../paseo/shared/tabs'

type Review = GqlMyPr['reviews']['nodes'][number]
// My latest commit in these fixtures is from 2026-10-05.
const review = (login: string, submittedAt: string | null = '2026-10-06T00:00:00Z', state = 'COMMENTED'): Review =>
  ({ state, submittedAt, author: { login } })

const gqlPr = (over: Partial<GqlMyPr> & { ci?: string }): GqlMyPr => ({
  repository: { nameWithOwner: 'o/r' }, number: 1, title: 't', url: `u${over.number ?? 1}`,
  isDraft: false, createdAt: '2026-10-01T00:00:00Z', reviewDecision: null, mergeable: 'MERGEABLE',
  commits: { nodes: [{ commit: { committedDate: '2026-10-05T00:00:00Z', statusCheckRollup: over.ci ? { state: over.ci } : null } }] },
  reviews: { nodes: [] },
  ...over,
})

const touched = (url: string, updatedAt: string): GqlTouched =>
  ({ repository: { nameWithOwner: 'o/r' }, number: 1, title: 't', url, updatedAt })

const myPr = (as: string, url = 'u', newReviews: MyPr['newReviews'] = []): MyPr =>
  ({ repo: 'o/r', number: 1, title: 't', url, createdAt: '2026-10-01T00:00:00Z', ciPending: false, newReviews, axes: axesFor(as) })

test('my PRs come by whose turn it is, mine first in the order of their next step, then ready to merge, the reviewers\' turn, drafts', async () => {
  const approved = { reviews: { nodes: [review('bob', '2026-10-04T00:00:00Z', 'APPROVED')] } }
  const changes = { reviews: { nodes: [review('bob', '2026-10-06T00:00:00Z', 'CHANGES_REQUESTED')] } }
  const prs = toMyPrs([
    gqlPr({ number: 1, isDraft: true, ...changes }),
    gqlPr({ number: 2, ...approved }),
    gqlPr({ number: 3, mergeable: 'UNKNOWN' }),
    gqlPr({ number: 4, mergeable: 'CONFLICTING' }),
    // A conflict comes before failing CI: resolving it makes a new commit for CI to judge again.
    gqlPr({ number: 5, ci: 'FAILURE', mergeable: 'CONFLICTING' }),
    gqlPr({ number: 7, ci: 'ERROR' }),
    gqlPr({ number: 6, ci: 'FAILURE', ...changes }),
    gqlPr({ number: 8, isInMergeQueue: true, ci: 'PENDING', ...approved }),
  ], 'me')
  expect(prs.map(p => [p.number, p.axes?.next.kind])).toEqual([
    [4, 'conflict'], [5, 'conflict'], [6, 'answer-blocking'], [7, 'fix-ci'], [2, 'merge'], [8, 'queued'], [3, 'wait'], [1, 'draft'],
  ])
  // Nothing is left for me on a queued PR, so the band does not count it.
  expect(bandCounts(0, prs.filter(p => p.number === 8), []).prTodo).toBe(0)
})

test('an unresolved P0-P2 finding is mine to answer even on an approved PR, while a resolved one keeps the approval and a P3 asks only for an answer', async () => {
  const thread = (body: string, isResolved = false) => ({ isResolved, comments: { nodes: [{ body }] } })
  const approved = (number: number, ...threads: ReturnType<typeof thread>[]) =>
    gqlPr({ number, reviews: { nodes: [review('bob', '2026-10-04T00:00:00Z', 'APPROVED')] }, reviewThreads: { nodes: threads } })
  const prs = toMyPrs([
    approved(1, thread('⚠️ **P1** A save is rejected with a false 409\n- details')),
    approved(2, thread('**<sub><sub>![P2 Badge](https://img.shields.io/badge/P2-yellow?style=flat)</sub></sub>  Keep the base**')),
    approved(3, thread('⚠️ **P0** Data loss', true), thread('💬 **P3** A dropped save is silent')),
    // Only the first line carries the priority, so P1 named further down is not one.
    approved(4, thread('Could this follow the spec?\nSection P1 says otherwise')),
    gqlPr({ number: 5, reviewThreads: { nodes: [thread('⚠️ **P1** Blocks the merge')] } }),
  ], 'me')
  expect(Object.fromEntries(prs.map(p => [p.number, p.axes?.next.kind]))).toEqual({ 1: 'answer-blocking', 2: 'answer-blocking', 3: 'answer-minor', 4: 'answer-minor', 5: 'answer-blocking' })
})

test('a review written without P marks asks for changes by its blocker or major marks, until resolved or until that reviewer reviews again', async () => {
  const thread = (body: string, isResolved = false) => ({ isResolved, comments: { nodes: [{ body }] } })
  const said = (login: string, body: string, state = 'COMMENTED', submittedAt = '2026-10-06T00:00:00Z') => ({ ...review(login, submittedAt, state), body })
  const approval = review('ann', '2026-10-04T00:00:00Z', 'APPROVED')
  const prs = toMyPrs([
    // The auto review's own comment label, in Korean and in English.
    gqlPr({ number: 1, reviews: { nodes: [approval] }, reviewThreads: { nodes: [thread('**블로커 · 저장이 409로 거절됩니다**\n이유')] } }),
    gqlPr({ number: 2, reviewThreads: { nodes: [thread('**major · Decide the retry budget**')] } }),
    gqlPr({ number: 3, reviews: { nodes: [approval] }, reviewThreads: { nodes: [thread('**blocker · Data loss**', true), thread('**minor · Rename it**')] } }),
    // A review body that lists a major finding, later followed by only a thread reply from the same reviewer.
    gqlPr({ number: 4, reviews: { nodes: [said('bob', '**Requesting changes (1 major).**\n\n### major\n\n- Decide the retry budget'), said('bob', '', 'COMMENTED', '2026-10-07T00:00:00Z')] } }),
    // The same reviewer approving afterwards lifts it, and my own review on my PR counts for nothing.
    gqlPr({ number: 5, reviews: { nodes: [said('bob', '### blocker\n\n- Data loss'), said('bob', 'LGTM', 'APPROVED', '2026-10-07T00:00:00Z'), said('me', '### blocker')] } }),
    gqlPr({ number: 6, reviews: { nodes: [said('bob', '⚠️ **P1** A save is rejected')] } }),
    gqlPr({ number: 7, reviews: { nodes: [said('bob', '**Approving.**\n\n### minor\n\n- Rename it')] } }),
    // The same marks after the severity's colour, as auto reviews write them now.
    gqlPr({ number: 8, reviews: { nodes: [approval] }, reviewThreads: { nodes: [thread('🔴 **블로커 · 저장이 409로 거절됩니다**\n\n이유')] } }),
    gqlPr({ number: 9, reviews: { nodes: [said('bob', '## 🔴 Requesting changes (1 major)\n\n#### 🟠 major\n\n- Decide the retry budget')] } }),
    gqlPr({ number: 10, reviews: { nodes: [said('bob', '## 🟢 Approving\n\n#### 🟡 minor\n\n- Rename it')] }, reviewThreads: { nodes: [thread('🟡 **minor · Rename it**')] } }),
    // And after its square, as auto reviews write them with autoReviewIcons at squares.
    gqlPr({ number: 11, reviews: { nodes: [approval] }, reviewThreads: { nodes: [thread('🟥 **블로커 · 저장이 409로 거절됩니다**\n\n이유')] } }),
    gqlPr({ number: 12, reviews: { nodes: [said('bob', '## 🟥 Requesting changes (1 major)\n\n#### 🟧 major\n\n- Decide the retry budget')] } }),
    gqlPr({ number: 13, reviews: { nodes: [said('bob', '## 🟩 Approving\n\n#### 🟨 minor\n\n- Rename it')] }, reviewThreads: { nodes: [thread('🟨 **minor · Rename it**')] } }),
  ], 'me')
  expect(Object.fromEntries(prs.map(p => [p.number, p.axes?.next.kind]))).toEqual({ 1: 'answer-blocking', 2: 'answer-blocking', 3: 'answer-minor', 4: 'answer-blocking', 5: 'merge', 6: 'answer-blocking', 7: 'wait', 8: 'answer-blocking', 9: 'answer-blocking', 10: 'answer-minor', 11: 'answer-blocking', 12: 'answer-blocking', 13: 'answer-minor' })
})

test('a review body asks for changes only by a mark that opens its line, and once a thread it opened is resolved it asks me to request that reviewer again', async () => {
  const said = (login: string, body: string, id?: string) => ({ ...review(login), body, ...(id ? { id } : {}) })
  const opened = (reviewId: string, isResolved: boolean) => ({ isResolved, comments: { nodes: [{ body: 'Keep the base', pullRequestReview: { id: reviewId } }] } })
  const table = '| 💡 P2 수정 권장 | 1 |'
  const prs = toMyPrs([
    // Saying no P1 issue was found names P1 mid-sentence; it is not a finding.
    gqlPr({ number: 1, reviews: { nodes: [said('bob', '- 확인된 P1/P2/P3 문제는 없습니다.')] } }),
    gqlPr({ number: 2, reviews: { nodes: [said('bob', table, 'r1')] }, reviewThreads: { nodes: [opened('r1', true)] } }),
    gqlPr({ number: 3, reviews: { nodes: [said('bob', table, 'r1')] }, reviewThreads: { nodes: [opened('r1', true), opened('r1', false)] } }),
    // A body whose findings have no thread of their own stands, whatever another review's threads say.
    gqlPr({ number: 4, reviews: { nodes: [said('bob', table, 'r1')] }, reviewThreads: { nodes: [opened('r0', true)] } }),
  ], 'me')
  expect(Object.fromEntries(prs.map(p => [p.number, p.axes?.next.kind]))).toEqual({ 1: 'wait', 2: 'rerequest', 3: 'answer-blocking', 4: 'answer-blocking' })
})

test('a reviewer I asked to review again no longer counts their earlier approval, as on the PR page', async () => {
  const [pr] = toMyPrs([
    gqlPr({ reviews: { nodes: [review('bob', '2026-10-04T00:00:00Z', 'APPROVED')] }, reviewRequests: { nodes: [{ requestedReviewer: { login: 'bob' } }] } }),
  ], 'me')
  expect(pr!.axes?.next).toEqual({ kind: 'wait', who: ['bob'] })
})

test('the oldest waiting PR comes first, and running CI is shown alongside the state', async () => {
  const prs = toMyPrs([
    gqlPr({ number: 1, createdAt: '2026-10-05T00:00:00Z', ci: 'PENDING' }),
    gqlPr({ number: 2, createdAt: '2026-09-01T00:00:00Z' }),
    gqlPr({ number: 3, createdAt: '2026-10-06T00:00:00Z', ci: 'EXPECTED' }),
  ], 'me')
  expect(prs.map(p => [p.number, p.ciPending])).toEqual([[2, false], [1, true], [3, true]])
})

test('an issue both assigned to me and mentioning me shows once, as assigned', async () => {
  const issues = toIssues(
    [touched('a', '2026-10-01T00:00:00Z')],
    [touched('a', '2026-10-01T00:00:00Z'), touched('m', '2026-10-03T00:00:00Z')],
    [],
  )
  expect(issues.map(i => [i.url, i.kind])).toEqual([['m', 'mention'], ['a', 'assigned']])
})

test('references to my work leave out the ones I made, newest first, capped at twenty', async () => {
  const event = (n: number, login: string | null) => ({
    createdAt: `2026-10-${String(n).padStart(2, '0')}T00:00:00Z`,
    actor: login === null ? null : { login },
    source: { repository: { nameWithOwner: 'o/x' }, number: n, title: `s${n}`, url: `s${n}` },
  })
  const target: GqlReferenced = {
    repository: { nameWithOwner: 'o/r' }, number: 7,
    timelineItems: { nodes: [event(1, 'Me'), event(2, null), ...Array.from({ length: 25 }, (_, i) => event(i + 3, 'other'))] },
  }
  const refs = toIssues([], [], toReferences([target], 'me'))
  expect(refs.length).toBe(20)
  expect(refs[0]).toEqual({ kind: 'reference', repo: 'o/x', number: 27, title: 's27', url: 's27', at: '2026-10-27T00:00:00Z', by: 'other', target: 'o/r#7' })
  expect(refs.some(r => r.number === 1 || r.number === 2)).toBe(false)
})

test('a thread listed for me directly, or the same link seen twice, is not repeated as a reference', async () => {
  const ref = (url: string, target: string): IssueItem =>
    ({ kind: 'reference', repo: 'o/x', number: 1, title: 't', url, at: '2026-10-02T00:00:00Z', by: 'other', target })
  const issues = toIssues([], [touched('m', '2026-10-03T00:00:00Z')], [ref('m', 'o/r#1'), ref('x', 'o/r#1'), ref('x', 'o/r#1'), ref('x', 'o/r#2')])
  expect(issues.map(i => [i.kind, i.url, i.target])).toEqual([['mention', 'm', undefined], ['reference', 'x', 'o/r#1'], ['reference', 'x', 'o/r#2']])
})

test('the scope narrows every search, newest activity first, and references look back from the given day', async () => {
  expect(tabQueries('org:acme')).toEqual({
    mine: 'is:pr is:open author:@me sort:updated-desc org:acme',
    assigned: 'is:issue is:open assignee:@me sort:updated-desc org:acme',
    mentioned: 'is:open mentions:@me sort:updated-desc org:acme',
  })
  expect(referencesQuery('org:acme', '2026-09-07T00:00:00Z')).toBe('author:@me updated:>=2026-09-07 sort:updated-desc org:acme')
  expect(referencesQuery('', '2026-09-07T00:00:00Z')).toBe('author:@me updated:>=2026-09-07 sort:updated-desc')
})

test('the band counts only what needs me and shows it without issues or zeros', async () => {
  const ref: IssueItem = { kind: 'reference', repo: 'o/r', number: 1, title: 't', url: 'r', at: '2026-10-01T00:00:00Z' }
  const quiet = bandCounts(0, [myPr('waiting'), myPr('approved')], [ref])
  expect(quiet).toEqual({ reviews: 0, prTodo: 0, issues: 0, searches: 0 })
  expect(bandLabels(quiet, MESSAGES.en)).toEqual([])
  const busy = bandCounts(2, [myPr('changes'), myPr('waiting')], [{ ...ref, kind: 'mention' }, ref])
  expect(bandLabels(busy, MESSAGES.ko)).toEqual(['리뷰 대기 2', '내 PR · 내 차례 1'])
  expect(bandLabels(busy, MESSAGES.en)).toEqual(['To review 2', 'My PRs · my turn 1'])
  expect(bandLabels({ reviews: 0, prTodo: 3, issues: 0, searches: 0 }, MESSAGES.en)).toEqual(['My PRs · my turn 3'])
  expect(bandLabels(bandCounts(1, [], [], 4), MESSAGES.en)).toEqual(['To review 1', 'Saved searches 4'])
})

test('a count from a search that had more than one page reads as at least that many', async () => {
  const counts = { reviews: 100, prTodo: 2, issues: 97, searches: 0 }
  expect(bandLabels(counts, MESSAGES.ko, { review: true, issues: true })).toEqual(['리뷰 대기 100+', '내 PR · 내 차례 2'])
  expect(bandLabels(counts, MESSAGES.en)).toEqual(['To review 100', 'My PRs · my turn 2'])
})

test('every search is paged by the same two variables and asks for its cursor', async () => {
  for (const query of [...Object.values(TAB_QUERIES), REFERENCES_QUERY, INBOX_QUERY, STYLE_QUERY]) {
    expect(query).toContain('$first: Int!, $after: String')
    expect(query).toContain('search(query: $q, type: ISSUE, first: $first, after: $after)')
    expect(query).toContain('pageInfo { hasNextPage endCursor }')
  }
})

test('a PR turning to needs-me is announced once, never on the first look', async () => {
  const before = [myPr('waiting', 'a'), myPr('changes', 'b')]
  const after = [myPr('ci-failing', 'a'), myPr('changes', 'b')]
  expect(prAlerts(undefined, after)).toEqual([])
  expect(prAlerts(prSeenKeys(before), after).map(a => a.pr.url)).toEqual(['a'])
  expect(prAlerts(prSeenKeys(after), after)).toEqual([])
})

test('a new assignment, mention or reference is announced once, never on the first look', async () => {
  const old: IssueItem = { kind: 'mention', repo: 'o/r', number: 1, title: 't', url: 'x', at: '2026-10-01T00:00:00Z' }
  const fresh: IssueItem = { ...old, kind: 'reference', url: 'y', target: 'o/r#2' }
  expect(issueAlerts(undefined, [old, fresh])).toEqual([])
  expect(issueAlerts([issueKey(old)], [old, fresh])).toEqual([fresh])
  expect(issueAlerts([issueKey(old), issueKey(fresh)], [old, fresh])).toEqual([])
})

test('a review submitted after my latest commit shows as new, bots and thread replies included, until I commit again', async () => {
  const [pr] = toMyPrs([
    gqlPr({
      reviews: {
        nodes: [
          review('kim', '2026-10-04T00:00:00Z'),
          review('Me'),
          review('review-bot'),
          review('lee', null, 'PENDING'),
          review('park', '2026-10-06T12:00:00Z', 'DISMISSED'),
          review('kim', '2026-10-07T00:00:00Z', 'APPROVED'),
        ],
      },
    }),
  ], 'me')
  expect(pr!.newReviews).toEqual([
    { by: 'review-bot', at: '2026-10-06T00:00:00Z', verdict: 'commented' },
    { by: 'kim', at: '2026-10-07T00:00:00Z', verdict: 'approved' },
  ])
})

test('a waiting PR with a new review comes before quiet ones, and the band counts only PRs that are my turn', async () => {
  const prs = toMyPrs([
    gqlPr({ number: 1, createdAt: '2026-09-01T00:00:00Z' }),
    gqlPr({ number: 2, createdAt: '2026-10-05T00:00:00Z', reviews: { nodes: [review('kim')] } }),
  ], 'me')
  expect(prs.map(p => p.number)).toEqual([2, 1])
  expect(bandCounts(0, prs, []).prTodo).toBe(0)
})

test('new reviewers are announced once per review, never on the first look', async () => {
  const first = [myPr('waiting', 'a', [{ by: 'review-bot', at: '1' }])]
  const later = [myPr('waiting', 'a', [{ by: 'review-bot', at: '1' }, { by: 'kim', at: '2' }, { by: 'kim', at: '3' }])]
  expect(prAlerts(undefined, later)).toEqual([])
  expect(prAlerts(prSeenKeys(first), later).map(a => [a.pr.url, a.by])).toEqual([['a', 'kim']])
  expect(prAlerts(prSeenKeys(later), later)).toEqual([])
})

test('what changed while no session was open is one line of counts, each PR counted once', async () => {
  const before = [myPr('waiting', 'a'), myPr('waiting', 'b'), myPr('waiting', 'c')]
  const after = [myPr('ci-failing', 'a'), myPr('ci-failing', 'b', [{ by: 'kim', at: '1' }]), myPr('waiting', 'c', [{ by: 'kim', at: '1' }])]
  const mention = { kind: 'mention', repo: 'o/i', number: 3, title: 'i3', url: 'i3', at: '1' } as IssueItem
  const { en, ko } = MESSAGES
  const news = prAlerts(prSeenKeys(before), after)
  expect(awayText(2, news, [mention], en)).toBe('While you were away · New review request 2 · Fix CI 2 · New review on my PR 1 · Mentions me 1')
  expect(awayText(0, news, [], ko)).toBe('자리를 비운 사이 · CI 고치기 2 · 내 PR 새 리뷰 1')
  expect(awayText(0, [], [], en)).toBe(undefined)
})

test('a review that also turns my PR to changes requested is one toast, not two', async () => {
  const before = [myPr('waiting', 'a')]
  const after = [{ ...myPr('changes', 'a', [{ by: 'kim', at: '1' }]), repo: 'o/r', number: 5 }]
  const alerts = prAlerts(prSeenKeys(before), after)
  const { en, ko } = MESSAGES
  expect(alerts.map(a => prAlertText(a, ko))).toEqual(['내 PR P0–P2 1건 답하기 · 새 리뷰 kim · o/r #5'])
  expect(prAlertText({ pr: after[0]!, turned: false, by: 'review-bot' }, ko)).toBe('내 PR 새 리뷰 · review-bot · o/r #5')
  expect(prAlertText({ pr: after[0]!, turned: true }, ko)).toBe('내 PR P0–P2 1건 답하기 · o/r #5')
  expect(alerts.map(a => prAlertText(a, en))).toEqual(['My PR: Answer 1 P0–P2 · new review kim · o/r #5'])
  expect(prAlertText({ pr: after[0]!, turned: false, by: 'review-bot' }, en)).toBe('New review on my PR · review-bot · o/r #5')
})

test('a hidden PR of mine comes back when its next step changes or it gets a review after the hide', async () => {
  const pr = myPr('changes', 'a', [{ by: 'kim', at: '2026-10-06T00:00:00Z' }])
  const [key, mark] = prHide(pr, Date.parse('2026-10-07T00:00:00Z'))
  const hidden = { [key]: mark }
  expect(isPrHidden(hidden, pr)).toBe(true)
  // My own push clears the new reviews; that alone is no reason to show it again.
  expect(isPrHidden(hidden, { ...pr, newReviews: [] })).toBe(true)
  expect(isPrHidden(hidden, { ...pr, axes: axesFor('waiting') })).toBe(false)
  expect(isPrHidden(hidden, { ...pr, newReviews: [{ by: 'lee', at: '2026-10-08T00:00:00Z' }] })).toBe(false)
  expect(isPrHidden(hidden, myPr('changes', 'b'))).toBe(false)
})

test('a hidden issue comes back once it has new activity', async () => {
  const issue: IssueItem = { kind: 'mention', repo: 'o/r', number: 1, title: 't', url: 'x', at: '2026-10-01T00:00:00Z' }
  const hidden = Object.fromEntries([issueHide(issue)])
  expect(isIssueHidden(hidden, issue)).toBe(true)
  expect(isIssueHidden(hidden, { ...issue, at: '2026-10-02T00:00:00Z' })).toBe(false)
  expect(isIssueHidden(hidden, { ...issue, kind: 'assigned' })).toBe(false)
})

test('my PR keeps its branch, so a session checked out on it can be found', async () => {
  const [pr] = toMyPrs([gqlPr({ headRefName: 'feat/x' })], 'me')
  expect(pr!.branch).toBe('feat/x')
})

test('my PRs and issues keep their description for search', async () => {
  const [pr] = toMyPrs([gqlPr({ body: 'callback lost its query' })], 'me')
  expect(pr!.body).toBe('callback lost its query')
  const issues = toIssues([{ ...touched('a', '2026-10-01T00:00:00Z'), body: 'steps to reproduce' }], [touched('m', '2026-10-02T00:00:00Z')], [])
  expect(issues.map(i => i.body)).toEqual([undefined, 'steps to reproduce'])
})

test('a PR stuck on me, or an issue assigned to me, has a next step to hand to Claude; the rest have none', async () => {
  expect(taskOf(myPr('changes'))).toBe('changes')
  expect(taskOf(myPr('ci-failing'))).toBe('ci-failing')
  expect(taskOf(myPr('conflict'))).toBe('conflict')
  for (const state of ['waiting', 'approved', 'draft'] as const) expect(taskOf(myPr(state))).toBe(undefined)
  const issue = (kind: IssueItem['kind']): IssueItem => ({ kind, repo: 'o/r', number: 1, title: 't', url: 'u', at: '2026-10-01T00:00:00Z' })
  expect(taskOf(issue('assigned'))).toBe('work')
  expect(taskOf(issue('mention'))).toBe(undefined)
  expect(taskOf(issue('reference'))).toBe(undefined)
})

test('a task request names the PR, its next step and where to work, and a PR the draft already links is left out', async () => {
  const m = MESSAGES.en
  const conflict = { task: { kind: 'conflict' as const, repo: 'o/r', url: 'https://github.com/o/r/pull/1', base: 'develop' }, place: { kind: 'folder' as const, path: '/code/r' } }
  const issue = { task: { kind: 'work' as const, repo: 'o/i', url: 'https://github.com/o/i/issues/2' }, place: { kind: 'unknown' as const } }
  const ci = { task: { kind: 'ci-failing' as const, repo: 'o/r', url: 'https://github.com/o/r/pull/3' }, place: { kind: 'here' as const } }

  const text = taskPrompts('draft', [conflict, issue, ci], m)
  expect(text.startsWith('\n')).toBe(true)
  expect(text.trim().split('\n')).toHaveLength(6)
  expect(text).toContain('https://github.com/o/r/pull/1')
  expect(text).toContain('origin/develop')
  expect(text).toContain('/code/r')
  expect(text).toContain('gh repo clone o/i')
  expect(text).toContain('gh pr checks https://github.com/o/r/pull/3')
  expect(text).toContain(m.prompt.here)

  expect(taskPrompts('Look at https://github.com/o/r/pull/1', [conflict], m)).toBe('')
})

test('my PR turning ready to merge now is announced once, never on the first look', async () => {
  const before = [myPr('waiting', 'a'), { ...myPr('approved', 'b'), axes: axesOf({ kind: 'merge-after-ci' }) }]
  const after = [{ ...myPr('approved', 'a'), number: 5 }, myPr('approved', 'b')]
  expect(prAlerts(undefined, after)).toEqual([])
  const alerts = prAlerts(prSeenKeys(before), after)
  expect(alerts.map(a => [a.pr.url, a.ready])).toEqual([['a', true], ['b', true]])
  expect(prAlertText(alerts[0]!, MESSAGES.en)).toBe('Ready to merge · o/r #5')
  expect(prAlerts(prSeenKeys(after), after)).toEqual([])
  // CI finishing alone, on a PR not yet approved, is not news.
  expect(prAlerts(prSeenKeys([{ ...myPr('waiting', 'c'), ciPending: true }]), [myPr('waiting', 'c')])).toEqual([])
})

test('a band count that goes down is picked out, one that rises, holds or reaches zero is not', async () => {
  const before = { reviews: 3, prTodo: 2, issues: 1, searches: 0 }
  expect(droppedCounts(undefined, before)).toEqual([])
  expect(droppedCounts(before, { reviews: 2, prTodo: 2, issues: 0, searches: 0 })).toEqual(['reviews'])
  expect(droppedCounts(before, { reviews: 4, prTodo: 1, issues: 1, searches: 0 })).toEqual(['prTodo'])
})

test('cards sort by newest activity, by smallest change, or by repository then author, and the default order is the list\'s own', async () => {
  const cards = [
    { n: 1, repo: 'b/r', author: 'kim', updatedAt: '2026-10-02T00:00:00Z', additions: 50, deletions: 50 },
    { n: 2, repo: 'a/r', author: 'lee', updatedAt: '2026-10-03T00:00:00Z', additions: 5, deletions: 0 },
    { n: 3, repo: 'a/r', author: 'ahn', updatedAt: '2026-10-01T00:00:00Z', additions: 300, deletions: 10 },
  ]
  const order = (sort: Parameters<typeof sortCards>[1]) => sortCards(cards, sort).map(c => c.n)
  expect(order('default')).toEqual([1, 2, 3])
  expect(order('updated')).toEqual([2, 1, 3])
  expect(order('size')).toEqual([2, 1, 3])
  expect(order('repo')).toEqual([3, 2, 1])
  expect(cards.map(c => c.n)).toEqual([1, 2, 3])
})

test('cards that lack what an order reads come last in their own order, and an issue\'s activity time stands for its update', async () => {
  const mixed = [{ n: 1 }, { n: 2, additions: 9, deletions: 1 }, { n: 3 }, { n: 4, additions: 1, deletions: 1 }]
  expect(sortCards(mixed, 'size').map(c => c.n)).toEqual([4, 2, 1, 3])
  const issues = [{ n: 1, at: '2026-10-01T00:00:00Z' }, { n: 2, at: '2026-10-05T00:00:00Z' }, { n: 3 }]
  expect(sortCards(issues, 'updated').map(c => c.n)).toEqual([2, 1, 3])
})
