import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDirect } from '../server/direct'
import { autoOffer, directOffer, mergePrompt, postIsMain, writeButtons } from '../shared/direct'
import type { Gh } from '../shared/fetch'
import { MESSAGES } from '../shared/i18n'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'
import type { InboxFile, InboxItem, IssueItem, MyPr } from '../shared/types'
import { axesFor } from './my-pr'

const m = MESSAGES.en
const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  repo: 'o/r', number: n, title: `PR ${n}`, url: `https://github.com/o/r/pull/${n}`, headSha: `head${n}`, author: 'ann', createdAt: '2026-11-01T00:00:00Z',
  requestedAt: '2026-11-01T00:00:00Z', isDraft: false, files: 1, additions: 1, deletions: 0, summary: '', why: '', impact: [], isRerequest: false, ...over,
})
const pr = (n: number, as: string, over: Partial<MyPr> = {}): MyPr => ({
  repo: 'o/r', number: n, title: `Mine ${n}`, url: `https://github.com/o/r/pull/${n}`, headSha: `head${n}`, createdAt: '2026-11-01T00:00:00Z', ciPending: false, newReviews: [], axes: axesFor(as), ...over,
})
const issue = (n: number, kind: IssueItem['kind']): IssueItem => ({ kind, repo: 'o/i', number: n, title: `Issue ${n}`, url: `https://github.com/o/i/issues/${n}`, at: '2026-11-02T00:00:00Z' })

test('a review request offers Approve, but not on a draft or while my pending review is on it, which GitHub would refuse', () => {
  assert.deepEqual(directOffer(item(1)), ['approve'])
  assert.deepEqual(directOffer(item(1, { isDraft: true })), [])
  assert.deepEqual(directOffer(item(1), { kind: 'done', reviewId: 7 }), [])
  assert.deepEqual(directOffer(item(1), { kind: 'stale', reviewId: 7, from: 'old' }), [])
  // A review already submitted, or a run still going, leaves Approve where it is.
  assert.deepEqual(directOffer(item(1), { kind: 'done' }), ['approve'])
  assert.deepEqual(directOffer(item(1), { kind: 'running', since: 0 }), ['approve'])
})

test('my PR offers Ready for review as a draft, Update branch when behind and Rerun failed CI when its checks fail', () => {
  assert.deepEqual(directOffer(pr(1, 'draft')), ['ready'])
  assert.deepEqual(directOffer(pr(1, 'waiting', { isBehind: true })), ['update-branch'])
  assert.deepEqual(directOffer(pr(1, 'ci-failing')), ['rerun'])
  assert.deepEqual(directOffer(pr(1, 'approved')), [])
})

test('an issue that mentions me offers Assign me; one assigned to me or a reference does not', () => {
  assert.deepEqual(directOffer(issue(1, 'mention')), ['assign'])
  assert.deepEqual(directOffer(issue(1, 'assigned')), [])
  assert.deepEqual(directOffer(issue(1, 'reference')), [])
})

test('Merge fills the drawer\'s request to check the merge methods and run gh pr merge, once per PR', () => {
  const text = mergePrompt('', pr(5, 'approved'), m)
  assert.equal(
    text,
    'Merge https://github.com/o/r/pull/5. First check which merge methods the repository allows and whether auto-merge is on, then run `gh pr merge 5 --repo o/r --squash`: add `--auto` when auto-merge is on, and use an allowed method if squash is not.\n',
  )
  assert.equal(mergePrompt('Fix the tests', pr(5, 'approved'), m), `\n${text}`)
  assert.equal(mergePrompt(text, pr(5, 'approved'), m), '')
})

