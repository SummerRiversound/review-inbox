import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAutoReview, type Reviewer } from '../server/review'
import { SUBMIT_TOOL } from '../shared/autoreview'
import type { Gh } from '../shared/fetch'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'
import type { AutoReviewFile, InboxItem } from '../shared/types'

const DAY = 86_400_000
const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  repo: 'o/r', number: n, title: `PR ${n}`, url: `u${n}`, headSha: `head${n}`, author: 'ann', createdAt: '2026-11-01T00:00:00Z',
  requestedAt: `2026-11-0${n}T00:00:00Z`, isDraft: false, files: 1, additions: 2, deletions: 0, summary: '', why: '', impact: [], isRerequest: false, ...over,
})
const ANSWER = JSON.stringify({ verdict: 'comment', summary: 'Reads fine', findings: [{ severity: 'minor', path: 'a.ts', line: 1, body: 'Name it after what it holds' }] })

// GitHub for one account `me`: the reviews already on each PR, and each pending review the plugin makes.
// `heads` is what GitHub says each PR's head is now, its job's head unless set.
function github(reviews: Record<number, object[]> = {}, heads: Record<number, string> = {}) {
  const created: { pr: string; input: { commit_id: string; body: string; comments: { path: string; line: number }[] } }[] = []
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

function setup(items: InboxItem[], config: Partial<InboxConfig>, gh: Gh, reviewer: Reviewer, start?: AutoReviewFile) {
  let now = Date.parse('2026-11-10T09:00:00Z')
  let auto = start
  const runsDir = mkdtempSync(join(tmpdir(), 'review-inbox-runs-'))
  const tick = createAutoReview({
    gh,
    env: async () => ({}),
    config: async () => ({ ...DEFAULT_CONFIG, autoReview: true, settleMinutes: 0, ...config }),
    loadInbox: async () => ({ items, fetchedAt: now }),
    loadAuto: async () => auto,
    saveAuto: async (_, file) => void (auto = structuredClone(file)),
    runsDir,
    reviewer,
    skill: async name => (name === 'review-playbook' ? playbook : undefined),
    now: () => now,
    language: 'en',
  })
  return { tick, auto: () => auto!, runsDir, later: (ms: number) => (now += ms) }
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
  const { gh, created, posted, deleted } = github({}, heads)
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
