import { expect, test } from 'claude-code/testing'

import type { InboxItem } from '../types'
import { MESSAGES } from '../paseo/shared/i18n'
import {
  INBOX_QUERY, REFRESH_MS, detailsOf, headCommittedAt, detailsText, RETRY_MS, TORN_MS, ageColor, cacheKey, inboxKey, searchQuery, failedSummary, minutesSince, requestedAt, shownReady, isHidden, isTorn, reusableSummary, shouldFetch, lastReviewedSha, newArrivals, parseSummary, requestedTeam, reviewPrompt, reviewPrompts, parseReviewSkills, hasRequest, sinceRules, sortItems, summaryRules,
  repliesSince, isUnchangedRerequest, mutedLast, parseUnchanged,
} from '../paseo/shared/inbox'

const { en, ko } = MESSAGES

const item = (over: Partial<InboxItem>): InboxItem => ({
  repo: 'r', number: 1, title: 't', url: 'u', headSha: 'h1', isRerequest: false, author: 'a', createdAt: '2026-10-01T00:00:00Z', requestedAt: '2026-10-01T00:00:00Z',
  isDraft: false, files: 1, additions: 1, deletions: 0,
  summary: 's', why: 'w', impact: [], ...over,
})

test('a direct request wins over a team request on the same PR', async () => {
  expect(requestedTeam([{ name: 'frontend' }, { login: 'Me' }], 'me')).toBeUndefined()
  expect(requestedTeam([{ name: 'frontend', slug: 'frontend' }], 'me')).toBe('frontend')
})

test('direct requests come first, then the longest waiting', async () => {
  const sorted = sortItems([
    item({ number: 1, team: 'x', requestedAt: '2026-01-01T00:00:00Z' }),
    item({ number: 2, requestedAt: '2026-10-05T00:00:00Z' }),
    item({ number: 3, requestedAt: '2026-07-01T00:00:00Z' }),
  ])
  expect(sorted.map(i => i.number)).toEqual([3, 2, 1])
})

test('waiting age maps to red after two weeks and yellow after three days', async () => {
  expect([ageColor(14), ageColor(3), ageColor(2)]).toEqual(['error', 'warning', 'subtle'])
})

test('a summary is read out of a reply that wraps the JSON in prose', async () => {
  const parsed = parseSummary('Here:\n{"summary":"a","why":"b","impact":[{"text":"c","warn":true},{"text":"d"}]}')
  expect(parsed).toEqual({ summary: 'a', why: 'b', impact: [{ text: 'c', warn: true }, { text: 'd', warn: false }] })
  expect(parseSummary('no json here')).toBeUndefined()
})

test('the review prompt is the request and the link only, in the chosen language', async () => {
  const full = item({
    url: 'URL', summary: 'S',
    impact: [{ text: 'A', warn: true }, { text: 'B', warn: false }],
    sinceLastReview: 'D',
  })
  expect(reviewPrompt('', full, ko)).toBe('URL 리뷰해 줘.\n')
  expect(reviewPrompt('먼저', full, ko)).toBe('\nURL 리뷰해 줘.\n')
  expect(reviewPrompt('', full, en)).toBe('Review URL.\n')
})

test('a PR with my pending review asks Claude to refine that review where the PR is checked out, not to start another', async () => {
  const a = item({ repo: 'o/r', number: 5, url: 'https://github.com/o/r/pull/5', headSha: 'h5' })
  const text = reviewPrompts('', [a], en, { 'o/r#5': { id: 77, where: 'Work in /src/r.' } })
  expect(text).toStartWith('Refine my pending review on https://github.com/o/r/pull/5 with me; it reviews head h5.')
  expect(text.includes('My pending review 77 is on this PR')).toBe(true)
  expect(text).toEndWith('Work in /src/r.\n')
  expect(text.includes('`gh api -X POST repos/o/r/pulls/5/reviews/77/events -f event=COMMENT`')).toBe(true)
  expect(reviewPrompts('', [a], en)).toBe('Review https://github.com/o/r/pull/5.\n')
})