// GitHub for the account `me`: `heads` is each PR's head now, `runs` the failed Actions runs on a commit; every write is recorded.
function github(heads: Record<number, string> = {}, runs: Record<string, string[]> = {}) {
  const sent: string[] = []
  const gh: Gh = async args => {
    const call = args.join(' ')
    if (call === 'api user --jq .login') return 'me\n'
    const head = /^api repos\/o\/r\/pulls\/(\d+) --jq \.head\.sha$/.exec(call)
    if (head) return `${heads[Number(head[1])] ?? `head${head[1]}`}\n`
    const failed = /actions\/runs\?head_sha=(\w+)&status=failure/.exec(call)
    if (failed) return (runs[failed[1]!] ?? []).join('\n')
    sent.push(call)
    return '{}'
  }
  return { gh, sent }
}

function setup(file: InboxFile, gh: Gh, config: Partial<InboxConfig> = { directActions: true }) {
  return createDirect({
    gh,
    env: async () => ({}),
    config: async () => ({ ...DEFAULT_CONFIG, ...config }),
    loadInbox: async () => file,
    login: async () => 'me',
    language: () => 'en',
  })
}

test('Approve sends an approval of the commit the card showed, after GitHub confirms it is still the head', async () => {
  const { gh, sent } = github()
  const act = setup({ items: [item(5)] }, gh)
  assert.deepEqual(await act({ key: 'o/r#5', action: 'approve', sha: 'head5' }), { ok: true, message: 'Approved · o/r #5' })
  assert.deepEqual(sent, ['api -X POST repos/o/r/pulls/5/reviews -f event=APPROVE -f commit_id=head5'])
})

test('a head that moved on GitHub since the card was read stops the approval, and says so', async () => {
  const { gh, sent } = github({ 5: 'newer' })
  const act = setup({ items: [item(5)] }, gh)
  assert.deepEqual(await act({ key: 'o/r#5', action: 'approve', sha: 'head5' }), { ok: false, message: m.direct.newCommits })
  assert.deepEqual(sent, [])
})

test('a card showing an older head than the list, or one the list no longer has, sends nothing', async () => {
  const { gh, sent } = github()
  const act = setup({ items: [item(5)] }, gh)
  assert.deepEqual(await act({ key: 'o/r#5', action: 'approve', sha: 'older' }), { ok: false, message: m.direct.newCommits })
  assert.deepEqual(await act({ key: 'o/r#6', action: 'approve', sha: 'head6' }), { ok: false, message: m.direct.newCommits })
  assert.deepEqual(sent, [])
})

test('with Direct GitHub actions off, or on a card that no longer offers the action, nothing is sent', async () => {
  const { gh, sent } = github()
  assert.equal((await setup({ items: [item(5)] }, gh, { directActions: false })({ key: 'o/r#5', action: 'approve', sha: 'head5' })).ok, false)
  assert.equal((await setup({ items: [item(5, { isDraft: true })] }, gh)({ key: 'o/r#5', action: 'approve', sha: 'head5' })).ok, false)
  assert.equal((await setup({ items: [], mine: [pr(1, 'waiting')] }, gh)({ key: 'pr:o/r#1', action: 'ready', sha: 'head1' })).ok, false)
  assert.deepEqual(sent, [])
})

test('Ready for review marks my draft ready, and Update branch merges the base in, pinned to the head the card showed', async () => {
  const { gh, sent } = github()
  const act = setup({ items: [], mine: [pr(1, 'draft'), pr(2, 'waiting', { isBehind: true })] }, gh)
  assert.deepEqual(await act({ key: 'pr:o/r#1', action: 'ready', sha: 'head1' }), { ok: true, message: 'Ready for review · o/r #1' })
  assert.deepEqual(await act({ key: 'pr:o/r#2', action: 'update-branch', sha: 'head2' }), { ok: true, message: 'Branch updated · o/r #2' })
  assert.deepEqual(sent, ['pr ready 1 --repo o/r', 'api -X PUT repos/o/r/pulls/2/update-branch -f expected_head_sha=head2'])
})

