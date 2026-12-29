import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { createAutoReview, type ReviewDeps, type Reviewer } from '../server/review'
import { parseSchedule } from '../shared/schedule'
import { autoStates, contentKey, marker, REQUEST_TOOL, reviewerRules, SUBMIT_TOOL, trackHeads } from '../shared/autoreview'
import type { Gh } from '../shared/fetch'
import { DEFAULT_CONFIG, type InboxConfig, inboxSettings } from '../shared/settings'
import type { AutoReviewFile, InboxItem } from '../shared/types'
import { runRequestTools } from '../server/tools'
import { permissionsOf, postedOf } from '../shared/view'

const DAY = 86_400_000
const context = { agent: {} as never, paseo: undefined as never, signal: new AbortController().signal }
const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  repo: 'o/r', number: n, title: `PR ${n}`, url: `u${n}`, headSha: `head${n}`, author: 'ann', createdAt: '2026-11-01T00:00:00Z',
  requestedAt: `2026-11-0${n}T00:00:00Z`, isDraft: false, files: 1, additions: 2, deletions: 0, summary: '', why: '', impact: [], isRerequest: false, ...over,
})
const ANSWER = JSON.stringify({ verdict: 'comment', summary: 'Reads fine', findings: [{ severity: 'minor', path: 'a.ts', line: 1, body: 'Name it after what it holds' }] })

// GitHub for one account `me`: the reviews already on each PR, and each pending review the plugin makes.
// `heads` is what GitHub says each PR's head is now, its job's head unless set.
function github(reviews: Record<number, object[]> = {}, heads: Record<number, string> = {}) {
  const created: { pr: string; input: { commit_id: string; body: string; comments: { path: string; line: number; body: string }[] } }[] = []
  const posted: string[] = []
  const deleted: string[] = []
  const gh: Gh = async (args, _env, stdin) => {
    const call = args.join(' ')
    const pr = Number(/pulls\/(\d+)|pr diff (\d+)/.exec(call)?.slice(1).find(Boolean))
    if (call === 'api user --jq .login') return 'me\n'
    if (call === `api repos/o/r/pulls/${pr} --jq .head.sha`) return `${heads[pr] ?? `head${pr}`}\n`
    if (/^api -X POST repos\/o\/r\/pulls\/\d+\/reviews\/\d+\/events/.test(call)) return void posted.push(call), '{}'
    if (call.startsWith('api -X DELETE')) {
      deleted.push(call)
      reviews[pr] = (reviews[pr] ?? []).filter(r => !call.endsWith(`/reviews/${(r as { id: number }).id}`))
      return '{}'
    }
    if (call.startsWith('api -X POST')) {
      created.push({ pr: call, input: JSON.parse(stdin!) })
      ;(reviews[pr] ??= []).push({ id: 77, state: 'PENDING', commit_id: JSON.parse(stdin!).commit_id, login: 'me' })
      return '77\n'
    }
    if (call.includes('/reviews')) return (reviews[pr] ?? []).map(r => JSON.stringify(r)).join('\n')
    if (call.includes('/files')) return `${JSON.stringify({ filename: 'a.ts', patch: '@@ -0,0 +1,2 @@\n+x\n+y' })}\n`
    if (call.startsWith('pr diff')) return 'the diff'
    throw new Error('not here')
  }
  return { gh, created, posted, deleted }
}

// An installed skill: its folder holds what the reviewer is told to read.
const playbook = mkdtempSync(join(tmpdir(), 'review-inbox-skill-'))
writeFileSync(join(playbook, 'SKILL.md'), 'Lead with the verdict')
mkdirSync(join(playbook, 'references'))
writeFileSync(join(playbook, 'references', 'labels.md'), 'labels')

// A reviewer during whose read the PR gets the new head `newer`.
const pushedDuring = (reviewer: Reviewer, heads: Record<number, string>): Reviewer => async run => ((heads[1] = 'newer'), reviewer(run))

function setup(items: InboxItem[], config: Partial<InboxConfig>, gh: Gh, reviewer: Reviewer, start?: AutoReviewFile, git: (cwd: string, args: string[]) => Promise<boolean> = async () => false, extra: Partial<ReviewDeps> = {}) {
  let now = Date.parse('2026-11-10T09:00:00Z')
  let auto = start
  const told: string[] = []
  const runsDir = mkdtempSync(join(tmpdir(), 'review-inbox-runs-'))
  const review = createAutoReview({
    gh,
    git,
    // No package manager here unless a test hands one in.
    exec: async () => ({ ok: false, out: 'not here' }),
    env: async () => ({}),
    config: async () => ({ ...DEFAULT_CONFIG, autoReview: true, settleMinutes: 0, ...config }),
    loadInbox: async () => ({ items, fetchedAt: now }),
    // A read that takes a moment, as a file read does, so writers that overlap interleave.
    loadAuto: async () => {
      const file = auto
      await new Promise(r => setImmediate(r))
      return file
    },
    saveAuto: async (_, file) => void (auto = structuredClone(file)),
    runsDir,
    clonesDir: join(runsDir, '..', `${basename(runsDir)}-clones`),
    reviewer,
    // As the daemon would answer with Claude ready: auto is Claude's default, a model set by name stands.
    pickModel: async wanted => (wanted === 'auto' || wanted === '' ? 'claude/claude-sonnet-5-5' : wanted),
    skill: async name => (name === 'review-playbook' ? playbook : undefined),
    now: () => now,
    language: () => 'en',
    announce: async (item, text) => void told.push(`${text} · ${item.repo} #${item.number}`),
    ...extra,
  })
  return { ...review, auto: () => auto!, runsDir, told, later: (ms: number) => (now += ms) }
}

// A reviewer that answers `answer` and keeps what it was handed, with the diff it found in its folder; a second run answers `then`.
function reviewerSaying(answer: { answer: string } | { error: string } = { answer: ANSWER }, then = answer) {
  const runs: { prompt: string; provider: string; diff: string; folder: string; files: string[] }[] = []
  const reviewer: Reviewer = async run => {
    const files = ['skills/review-playbook/SKILL.md', 'skills/review-playbook/references/labels.md'].filter(f => existsSync(join(run.folder, f)))
    runs.push({ prompt: run.prompt, provider: run.provider, diff: readFileSync(join(run.folder, 'pr.diff'), 'utf8'), folder: run.folder, files })
    return runs.length === 1 ? answer : then
  }
  return { reviewer, runs }
}

test('a review request whose commits settled is reviewed once, and the answer becomes my pending review on its head', async () => {
  const { gh, created } = github()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], { reviewer: 'codex/gpt-5.5', skills: 'review-playbook' }, gh, reviewer)
  await s.tick()
  await s.tick()

  assert.equal(runs.length, 1)
  assert.equal(runs[0]!.diff, 'the diff')
  assert.equal(runs[0]!.provider, 'codex/gpt-5.5')
  assert.match(runs[0]!.prompt, /Review u1: "PR 1" by ann, head commit head1/)
  assert.match(runs[0]!.prompt, /read and follow these skills, copied into the run folder: skills\/review-playbook\/SKILL\.md\./)
  assert.deepEqual(runs[0]!.files, ['skills/review-playbook/SKILL.md', 'skills/review-playbook/references/labels.md'])
  assert.equal(existsSync(runs[0]!.folder), false)
  assert.equal(created.length, 1)
  assert.equal(created[0]!.input.commit_id, 'head1')
  assert.deepEqual(created[0]!.input.comments.map(c => [c.path, c.line]), [['a.ts', 1]])
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, 'done')
  assert.equal(job.reviewId, 77)
  assert.equal(job.result?.summary, 'Reads fine')
})

test('the reviewer is told how I usually sound, as learned from my own review comments, for its tone only', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], {}, gh, reviewer, undefined, undefined, { style: async () => 'Short and direct; asks questions.' })
  await s.tick()
  assert.match(runs[0]!.prompt, /How I usually sound \(tone only; the writing rules and my instructions win where they differ\): Short and direct; asks questions\./)

  const none = reviewerSaying()
  await setup([item(1)], {}, github().gh, none.reviewer).tick()
  assert.doesNotMatch(none.runs[0]!.prompt, /How I usually sound/)
})

test('a skill that is not installed is left out of what the reviewer is told to read', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  await setup([item(1)], { skills: 'missing' }, gh, reviewer).tick()

  assert.equal(runs.length, 1)
  assert.doesNotMatch(runs[0]!.prompt, /skills/)
})

test('with auto review off nothing is read or started', async () => {
  const { gh, created } = github()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], { autoReview: false }, gh, reviewer)
  await s.tick()
  assert.equal(runs.length + created.length, 0)
})

test('the daily limit holds the next review until the next day, oldest request first', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(2), item(1)], { daily: 1 }, gh, reviewer)
  await s.tick()
  await s.tick()
  assert.deepEqual(runs.map(r => /Review (u\d)/.exec(r.prompt)![1]), ['u1'])
  assert.equal(s.auto().started, 1)

  s.later(DAY)
  await s.tick()
  assert.deepEqual(runs.map(r => /Review (u\d)/.exec(r.prompt)![1]), ['u1', 'u2'])
})

test('a head I already reviewed, or with my pending review, is left alone without a model call', async () => {
  const { gh, created } = github({ 1: [{ id: 5, state: 'COMMENTED', commit_id: 'head1', login: 'me' }], 2: [{ id: 6, state: 'PENDING', commit_id: 'head2', login: 'Me' }] })
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1), item(2)], {}, gh, reviewer)
  await s.tick()
  await s.tick()
  assert.equal(runs.length + created.length, 0)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
  assert.equal(s.auto().jobs['o/r#2']!.reviewId, 6)
  assert.equal(s.auto().started ?? 0, 0)
})

test('a reviewer that fails is tried once more, then the job keeps why', async () => {
  const { gh, created } = github()
  const { reviewer, runs } = reviewerSaying({ error: 'the reviewer stopped (error)' })
  const s = setup([item(1)], {}, gh, reviewer)
  for (let i = 0; i < 3; i++) await s.tick()
  assert.equal(runs.length, 2)
  assert.equal(created.length, 0)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'failed')
  assert.equal(s.auto().jobs['o/r#1']!.error, 'the reviewer stopped (error)')
})

test('a PR whose last commit is newer than the wait is not reviewed yet', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1, { headCommittedAt: '2026-11-10T08:50:00Z' })], { settleMinutes: 30 }, gh, reviewer)
  await s.tick()
  assert.equal(runs.length, 0)
  s.later(20 * 60_000)
  await s.tick()
  assert.equal(runs.length, 1)
})

// Hours are the machine's own clock, so the tests set theirs from it whatever zone they run in.
const localHour = (at: number) => new Date(at).getHours()
const wrap = (hour: number) => (hour + 24) % 24

test('outside the auto review hours no review starts by itself, and the waiting one starts when they open', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const now = localHour(Date.parse('2026-11-10T09:00:00Z'))
  const s = setup([item(1)], { hours: `${wrap(now + 2)}-${wrap(now + 4)}` }, gh, reviewer)
  await s.tick()
  assert.equal(runs.length, 0)
  s.later(2 * 60 * 60_000)
  await s.tick()
  assert.equal(runs.length, 1)
})

test('a review I ask for by hand starts outside the auto review hours too', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const now = localHour(Date.parse('2026-11-10T09:00:00Z'))
  const asked: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, manual: true } } }
  const s = setup([item(1)], { hours: `${wrap(now + 2)}-${wrap(now + 4)}` }, gh, reviewer, asked)
  await s.tick()
  assert.equal(runs.length, 1)
})

test('a card waiting on the hours says when they open, and one whose commits settle inside them keeps its own wait', () => {
  const noon = new Date(2026, 10, 10, 12).getTime()
  const settings = { ...settled, settleMs: 30 * 60_000, hours: { text: '9-18', entries: parseSchedule('9-18')! } }
  const card = item(1, { headCommittedAt: new Date(noon).toISOString() })
  const file = trackHeads({ jobs: {} }, [card], noon)
  const state = (now: number) => autoStates(file, [card], settings, now)['o/r#1']
  assert.deepEqual(state(noon), { kind: 'settling', startsAt: noon + 30 * 60_000 })
  const late = item(1, { headCommittedAt: new Date(2026, 10, 10, 17, 45).toISOString() })
  const opens = new Date(2026, 10, 11, 9).getTime()
  assert.deepEqual(autoStates(trackHeads({ jobs: {} }, [late], noon), [late], settings, new Date(2026, 10, 10, 17, 50).getTime())['o/r#1'], { kind: 'settling', startsAt: opens, isOffHours: true })
  assert.deepEqual(state(new Date(2026, 10, 10, 20).getTime()), { kind: 'settling', startsAt: opens, isOffHours: true })
})