test('a review skill names the skill in each request, but not in a pending review Claude refines', async () => {
  const a = item({ repo: 'o/r', number: 5, url: 'https://github.com/o/r/pull/5', headSha: 'h5' })
  const b = item({ url: 'https://github.com/o/r/pull/6' })
  expect(reviewPrompts('', [a, b], en, {}, 'my-review')).toBe(
    'Review https://github.com/o/r/pull/5 with the /my-review skill.\nReview https://github.com/o/r/pull/6 with the /my-review skill.\n',
  )
  expect(reviewPrompt('', b, ko, undefined, 'my-review')).toBe('/my-review 스킬로 https://github.com/o/r/pull/6 리뷰해 줘.\n')
  expect(reviewPrompts('', [a], en, { 'o/r#5': { id: 77, where: 'Work in /src/r.' } }, 'my-review')).toStartWith('Refine my pending review')
  expect(reviewPrompts('Review https://github.com/o/r/pull/6 with the /my-review skill.', [b], en, {}, 'my-review')).toBe('')
  expect(parseReviewSkills(' /my-review ')).toBe('my-review')
  expect(parseReviewSkills(undefined)).toBe('')
})

test('the PRs added in the drawer go into the prompt together, none twice', async () => {
  const a = item({ url: 'https://github.com/o/r/pull/1' })
  const b = item({ url: 'https://github.com/o/r/pull/2' })
  expect(reviewPrompts('', [a, b], en)).toBe('Review https://github.com/o/r/pull/1.\nReview https://github.com/o/r/pull/2.\n')
  expect(reviewPrompts('Review https://github.com/o/r/pull/1.', [a, b], en)).toBe('\nReview https://github.com/o/r/pull/2.\n')
  expect(reviewPrompts('draft', [], en)).toBe('')
})

test('a PR counts as added only when the draft names its exact link', async () => {
  const url = 'https://github.com/o/r/pull/12'
  expect(hasRequest(reviewPrompt('', item({ url }), ko), url)).toBe(true)
  expect(hasRequest('Review https://github.com/o/r/pull/123.', url)).toBe(false)
  expect(hasRequest('Review https://github.com/o/r/pull/12/files', url)).toBe(false)
  expect(hasRequest('', url)).toBe(false)
})

test('my last review is the latest one I left, whoever else reviewed after', async () => {
  const reviews = [
    { author: { login: 'Me' }, commit: { oid: 'old' } },
    { author: { login: 'me' }, commit: { oid: 'new' } },
    { author: { login: 'other' }, commit: { oid: 'later' } },
    { author: null, commit: null },
    { state: 'PENDING', author: { login: 'me' }, commit: { oid: 'draft' } },
  ]
  expect(lastReviewedSha(reviews, 'me')).toBe('new')
  expect(lastReviewedSha([], 'me')).toBeUndefined()
})

// GitHub files a lone thread reply as a COMMENTED review with no body, on whatever commit is the head then.
const reply = (login: string, oid: string, replies = 1) =>
  ({ state: 'COMMENTED', body: '', author: { login }, commit: { oid }, comments: { totalCount: replies, nodes: Array.from({ length: replies }, () => ({ replyTo: { id: 'c' } })) } })

test('a thread reply is not my last review, so a commit I only answered on still reads as not reviewed', async () => {
  const approved = { state: 'APPROVED', body: '', author: { login: 'me' }, commit: { oid: 'a' }, comments: { totalCount: 0, nodes: [] } }
  expect(lastReviewedSha([approved, reply('me', 'b')], 'me')).toBe('a')
  const inline = { state: 'COMMENTED', body: '', author: { login: 'me' }, commit: { oid: 'c' }, comments: { totalCount: 2, nodes: [{ replyTo: { id: 'x' } }, { replyTo: null }] } }
  expect(lastReviewedSha([approved, inline], 'me')).toBe('c')
  expect(lastReviewedSha([approved, { ...reply('me', 'd'), body: 'Looks good now' }], 'me')).toBe('d')
  expect(lastReviewedSha([reply('me', 'b')], 'me')).toBeUndefined()
})