test('Rerun failed CI reruns the failed jobs of every failed run on the head, and says so when there is none', async () => {
  const { gh, sent } = github({}, { head3: ['11', '12'] })
  const act = setup({ items: [], mine: [pr(3, 'ci-failing'), pr(4, 'ci-failing')] }, gh)
  assert.deepEqual(await act({ key: 'pr:o/r#3', action: 'rerun', sha: 'head3' }), { ok: true, message: 'Rerunning failed jobs · o/r #3' })
  assert.deepEqual(sent, ['api -X POST repos/o/r/actions/runs/11/rerun-failed-jobs', 'api -X POST repos/o/r/actions/runs/12/rerun-failed-jobs'])
  assert.deepEqual(await act({ key: 'pr:o/r#4', action: 'rerun', sha: 'head4' }), { ok: false, message: m.direct.noRun })
})

test('Assign me adds my login to the issue, and its Undo takes it off again', async () => {
  const { gh, sent } = github()
  const act = setup({ items: [], issues: [issue(1, 'mention')] }, gh)
  assert.deepEqual(await act({ key: 'mention:o/i#1', action: 'assign' }), { ok: true, message: 'Assigned to you · o/i #1' })
  assert.deepEqual(await act({ key: 'mention:o/i#1', action: 'assign', undo: true }), { ok: true, message: '' })
  assert.deepEqual(sent, ['api -X POST repos/o/i/issues/1/assignees -f assignees[]=me', 'api -X DELETE repos/o/i/issues/1/assignees -f assignees[]=me'])
})

test('a write GitHub refuses says why', async () => {
  const refusing: Gh = async args => (args.join(' ').startsWith('pr ready') ? Promise.reject(new Error('Pull request is not a draft')) : github().gh(args, {}))
  const act = setup({ items: [], mine: [pr(1, 'draft')] }, refusing)
  assert.deepEqual(await act({ key: 'pr:o/r#1', action: 'ready', sha: 'head1' }), { ok: false, message: 'GitHub did not take it: Pull request is not a draft' })
})

test('a second press while the first is on its way sends nothing more', async () => {
  let release = () => {}
  const sent: string[] = []
  const slow: Gh = async args => {
    if (args[0] === 'pr') await new Promise<void>(r => (release = r))
    sent.push(args.join(' '))
    return ''
  }
  const act = setup({ items: [], mine: [pr(1, 'draft')] }, slow)
  const first = act({ key: 'pr:o/r#1', action: 'ready', sha: 'head1' })
  await new Promise(r => setImmediate(r))
  assert.deepEqual(await act({ key: 'pr:o/r#1', action: 'ready', sha: 'head1' }), { ok: false, message: '' })
  release()
  assert.equal((await first).ok, true)
  assert.deepEqual(sent, ['pr ready 1 --repo o/r'])
})


test('a finished review puts its posts and Discard under one Post review menu, the suggested post first and Discard last', () => {
  assert.deepEqual(writeButtons(['post-comment', 'post-approve', 'post-changes', 'discard'], 'post-changes'), { posts: ['post-changes', 'post-comment', 'post-approve', 'discard'], buttons: [] })
  assert.deepEqual(writeButtons(['post-comment', 'post-approve', 'post-changes', 'discard', 'approve']), { posts: ['post-comment', 'post-approve', 'post-changes', 'discard'], buttons: ['approve'] })
  // A stale review's Review again stays a button; a lone Discard needs no menu.
  assert.deepEqual(writeButtons(['review-again', 'discard']), { posts: [], buttons: ['review-again', 'discard'] })
  assert.deepEqual(writeButtons(['approve', 'ready']), { posts: [], buttons: ['approve', 'ready'] })
})

test('a review card has one main button: the post a finished review suggests, else Review with Claude', () => {
  const done = autoOffer({ kind: 'done', reviewId: 7, tokens: 1, result: { verdict: 'request-changes', summary: '', findings: [] } } as never)
  assert.equal(postIsMain(done), true)
  assert.equal(postIsMain(autoOffer({ kind: 'stale', reviewId: 7 } as never)), false)
  assert.equal(postIsMain(autoOffer(undefined)), false)
})
