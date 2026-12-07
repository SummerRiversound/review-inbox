import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAnnouncer, type Notice } from '../server/notify'
import { MESSAGES } from '../shared/i18n'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'
import { prHide, prHideKey } from '../shared/tabs'
import type { InboxFile, InboxItem, IssueItem, MyPr, Note } from '../shared/types'
import { focusTab, type Shown } from '../shared/view'
import { axesFor } from './my-pr'

const m = MESSAGES.en
const NOW = Date.parse('2026-12-07T09:00:00Z')
const REFRESH = 600_000
const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  repo: 'o/r', number: n, title: `PR ${n}`, url: `u${n}`, headSha: `h${n}`, author: 'ann', createdAt: '2026-11-01T00:00:00Z',
  requestedAt: '2026-11-01T00:00:00Z', isDraft: false, files: 1, additions: 1, deletions: 0, summary: `S${n}`, why: '', impact: [], isRerequest: false, ...over,
})
const pr = (n: number, as: string, over: Partial<MyPr> = {}): MyPr => ({ repo: 'o/r', number: n, title: `Mine ${n}`, url: `m${n}`, createdAt: '2026-11-01T00:00:00Z', ciPending: false, newReviews: [], axes: axesFor(as), ...over })
const issue = (n: number, kind: IssueItem['kind'], over: Partial<IssueItem> = {}): IssueItem => ({ kind, repo: 'o/r', number: n, title: `Issue ${n}`, url: `i${n}`, at: '2026-11-02T00:00:00Z', ...over })

// The daemon's side: what it remembers as announced, my notes, and the notices it sent. `restart` is a new daemon on the same files.
function daemon(config: InboxConfig = DEFAULT_CONFIG, start?: Shown) {
  let stored = start
  let notes: Record<string, Note> = {}
  let now = NOW
  const sent: Notice[] = []
  const writes: Shown[] = []
  const make = () =>
    createAnnouncer({
      shown: {
        // A read that takes a moment, as a file read does, so announcements that overlap would interleave.
        load: async () => {
          const value = stored
          await new Promise(r => setImmediate(r))
          return value
        },
        save: async (_, shown) => void (writes.push(shown), (stored = structuredClone(shown))),
      },
      notes: async () => notes,
      send: async n => void sent.push(n),
      m: () => m,
      now: () => now,
    })
  let a = make()
  const lists = (over: Partial<InboxFile>): InboxFile => ({ items: [], mine: [], issues: [], fetchedAt: now, ...over })
  return {
    sent,
    writes,
    titles: () => sent.map(n => n.title),
    run: (over: Partial<InboxFile>) => a.announce(config, lists(over)),
    announcer: () => a,
    restart: () => void (a = make()),
    later: (ms: number) => void (now += ms),
    setNotes: (next: Record<string, Note>) => void (notes = next),
  }
}

test('a new review request is announced once, drafts only once ready, and the first fetch after install announces nothing', async () => {
  const d = daemon()
  await d.run({ items: [item(1)] })
  assert.equal(d.sent.length, 0)
  await d.run({ items: [item(1), item(2), item(3, { isDraft: true })] })
  assert.deepEqual(d.titles(), ['New review request · o/r #2'])
  assert.equal(d.sent[0]!.body, 'ann · S2')
  // Pressing it opens the inbox screen on that request.
  assert.deepEqual(d.sent[0]!.open, { type: 'screen', screenId: 'inbox', params: { focus: 'o/r#2' } })
  assert.deepEqual(d.sent[0]!.data, { url: 'u2' })
  await d.run({ items: [item(1), item(2), item(3)] })
  assert.deepEqual(d.titles(), ['New review request · o/r #2', 'New review request · o/r #3'])
  await d.run({ items: [item(1), item(2), item(3)] })
  assert.equal(d.sent.length, 2)
})

test('under quiet a request again on the commit I reviewed sends no notice, and its next commit does', async () => {
  const d = daemon({ ...DEFAULT_CONFIG, unchangedRerequests: 'quiet' })
  await d.run({ items: [] })
  await d.run({ items: [item(1, { isRerequest: true, reviewedSha: 'h1' })] })
  assert.equal(d.sent.length, 0)
  await d.run({ items: [item(1, { isRerequest: true, reviewedSha: 'h1', headSha: 'h2' })] })
  assert.deepEqual(d.titles(), ['New review request · o/r #1'])
})

