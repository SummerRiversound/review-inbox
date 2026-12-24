import assert from 'node:assert/strict'
import { test } from 'node:test'
import { issueHide, prHide } from '../shared/tabs'
import type { InboxItem, IssueItem, MyPr } from '../shared/types'
import { permissionsOf, postedOf, reviewGroups, counted, workGroups } from '../shared/view'
import { bandFocus, parseSeverityNames, topFindings } from '../shared/autoreview'
import { MESSAGES } from '../shared/i18n'
import { autoLine, focusLine } from '../shared/autoline'
import { axesFor } from './my-pr'

const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  repo: 'o/r', number: n, title: `PR ${n}`, url: `u${n}`, headSha: `h${n}`, author: 'ann', createdAt: '2026-11-01T00:00:00Z',
  requestedAt: '2026-11-01T00:00:00Z', isDraft: false, files: 1, additions: 1, deletions: 0, summary: `S${n}`, why: '', impact: [], isRerequest: false, ...over,
})
const pr = (n: number, as: string): MyPr => ({ repo: 'o/r', number: n, title: `Mine ${n}`, url: `m${n}`, createdAt: '2026-11-01T00:00:00Z', ciPending: false, newReviews: [], axes: axesFor(as) })
const issue = (n: number, kind: IssueItem['kind']): IssueItem => ({ kind, repo: 'o/r', number: n, title: `Issue ${n}`, url: `i${n}`, at: '2026-11-02T00:00:00Z' })

test('review requests group as the mod groups them, and a hidden one stays out until its head moves', () => {
  const items = [item(1), item(2, { team: 'platform' }), item(3, { isDraft: true }), item(4)]
  const hidden = { 'o/r#4': 'h4' }
  const g = reviewGroups({ items, hidden, notes: {}, unchanged: 'show' })
  assert.deepEqual([g.direct, g.team, g.drafts].map(list => list.map(i => i.number)), [[1], [2], [3]])
  assert.deepEqual(g.hidden, ['o/r#4'])
  assert.equal(counted({ items, hidden, notes: {}, unchanged: 'show' }).length, 2)
  assert.deepEqual(reviewGroups({ items: [item(4, { headSha: 'new' })], hidden, notes: {}, unchanged: 'show' }).direct.map(i => i.number), [4])
})

test('a request again on the commit I reviewed is counted under show, listed last and uncounted under quiet, and away under hide', () => {
  const unchanged = item(1, { isRerequest: true, reviewedSha: 'h1' })
  const items = [unchanged, item(2)]
  const at = (unchanged: 'show' | 'quiet' | 'hide') => ({ items, hidden: {}, notes: {}, unchanged })
  assert.deepEqual(reviewGroups(at('show')).direct.map(i => i.number), [1, 2])
  assert.equal(counted(at('show')).length, 2)
  assert.deepEqual(reviewGroups(at('quiet')).direct.map(i => i.number), [2, 1])
  assert.equal(counted(at('quiet')).length, 1)
  // Away until a new commit, and not among the cards Show hidden brings back, since that clears my own hides only.
  assert.deepEqual(reviewGroups(at('hide')).direct.map(i => i.number), [2])
  assert.deepEqual(reviewGroups(at('hide')).hidden, [])
  assert.equal(counted(at('hide')).length, 1)
  assert.deepEqual(reviewGroups({ ...at('hide'), items: [{ ...unchanged, headSha: 'h9' }] }).direct.map(i => i.number), [1])
})

test('my work splits my PRs, my issues and mentions of my work, without what I hid', () => {
  const hiddenPr = pr(2, 'changes')
  const hiddenIssue = issue(6, 'mention')
  const hidden = Object.fromEntries([prHide(hiddenPr, Date.now()), issueHide(hiddenIssue)])
  const g = workGroups({ mine: [pr(1, 'waiting'), hiddenPr], issues: [issue(5, 'assigned'), hiddenIssue, issue(7, 'reference')], hidden, notes: {} })
  assert.deepEqual(g.prs.map(p => p.number), [1])
  assert.deepEqual(g.issues.map(i => i.number), [5])
  assert.deepEqual(g.references.map(i => i.number), [7])
  assert.equal(g.hidden.length, 2)
})

test("an auto review card lists its top three findings, most severe first, by the severity names I set", () => {
  const f = (severity: 'blocker' | 'major' | 'minor' | 'nit', n: number) => ({ severity, path: `a${n}.ts`, line: n, body: `Finding ${n}\nwhy it matters` })
  const findings = [f('nit', 1), f('minor', 2), f('blocker', 3), f('major', 4), f('blocker', 5)]
  const mine = parseSeverityNames('Blocker, Decision needed, Follow-up, nit', MESSAGES.en.auto.severities)
  assert.deepEqual(topFindings(findings, mine), ['Blocker · a3.ts:3 · Finding 3', 'Blocker · a5.ts:5 · Finding 5', 'Decision needed · a4.ts:4 · Finding 4'])
  // Three names, not four: the language's own.
  assert.deepEqual(topFindings([f('minor', 2)], parseSeverityNames('a, b, c', MESSAGES.en.auto.severities)), ['minor · a2.ts:2 · Finding 2'])
})

test('Auto review done lists the posted reviews newest first, leaving out an entry of another shape', () => {
  const posted = (at: number) => ({ repo: 'o/r', number: at, title: `PR ${at}`, url: `u${at}`, verdict: 'comment' as const, at })
  const file = { jobs: {}, postedFrom: 1, posted: [posted(1), { repo: 'o/r', number: '2' }, null, { ...posted(3), verdict: 'merged' }, posted(4)] } as never
  assert.deepEqual(postedOf(file), [posted(4), posted(1)])
  assert.deepEqual(postedOf({ jobs: {}, postedFrom: 1, posted: 'x' } as never), [])
  assert.deepEqual(postedOf(undefined), [])
})