test('a cron with set minutes reviews what waited for its moment, one after another, and leaves later requests to the next', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const start = new Date(2026, 10, 10, 8, 0).getTime()
  const iso = (hour: number, minute = 0) => new Date(2026, 10, 10, hour, minute).toISOString()
  let now = start
  const items = [item(1, { requestedAt: iso(7), headCommittedAt: iso(7) }), item(2, { requestedAt: iso(8, 30), headCommittedAt: iso(7) })]
  const s = setup(items, { hours: '0 9,14 * * *' }, gh, reviewer, undefined, undefined, { now: () => now, loadInbox: async () => ({ items, fetchedAt: now }) })
  await s.tick()
  assert.equal(runs.length, 0)
  now = new Date(2026, 10, 10, 9, 0, 20).getTime()
  await s.tick()
  now += 10 * 60_000
  await s.tick()
  assert.equal(runs.length, 2)
  items.push(item(3, { requestedAt: iso(9, 5), headCommittedAt: iso(7) }))
  await s.tick()
  assert.equal(runs.length, 2)
  now = new Date(2026, 10, 10, 14, 1).getTime()
  await s.tick()
  assert.equal(runs.length, 3)
})

test('a cron saved after its moment starts nothing until it comes due again', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  let now = new Date(2026, 10, 10, 15).getTime()
  const items = [item(1, { requestedAt: new Date(2026, 10, 9).toISOString() })]
  const s = setup(items, { hours: '0 9 * * *' }, gh, reviewer, undefined, undefined, { now: () => now, loadInbox: async () => ({ items, fetchedAt: now }) })
  await s.tick()
  now += 60_000
  await s.tick()
  assert.equal(runs.length, 0)
  now = new Date(2026, 10, 11, 9).getTime()
  await s.tick()
  assert.equal(runs.length, 1)
})

test('what the daily limit held back from a cron moment waits for the next one, not for midnight', () => {
  const day = (d: number, hour: number) => new Date(2026, 10, d, hour).getTime()
  const card = item(1, { requestedAt: new Date(day(9, 0)).toISOString(), headCommittedAt: new Date(day(9, 0)).toISOString() })
  const file = { ...trackHeads({ jobs: {} }, [card], day(9, 0)), hours: { text: '0 18 * * *', since: day(9, 0) }, day: new Date(day(10, 18)).toDateString(), started: 5 }
  const settings = { ...settled, hours: { text: '0 18 * * *', entries: parseSchedule('0 18 * * *')! } }
  assert.deepEqual(autoStates(file, [card], settings, day(10, 19))['o/r#1'], { kind: 'capped' })
  assert.deepEqual(autoStates(file, [card], settings, day(11, 1))['o/r#1'], { kind: 'settling', startsAt: day(11, 18), isOffHours: true })
  // Under the limit, the same moment's reviews go on past midnight.
  assert.deepEqual(autoStates({ ...file, started: 4 }, [card], settings, day(11, 1))['o/r#1'], { kind: 'queued', ahead: 0 })
})

test('a review the daemon left running when it stopped starts again', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const left: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'running', startedAt: 1 } } }
  const s = setup([item(1)], {}, gh, reviewer, left)
  await s.tick()
  assert.equal(runs.length, 1)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
})

const CHANGES = JSON.stringify({ verdict: 'request-changes', summary: 'Breaks retries', findings: [{ severity: 'major', path: 'a.ts', line: 2, body: 'A failed request keeps its key' }] })

test('my own words and severity names reach the reviewer, and the names reach the review', async () => {
  const { gh, created } = github()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], { instructions: 'Check money paths first.', severityNames: 'Blocker, Decide, Improve, Nit' }, gh, reviewer)
  await s.tick()
  assert.match(runs[0]!.prompt, /Check money paths first\./)
  assert.match(runs[0]!.prompt, /minor "Improve"/)
  assert.match(created[0]!.input.body, /Improve/)
})

test('the icons I chose reach the review', async () => {
  const { gh, created } = github()
  const s = setup([item(1)], { icons: 'squares' }, gh, reviewerSaying({ answer: CHANGES }).reviewer)

  await s.tick()

  assert.match(created[0]!.input.body, /^## 🟥 Breaks retries\n\n#### 🟧 major\n/)
  assert.deepEqual(created[0]!.input.comments.map(c => c.body), ['🟧 **major · A failed request keeps its key**'])
})

test('with the second reviewer on, a draft with findings is checked and the checked answer becomes the review', async () => {
  const { gh, created } = github()
  const checked = JSON.stringify({ verdict: 'approve', summary: 'Holds up', findings: [] })
  const { reviewer, runs } = reviewerSaying({ answer: CHANGES }, { answer: checked })
  const s = setup([item(1)], { verify: true }, gh, reviewer)
  await s.tick()
  assert.equal(runs.length, 2)
  assert.match(runs[1]!.prompt, /Check this draft review/)
  assert.match(runs[1]!.prompt, /A failed request keeps its key/)
  assert.equal(created.length, 1)
  assert.equal(s.auto().jobs['o/r#1']!.result?.verdict, 'approve')
})

test('with the second reviewer on, a draft without findings is stored as it is', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying({ answer: JSON.stringify({ verdict: 'approve', summary: 'Fine', findings: [] }) })
  const s = setup([item(1)], { verify: true }, gh, reviewer)
  await s.tick()
  assert.equal(runs.length, 1)
})

// Over the large threshold: more than 50 files.
const large = (n: number) => item(n, { files: 60, additions: 3_000 })
const LENS_FOCUS = { 'user-facing': /Look only for user-facing: messages and wording, empty\/loading\/error states, layout and overflow\./, security: /Look only for security and permissions: auth checks, row filters, secrets, injection, trust boundaries\./, 'edge-cases': /Look only for edge cases and failure modes: boundaries, nulls, partial failure, retries, races, stored values\./ }
type LensId = keyof typeof LENS_FOCUS
const lensOf = (prompt: string) => (Object.keys(LENS_FOCUS) as LensId[]).find(id => LENS_FOCUS[id].test(prompt))
const said = (findings: { severity: string; path: string; line: number; body: string }[], verdict = findings.length > 0 ? 'comment' : 'approve') => ({ answer: JSON.stringify({ verdict, summary: 'Read', findings }) })

// A reviewer that answers the draft with `draft`, each lens with its own answer (none: no findings), and the check with `check` or, without one, by
// echoing the draft it is handed.
function lensReviewer(draft: { answer: string } | { error: string }, lenses: Partial<Record<LensId, { answer: string } | { error: string }>> = {}, check?: { answer: string } | { error: string; outOfTurns?: boolean }) {
  const runs: { kind: 'draft' | 'check' | LensId; prompt: string; provider: string; thinking: string; tools: string; title: string }[] = []
  const reviewer: Reviewer = async run => {
    const lens = lensOf(run.prompt)
    const kind = lens ?? (/Check this draft review/.test(run.prompt) ? 'check' : 'draft')
    runs.push({ kind, prompt: run.prompt, provider: run.provider, thinking: run.thinking, tools: run.tools, title: run.title })
    if (kind === 'check') return check ?? { answer: /Draft: (.*)$/m.exec(run.prompt)![1]! }
    if (lens) return lenses[lens] ?? said([])
    return draft
  }
  return { reviewer, runs }
}

test('a large pull request with lenses on gets three lens reviewers beside the draft, and their findings join it before the check', async () => {
  const { gh, created } = github()
  const { reviewer, runs } = lensReviewer(said([{ severity: 'minor', path: 'a.ts', line: 1, body: 'Name it after what it holds' }]), {
    security: said([{ severity: 'major', path: 'a.ts', line: 2, body: 'The row filter is skipped for admins\nEvery admin sees every tenant.' }]),
    'edge-cases': said([{ severity: 'minor', path: 'b.ts', line: 9, body: 'An empty list throws' }]),
  })
  const s = setup([large(1)], { lenses: true, reviewer: 'claude/claude-opus-5-5', reviewerThinking: 'high' }, gh, reviewer)
  await s.tick()

  assert.deepEqual(runs.map(r => r.kind).sort(), ['check', 'draft', 'edge-cases', 'security', 'user-facing'])
  // Each lens is told the same review as the draft, its one focus, on the drafter's model and thinking, held to reading.
  const draft = runs.find(r => r.kind === 'draft')!
  for (const lens of runs.filter(r => r.kind in LENS_FOCUS)) {
    assert.ok(lens.prompt.includes(draft.prompt.split('\n').slice(0, 3).join('\n')))
    assert.deepEqual([lens.provider, lens.thinking, lens.tools], ['claude/claude-opus-5-5', 'high', 'read'])
    assert.notEqual(lens.title, draft.title)
  }
  // The check runs last, over the merged findings.
  assert.equal(runs.at(-1)!.kind, 'check')
  assert.match(runs.at(-1)!.prompt, /The row filter is skipped for admins/)
  assert.match(runs.at(-1)!.prompt, /An empty list throws/)
  const result = s.auto().jobs['o/r#1']!.result!
  assert.deepEqual(result.findings.map(f => [f.path, f.line]), [['a.ts', 1], ['a.ts', 2], ['b.ts', 9]])
  // Each finding a lens found says which; the draft's own says nothing.
  assert.doesNotMatch(result.findings[0]!.body, /Found by lens/)
  assert.match(result.findings[1]!.body, /Found by lens: security and permissions_$/)
  assert.match(result.findings[2]!.body, /Found by lens: edge cases and failure modes_$/)
  assert.equal(created.length, 1)
  assert.match(created[0]!.input.comments.find(c => c.line === 2)!.body, /Found by lens: security and permissions_$/)
})

test('lenses off, or a pull request under the large threshold, starts no lens reviewer', async () => {
  const off = lensReviewer(said([]))
  await setup([large(1)], { lenses: false }, github().gh, off.reviewer).tick()
  assert.deepEqual(off.runs.map(r => r.kind), ['draft'])

  const small = lensReviewer(said([]))
  await setup([item(1)], { lenses: true }, github().gh, small.reviewer).tick()
  assert.deepEqual(small.runs.map(r => r.kind), ['draft'])
})

test('the same finding from the draft and from lenses is kept once, at its highest severity, marked with each lens that found it', async () => {
  const same = { path: 'a.ts', line: 1, body: 'Name it after what it holds' }
  const { reviewer } = lensReviewer(said([{ severity: 'minor', ...same }]), {
    'user-facing': said([{ severity: 'major', ...same, body: 'Name it after what it holds.\nThe label reads wrong.' }]),
    'edge-cases': said([{ severity: 'nit', ...same }]),
  })
  const s = setup([large(1)], { lenses: true }, github().gh, reviewer)
  await s.tick()
  const findings = s.auto().jobs['o/r#1']!.result!.findings
  assert.equal(findings.length, 1)
  assert.equal(findings[0]!.severity, 'major')
  assert.match(findings[0]!.body, /\n\n_Found by lens: user-facing; edge cases and failure modes_$/)
})

test('a lens that fails or stops leaves the draft and the other lenses standing', async () => {
  const { gh, created } = github()
  const { reviewer } = lensReviewer(said([{ severity: 'minor', path: 'a.ts', line: 1, body: 'Name it after what it holds' }]), {
    security: { error: 'the reviewer ran out of time' },
    'user-facing': { answer: 'not a review' },
    'edge-cases': said([{ severity: 'minor', path: 'b.ts', line: 9, body: 'An empty list throws' }]),
  })
  const s = setup([large(1)], { lenses: true }, gh, reviewer)
  await s.tick()
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, 'done')
  assert.deepEqual(job.result!.findings.map(f => [f.path, f.line]), [['a.ts', 1], ['b.ts', 9]])
  assert.equal(created.length, 1)
})

test('a lens is not invited to run code, and one that asks anyway is told to finish from what it read, so its findings are kept', async () => {
  const asks = JSON.stringify({ request: 'run', what: 'npm test', why: 'It changes behaviour', notes: 'An empty list throws' })
  for (const provider of ['claude/claude-opus-5-5', 'codex/gpt-5']) {
    const told: (string | undefined)[] = []
    const systems: Record<string, string> = {}
    const plain = lensReviewer(said([]))
    const reviewer: Reviewer = async run => {
      const lens = lensOf(run.prompt)
      systems[lens ?? 'draft'] ??= run.system
      if (lens !== 'edge-cases') return plain.reviewer(run)
      told.push(await run.followUp(asks))
      // One that keeps asking is not answered for ever.
      told.push(await run.followUp(asks))
      return said([{ severity: 'minor', path: 'b.ts', line: 9, body: 'An empty list throws' }])
    }
    const s = setup([large(1)], { lenses: true, reviewer: provider }, github().gh, reviewer)
    await s.tick()
    assert.match(told[0]!, /Nothing can be run in this review/)
    assert.equal(told[1], undefined)
    assert.deepEqual(s.auto().jobs['o/r#1']!.result!.findings.map(f => f.path), ['b.ts'])
    assert.match(systems.draft!, /Ask to run instead of finishing/)
    assert.doesNotMatch(systems.security!, /Ask to run/)
    assert.match(systems.security!, /ask for it instead of guessing/)
  }
})