test('the thread replies since my review count what others answered after it, not before and not mine', async () => {
  const mine = { state: 'CHANGES_REQUESTED', body: 'Please fix', author: { login: 'me' }, commit: { oid: 'a' }, comments: { totalCount: 3, nodes: [] } }
  expect(repliesSince([reply('ann', 'a'), mine, reply('ann', 'a', 2), reply('me', 'a'), reply('bob', 'a')], 'me')).toBe(3)
  expect(repliesSince([mine], 'me')).toBe(0)
  expect(repliesSince([reply('ann', 'a')], 'me')).toBe(0)
})

test('a request again on the very commit I reviewed is unchanged; quiet and hide leave it out of the notices until a new commit', async () => {
  const unchanged = item({ number: 1, isRerequest: true, reviewedSha: 'h1' })
  const moved = item({ number: 2, isRerequest: true, reviewedSha: 'h0' })
  expect([unchanged, moved, item({ number: 3 })].map(isUnchangedRerequest)).toEqual([true, false, false])

  expect(newArrivals([], [unchanged, moved], 'show').map(i => i.number)).toEqual([1, 2])
  for (const mode of ['quiet', 'hide'] as const) {
    expect(newArrivals([], [unchanged, moved], mode).map(i => i.number)).toEqual([2])
    const seen = shownReady([unchanged, moved], mode)
    expect(newArrivals(seen, [{ ...unchanged, headSha: 'h2' }, moved], mode).map(i => i.number)).toEqual([1])
  }
  expect(mutedLast([unchanged, moved], 'quiet').map(i => i.number)).toEqual([2, 1])
  expect(mutedLast([unchanged, moved], 'show').map(i => i.number)).toEqual([1, 2])
  expect([undefined, 'quiet', 'hide', 'loud'].map(parseUnchanged)).toEqual(['show', 'quiet', 'hide', 'show'])
})

test('a hidden PR comes back once it gets a new commit', async () => {
  expect(isHidden({ 'r#1': 'h1' }, item({}))).toBe(true)
  expect(isHidden({ 'r#1': 'h1' }, item({ headSha: 'h2' }))).toBe(false)
})

test('only PRs not seen before are announced, never on the first run or for drafts', async () => {
  const list = [item({ number: 1 }), item({ number: 2 }), item({ number: 3, isDraft: true })]
  expect(newArrivals(undefined, list, 'show')).toEqual([])
  expect(newArrivals(['r#1'], list, 'show').map(i => i.number)).toEqual([2])
})

test('only a session that finds the shared inbox stale and unclaimed goes to GitHub', async () => {
  const now = 1_000_000_000
  expect(shouldFetch({ items: [] }, now, false)).toBe(true)
  expect(shouldFetch({ items: [], mine: [], fetchedAt: now - 60_000 }, now, false)).toBe(false)
  expect(shouldFetch({ items: [], mine: [], fetchedAt: now - REFRESH_MS }, now, false)).toBe(true)
  expect(shouldFetch({ items: [], mine: [], fetchedAt: now - 60_000 }, now, true)).toBe(true)
  expect(shouldFetch({ items: [], fetchingSince: now - 60_000 }, now, true)).toBe(false)
  expect(shouldFetch({ items: [], fetchingSince: now - 6 * 60_000 }, now, false)).toBe(true)
})

test('a failed fetch is retried in a minute instead of after a full refresh', async () => {
  const now = 1_000_000_000
  expect(shouldFetch({ items: [], fetchedAt: now - 60_000, retryAt: now + RETRY_MS }, now, false)).toBe(false)
  expect(shouldFetch({ items: [], fetchedAt: now - 60_000, retryAt: now }, now, false)).toBe(true)
})

test('an unreadable cache file is skipped while a write may be running, then read as missing', async () => {
  const writtenAt = 1_000_000_000
  expect(isTorn(writtenAt, writtenAt + 1_000)).toBe(false)
  expect(isTorn(writtenAt, writtenAt + TORN_MS)).toBe(true)
})