test('a new review on my PR, my PR becoming my turn, and Ready to merge are each announced once, opening the PR on My work', async () => {
  const d = daemon()
  await d.run({ mine: [pr(1, 'waiting'), pr(2, 'waiting')] })
  const review = { by: 'bob', at: '2026-12-07T08:00:00Z', state: 'COMMENTED' } as MyPr['newReviews'][number]
  await d.run({ mine: [pr(1, 'waiting', { newReviews: [review] }), pr(2, 'waiting')] })
  await d.run({ mine: [pr(1, 'waiting', { newReviews: [review] }), pr(2, 'changes')] })
  await d.run({ mine: [pr(1, 'approved', { newReviews: [review] }), pr(2, 'changes')] })
  await d.run({ mine: [pr(1, 'approved', { newReviews: [review] }), pr(2, 'changes')] })
  assert.deepEqual(d.titles(), ['New review on my PR · bob · o/r #1', 'My PR: Answer 1 P0–P2 · o/r #2', 'Ready to merge · o/r #1'])
  assert.equal(d.sent[0]!.body, 'Mine 1')
  assert.deepEqual(d.sent[0]!.open.params, { focus: 'pr:o/r#1' })
  assert.deepEqual(d.sent[0]!.data, { url: 'm1' })
})

test('a new assignment, mention or reference is announced once, opening its card on My work', async () => {
  const d = daemon()
  await d.run({ issues: [issue(1, 'assigned')] })
  await d.run({ issues: [issue(1, 'assigned'), issue(2, 'mention'), issue(3, 'reference')] })
  await d.run({ issues: [issue(1, 'assigned'), issue(2, 'mention'), issue(3, 'reference')] })
  assert.deepEqual(d.titles(), ['Mentions me · o/r #2', 'References my work · o/r #3'])
  assert.equal(d.sent[0]!.body, 'Issue 2')
  assert.deepEqual(d.sent[0]!.open.params, { focus: 'mention:o/r#2' })
})

test('past three of a kind in one fetch, one more notice says how many more', async () => {
  const d = daemon()
  await d.run({})
  await d.run({ items: [1, 2, 3, 4, 5].map(n => item(n)), issues: [1, 2, 3, 4].map(n => issue(n, 'mention')) })
  assert.deepEqual(d.titles(), [
    'New review request · o/r #1', 'New review request · o/r #2', 'New review request · o/r #3', '2 more review requests',
    'Mentions me · o/r #1', 'Mentions me · o/r #2', 'Mentions me · o/r #3', '1 more issue alert',
  ])
  // The count opens the inbox itself, and no two notices share a key.
  assert.deepEqual(d.sent[3]!.open.params, {})
  assert.equal(new Set(d.sent.map(n => n.key)).size, d.sent.length)
})

test('after a restart, what changed while the daemon was down is summed up in one notice, and nothing changed sends none', async () => {
  const d = daemon()
  await d.run({ items: [item(1)], mine: [pr(1, 'waiting')] })
  d.restart()
  await d.run({ items: [item(1)], mine: [pr(1, 'waiting')] })
  assert.equal(d.sent.length, 0)
  d.restart()
  await d.run({ items: [item(1), item(2), item(3)], mine: [pr(1, 'changes')], issues: [issue(4, 'assigned')] })
  assert.deepEqual(d.titles(), ['While you were away · New review request 2 · Answer 1 P0–P2 1 · Assigned to me 1'])
  assert.deepEqual(d.sent[0]!.open.params, {})
  // From then on, one by one again.
  await d.run({ items: [item(1), item(2), item(3), item(5)], mine: [pr(1, 'changes')], issues: [issue(4, 'assigned')] })
  assert.deepEqual(d.titles().slice(1), ['New review request · o/r #5'])
})

test('a list older than the refresh at the first look after a restart is not taken as what was announced', async () => {
  const d = daemon()
  await d.run({ items: [item(1)] })
  d.restart()
  // The daemon's first fetch failed and left yesterday's lists: nothing is announced or written, and the next good fetch compares with what was.
  const writes = d.writes.length
  await d.run({ items: [item(1), item(2)], fetchedAt: NOW - 2 * REFRESH })
  assert.equal(d.sent.length, 0)
  assert.equal(d.writes.length, writes)
  await d.run({ items: [item(1), item(2)] })
  assert.deepEqual(d.titles(), ['While you were away · New review request 1'])
})