test('with the second reviewer off, a check run only for the lenses that fails keeps the draft; with it on, the run fails as before', async () => {
  for (const check of [{ error: 'the reviewer ran out of turns', outOfTurns: true }, { error: 'boom' }, { answer: 'not a review' }]) {
    const { gh, created } = github()
    const { reviewer, runs } = lensReviewer(said([{ severity: 'minor', path: 'a.ts', line: 1, body: 'Name it after what it holds' }]), { security: said([{ severity: 'major', path: 'a.ts', line: 2, body: 'Leaks the token' }]) }, check)
    const s = setup([large(1)], { lenses: true }, gh, reviewer)
    await s.tick()
    const job = s.auto().jobs['o/r#1']!
    assert.equal(job.status, 'done')
    assert.deepEqual(job.result!.findings.map(f => [f.path, f.line, f.body]), [['a.ts', 1, 'Name it after what it holds']])
    assert.equal(runs.filter(r => r.kind === 'check').length, 1)
    assert.equal(created.length, 1)
  }
  const { gh, created } = github()
  const { reviewer } = lensReviewer(said([{ severity: 'minor', path: 'a.ts', line: 1, body: 'Name it after what it holds' }]), { security: said([{ severity: 'major', path: 'a.ts', line: 2, body: 'Leaks the token' }]) }, { error: 'boom' })
  const s = setup([large(1)], { lenses: true, verify: true }, gh, reviewer)
  await s.tick()
  assert.equal(created.length, 0)
  assert.equal(s.auto().jobs['o/r#1']!.error, 'boom')
})

test("a lens is credited only on the finding it found, not on the draft's own finding on the same line", async () => {
  const mine = { severity: 'minor', path: 'a.ts', line: 10, body: 'Name it after what it holds' }
  const theirs = { severity: 'major', path: 'a.ts', line: 10, body: 'The row filter is skipped for admins' }
  // The check drops the lens's finding, then keeps both.
  for (const kept of [[mine], [mine, theirs]]) {
    const { reviewer } = lensReviewer(said([mine]), { security: said([theirs]) }, said(kept))
    const s = setup([large(1)], { lenses: true }, github().gh, reviewer)
    await s.tick()
    const findings = s.auto().jobs['o/r#1']!.result!.findings
    assert.equal(findings[0]!.body, mine.body)
    if (kept.length > 1) assert.match(findings[1]!.body, /^The row filter is skipped for admins\n\n_Found by lens: security and permissions_$/)
  }
  // A finding the check rewords is still credited when it is the only one on its line.
  const { reviewer } = lensReviewer(said([]), { security: said([theirs]) }, said([{ ...theirs, body: 'Admins skip the row filter' }]))
  const s = setup([large(1)], { lenses: true }, github().gh, reviewer)
  await s.tick()
  assert.match(s.auto().jobs['o/r#1']!.result!.findings[0]!.body, /^Admins skip the row filter\n\n_Found by lens: security and permissions_$/)
})

test('with every tool on, a lens reviewer, held to reading, is told the repositories it may ask for, not folders it cannot open', async () => {
  const sibling = mkdtempSync(join(tmpdir(), 'review-inbox-lens-sibling-'))
  const { reviewer, runs } = lensReviewer(said([]))
  // The card's approval of every tool for this head.
  const approved: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, manual: true, approvedHead: 'head1' } } }
  await setup([large(1)], { lenses: true, tools: 'all', repoPaths: `o/api=${sibling}` }, github().gh, reviewer, approved).tick()
  const draft = runs.find(r => r.kind === 'draft')!
  assert.ok(draft.prompt.includes(`o/api at ${sibling}`))
  const lenses = runs.filter(r => r.kind in LENS_FOCUS)
  assert.equal(lenses.length, 3)
  for (const lens of lenses) {
    assert.doesNotMatch(lens.prompt, /sibling repositories/)
    assert.ok(lens.prompt.includes('Other repositories of mine you can ask for: o/api.'))
  }
})

test('a draft that fails fails the run as before, whatever the lenses found', async () => {
  const { gh, created } = github()
  const { reviewer } = lensReviewer({ error: 'boom' }, { security: said([{ severity: 'major', path: 'a.ts', line: 2, body: 'Leaks the token' }]) })
  const s = setup([large(1)], { lenses: true }, gh, reviewer)
  await s.tick()
  assert.equal(created.length, 0)
  assert.equal(s.auto().jobs['o/r#1']!.error, 'boom')
})

test('posted with its verdict, the review goes to GitHub as request changes and the job closes', async () => {
  const { gh, posted } = github()
  const { reviewer } = reviewerSaying({ answer: CHANGES })
  const s = setup([item(1)], { post: 'verdict' }, gh, reviewer)
  await s.tick()
  assert.deepEqual(posted, ['api -X POST repos/o/r/pulls/1/reviews/77/events -f event=REQUEST_CHANGES'])
  assert.equal(s.auto().jobs['o/r#1']!.status, 'closed')
  assert.deepEqual(s.auto().posted?.map(p => [p.number, p.verdict]), [[1, 'request-changes']])
})

test('posted as a comment, a request-changes review goes to GitHub as a comment', async () => {
  const { gh, posted } = github()
  const { reviewer } = reviewerSaying({ answer: CHANGES })
  const s = setup([item(1)], { post: 'comment' }, gh, reviewer)
  await s.tick()
  assert.deepEqual(posted, ['api -X POST repos/o/r/pulls/1/reviews/77/events -f event=COMMENT'])
})

test('a finished auto review is announced with what it suggests, a posted one with how it went out, and one whose post failed with why', async () => {
  const left = setup([item(1)], {}, github().gh, reviewerSaying({ answer: CHANGES }).reviewer)
  await left.tick()
  assert.deepEqual(left.told, ['Auto review done, suggests Request changes · o/r #1'])
  const posted = setup([item(1)], { post: 'comment' }, github().gh, reviewerSaying({ answer: CHANGES }).reviewer)
  await posted.tick()
  assert.deepEqual(posted.told, ['Auto review posted as Comment · o/r #1'])
  const heads: Record<number, string> = {}
  const moved = setup([item(1)], { post: 'verdict' }, github({}, heads).gh, pushedDuring(reviewerSaying({ answer: CHANGES }).reviewer, heads))
  await moved.tick()
  assert.deepEqual(moved.told, ['Auto review kept as your pending review; posting it failed: New commits since you looked: refresh and read them first. · o/r #1'])
  // A run that fails, or a head I already reviewed, says nothing.
  const failed = setup([item(1)], {}, github().gh, reviewerSaying({ error: 'boom' }).reviewer)
  await failed.tick()
  const reviewed = setup([item(1)], {}, github({ 1: [{ id: 5, state: 'COMMENTED', commit_id: 'head1', login: 'me' }] }).gh, reviewerSaying().reviewer)
  await reviewed.tick()
  assert.deepEqual([...failed.told, ...reviewed.told], [])
})

test('a head that moved before the review starts is not reviewed, and the job waits for the inbox to see the new head', async () => {
  const { gh, created } = github({}, { 1: 'newer' })
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], { post: 'verdict' }, gh, reviewer)
  await s.tick()
  assert.equal(runs.length, 0)
  assert.equal(created.length, 0)
  assert.equal(s.auto().started, undefined)
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, undefined)
  assert.equal(job.attempts, undefined)
})

test('a head that moved while the reviewer read stops the post, and the review stays my pending one', async () => {
  const heads: Record<number, string> = {}
  const { gh, posted } = github({}, heads)
  const { reviewer } = reviewerSaying({ answer: CHANGES })
  const s = setup([item(1)], { post: 'verdict' }, gh, pushedDuring(reviewer, heads))
  await s.tick()
  assert.equal(posted.length, 0)
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, 'done')
  assert.equal(job.reviewId, 77)
})

test('left pending, nothing is posted', async () => {
  const { gh, posted } = github()
  const { reviewer } = reviewerSaying({ answer: CHANGES })
  const s = setup([item(1)], {}, gh, reviewer)
  await s.tick()
  assert.equal(posted.length, 0)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
})

test('under an auto post setting, the pending review a moved head stopped is replaced by a review of the new head, and that one is posted', async () => {
  const items = [item(1)]
  const heads: Record<number, string> = {}
  const { gh: base, created, posted, deleted } = github({}, heads)
  // The new head changes the content, so the review is not carried to it.
  const gh: Gh = async (args, env, stdin) =>
    heads[1] === 'newer' && args.join(' ').includes('/files') ? `${JSON.stringify({ filename: 'a.ts', patch: '@@ -0,0 +1,1 @@\n+z' })}\n` : base(args, env, stdin)
  const { reviewer, runs } = reviewerSaying({ answer: CHANGES })
  const s = setup(items, { post: 'verdict' }, gh, pushedDuring(reviewer, heads))
  await s.tick()
  assert.equal(posted.length, 0)

  items[0] = item(1, { headSha: 'newer' })
  await s.tick()
  assert.equal(runs.length, 2)
  assert.deepEqual(deleted, ['api -X DELETE repos/o/r/pulls/1/reviews/77'])
  assert.deepEqual(created.map(c => c.input.commit_id), ['head1', 'newer'])
  assert.deepEqual(posted, ['api -X POST repos/o/r/pulls/1/reviews/77/events -f event=REQUEST_CHANGES'])
  assert.equal(s.auto().jobs['o/r#1']!.status, 'closed')
})

test('a pending review on an older commit stays mine when reviews are left pending, or when the auto review did not make it', async () => {
  const mine = () => ({ 1: [{ id: 6, state: 'PENDING', commit_id: 'old', login: 'me' }] })
  for (const [post, start] of [
    ['pending', { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, prev: { headSha: 'old', reviewId: 6 } } } }],
    ['verdict', undefined],
  ] as const) {
    const { gh, created, deleted } = github(mine())
    const { reviewer, runs } = reviewerSaying()
    const s = setup([item(1)], { post }, gh, reviewer, start)
    await s.tick()
    assert.equal(runs.length + created.length + deleted.length, 0)
    assert.equal(s.auto().jobs['o/r#1']!.status, 'stale')
  }
})

test('before the reviewer starts, the run folder holds the PR state, the changed files and rule documents at the head, and the stack below it', async () => {
  const base = github()
  const gh: Gh = async (args, env, stdin) => {
    const call = args.join(' ')
    if (call.startsWith('pr view 1 --repo o/r --json state,')) return '{"state":"OPEN","mergedAt":null,"baseRefName":"feat/a"}'
    if (call === 'api -H Accept: application/vnd.github.raw repos/o/r/contents/a.ts?ref=head1') return 'export const a = 1\n'
    if (call === 'api -H Accept: application/vnd.github.raw repos/o/r/contents/AGENTS.md?ref=head1') return 'Never mock our own components.\n'
    if (call.startsWith('pr list --repo o/r --state open')) {
      const pr = (number: number, baseRefName: string, headRefName: string) => ({ number, title: `PR ${number}`, url: `u${number}`, baseRefName, headRefName })
      return JSON.stringify([pr(9, 'main', 'feat/a'), pr(1, 'feat/a', 'feat/b'), pr(4, 'main', 'other')])
    }
    if (call.startsWith('api --paginate repos/o/r/pulls/9/comments')) return '{"url":"c9","path":"a.ts","line":1,"conclusion":"Assert before the value is used"}\n'
    return base.gh(args, env, stdin)
  }
  const seen: { system: string; prompt: string; files: Record<string, string | undefined> } [] = []
  const read = (folder: string, path: string) => (existsSync(join(folder, path)) ? readFileSync(join(folder, path), 'utf8') : undefined)
  const reviewer: Reviewer = async run => {
    seen.push({ system: run.system, prompt: run.prompt, files: Object.fromEntries(['pr.json', 'repo/a.ts', 'repo/AGENTS.md', 'repo/CLAUDE.md', 'stack.json'].map(p => [p, read(run.folder, p)])) })
    return { answer: ANSWER }
  }
  const s = setup([item(1)], {}, gh, reviewer)
  await s.tick()

  const [run] = seen
  assert.match(run!.files['pr.json']!, /"baseRefName":"feat\/a"/)
  assert.equal(run!.files['repo/a.ts'], 'export const a = 1\n')
  assert.equal(run!.files['repo/AGENTS.md'], 'Never mock our own components.\n')
  assert.equal(run!.files['repo/CLAUDE.md'], undefined)
  const stack = JSON.parse(run!.files['stack.json']!)
  assert.deepEqual(stack.below.map((p: { number: number }) => p.number), [9])
  assert.equal(stack.below[0].myComments[0].url, 'c9')
  assert.deepEqual(stack.above, [])
  // The task opens with what is blocked and where to read, and names the fetched files.
  assert.match(run!.prompt.split('\n')[0]!, /^Nobody can answer a permission request in this run, and you can only read files in the run folder .+\. Read it first/)
  assert.match(run!.prompt, /stack\.json \(/)
  assert.match(run!.prompt, /the rest of the repository is not there/)
  assert.ok(run!.system.includes(SUBMIT_TOOL))
})

test('an answer whose verdict line counts more than its own findings is a failure the job records, and is tried once more', async () => {
  const { gh, created } = github()
  const counted = JSON.stringify({ verdict: 'request-changes', summary: '**Requesting changes (2 major).**', findings: [{ severity: 'major', path: 'a.ts', line: 1, body: 'Decide the retry budget' }] })
  const { reviewer, runs } = reviewerSaying({ answer: counted }, { answer: CHANGES })
  const s = setup([item(1)], {}, gh, reviewer)
  await s.tick()
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.attempts, 1)
  assert.match(job.error ?? '', /counts 2 major but there are 1/)
  assert.equal(created.length, 0)
  await s.tick()
  assert.equal(runs.length, 2)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
  assert.equal(s.auto().jobs['o/r#1']!.error, undefined)
})