test('an unchanged PR keeps its summary; a failed one is retried three times, then kept', async () => {
  expect(reusableSummary(item({}), 'h1')).toEqual({ summary: 's', why: 'w', impact: [] })
  expect(reusableSummary(item({}), 'h2')).toBeUndefined()
  expect(reusableSummary(undefined, 'h1')).toBeUndefined()
  expect(reusableSummary(item({ summaryFailed: 2 }), 'h1')).toBeUndefined()
  expect(reusableSummary(item({ summaryFailed: 3 }), 'h1')?.summaryFailed).toBe(3)
  expect(failedSummary('t', 'api-error', item({ summaryFailed: 2 }), 'h1', en).summaryFailed).toBe(3)
  expect(failedSummary('t', 'api-error', item({ summaryFailed: 2 }), 'h2', en).summaryFailed).toBe(1)
})

test('a draft that becomes ready is announced then', async () => {
  const seen = shownReady([item({ number: 1, isDraft: true })], 'show')
  expect(newArrivals(seen, [item({ number: 1 })], 'show').map(i => i.number)).toEqual([1])
})

test('waiting counts from the latest request to me or a team still on the PR, not from creation', async () => {
  const pr = (events: { createdAt: string; requestedReviewer: { login?: string; slug?: string } }[], teams: string[]) =>
    ({
      createdAt: '2026-08-01T00:00:00Z',
      reviewRequests: { nodes: teams.map(slug => ({ requestedReviewer: { slug } })) },
      timelineItems: { nodes: events },
    }) as unknown as Parameters<typeof requestedAt>[0]
  const events = [
    { createdAt: '2026-08-02T00:00:00Z', requestedReviewer: { login: 'Me' } },
    { createdAt: '2026-10-01T00:00:00Z', requestedReviewer: { login: 'other' } },
    { createdAt: '2026-09-01T00:00:00Z', requestedReviewer: { slug: 'fe' } },
  ]
  expect(requestedAt(pr(events, ['fe']), 'me')).toBe('2026-09-01T00:00:00Z')
  expect(requestedAt(pr(events, []), 'me')).toBe('2026-08-02T00:00:00Z')
  expect(requestedAt(pr([], []), 'me')).toBe('2026-08-01T00:00:00Z')
})

test('the head commit\'s time comes from the one commit the search asks for, and is absent when GitHub gives none', async () => {
  const pr = (nodes: { commit: { committedDate: string } }[] | undefined) => ({ ...(nodes ? { commits: { nodes } } : {}) }) as unknown as Parameters<typeof headCommittedAt>[0]
  expect(headCommittedAt(pr([{ commit: { committedDate: '2026-10-27T09:50:00Z' } }]))).toBe('2026-10-27T09:50:00Z')
  expect(headCommittedAt(pr([]))).toBeUndefined()
  expect(headCommittedAt(pr(undefined))).toBeUndefined()
  expect(INBOX_QUERY.includes('commits(last: 1) { nodes { commit { committedDate } } }')).toBe(true)
})

test('the configured scope narrows the base query, and empty means every repository', async () => {
  expect(searchQuery('')).toBe('is:pr is:open review-requested:@me')
  expect(searchQuery('  org:acme repo:me/tool ')).toBe('is:pr is:open review-requested:@me org:acme repo:me/tool')
})

test('the review scope follows the shared scope, and an empty one adds nothing', async () => {
  expect(searchQuery('org:acme', ' -label:wip ')).toBe('is:pr is:open review-requested:@me org:acme -label:wip')
  expect(searchQuery('', '-author:app/dependabot')).toBe('is:pr is:open review-requested:@me -author:app/dependabot')
  expect(searchQuery('org:acme', '')).toBe(searchQuery('org:acme'))
})

test('a review scope gets its own lists file, and none keeps the file the scope alone names', async () => {
  expect(inboxKey('me', 'org:a', '', 'en')).toBe(cacheKey('me', 'org:a', 'en'))
  expect(inboxKey('me', 'org:a', '  ', 'en')).toBe(cacheKey('me', 'org:a', 'en'))
  expect(inboxKey('me', 'org:a', '-label:wip', 'en')).not.toBe(cacheKey('me', 'org:a', 'en'))
  expect(inboxKey('me', 'org:a', '-label:wip', 'en')).not.toBe(inboxKey('me', 'org:a', '-label:docs', 'en'))
})