test('the refresh interval setting decides how old a list may be at the first look after a restart', async () => {
  const d = daemon({ ...DEFAULT_CONFIG, refreshMinutes: 60 })
  await d.run({ items: [item(1)] })
  d.restart()
  // Twenty minutes old is still the latest fetch with an hourly refresh, so it is compared at once.
  await d.run({ items: [item(1), item(2)], fetchedAt: NOW - 2 * REFRESH })
  assert.deepEqual(d.titles(), ['While you were away · New review request 1'])
})

test('a failed fetch or one not done yet announces nothing and leaves what was announced', async () => {
  const d = daemon()
  await d.run({ items: [item(1)] })
  await d.run({ items: [], error: 'offline' })
  await d.run({ items: [], fetchedAt: undefined })
  await d.run({ items: [item(1)] })
  assert.equal(d.sent.length, 0)
})

test('two fetches finishing together announce each news once, and what was announced is written one at a time', async () => {
  const d = daemon()
  await d.run({})
  // Right after a start, while what was announced is still being read.
  d.restart()
  await Promise.all([d.run({ items: [item(1)] }), d.run({ items: [item(1)] })])
  assert.deepEqual(d.titles(), ['While you were away · New review request 1'])
  // A fetch with nothing new writes nothing.
  const writes = d.writes.length
  await d.run({ items: [item(1)] })
  assert.equal(d.writes.length, writes)
})

test('news on a snoozed card is announced as the drawer announces it, and the card back from its snooze is announced with its note', async () => {
  const d = daemon()
  const hiddenPr = pr(1, 'waiting')
  const mention = issue(2, 'mention')
  d.setNotes({ [prHideKey(hiddenPr)]: { text: 'after lunch', savedAt: NOW, until: NOW + 3_600_000, mark: prHide(hiddenPr, NOW)[1] } })
  await d.run({ mine: [hiddenPr], issues: [mention] })
  // The news that ends the snooze is announced, then the card's return with its note.
  await d.run({ mine: [pr(1, 'changes')], issues: [mention] })
  assert.deepEqual(d.titles(), ['My PR: Answer 1 P0–P2 · o/r #1', 'Back from snooze · o/r #1'])
  assert.equal(d.sent[1]!.body, 'after lunch')
  assert.deepEqual(d.sent[1]!.open.params, { focus: 'pr:o/r#1' })
})

test('a snooze that ends by its day is announced once; one unsnoozed by hand is not', async () => {
  const d = daemon()
  const notes = (until: number) => ({ 'o/r#1': { text: 'ask Ann', savedAt: NOW, until, mark: 'h1' }, 'o/r#2': { text: '', savedAt: NOW, until, mark: 'h2' } })
  d.setNotes(notes(NOW + 1_000))
  await d.run({ items: [item(1), item(2)] })
  d.later(2_000)
  d.setNotes({ ...notes(NOW + 1_000), 'o/r#2': { text: '', savedAt: NOW } })
  await d.run({ items: [item(1), item(2)] })
  await d.run({ items: [item(1), item(2)] })
  assert.deepEqual(d.titles(), ['Back from snooze · o/r #1'])
  assert.equal(d.sent[0]!.body, 'ask Ann')
})

test('GitHub notifications on Browse raise no notice, read, unread or marked done', async () => {
  const d = daemon()
  const thread = (id: string, unread: boolean) => ({ id, reason: 'comment', unread, title: `T${id}`, url: `t${id}`, repo: 'o/r', updatedAt: '2026-12-07T08:00:00Z' })
  await d.run({ activity: { threads: [] } })
  await d.run({ activity: { threads: [thread('1', true), thread('2', false)] } })
  assert.equal(d.sent.length, 0)
})

test('a finished auto review is announced on its request, saying what it suggests or how it was posted', async () => {
  const d = daemon()
  await d.announcer().reviewed(item(1), m.auto.finished(m.auto.verdicts.approve))
  assert.deepEqual(d.titles(), ['Auto review done, suggests Approve · o/r #1'])
  assert.equal(d.sent[0]!.body, 'PR 1')
  assert.deepEqual(d.sent[0]!.open.params, { focus: 'o/r#1' })
})

test("a notice opens the tab its card is on, with that card's sections unfolded", () => {
  assert.equal(focusTab('o/r#1').tab, 'review')
  assert.ok(focusTab('o/r#1').holds('team'))
  assert.equal(focusTab('pr:o/r#1').tab, 'work')
  assert.ok(focusTab('pr:o/r#1').holds('pr:me'))
  assert.equal(focusTab('mention:o/r#2').tab, 'work')
  assert.ok(focusTab('reference:o/r#2').holds('references'))
  assert.ok(!focusTab('assigned:o/r#2').holds('direct'))
})