test('Auto review done leaves out what was posted before the group was there, and everything until the plugin has marked when that was', () => {
  const posted = (at: number) => ({ repo: 'o/r', number: 7, title: 'PR 7', url: 'u7', verdict: 'approve' as const, at })
  // The same PR posted on at each new head stays once per post, as the drawer lists it.
  assert.deepEqual(postedOf({ jobs: {}, postedFrom: 10, posted: [posted(5), posted(10), posted(20)] }), [posted(20), posted(10)])
  assert.deepEqual(postedOf({ jobs: {}, posted: [posted(5), posted(20)] }), [])
})

test('the auto review line follows the running review, else the next one to start, and counts the others waiting', () => {
  assert.deepEqual(bandFocus({ 'o/r#1': { kind: 'queued', ahead: 1 }, 'o/r#2': { kind: 'running', since: 5 }, 'o/r#3': { kind: 'settling', startsAt: 9 } }), { key: 'o/r#2', state: { kind: 'running', since: 5 }, waiting: 2 })
  assert.deepEqual(bandFocus({ 'o/r#1': { kind: 'queued', ahead: 1 }, 'o/r#4': { kind: 'queued', ahead: 0 } }), { key: 'o/r#4', state: { kind: 'queued', ahead: 0 }, waiting: 1 })
  assert.equal(bandFocus({ 'o/r#1': { kind: 'capped' } }), undefined)
})

test('the auto review line names the PR, how long its review has run and how many wait, or the next one and when it starts', () => {
  const m = MESSAGES.en
  const names = m.auto.severities
  const now = 10 * 60_000
  const items = [item(1), item(2), item(3)]
  assert.deepEqual(focusLine({ 'o/r#1': { kind: 'queued', ahead: 0 }, 'o/r#2': { kind: 'running', since: now - 7 * 60_000 } }, items, m, now, names), {
    text: 'o/r #2 · Auto review running · 7 min so far · 1 more waiting',
    isRunning: true,
  })
  assert.deepEqual(focusLine({ 'o/r#3': { kind: 'settling', startsAt: now + 90_000 } }, items, m, now, names), { text: 'o/r #3 · Auto review starts in about 2 min, once the commits settle', isRunning: false })
  const opens = new Date(2026, 10, 11, 9).getTime()
  assert.deepEqual(focusLine({ 'o/r#3': { kind: 'settling', startsAt: opens, isOffHours: true } }, items, m, now, names), { text: 'o/r #3 · Auto review: outside its hours, starts at 11-11 09:00', isRunning: false })
  assert.equal(focusLine({ 'o/r#9': { kind: 'running', since: now } }, items, m, now, names), undefined)
})

test('a finished auto review shows its findings counted by my severity names, with its top three', () => {
  const names = parseSeverityNames('Blocker, Decision needed, Follow-up, nit', MESSAGES.en.auto.severities)
  const result = { verdict: 'request-changes' as const, summary: 's', findings: [{ severity: 'major' as const, path: 'a.ts', line: 3, body: 'Drops the last row' }] }
  const line = autoLine({ kind: 'done', result, reviewId: 7 }, MESSAGES.en, 0, names)!
  assert.match(line.text, /1 Decision needed/)
  assert.deepEqual(line.findings, ['Decision needed · a.ts:3 · Drops the last row'])
})

test('run requests are listed oldest first with facts the plugin read, only while their PR is on the list at that head, and an author off the team is marked', () => {
  const asked = (askedAt: number, association: string) => ({ what: 'npm test', why: 'It may throw', association, askedAt })
  const file = {
    jobs: {
      'o/r#1': { headSha: 'h1', firstSeenAt: 0, status: 'permission' as const, permission: asked(2, 'MEMBER') },
      'o/r#2': { headSha: 'h2', firstSeenAt: 0, status: 'permission' as const, permission: asked(1, 'FIRST_TIME_CONTRIBUTOR') },
      'o/r#3': { headSha: 'old', firstSeenAt: 0, status: 'permission' as const, permission: asked(0, 'OWNER') },
      'o/r#4': { headSha: 'h4', firstSeenAt: 0, status: 'permission' as const, permission: asked(3, '') },
      'o/r#5': { headSha: 'h5', firstSeenAt: 0, permission: { ...asked(0, 'OWNER'), decision: 'grant' as const } },
    },
  }
  const list = permissionsOf(file, [item(1), item(2, { author: 'stranger' }), item(3), item(4), item(5)])
  assert.deepEqual(list.map(p => [p.number, p.author, p.head, p.outside]), [[2, 'stranger', 'h2', true], [1, 'ann', 'h1', false], [4, 'ann', 'h4', true]])
  assert.deepEqual(Object.keys(list[0]!).sort(), ['askedAt', 'association', 'author', 'head', 'key', 'number', 'outside', 'private', 'repo', 'title', 'url', 'what', 'why'])
  // Read where the repository is private; a request stored before that was kept reads as public.
  assert.deepEqual(permissionsOf({ jobs: { 'o/r#1': { ...file.jobs['o/r#1'], permission: { ...asked(2, 'MEMBER'), private: true } } } }, [item(1)]).map(p => p.private), [true])
  assert.equal(list[0]!.private, false)
  assert.deepEqual(autoLine({ kind: 'permission' }, MESSAGES.en, 0, MESSAGES.en.auto.severities), { text: 'Waiting for your permission to run code', tone: 'warning' })
})