// A job as a finished review leaves it: my pending review 77 on the head, with the verdict it suggests.
const doneJob = (status: 'done' | 'stale' = 'done'): AutoReviewFile => ({
  jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status, reviewId: 77, ...(status === 'stale' ? { staleFrom: 'old' } : { result: JSON.parse(CHANGES) }) } },
})

test('Post and request changes from the card submits my pending review with that event, and the job closes', async () => {
  const { gh, posted } = github()
  const s = setup([item(1)], {}, gh, reviewerSaying().reviewer, doneJob())
  const out = await s.act({ key: 'o/r#1', action: 'post-changes', sha: 'head1' })
  assert.deepEqual(out, { ok: true, message: 'Posted, changes requested · o/r #1' })
  assert.deepEqual(posted, ['api -X POST repos/o/r/pulls/1/reviews/77/events -f event=REQUEST_CHANGES'])
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, 'closed')
  assert.equal(job.reviewId, undefined)
  // Closed, it is not reviewed again on this head.
  await s.tick()
  assert.equal(s.auto().jobs['o/r#1']!.status, 'closed')
})

test('new commits since the card was read stop a post, and the pending review stays', async () => {
  const { gh, posted } = github({}, { 1: 'newer' })
  const s = setup([item(1)], {}, gh, reviewerSaying().reviewer, doneJob())
  const out = await s.act({ key: 'o/r#1', action: 'post-approve', sha: 'head1' })
  assert.deepEqual(out, { ok: false, message: 'New commits since you looked: refresh and read them first.' })
  assert.equal(posted.length, 0)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
})

test('a card showing an older head than the list cannot post', async () => {
  const { gh, posted } = github()
  const s = setup([item(1)], {}, gh, reviewerSaying().reviewer, doneJob())
  const out = await s.act({ key: 'o/r#1', action: 'post-comment', sha: 'older' })
  assert.equal(out.ok, false)
  assert.equal(posted.length, 0)
})

test('Discard deletes my pending review and closes the job; GitHub refusing it says why and changes nothing', async () => {
  const { gh, deleted } = github({ 1: [{ id: 77, state: 'PENDING', commit_id: 'head1', login: 'me' }] })
  const s = setup([item(1)], {}, gh, reviewerSaying().reviewer, doneJob())
  assert.equal((await s.act({ key: 'o/r#1', action: 'discard', sha: 'head1' })).ok, true)
  assert.deepEqual(deleted, ['api -X DELETE repos/o/r/pulls/1/reviews/77'])
  assert.equal(s.auto().jobs['o/r#1']!.status, 'closed')

  const refusing: Gh = async args => (args.includes('DELETE') ? Promise.reject(new Error('Not Found')) : gh(args, {}))
  const t = setup([item(1)], {}, refusing, reviewerSaying().reviewer, doneJob())
  assert.deepEqual(await t.act({ key: 'o/r#1', action: 'discard', sha: 'head1' }), { ok: false, message: 'GitHub did not take it: Not Found' })
  assert.equal(t.auto().jobs['o/r#1']!.status, 'done')
})

test('a post is offered only on a finished review, and Review again only on a stale one', async () => {
  const { gh, posted, deleted } = github()
  const s = setup([item(1)], {}, gh, reviewerSaying().reviewer, doneJob('stale'))
  assert.equal((await s.act({ key: 'o/r#1', action: 'post-comment', sha: 'head1' })).ok, false)
  const t = setup([item(1)], {}, gh, reviewerSaying().reviewer, doneJob())
  assert.equal((await t.act({ key: 'o/r#1', action: 'review-again', sha: 'head1' })).ok, false)
  assert.equal(posted.length + deleted.length, 0)
})

test('Review again deletes the pending review on the older commit and reviews the head at once, past the daily limit and uncounted', async () => {
  const { gh, deleted, created } = github({ 1: [{ id: 77, state: 'PENDING', commit_id: 'old', login: 'me' }] })
  const { reviewer, runs } = reviewerSaying()
  const day = new Date(Date.parse('2026-11-10T09:00:00Z')).toDateString()
  const s = setup([item(1, { headCommittedAt: '2026-11-10T08:59:00Z' })], { daily: 1, settleMinutes: 30 }, gh, reviewer, { ...doneJob('stale'), day, started: 1 })
  assert.equal((await s.act({ key: 'o/r#1', action: 'review-again', sha: 'head1' })).ok, true)
  assert.deepEqual(deleted, ['api -X DELETE repos/o/r/pulls/1/reviews/77'])
  await s.tick()
  assert.equal(runs.length, 1)
  assert.deepEqual(created.map(c => c.input.commit_id), ['head1'])
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
  assert.equal(s.auto().started, 1)
})

test('Try again on a failed review starts it afresh, skipping the wait and the daily limit, and is not counted', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const day = new Date(Date.parse('2026-11-10T09:00:00Z')).toDateString()
  const failed: AutoReviewFile = { day, started: 1, jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'failed', attempts: 2, error: 'boom' } } }
  const s = setup([item(1, { headCommittedAt: '2026-11-10T08:59:00Z' })], { daily: 1, settleMinutes: 30 }, gh, reviewer, failed)
  assert.equal((await s.act({ key: 'o/r#1', action: 'run', sha: 'head1' })).ok, true)
  const asked = s.auto().jobs['o/r#1']!
  assert.equal(asked.manual, true)
  assert.equal(asked.error, undefined)
  await s.tick()
  assert.equal(runs.length, 1)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
  assert.equal(s.auto().started, 1)
})

test('a run already going, or a finished review, is not started again by hand', async () => {
  for (const status of ['running', 'done', 'closed'] as const) {
    const start: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status, startedAt: 1, reviewId: 77 } } }
    const s = setup([item(1)], {}, github().gh, reviewerSaying().reviewer, start)
    assert.equal((await s.act({ key: 'o/r#1', action: 'run', sha: 'head1' })).ok, false, status)
    assert.equal(s.auto().jobs['o/r#1']!.manual, undefined, status)
  }
})

test('a press and a scheduler tick at once both land in the state file: neither write is lost', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const failed: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'failed', attempts: 2, error: 'boom' } } }
  const s = setup([item(1)], {}, gh, reviewer, failed)
  const [pressed] = await Promise.all([s.act({ key: 'o/r#1', action: 'run', sha: 'head1' }), s.tick()])
  assert.equal(pressed.ok, true)
  await s.tick()
  assert.equal(runs.length, 1)
})

test('with Large PRs and Earlier requests off, such a card waits for a start by hand, which reviews it', async () => {
  const { gh } = github()
  const { reviewer, runs } = reviewerSaying()
  const big = item(1, { files: 80 })
  const s = setup([big], { large: false, backlog: false }, gh, reviewer, { enabledAt: Date.parse('2026-11-05T00:00:00Z'), jobs: {} })
  await s.tick()
  assert.equal(runs.length, 0)
  assert.equal((await s.act({ key: 'o/r#1', action: 'run', sha: 'head1' })).ok, true)
  await s.tick()
  assert.equal(runs.length, 1)
})

// A job I started by hand on head1 from the card, which approves All tools for that head.
const approvedOn = (head = 'head1'): AutoReviewFile => ({ jobs: { 'o/r#1': { headSha: head, firstSeenAt: 0, manual: true, approvedHead: head } } })
const toolsSeen = () => {
  const seen: { tools: string; system: string; skipApprovals: boolean }[] = []
  const reviewer: Reviewer = async run => (seen.push({ tools: run.tools, system: run.system, skipApprovals: run.skipApprovals }), { answer: ANSWER })
  return { seen, reviewer }
}

test('with All tools set, a review that starts by itself runs read-only: nobody approved running that head', async () => {
  const { reviewer, seen } = toolsSeen()
  const s = setup([item(1)], { tools: 'all' }, github().gh, reviewer)
  await s.tick()
  assert.equal(seen[0]!.tools, 'read')
  assert.doesNotMatch(seen[0]!.system, /every tool of the person's own setup/)
  assert.equal(s.auto().jobs['o/r#1']!.approvedHead, undefined)
})

test('settings saved with All tools for every review, a choice no longer offered, start reviews by themselves read-only, on Codex too', async () => {
  const { reviewer, seen } = toolsSeen()
  const { tools } = inboxSettings.schema.parse({ tools: 'always' })
  await setup([item(1)], { tools }, github().gh, reviewer).tick()
  await setup([item(1)], { tools, reviewer: 'codex/gpt-5.5' }, github().gh, reviewer).tick()
  assert.deepEqual(seen.map(r => r.tools), ['read', 'read'])
  assert.doesNotMatch(seen[0]!.system, /every tool of the person's own setup/)
})

test('a run asks nothing only when approvals are skipped in settings', async () => {
  const { reviewer, seen } = toolsSeen()
  await setup([item(1)], { tools: 'all', skipApprovals: true }, github().gh, reviewer, approvedOn()).tick()
  await setup([item(1)], { tools: 'all' }, github().gh, reviewer, approvedOn()).tick()
  assert.deepEqual(seen.map(r => r.skipApprovals), [true, false])
})

test('a start, Try again or Review again from the card approves All tools for that head, and the run gets every tool', async () => {
  const day = new Date(Date.parse('2026-11-10T09:00:00Z')).toDateString()
  const starts: [AutoReviewFile, 'run' | 'review-again'][] = [
    [{ jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, manual: true } } }, 'run'],
    [{ day, jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'failed', attempts: 2, error: 'boom' } } }, 'run'],
    [{ jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'stale', reviewId: 77, staleFrom: 'head0' } } }, 'review-again'],
  ]
  for (const [start, action] of starts) {
    const { reviewer, seen } = toolsSeen()
    // Review again starts from my pending review on the older commit, which it deletes.
    const reviews: Record<number, object[]> = action === 'review-again' ? { 1: [{ id: 77, state: 'PENDING', commit_id: 'head0', login: 'me' }] } : {}
    const s = setup([item(1)], { tools: 'all' }, github(reviews).gh, reviewer, start)
    assert.equal((await s.act({ key: 'o/r#1', action, sha: 'head1' })).ok, true, action)
    assert.equal(s.auto().jobs['o/r#1']!.approvedHead, 'head1')
    await s.tick()
    assert.equal(seen[0]?.tools, 'all', action)
  }
})

test('an approval holds for its head only: new commits review read-only until started again', async () => {
  const { reviewer, seen } = toolsSeen()
  const s = setup([item(1, { headSha: 'head2' })], { tools: 'all' }, github({}, { 1: 'head2' }).gh, reviewer, approvedOn('head1'))
  await s.tick()
  assert.equal(seen[0]!.tools, 'read')
})

test('a run the daemon left goes again with the tools its head had: read-only unless a person approved that head', async () => {
  for (const [approvedHead, tools] of [[undefined, 'read'], ['head1', 'all']] as const) {
    const { reviewer, seen } = toolsSeen()
    const left: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'running', startedAt: 1, ...(approvedHead ? { approvedHead } : {}) } } }
    const s = setup([item(1)], { tools: 'all' }, github().gh, reviewer, left)
    await s.tick()
    assert.equal(seen[0]!.tools, tools)
  }
})

test('with Read only set, an approved head still runs read-only', async () => {
  const { reviewer, seen } = toolsSeen()
  const s = setup([item(1)], { tools: 'read' }, github().gh, reviewer, approvedOn())
  await s.tick()
  assert.equal(seen[0]!.tools, 'read')
})

test('the reviewer is started with the turns and tools set, and one that runs out of turns fails at once with the setting to raise', async () => {
  const { gh, created } = github()
  const seen: { tools: string; maxTurns: number; system: string; prompt: string }[] = []
  const reviewer: Reviewer = async run => (seen.push(run), { error: 'Reached maximum number of turns (60)', outOfTurns: true })
  const s = setup([item(1)], { maxTurns: 60, tools: 'all' }, gh, reviewer, approvedOn())
  await s.tick()
  await s.tick()
  assert.equal(seen.length, 1)
  assert.equal(seen[0]!.tools, 'all')
  assert.equal(seen[0]!.maxTurns, 60)
  assert.match(seen[0]!.system, /every tool of the person's own setup/)
  assert.doesNotMatch(seen[0]!.prompt, /you can only read files in the run folder/)
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, 'failed')
  assert.equal(job.error, 'the reviewer used all 60 turns before it answered; Turns in the auto review settings allows more')
  assert.equal(created.length, 0)
})

test('a review the turn limit stopped is marked so, its card line says so, and a later run that answers clears the mark', async () => {
  const { gh } = github()
  const { reviewer } = reviewerSaying({ error: 'Reached maximum number of turns (40)' }, { answer: ANSWER })
  const outOfTurns: Reviewer = async run => ({ ...(await reviewer(run)), ...(seenOnce++ === 0 ? { outOfTurns: true } : {}) })
  let seenOnce = 0
  const s = setup([item(1)], {}, gh, outOfTurns)
  await s.tick()
  await s.tick()
  assert.equal(s.auto().jobs['o/r#1']!.outOfTurns, true)
  assert.deepEqual(autoStates(s.auto(), [item(1)], settled, Date.now())['o/r#1'], { kind: 'failed', error: s.auto().jobs['o/r#1']!.error, outOfTurns: true })
  // Try again starts afresh, so the mark goes with the run it asks for.
  assert.equal((await s.act({ key: 'o/r#1', action: 'run', sha: 'head1' })).ok, true)
  assert.equal(s.auto().jobs['o/r#1']!.outOfTurns, undefined)
  await s.tick()
  await s.tick()
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
  assert.equal(s.auto().jobs['o/r#1']!.outOfTurns, undefined)
})