test('each account and scope gets its own shared cache file', async () => {
  expect(cacheKey('', '')).toMatch(/^[0-9a-f]{8}$/)
  expect(cacheKey('', 'org:a')).toBe(cacheKey('', 'org:a'))
  expect(cacheKey('', 'org:a')).not.toBe(cacheKey('', 'org:b'))
  expect(cacheKey('me', 'org:a')).not.toBe(cacheKey('', 'org:a'))
})

test('a fresh file written by an older version of the mod, without the tabs, is refreshed', async () => {
  const now = 1_000_000_000
  expect(shouldFetch({ items: [], fetchedAt: now - 60_000 }, now, false)).toBe(true)
  expect(shouldFetch({ items: [], fetchedAt: now - 60_000, retryAt: now + RETRY_MS }, now, false)).toBe(false)
})

test('summaries are cached per language, so a switch never reuses a summary written in the other one', async () => {
  expect(cacheKey('me', 'org:a', 'en')).not.toBe(cacheKey('me', 'org:a', 'ko'))
})

test('the model is asked for the chosen language and keeps the same JSON contract', async () => {
  for (const [rules, other] of [[summaryRules('en'), summaryRules('ko')], [summaryRules('ko'), summaryRules('en')]] as const) {
    expect(rules).toContain('Return only JSON: {"summary": string, "why": string, "impact": [{"text": string, "warn": boolean}]}')
    expect(rules).not.toBe(other)
  }
  expect(summaryRules('en')).toContain('Write in plain English')
  expect(summaryRules('en')).not.toContain('합니다체')
  expect(summaryRules('ko')).toContain('합니다체')
  expect(sinceRules('en')).toContain('Write in plain English')
  expect(sinceRules('ko')).toContain('합니다체')
})

test('a failed summary explains itself in the chosen language', async () => {
  expect(failedSummary('t', 'api-error', undefined, 'h1', en).why).toBe('Could not write a summary (api-error).')
  expect(failedSummary('t', 'api-error', undefined, 'h1', ko).why).toBe('요약을 만들지 못했습니다 (api-error).')
})

test('the status line counts whole minutes since the last fetch', async () => {
  const now = 1_000_000_000
  expect(minutesSince(undefined, now)).toBeUndefined()
  expect(minutesSince(now - 59_000, now)).toBe(0)
  expect(minutesSince(now - 5 * 60_000, now)).toBe(5)
  expect([en.status.updated(0), en.status.updated(5)]).toEqual(['Updated just now', 'Updated 5 min ago'])
  expect([ko.status.updated(0), ko.status.updated(5)]).toEqual(['방금 갱신', '5분 전 갱신'])
})

test('a card shows two labels then a count of the rest, its comments, and a base that is not the default branch', async () => {
  const repository = { nameWithOwner: 'o/r', defaultBranchRef: { name: 'main' } }
  const details = detailsOf({ repository, labels: { nodes: [{ name: 'bug' }, { name: 'ui' }, { name: 'p1' }] }, comments: { totalCount: 3 }, baseRefName: 'release/2' })
  expect(details).toEqual({ labels: ['bug', 'ui', 'p1'], comments: 3, offBase: 'release/2' })
  expect(detailsText(details, en)).toBe('→ release/2 · bug, ui +1 · 3 comments')
  expect(detailsOf({ repository, labels: { nodes: [] }, comments: { totalCount: 0 }, baseRefName: 'main' })).toEqual({})
  expect(detailsText({ labels: ['bug'], comments: 1 }, en)).toBe('bug · 1 comment')
})

test('the refresh interval comes from the option', async () => {
  const now = 1_000_000_000
  const file = { items: [], mine: [], fetchedAt: now - 5 * 60_000 }
  expect(shouldFetch(file, now, false)).toBe(false)
  expect(shouldFetch(file, now, false, 5 * 60_000)).toBe(true)
})