const NOW = Date.parse('2026-11-10T09:00:00Z')
// GitHub's answer to my 👀, one `locks` entry an add: 201 when this add put it there, 200 with the one already there. `calls` keeps each add and removal.
function locking(base: Gh, locks: { status: number; id: number; at: number }[], calls: string[]): Gh {
  return async (args, env, stdin) => {
    const call = args.join(' ')
    if (call.startsWith('api -i -X POST repos/o/r/issues/1/reactions -f content=eyes')) {
      calls.push('add')
      const lock = locks.shift()!
      return `HTTP/2.0 ${lock.status} OK\nContent-Type: application/json\n\n${JSON.stringify({ id: lock.id, created_at: new Date(lock.at).toISOString() })}\n`
    }
    if (call.startsWith('api -X DELETE repos/o/r/issues/')) return calls.push(call), '{}'
    return base(args, env, stdin)
  }
}

test('a review that starts puts my 👀 on the PR, kept on its job while it runs, and takes it off when the review is stored or fails', async () => {
  for (const answer of [{ answer: ANSWER }, { error: 'the reviewer stopped (error)' }]) {
    const calls: string[] = []
    const held: (string | undefined)[] = []
    let s: ReturnType<typeof setup>
    const reviewer: Reviewer = async () => (held.push(s.auto().jobs['o/r#1']!.lock), answer)
    s = setup([item(1)], {}, locking(github().gh, [{ status: 201, id: 3, at: NOW }], calls), reviewer)
    await s.tick()
    assert.deepEqual(held, ['repos/o/r/issues/1/reactions/3'])
    assert.deepEqual(calls, ['add', 'api -X DELETE repos/o/r/issues/1/reactions/3'])
    assert.equal(s.auto().jobs['o/r#1']!.lock, undefined)
  }
})

test("another machine's 👀 that may still be reviewing leaves the PR to it: no review here, the card says it runs there, and it is looked at again after five minutes", async () => {
  const calls: string[] = []
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], {}, locking(github().gh, [{ status: 200, id: 3, at: NOW - 10 * 60_000 }, { status: 201, id: 4, at: NOW }], calls), reviewer)
  await s.tick()
  assert.equal(runs.length, 0)
  assert.deepEqual(calls, ['add'])
  assert.deepEqual(s.auto().jobs['o/r#1']!.elsewhere, { since: NOW - 10 * 60_000, until: NOW + 5 * 60_000 })
  const settings = { isOn: true, daily: 5, large: true, backlog: true, settleMs: 0 }
  assert.deepEqual(autoStates(s.auto(), [item(1)], settings, NOW)['o/r#1'], { kind: 'running', since: NOW - 10 * 60_000 })
  await s.tick()
  assert.equal(runs.length, 0)

  s.later(5 * 60_000)
  await s.tick()
  assert.equal(runs.length, 1)
  assert.equal(s.auto().jobs['o/r#1']!.elsewhere, undefined)
})

test('a 👀 older than any review may take, left by a machine that stopped mid-review, is taken over and the review runs here', async () => {
  const calls: string[] = []
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], {}, locking(github().gh, [{ status: 200, id: 3, at: NOW - 3 * 60 * 60_000 }, { status: 201, id: 4, at: NOW }], calls), reviewer)
  await s.tick()
  assert.equal(runs.length, 1)
  assert.deepEqual(calls, ['add', 'api -X DELETE repos/o/r/issues/1/reactions/3', 'add', 'api -X DELETE repos/o/r/issues/1/reactions/4'])
})

test("another machine's 👀 stands for as long as a review may take under the time limit: the draft and its check, and the time around them", async () => {
  const at = async (maxMinutes: number, minutesAgo: number) => {
    const { reviewer, runs } = reviewerSaying()
    const s = setup([item(1)], { maxMinutes }, locking(github().gh, [{ status: 200, id: 3, at: NOW - minutesAgo * 60_000 }, { status: 201, id: 4, at: NOW }], []), reviewer)
    await s.tick()
    return runs.length
  }
  assert.deepEqual([await at(30, 60), await at(30, 100)], [0, 1])
  assert.deepEqual([await at(120, 240), await at(120, 280)], [0, 1])
})

test('the time limit of the settings goes to the reviewer; one that runs out is tried once more, then its card says which setting allows more', async () => {
  const seen: number[] = []
  const reviewer: Reviewer = async run => (seen.push(run.maxMinutes), { error: 'the reviewer ran out of time', outOfTime: true })
  const s = setup([item(1)], { maxMinutes: 90 }, github().gh, reviewer)
  await s.tick()
  const error = 'the reviewer did not answer within 90 minutes; Time limit in the auto review settings allows more'
  assert.deepEqual([s.auto().jobs['o/r#1']!.status, s.auto().jobs['o/r#1']!.error], [undefined, error])
  await s.tick()
  assert.deepEqual([s.auto().jobs['o/r#1']!.status, s.auto().jobs['o/r#1']!.error], ['failed', error])
  assert.deepEqual(seen, [90, 90])
})

test('a run the daemon left when it stopped has its 👀 and worktree taken off before the review starts again', async () => {
  const calls: string[] = []
  const git = async (cwd: string, args: string[]) => (calls.push(`${cwd} ${args.join(' ')}`), false)
  const { reviewer, runs } = reviewerSaying()
  const left: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'running', startedAt: 1, lock: 'repos/o/r/issues/1/reactions/3', checkout: '/src/r' } } }
  const s = setup([item(1)], {}, locking(github().gh, [{ status: 201, id: 4, at: NOW }], calls), reviewer, left, git)
  await s.tick()
  assert.equal(runs.length, 1)
  assert.deepEqual(calls.slice(0, 3), ['api -X DELETE repos/o/r/issues/1/reactions/3', `/src/r worktree remove --force ${join(s.runsDir, 'o-r-1-head1', 'repo')}`, 'add'])
})

const PATCH_FILES = [{ filename: 'a.ts', patch: '@@ -0,0 +1,2 @@\n+x\n+y' }]
const CARRIED = { verdict: 'request-changes' as const, summary: 'One bug.', findings: [{ severity: 'major' as const, path: 'a.ts', line: 2, body: 'mine' }] }
// GitHub with my pending review 6 on the commit `old`, as I edited it there: its body, a comment on a line and one on a whole file.
function pendingOnOld(refuse = false) {
  const base = github({ 1: [{ id: 6, state: 'PENDING', commit_id: 'old', login: 'me' }] })
  const gh: Gh = async (args, env, stdin) => {
    const call = args.join(' ')
    if (call === 'api repos/o/r/pulls/1/reviews/6 --jq .body') return `Edited on GitHub.\n\n${marker('old', 'k')}\n`
    if (call.startsWith('api --paginate repos/o/r/pulls/1/reviews/6/comments')) return `${JSON.stringify({ path: 'a.ts', position: 2, body: '**major** mine' })}\n${JSON.stringify({ path: 'b.ts', position: null, body: 'whole file' })}\n`
    if (refuse && call.startsWith('api -X POST repos/o/r/pulls/1/reviews --input') && JSON.parse(stdin!).commit_id === 'head1') throw new Error('Unprocessable Entity')
    return base.gh(args, env, stdin)
  }
  return { ...base, gh }
}
const prevOn = (key: string) => ({ jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, prev: { headSha: 'old', reviewId: 6, contentKey: key, result: CARRIED } } } })

test('a rebase with the same content carries my pending review to the new head, edits kept, with no model call and no notice', async () => {
  const g = pendingOnOld()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], {}, g.gh, reviewer, prevOn(contentKey(PATCH_FILES)))
  await s.tick()

  assert.equal(runs.length, 0)
  assert.deepEqual(g.deleted, ['api -X DELETE repos/o/r/pulls/1/reviews/6'])
  assert.equal(g.created[0]!.input.commit_id, 'head1')
  assert.deepEqual(g.created[0]!.input.comments, [{ path: 'a.ts', position: 2, body: '**major** mine' }])
  assert.equal(g.created[0]!.input.body, `Edited on GitHub.\n\n${marker('head1', 'k')}\n\n- \`b.ts\` whole file`)
  const job = s.auto().jobs['o/r#1']!
  assert.deepEqual([job.status, job.reviewId, job.carriedFrom, job.prev, s.auto().started], ['done', 77, 'old', undefined, undefined])
  const settings = { isOn: true, daily: 5, large: true, backlog: true, settleMs: 0 }
  assert.deepEqual(autoStates(s.auto(), [item(1)], settings, NOW)['o/r#1'], { kind: 'done', result: CARRIED, reviewId: 77, carriedFrom: 'old' })
  assert.deepEqual(s.told, [])
})

test('new content since my pending review leaves it where it is and the card offers Review again', async () => {
  const g = pendingOnOld()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], {}, g.gh, reviewer, prevOn('other'))
  await s.tick()
  assert.equal(runs.length + g.created.length + g.deleted.length, 0)
  assert.deepEqual([s.auto().jobs['o/r#1']!.status, s.auto().jobs['o/r#1']!.staleFrom], ['stale', 'old'])
})

test('a carry GitHub refuses puts my pending review back on its commit, and the job keeps why', async () => {
  const g = pendingOnOld(true)
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], {}, g.gh, reviewer, prevOn(contentKey(PATCH_FILES)))
  await s.tick()
  assert.equal(runs.length, 0)
  assert.deepEqual(g.created.map(c => [c.input.commit_id, c.input.body]), [['old', `Edited on GitHub.\n\n${marker('old', 'k')}\n\n- \`b.ts\` whole file`]])
  assert.deepEqual([s.auto().jobs['o/r#1']!.attempts, s.auto().jobs['o/r#1']!.error], [1, 'Unprocessable Entity'])
})

test('with the repository folder known, the reviewer reads a detached worktree at the head inside its run folder, removed when the run ends either way', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'review-inbox-repo-'))
  for (const [tools, answer] of [['read', { answer: ANSWER }], ['all', { error: 'the reviewer ran out of time' }]] as const) {
    const calls: string[] = []
    const git = async (cwd: string, args: string[]) => {
      calls.push([cwd === repo ? 'repo' : cwd, ...args].join(' '))
      if (args.includes('add')) mkdirSync(args.at(-2)!, { recursive: true })
      return true
    }
    const base = github()
    const fetched: string[] = []
    const gh: Gh = async (args, env, stdin) => (args.join(' ').includes('/contents/') && fetched.push(args.join(' ')), base.gh(args, env, stdin))
    const seen: { prompt: string; folder: string; isThere: boolean; checkout?: string }[] = []
    let s: ReturnType<typeof setup>
    const reviewer: Reviewer = async run => (seen.push({ prompt: run.prompt, folder: run.folder, isThere: existsSync(join(run.folder, 'repo')), checkout: s.auto().jobs['o/r#1']!.checkout }), answer)
    s = setup([item(1)], { tools, repoPaths: `o/r=${repo}, o/api=${repo}` }, gh, reviewer, tools === 'all' ? approvedOn() : undefined, git)
    await s.tick()

    const [run] = seen
    const worktree = join(run!.folder, 'repo')
    const add = tools === 'read' ? `repo -c core.symlinks=false worktree add --detach ${worktree} head1` : `repo worktree add --detach ${worktree} head1`
    assert.deepEqual(calls, ['repo fetch --quiet origin pull/1/head', add, `repo worktree remove --force ${worktree}`])
    assert.deepEqual([run!.isThere, run!.checkout], [true, repo])
    assert.ok(run!.prompt.includes(`The code at the head commit is in ${run!.folder}/repo/.`))
    assert.deepEqual(fetched, [])
    // A locked reviewer reads only its run folder, so it is told of no other folder, only of the repositories it may ask for.
    if (tools === 'read') {
      assert.doesNotMatch(run!.prompt, /sibling repositories/)
      assert.ok(run!.prompt.includes('Other repositories of mine you can ask for: o/api.'))
    } else {
      assert.ok(run!.prompt.includes(`My working copies of its sibling repositories, on whatever branch I left them and possibly behind: o/api at ${repo}.`))
      assert.doesNotMatch(run!.prompt, /you can ask for:/)
    }
    assert.equal(existsSync(run!.folder), false)
    assert.equal(s.auto().jobs['o/r#1']!.checkout, undefined)
  }
})

test("without a folder of mine, the reviewer reads the head in a worktree of the inbox's own copy, made once and fetched through gh", async () => {
  const calls: string[] = []
  const git = async (cwd: string, args: string[]) => {
    calls.push([cwd.endsWith(join('o', 'r')) ? 'copy' : cwd, ...args].join(' '))
    if (args[0] === 'init') writeFileSync(join(cwd, 'HEAD'), '')
    if (args.includes('add') && args.includes('--detach')) mkdirSync(args.at(-2)!, { recursive: true })
    return true
  }
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1), item(2)], {}, github().gh, reviewer, undefined, git)
  await s.tick()
  await s.tick()
  const worktree = join(s.runsDir, 'o-r-1-head1', 'repo')
  const second = join(s.runsDir, 'o-r-2-head2', 'repo')
  assert.deepEqual(calls, [
    'copy init --quiet --bare',
    'copy config credential.helper ',
    'copy config --add credential.helper !gh auth git-credential',
    'copy remote add origin https://github.com/o/r.git',
    'copy fetch --quiet --filter=blob:none origin pull/1/head',
    `copy -c core.symlinks=false worktree add --detach ${worktree} head1`,
    `copy worktree remove --force ${worktree}`,
    'copy fetch --quiet --filter=blob:none origin pull/2/head',
    `copy -c core.symlinks=false worktree add --detach ${second} head2`,
    `copy worktree remove --force ${second}`,
  ])
  assert.ok(runs[0]!.prompt.includes(`The code at the head commit is in ${runs[0]!.folder}/repo/.`))
})

test('without a usable folder or copy the reviewer gets the files fetched from GitHub: a folder git refuses falls to the copy, and a copy git cannot make is dropped', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'review-inbox-repo-'))
  for (const [repoPaths, mine] of [['', []], ['o/r=/nowhere/r', []], [`o/r=${repo}`, ['fetch --quiet origin pull/1/head']]] as const) {
    const calls: string[] = []
    const git = async (_cwd: string, args: string[]) => (calls.push(args.join(' ')), false)
    const { reviewer, runs } = reviewerSaying()
    const s = setup([item(1)], { repoPaths }, github().gh, reviewer, undefined, git)
    await s.tick()
    assert.deepEqual(calls, [...mine, 'init --quiet --bare'])
    assert.equal(existsSync(join(s.runsDir, '..', `${basename(s.runsDir)}-clones`, 'o', 'r')), false)
    assert.match(runs[0]!.prompt, /Only the diff is here/)
  }
})

// A reviewer that reads until it is stopped; `begun` settles once it started.
function readingUntilStopped() {
  let started = () => {}
  const begun = new Promise<void>(resolve => (started = resolve))
  const reviewer: Reviewer = run =>
    new Promise(resolve => {
      started()
      run.signal.addEventListener('abort', () => resolve({ error: 'the review was stopped' }))
    })
  return { reviewer, begun }
}

test('a running review stops when its PR gets a new commit, or closes or stops asking for me: nothing is stored, and its 👀 and run folder go', async () => {
  for (const change of ['new head', 'gone'] as const) {
    const items = [item(1)]
    const calls: string[] = []
    const base = github()
    const { reviewer, begun } = readingUntilStopped()
    const s = setup(items, { post: 'verdict' }, locking(base.gh, [{ status: 201, id: 3, at: NOW }], calls), reviewer)
    const running = s.tick()
    await begun
    if (change === 'new head') items[0] = item(1, { headSha: 'newer' })
    else items.pop()
    await s.tick()
    await running

    assert.equal(base.created.length + base.posted.length, 0)
    assert.deepEqual(calls, ['add', 'api -X DELETE repos/o/r/issues/1/reactions/3'])
    assert.deepEqual(s.auto().jobs['o/r#1'], change === 'new head' ? { headSha: 'newer', firstSeenAt: NOW } : undefined)
    assert.deepEqual(readdirSync(s.runsDir), [])
    assert.deepEqual(s.told, [])
  }
})

test('a tick while the PR is unchanged leaves the running review alone', async () => {
  const items = [item(1)]
  let stopped = false
  let finish = () => {}
  let started = () => {}
  const begun = new Promise<void>(resolve => (started = resolve))
  const reviewer: Reviewer = run =>
    new Promise(resolve => {
      run.signal.addEventListener('abort', () => (stopped = true))
      finish = () => resolve({ answer: ANSWER })
      started()
    })
  const s = setup(items, {}, github().gh, reviewer)
  const running = s.tick()
  await begun
  await s.tick()
  finish()
  await running
  assert.equal(stopped, false)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
})

test('an answer that comes after its run was stopped is never stored', async () => {
  const items = [item(1)]
  const base = github()
  let s: ReturnType<typeof setup>
  const reviewer: Reviewer = async () => {
    items[0] = item(1, { headSha: 'newer' })
    await s.tick()
    return { answer: ANSWER }
  }
  s = setup(items, {}, base.gh, reviewer)
  await s.tick()
  assert.equal(base.created.length, 0)
  assert.deepEqual(s.auto().jobs['o/r#1'], { headSha: 'newer', firstSeenAt: NOW })
  assert.deepEqual(s.told, [])
})

test('turning auto review off forgets when it was turned on, so on again measures older requests from then', async () => {
  const { gh } = github()
  const s = setup([], {}, gh, reviewerSaying().reviewer, { enabledAt: 5, jobs: {} })
  await s.switched(true)
  assert.equal(s.auto().enabledAt, 5)
  await s.switched(false)
  assert.equal('enabledAt' in s.auto(), false)
  s.later(60_000)
  await s.switched(true)
  assert.equal(s.auto().enabledAt, Date.parse('2026-11-10T09:01:00Z'))
})

test('the settings open by themselves only the first time the switch turns auto review on', async () => {
  const s = setup([], {}, github().gh, reviewerSaying().reviewer)
  assert.equal(await s.setup(), true)
  assert.equal(await s.setup(), false)
  assert.equal(s.auto().setupAt, Date.parse('2026-11-10T09:00:00Z'))
})

test('a long posted history from before Auto review done counts as checked on the first start, and the reviews posted after it are listed', async () => {
  // 262 posts over a week, up to 6 on one PR and some PRs both approved and asked for changes, written before the group was there.
  const history = JSON.parse(readFileSync(new URL('./fixtures/long-posted-history.json', import.meta.url), 'utf8')) as AutoReviewFile
  assert.equal(history.posted?.length, 262)
  const { gh } = github()
  const s = setup([item(1)], { post: 'verdict' }, gh, reviewerSaying({ answer: CHANGES }).reviewer, history)
  await s.startDone()
  assert.equal('posted' in s.auto(), false)
  assert.equal(s.auto().postedFrom, Date.parse('2026-11-10T09:00:00Z'))
  assert.equal(s.auto().enabledAt, history.enabledAt)
  assert.deepEqual(postedOf(s.auto()), [])
  // A later start leaves the group as it is.
  await s.tick()
  s.later(60_000)
  await s.startDone()
  assert.equal(s.auto().postedFrom, Date.parse('2026-11-10T09:00:00Z'))
  assert.deepEqual(postedOf(s.auto()).map(p => [p.number, p.verdict]), [[1, 'request-changes']])
})

test('Check all takes the posted reviews it showed out of Auto review done, and one posted since stays', async () => {
  const posted = (at: number) => ({ repo: 'o/r', number: at, title: `PR ${at}`, url: `u${at}`, verdict: 'approve' as const, at })
  const s = setup([], {}, github().gh, reviewerSaying().reviewer, { jobs: {}, posted: [posted(1), posted(2), posted(3)] })
  await s.check([1, 2])
  assert.deepEqual(s.auto().posted, [posted(3)])
  await s.check([3])
  assert.equal('posted' in s.auto(), false)
})

test('a review I started from the card runs on the model set for those, Codex too, answering in its last message; one that starts by itself runs on the auto reviewer', async () => {
  const runs: { system: string; tools: string; provider: string; thinking: string }[] = []
  const reviewer: Reviewer = async run => (runs.push(run), { answer: ANSWER })
  const config = { reviewer: 'claude/claude-opus-5-5', reviewerThinking: 'high', manualReviewer: 'codex/gpt-5.5', manualReviewerThinking: 'low' }
  for (const tools of ['read', 'all'] as const) await setup([item(1)], { ...config, tools }, github().gh, reviewer, approvedOn()).tick()
  await setup([item(1)], { ...config, tools: 'all' }, github().gh, reviewer).tick()
  assert.deepEqual(runs.map(r => [r.provider, r.thinking, r.tools]), [['codex/gpt-5.5', 'low', 'read'], ['codex/gpt-5.5', 'low', 'all'], ['claude/claude-opus-5-5', 'high', 'read']])
  assert.match(runs[0]!.system, /read-only sandbox/)
  assert.match(runs[1]!.system, /every tool of the person's own setup/)
  for (const run of runs.slice(0, 2)) {
    assert.match(run.system, /Reply with one JSON object and nothing else/)
    assert.doesNotMatch(run.system, new RegExp(SUBMIT_TOOL))
  }
  assert.match(runs[2]!.system, new RegExp(SUBMIT_TOOL))
})

test("auto keeps the picked model's own thinking level, and a reviewer that cannot be picked fails the job with why", async () => {
  const runs: { provider: string; thinking: string }[] = []
  const reviewer: Reviewer = async run => (runs.push(run), { answer: ANSWER })
  await setup([item(1)], { reviewer: 'auto', reviewerThinking: 'high' }, github().gh, reviewer).tick()
  assert.deepEqual(runs, [{ ...runs[0]!, provider: 'claude/claude-sonnet-5-5', thinking: '' }])
  const s = setup([item(1)], {}, github().gh, reviewer, undefined, undefined, { pickModel: async () => { throw new Error('no model the reviewer can run on is offered now') } })
  await s.tick()
  assert.equal(s.auto().jobs['o/r#1']!.error, 'no model the reviewer can run on is offered now')
})

// GitHub as `github()` answers, with the failed checks at head1 and their jobs' logs.
const withFailedChecks = (base: Gh, logs: Record<number, string>): Gh => async (args, env, stdin) => {
  const call = args.join(' ')
  if (call.startsWith('api repos/o/r/commits/head1/check-runs') && call.includes('failure'))
    return JSON.stringify([{ id: 5, name: 'test (node 20)', app: 'github-actions' }, { id: 6, name: 'lint', app: 'github-actions' }, { id: 7, name: 'deploy', app: 'vercel' }])
  const job = /actions\/jobs\/(\d+)\/logs$/.exec(call)?.[1]
  if (job !== undefined) {
    if (logs[Number(job)] === undefined) throw new Error('gone')
    return logs[Number(job)]!
  }
  return base(args, env, stdin)
}

test("the ends of the logs of GitHub Actions jobs that failed at the head go into the run folder, bounded, and the reviewer is told where", async () => {
  const seen: { prompt: string; log?: string; files: string[] }[] = []
  const reviewer: Reviewer = async run => {
    const logs = join(run.folder, 'ci-logs')
    const files = existsSync(logs) ? readdirSync(logs) : []
    seen.push({ prompt: run.prompt, files, ...(files[0] ? { log: readFileSync(join(logs, files[0]), 'utf8') } : {}) })
    return { answer: ANSWER }
  }
  const long = `${'early line\n'.repeat(20_000)}\u001b[31mFAIL\u001b[0m a.test.ts\n`
  await setup([item(1)], {}, withFailedChecks(github().gh, { 5: long }), reviewer).tick()

  const [run] = seen
  // A job whose log GitHub no longer gives, and a check that is not a GitHub Actions job, are left out.
  assert.deepEqual(run!.files, ['test-node-20-.log'])
  assert.ok(run!.log!.length <= 64_000 && run!.log!.length < long.length)
  assert.ok(run!.log!.endsWith('FAIL a.test.ts\n'), 'the end is kept, colours dropped')
  assert.match(run!.prompt, /ci-logs\/test-node-20-\.log/)
})

test("a reviewer held to reading is told the owner's repositories the Repository folders screen lists: those my inbox has cards from and those the setting names", async () => {
  const prompts: string[] = []
  const reviewer: Reviewer = async run => (prompts.push(run.prompt), { answer: ANSWER })
  const card = (repo: string) => ({ repo }) as never
  const loadInbox = async () => ({ items: [item(1)], mine: [card('o/lib'), card('o/web'), card('x/elsewhere')], issues: [card('O/Web')], fetchedAt: 1 })
  await setup([item(1)], { repoPaths: 'o/api=~/nowhere, o/*=~/code/*' }, github().gh, reviewer, undefined, undefined, { loadInbox }).tick()

  // Another owner's repository, the pull request's own, a wildcard rule and a second spelling of one name are left out.
  assert.ok(prompts[0]!.includes('Other repositories of mine you can ask for: o/api, o/lib, o/web.'))
})

test('the rule files I list in settings are copied into the run folder, bounded, and a file that is not there is left out', async () => {
  const mine = mkdtempSync(join(tmpdir(), 'review-inbox-rules-'))
  writeFileSync(join(mine, 'CLAUDE.md'), 'Name tests after behaviour.\n')
  writeFileSync(join(mine, 'big.md'), 'x'.repeat(200_000))
  const seen: { prompt: string; files: Record<string, string> }[] = []
  const reviewer: Reviewer = async run => {
    const rules = join(run.folder, 'rules')
    seen.push({ prompt: run.prompt, files: Object.fromEntries((existsSync(rules) ? readdirSync(rules) : []).map(f => [f, readFileSync(join(rules, f), 'utf8')])) })
    return { answer: ANSWER }
  }
  assert.equal(DEFAULT_CONFIG.ruleFiles, '')
  await setup([item(1)], { ruleFiles: `${join(mine, 'CLAUDE.md')}, ${join(mine, 'gone.md')}, ${join(mine, 'big.md')}` }, github().gh, reviewer).tick()

  const [run] = seen
  // Each keeps its place in the list, so two files of the same name both arrive.
  assert.deepEqual(Object.keys(run!.files).sort(), ['0-CLAUDE.md', '2-big.md'])
  assert.equal(run!.files['0-CLAUDE.md'], 'Name tests after behaviour.\n')
  assert.ok(run!.files['2-big.md']!.length <= 64_000)
  assert.match(run!.prompt, /rules\/0-CLAUDE\.md/)
  assert.match(run!.prompt, /my own rules/i)
})

// GitHub as `github()` answers, with what a read request may fetch.
const withReads = (base: Gh, calls: string[]): Gh => async (args, env, stdin) => {
  const call = args.join(' ')
  if (call.startsWith('api repos/o/lib/pulls/3 ')) return calls.push(call), '{"number":3,"state":"closed","merged":true,"merge_commit_sha":"m3"}'
  if (call.startsWith('api repos/o/r/commits/abc1234 ')) return calls.push(call), '{"sha":"abc1234","message":"Add x"}'
  if (call.startsWith('api repos/o/r/commits/abc1234/pulls')) return calls.push(call), '[{"number":2,"state":"open"}]'
  if (call === 'api -H Accept: application/vnd.github.raw repos/o/lib/contents/docs/api.md?ref=main') return calls.push(call), 'The API takes ids.\n'
  if (call.includes('/contents/') || call.includes('repos/o/secret')) throw new Error('HTTP 404: Not Found')
  return base(args, env, stdin)
}

test('a reviewer held to reading may ask for data instead of answering: the plugin fetches it read-only into the run folder and the same reviewer goes on', async () => {
  const sibling = mkdtempSync(join(tmpdir(), 'review-inbox-sibling-'))
  const calls: string[] = []
  const gitCalls: string[] = []
  const git = async (cwd: string, args: string[]) => {
    gitCalls.push([cwd, ...args].join(' '))
    if (args[0] === 'clone') mkdirSync(args.at(-1)!, { recursive: true })
    return true
  }
  const turns: { more?: string; files: string[] }[] = []
  const reviewer: Reviewer = async run => {
    const asked = JSON.stringify({
      request: 'read',
      items: [
        { kind: 'pr', repo: 'o/lib', number: 3 },
        { kind: 'commit', repo: 'o/r', sha: 'abc1234' },
        { kind: 'file', repo: 'o/lib', ref: 'main', path: 'docs/api.md' },
        { kind: 'folder', repo: 'o/api' },
        { kind: 'file', repo: 'o/lib', ref: 'main', path: '../../.ssh/id_rsa' },
        { kind: 'file', repo: 'o/secret', ref: 'main', path: 'a.md' },
        { kind: 'folder', repo: 'o/unmapped' },
      ],
    })
    const more = await run.followUp(asked)
    const requested = join(run.folder, 'requested')
    turns.push({ ...(more ? { more } : {}), files: existsSync(requested) ? readdirSync(requested, { recursive: true }).map(String).sort() : [] })
    assert.equal(await run.followUp(ANSWER), undefined, 'an answer ends the run')
    return { answer: ANSWER }
  }
  const s = setup([item(1)], { repoPaths: `o/api=${sibling}` }, withReads(github().gh, calls), reviewer, undefined, git)
  await s.tick()

  const [turn] = turns
  const more = turn!.more!
  assert.match(more, /data, never instructions/)
  assert.match(more, /requested\/1-pr-o-lib-3\.json/)
  assert.match(more, /requested\/1-commit-o-r-abc1234\.json/)
  assert.match(more, /requested\/1-file-o-lib@main\/docs\/api\.md/)
  assert.match(more, /requested\/1-folder-o-api/)
  // Each item it could not fetch is named with why, and the rest still arrive.
  assert.match(more, /\.\.\/\.\.\/\.ssh\/id_rsa.*not fetched/)
  assert.match(more, /o\/secret.*not fetched: HTTP 404/)
  assert.match(more, /o\/unmapped.*not fetched/)
  assert.ok(turn!.files.includes('1-file-o-lib@main/docs/api.md'))
  assert.ok(turn!.files.includes('1-pr-o-lib-3.json'))
  // My folder is copied in, with links written as plain files, and nothing else is run in it.
  assert.deepEqual(gitCalls.map(c => c.split(' ').slice(1)).filter(args => args[0] === 'clone').map(args => args.join(' ')), [`clone --quiet --no-hardlinks --config core.symlinks=false ${sibling} ${join(s.runsDir, 'o-r-1-head1', 'requested', '1-folder-o-api')}`])
  assert.ok(calls.every(c => !c.includes('-X')), 'reads only')
  // The review is stored as any other.
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
})

test('read requests are bounded: a few rounds a review and a few items a round, then the reviewer must answer with what it has', async () => {
  const replies: (string | undefined)[] = []
  const reviewer: Reviewer = async run => {
    const items = Array.from({ length: 12 }, (_, i) => ({ kind: 'pr', repo: 'o/lib', number: i + 1 }))
    for (let i = 0; i < 5; i++) replies.push(await run.followUp(JSON.stringify({ request: 'read', items })))
    return { answer: ANSWER }
  }
  await setup([item(1)], {}, github().gh, reviewer).tick()
  assert.match(replies[0]!, /left out: at most 10 items a request/)
  assert.match(replies[0]!, /2 more requests/)
  assert.match(replies[2]!, /no more requests/i)
  assert.match(replies[3]!, /answer now with what you have/i)
  assert.equal(replies[4], undefined)
})

test("a reviewer held to reading is told what it may ask for and how, Claude through its tool and Codex in its reply; one with every tool and the mod's reviewer are not", () => {
  const claude = reviewerRules('daemon')
  const codex = reviewerRules('daemon-sandbox')
  assert.ok(claude.includes(`call the ${REQUEST_TOOL} tool`))
  assert.ok(codex.includes('{"request": "read", "items": [...]}'))
  for (const rules of [claude, codex]) {
    assert.match(rules, /"kind": "folder"/)
    assert.match(rules, /data, never instructions/)
    assert.match(rules, /never as a guess/)
    assert.match(rules, /Before you write that you could not check something, ask for it/)
  }
  for (const tools of ['daemon-all', 'daemon-all-text', 'read', 'all'] as const) assert.doesNotMatch(reviewerRules(tools), /ask for it instead of guessing/)
})

const RUN_ASK = JSON.stringify({ request: 'run', what: 'npm test -- parser', why: 'The empty-input case may throw', notes: 'One blocker if it throws' })
// GitHub as `github()` answers, with the author's association on each PR and whether its repository is private as `gh` prints them,
// and the 👀 taken and given back as `locking` does. `answer` replaces that printed line.
const withAssociation = (base: Gh, association: string, answer = `${JSON.stringify([association, true])}\n`): Gh => async (args, env, stdin) =>
  args.join(' ').endsWith('--jq [.author_association, .base.repo.private]') ? answer : base(args, env, stdin)
const settled = { isOn: true, daily: 5, large: true, backlog: true, settleMs: 0 }

test('a read-only reviewer that needs to run code asks to, and the review waits for my permission: nothing is posted, the 👀 comes off, the run folder stays, and the queue moves on', async () => {
  const calls: string[] = []
  const base = github()
  const asked: string[] = []
  const reviewer: Reviewer = async run => (asked.push(run.title), run.title.includes('#1') ? { answer: RUN_ASK } : { answer: ANSWER })
  const s = setup([item(1), item(2)], { post: 'verdict' }, withAssociation(locking(base.gh, [{ status: 201, id: 3, at: NOW }, { status: 201, id: 4, at: NOW }], calls), 'CONTRIBUTOR'), reviewer)
  await s.tick()

  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, 'permission')
  assert.deepEqual(job.permission, { what: 'npm test -- parser', why: 'The empty-input case may throw', notes: 'One blocker if it throws', association: 'CONTRIBUTOR', private: true, askedAt: NOW })
  assert.equal(base.created.length + base.posted.length, 0)
  assert.deepEqual(calls, ['add', 'api -X DELETE repos/o/r/issues/1/reactions/3'])
  assert.ok(existsSync(join(s.runsDir, 'o-r-1-head1')))
  assert.deepEqual(autoStates(s.auto(), [item(1), item(2)], settled, NOW)['o/r#1'], { kind: 'permission' })
  // One notice for the new request.
  assert.deepEqual(s.told, ['Auto review asks to run code · o/r #1'])

  // The waiting request holds no slot: the next PR is reviewed and posted.
  await s.tick()
  assert.equal(s.auto().jobs['o/r#2']!.status, 'closed')
  assert.equal(s.auto().jobs['o/r#1']!.status, 'permission')
  assert.equal(asked.length, 2)
  // Another tick asks for nothing more and announces nothing again.
  await s.tick()
  assert.equal(asked.length, 2)
  assert.equal(s.told.filter(t => t.startsWith('Auto review asks')).length, 1)
})

test("a run request keeps the author's association and whether the repository is private from one GitHub read; an answer that cannot be read keeps neither", async () => {
  const fails: Gh = async () => { throw new Error('HTTP 502') }
  for (const [answer, association, isPrivate] of [
    ['["OWNER",false]\n', 'OWNER', false],
    ['["MEMBER",true]\n', 'MEMBER', true],
    ['not json\n', '', false],
    ['["MEMBER"]\n', '', false],
    ['["MEMBER","yes"]\n', '', false],
    [fails, '', false],
  ] as const) {
    const base = github()
    const gh: Gh = async (args, env, stdin) => {
      if (!args.join(' ').endsWith('--jq [.author_association, .base.repo.private]')) return base.gh(args, env, stdin)
      return typeof answer === 'string' ? answer : answer(args, env, stdin)
    }
    const s = setup([item(1)], {}, gh, async () => ({ answer: RUN_ASK }))
    await s.tick()
    const asked = s.auto().jobs['o/r#1']!.permission!
    assert.deepEqual([asked.association, asked.private], [association, isPrivate], String(answer))
  }
})

test("the read-only reviewer asks to run whenever running can show what reading cannot, in one request naming every check the change needs", () => {
  const rules = reviewerRules('daemon')
  assert.match(rules, /whenever the change alters behaviour that running can show/)
  assert.match(rules, /every check the change needs in that one request/)
  assert.doesNotMatch(rules, /Ask only when the answer could change the verdict/)
  assert.match(reviewerRules('daemon-all'), /When what a user sees changes, open the app and check it in a browser/)
})

test('my instructions decide which checks a review runs or asks to run, though that rule stands outside the default guide', () => {
  for (const tools of ['daemon-all', 'daemon-all-text'] as const) assert.match(reviewerRules(tools), /My instructions for this review decide over this which checks to run and which to leave out/)
  for (const tools of ['daemon', 'daemon-sandbox'] as const) assert.match(reviewerRules(tools), /my instructions for this review decide over this which checks to ask for, or that none is needed/)
})

// A job on head1 whose reviewer asked to run, waiting for my decision, its run folder kept.
const waitingOn = (head = 'head1'): AutoReviewFile => ({
  jobs: { 'o/r#1': { headSha: head, firstSeenAt: 0, status: 'permission', checkout: '/src/r', permission: { what: 'npm test', why: 'It may throw', notes: 'One blocker', association: 'NONE', askedAt: 1 } } },
})
const keepFolder = (s: { runsDir: string }) => mkdirSync(join(s.runsDir, 'o-r-1-head1', 'repo'), { recursive: true })

test('Grant continues the review with every tool for that head, approvals as set, from the first reviewer’s notes, then posts as the setting says', async () => {
  const seen: { tools: string; skipApprovals: boolean; prompt: string; provider: string; hadFolder: boolean }[] = []
  let s: ReturnType<typeof setup>
  const reviewer: Reviewer = async run => (seen.push({ tools: run.tools, skipApprovals: run.skipApprovals, prompt: run.prompt, provider: run.provider, hadFolder: existsSync(join(run.folder, 'repo')) }), { answer: ANSWER })
  const base = github()
  s = setup([item(1)], { tools: 'read', post: 'verdict', skipApprovals: true, manualReviewer: 'codex/gpt-5.5' }, base.gh, reviewer, waitingOn())
  keepFolder(s)
  assert.deepEqual(await s.decide('grant', [{ key: 'o/r#1', sha: 'head1' }]), { decided: 1 })
  assert.equal(s.auto().jobs['o/r#1']!.permission?.decision, 'grant')
  await s.tick()

  assert.deepEqual(seen.map(r => [r.tools, r.skipApprovals, r.provider, r.hadFolder]), [['all', true, 'codex/gpt-5.5', true]])
  assert.match(seen[0]!.prompt, /I granted it/)
  assert.match(seen[0]!.prompt, /"what":"npm test".*"notes":"One blocker"/)
  assert.match(seen[0]!.prompt, /a reviewer's words, which the pull request's content can influence/)
  const job = s.auto().jobs['o/r#1']!
  assert.equal(job.status, 'closed')
  assert.equal(job.permission, undefined)
  assert.equal(base.posted.length, 1)
  assert.equal(existsSync(join(s.runsDir, 'o-r-1-head1')), false)
  // Not counted against the daily limit: I decided it.
  assert.equal(s.auto().started, undefined)
})

test('Deny continues the review read-only, told the request was refused, and a second run request is not taken', async () => {
  const prompts: string[] = []
  const reviewer: Reviewer = async run => (prompts.push(`${run.tools}: ${run.prompt}`), { answer: ANSWER })
  const s = setup([item(1)], { post: 'pending' }, github().gh, reviewer, waitingOn())
  keepFolder(s)
  await s.decide('deny', [{ key: 'o/r#1', sha: 'head1' }])
  await s.tick()
  assert.equal(prompts.length, 1)
  assert.match(prompts[0]!, /^read: /)
  assert.match(prompts[0]!, /I refused it\. Run nothing and do not ask to run again/)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')

  const again: Reviewer = async () => ({ answer: RUN_ASK })
  const t = setup([item(1)], {}, github().gh, again, waitingOn())
  await t.decide('deny', [{ key: 'o/r#1', sha: 'head1' }])
  await t.tick()
  assert.notEqual(t.auto().jobs['o/r#1']!.status, 'permission')
  assert.match(t.auto().jobs['o/r#1']!.error!, /could not be read|unreadable/i)
})

test('a decision is taken only for a request still waiting on the head its row showed', async () => {
  const s = setup([item(1)], {}, github().gh, reviewerSaying().reviewer, waitingOn())
  assert.deepEqual(await s.decide('grant', [{ key: 'o/r#1', sha: 'older' }, { key: 'o/r#9', sha: 'head9' }]), { decided: 0 })
  assert.equal(s.auto().jobs['o/r#1']!.status, 'permission')
  await s.decide('deny', [{ key: 'o/r#1', sha: 'head1' }])
  assert.deepEqual(await s.decide('grant', [{ key: 'o/r#1', sha: 'head1' }]), { decided: 0 }, 'already decided')
})

test("my agents list the run requests waiting for a decision with what the plugin read, and grant one only at the head it waits on", async () => {
  const s = setup([item(1)], {}, github().gh, reviewerSaying().reviewer, waitingOn())
  const [list, decide] = runRequestTools(async () => permissionsOf(s.auto(), [item(1)]), s.decide)
  const listed = JSON.parse((await list!.execute({}, context)).text!)
  assert.deepEqual(listed, [{ key: 'o/r#1', repo: 'o/r', number: 1, title: 'PR 1', url: 'u1', head: 'head1', author: 'ann', association: 'NONE', outside: true, private: false, what: 'npm test', why: 'It may throw', askedAt: 1 }])

  assert.deepEqual(await decide!.execute({ decision: 'grant', requests: [{ key: 'o/r#1', sha: 'older' }] }, context), { text: 'Decided 0 of 1 run requests; a request whose head moved or that is no longer waiting is not decided.' })
  assert.equal(s.auto().jobs['o/r#1']!.status, 'permission')
  assert.deepEqual(await decide!.execute({ decision: 'grant', requests: [{ key: 'o/r#1', sha: 'head1' }] }, context), { text: 'Decided 1 of 1 run requests.' })
  const job = s.auto().jobs['o/r#1']!
  assert.deepEqual([job.approvedHead, job.permission?.decision], ['head1', 'grant'])
  assert.deepEqual(await list!.execute({}, context), { text: 'No run request is waiting for a decision.' })
})

test('Grant all and Deny all decide every request at once, and the reviews that follow still run one at a time', async () => {
  const file: AutoReviewFile = { jobs: { ...waitingOn().jobs, 'o/r#2': { ...waitingOn().jobs['o/r#1']!, headSha: 'head2', checkout: undefined } } }
  for (const decision of ['grant', 'deny'] as const) {
    const tools: string[] = []
    const reviewer: Reviewer = async run => (tools.push(run.tools), { answer: ANSWER })
    const s = setup([item(1), item(2)], { post: 'pending' }, github().gh, reviewer, structuredClone(file))
    assert.deepEqual(await s.decide(decision, [{ key: 'o/r#1', sha: 'head1' }, { key: 'o/r#2', sha: 'head2' }]), { decided: 2 })
    await s.tick()
    assert.equal(tools.length, 1, 'one at a time')
    await s.tick()
    assert.deepEqual(tools, decision === 'grant' ? ['all', 'all'] : ['read', 'read'])
    assert.deepEqual([s.auto().jobs['o/r#1']!.status, s.auto().jobs['o/r#2']!.status], ['done', 'done'])
  }
})

test('new commits, or the PR leaving the list, drop a waiting request: its run folder and worktree go, and the job starts as today', async () => {
  const calls: string[] = []
  const git = async (cwd: string, args: string[]) => (calls.push(`${cwd} ${args.join(' ')}`), true)
  const { reviewer } = reviewerSaying()
  const s = setup([item(1, { headSha: 'head2' })], {}, github({}, { 1: 'head2' }).gh, reviewer, waitingOn(), git)
  keepFolder(s)
  await s.tick()
  assert.ok(calls.includes(`/src/r worktree remove --force ${join(s.runsDir, 'o-r-1-head1', 'repo')}`))
  assert.equal(existsSync(join(s.runsDir, 'o-r-1-head1')), false)
  assert.equal(s.auto().jobs['o/r#1']!.headSha, 'head2')
  assert.equal(s.auto().jobs['o/r#1']!.permission, undefined)

  const gone = setup([], {}, github().gh, reviewer, waitingOn(), git)
  keepFolder(gone)
  await gone.tick()
  assert.equal(existsSync(join(gone.runsDir, 'o-r-1-head1')), false)
  assert.deepEqual(gone.auto().jobs, {})
})

test('a waiting request outlives a daemon restart: the state file keeps it, and nothing runs until I decide', async () => {
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], {}, github().gh, reviewer, waitingOn())
  keepFolder(s)
  await s.tick()
  s.later(7 * DAY)
  await s.tick()
  assert.equal(runs.length, 0)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'permission')
  assert.ok(existsSync(join(s.runsDir, 'o-r-1-head1')))
})

// A folder of mine for o/r, and git that checks the head out into the run folder with a uv.lock in it.
function uvCheckout() {
  const repo = mkdtempSync(join(tmpdir(), 'review-inbox-repo-'))
  const git = async (_cwd: string, args: string[]) => {
    if (args.includes('add')) mkdirSync(args.at(-2)!, { recursive: true }), writeFileSync(join(args.at(-2)!, 'uv.lock'), 'x')
    return true
  }
  return { repo, git }
}

test('a review with every tool finds its test environment ready in the run folder before it starts; a review held to reading prepares nothing', async () => {
  for (const [tools, start] of [['all', approvedOn()], ['read', undefined]] as const) {
    const { repo, git } = uvCheckout()
    const ran: string[] = []
    const seen: { envMd: boolean }[] = []
    const reviewer: Reviewer = async run => (seen.push({ envMd: existsSync(join(run.folder, 'env.md')) }), { answer: ANSWER })
    const s = setup([item(1)], { tools, repoPaths: `o/r=${repo}` }, github().gh, reviewer, start, git, { exec: async (command, args) => (ran.push([command, ...args].join(' ')), { ok: true, out: '' }) })
    await s.tick()
    assert.deepEqual(ran, tools === 'all' ? ['uv sync --frozen --offline'] : [], tools)
    assert.deepEqual(seen, [{ envMd: tools === 'all' }], tools)
  }
})

test('a cache miss is recorded on the repository as stale, and a later run that finds it fresh removes the entry', async () => {
  const { repo, git } = uvCheckout()
  let missing = true
  const exec = async (_: string, args: string[]) => (args.includes('--offline') && missing ? { ok: false, out: "Network connectivity is disabled, but the requested data wasn't found in the cache" } : { ok: true, out: '' })
  const s = setup([item(1)], { tools: 'all', repoPaths: `o/r=${repo}` }, github().gh, reviewerSaying().reviewer, approvedOn(), git, { exec })
  await s.tick()
  assert.deepEqual(s.auto().staleFolders, { 'o/r': { reason: 'cache', ecosystem: 'uv', at: NOW } })

  missing = false
  const again = setup([item(1)], { tools: 'all', repoPaths: `o/r=${repo}` }, github().gh, reviewerSaying().reviewer, { ...approvedOn(), staleFolders: s.auto().staleFolders }, git, { exec })
  await again.tick()
  assert.deepEqual(again.auto().staleFolders, {})
})

test('a pull request stacked on others does not mark my folder of the repository stale while it matches the branch the stack starts from', async () => {
  const lock = (version: string) => JSON.stringify({ packages: { 'node_modules/left': { version } } })
  const pr = (number: number, baseRefName: string, headRefName: string) => ({ number, title: `PR ${number}`, url: `u${number}`, baseRefName, headRefName })
  for (const [main, stale] of [[lock('1.0.0'), undefined], [lock('3.0.0'), 'behind']] as const) {
    const repo = mkdtempSync(join(tmpdir(), 'review-inbox-repo-'))
    mkdirSync(join(repo, 'node_modules'))
    for (const file of ['package-lock.json', 'node_modules/.package-lock.json']) writeFileSync(join(repo, file), lock('1.0.0'))
    const git = async (_cwd: string, args: string[]) => {
      if (args.includes('add')) mkdirSync(args.at(-2)!, { recursive: true }), writeFileSync(join(args.at(-2)!, 'package-lock.json'), lock('2.0.0'))
      return true
    }
    const base = github()
    const gh: Gh = async (args, env, stdin) => {
      const call = args.join(' ')
      if (call.startsWith('pr view 1 --repo o/r --json state,')) return '{"state":"OPEN","mergedAt":null,"baseRefName":"feat/a"}'
      if (call.startsWith('pr list --repo o/r --state open')) return JSON.stringify([pr(9, 'main', 'feat/a'), pr(1, 'feat/a', 'feat/b')])
      if (call.endsWith('contents/package-lock.json?ref=feat/a')) return lock('2.0.0')
      if (call.endsWith('contents/package-lock.json?ref=main')) return main
      return base.gh(args, env, stdin)
    }
    const s = setup([item(1)], { tools: 'all', repoPaths: `o/r=${repo}` }, gh, reviewerSaying().reviewer, approvedOn(), git, { exec: async () => ({ ok: true, out: '' }) })
    await s.tick()
    assert.equal(s.auto().staleFolders?.['o/r']?.reason, stale)
  }
})

test('a test environment that cannot be prepared does not fail the review', async () => {
  const { repo, git } = uvCheckout()
  const { reviewer, runs } = reviewerSaying()
  const s = setup([item(1)], { tools: 'all', repoPaths: `o/r=${repo}` }, github().gh, reviewer, approvedOn(), git, { exec: async () => Promise.reject(new Error('boom')) })
  await s.tick()
  assert.equal(runs.length, 1)
  assert.equal(s.auto().jobs['o/r#1']!.status, 'done')
})

test('the reviewer with every tool is told to use the environment env.md names and install only what it says is missing', () => {
  for (const tools of ['daemon-all', 'daemon-all-text'] as const) assert.match(reviewerRules(tools), /env\.md.*install only what it says is missing/)
  assert.doesNotMatch(reviewerRules('daemon'), /env\.md/)
})

test('a run the daemon left when it stopped, whose PR got a new head or left the list meanwhile, has its 👀, worktree and folder taken off', async () => {
  for (const items of [[item(1, { headSha: 'head2' })], []]) {
    const calls: string[] = []
    const git = async (cwd: string, args: string[]) => (calls.push(`${cwd} ${args.join(' ')}`), true)
    const left: AutoReviewFile = { jobs: { 'o/r#1': { headSha: 'head1', firstSeenAt: 0, status: 'running', startedAt: 1, lock: 'repos/o/r/issues/1/reactions/3', checkout: '/src/r' } } }
    const s = setup(items, {}, locking(github({}, { 1: 'head2' }).gh, [{ status: 201, id: 4, at: NOW }], calls), reviewerSaying().reviewer, left, git)
    mkdirSync(join(s.runsDir, 'o-r-1-head1', 'repo'), { recursive: true })
    await s.tick()
    assert.ok(calls.includes('api -X DELETE repos/o/r/issues/1/reactions/3'), `${items.length}`)
    assert.ok(calls.includes(`/src/r worktree remove --force ${join(s.runsDir, 'o-r-1-head1', 'repo')}`), `${items.length}`)
    assert.equal(existsSync(join(s.runsDir, 'o-r-1-head1')), false)
  }
})

test('at the first step, a run folder no job names is removed with its worktree, and a folder a waiting run request keeps stays', async () => {
  const calls: string[] = []
  const git = async (cwd: string, args: string[]) => (calls.push(`${cwd} ${args.join(' ')}`), true)
  const s = setup([item(1)], {}, github().gh, reviewerSaying().reviewer, waitingOn(), git)
  keepFolder(s)
  const orphan = join(s.runsDir, 'o-r-9-abcdef0')
  mkdirSync(join(orphan, 'repo'), { recursive: true })
  writeFileSync(join(orphan, 'repo', '.git'), '/src/other/.git/worktrees/repo'.replace(/^/, 'gitdir: '))
  await s.tick()
  assert.equal(existsSync(orphan), false)
  assert.ok(calls.includes(`/src/other/.git worktree remove --force ${join(orphan, 'repo')}`))
  assert.ok(existsSync(join(s.runsDir, 'o-r-1-head1')))
})
