import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createNotes } from '../server/notes'
import { NOTE_KEEP_MS } from '../shared/notes'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'
import { issueHideKey, prHideKey } from '../shared/tabs'
import type { InboxFile, InboxItem, IssueItem, MyPr, Note } from '../shared/types'
import { backFromSnooze, reviewGroups, search, sidebarCount, workGroups } from '../shared/view'
import { axesFor } from './my-pr'

const item = (n: number, over: Partial<InboxItem> = {}): InboxItem => ({
  repo: 'o/r', number: n, title: `PR ${n}`, url: `u${n}`, headSha: `h${n}`, author: 'ann', createdAt: '2026-11-01T00:00:00Z',
  requestedAt: '2026-11-01T00:00:00Z', isDraft: false, files: 1, additions: 1, deletions: 0, summary: `S${n}`, why: '', impact: [], isRerequest: false, ...over,
})
const pr = (n: number, as: string, over: Partial<MyPr> = {}): MyPr => ({ repo: 'o/r', number: n, title: `Mine ${n}`, url: `m${n}`, createdAt: '2026-11-01T00:00:00Z', ciPending: false, newReviews: [], axes: axesFor(as), ...over })
const issue = (n: number, kind: IssueItem['kind'], over: Partial<IssueItem> = {}): IssueItem => ({ kind, repo: 'o/r', number: n, title: `Issue ${n}`, url: `i${n}`, at: '2026-11-02T00:00:00Z', ...over })

const NOW = Date.parse('2026-12-07T10:00:00Z')
const DAY = 86_400_000

// The notes and hides as the daemon keeps them, in memory; `slow` makes every read wait a turn, so two presses overlap.
function setup(file: InboxFile, start: { notes?: Record<string, Note> | undefined; hidden?: Record<string, string> } = {}) {
  let notes: Record<string, Note> | undefined = 'notes' in start ? start.notes : {}
  let hidden = start.hidden ?? {}
  let now = NOW
  const pause = () => new Promise(resolve => setTimeout(resolve, 5))
  const n = createNotes({
    config: async () => DEFAULT_CONFIG,
    loadInbox: async () => file,
    loadNotes: async (_: InboxConfig) => (await pause(), notes),
    saveNotes: async (_: InboxConfig, next) => void (notes = next),
    loadHidden: async () => (await pause(), hidden),
    saveHidden: async (_: InboxConfig, next) => void (hidden = next),
    now: () => now,
  })
  return { ...n, notes: () => notes, hidden: () => hidden, tick: (ms: number) => (now += ms) }
}

test('a note is saved on its card, and saving its text again keeps a snooze already set', async () => {
  const s = setup({ items: [item(1)], fetchedAt: 1 })
  assert.deepEqual(await s.note({ key: 'o/r#1', text: '  asked Ann about the migration ' }), { ok: true })
  assert.deepEqual(s.notes(), { 'o/r#1': { text: 'asked Ann about the migration', savedAt: NOW } })
  await s.note({ key: 'o/r#1', text: 'later', until: NOW + DAY })
  await s.note({ key: 'o/r#1', text: 'later still' })
  assert.deepEqual(s.notes()!['o/r#1'], { text: 'later still', savedAt: NOW, until: NOW + DAY, mark: 'h1' })
})

test('a snooze keeps the mark that ends a hide of that card: the head commit, the next step of my PR, the activity of an issue', async () => {
  const mine = pr(2, 'waiting')
  const mention = issue(3, 'mention')
  const s = setup({ items: [item(1)], mine: [mine], issues: [mention], fetchedAt: 1 })
  await s.note({ key: 'o/r#1', text: '', until: NOW + DAY })
  await s.note({ key: prHideKey(mine), text: '', until: NOW + DAY })
  await s.note({ key: issueHideKey(mention), text: 'reply after the release', until: NOW + DAY })
  assert.equal(s.notes()!['o/r#1']!.mark, 'h1')
  assert.match(s.notes()![prHideKey(mine)]!.mark ?? '', new RegExp(`@${NOW}$`))
  assert.equal(s.notes()![issueHideKey(mention)]!.mark, mention.at)
})

test('an empty note with no snooze is no note, and Clear takes away the note and its snooze', async () => {
  const s = setup({ items: [item(1), item(2)], fetchedAt: 1 }, { notes: { 'o/r#2': { text: 'x', savedAt: NOW, until: NOW + DAY, mark: 'h2' } } })
  await s.note({ key: 'o/r#1', text: '   ' })
  assert.equal(s.notes()!['o/r#1'], undefined)
  await s.note({ key: 'o/r#2', clear: true })
  assert.deepEqual(s.notes(), {})
})

test('a snooze of a card no longer in the lists is refused, as there is no news left to end it', async () => {
  const s = setup({ items: [item(1)], fetchedAt: 1 })
  assert.deepEqual(await s.note({ key: 'o/r#9', text: 'gone', until: NOW + DAY }), { ok: false })
  assert.deepEqual(s.notes(), {})
})

test('notes the daemon cannot read are not written over', async () => {
  const s = setup({ items: [item(1)], fetchedAt: 1 }, { notes: undefined })
  assert.deepEqual(await s.note({ key: 'o/r#1', text: 'mine' }), { ok: false })
  assert.equal(s.notes(), undefined)
})

test('two presses at once both land, as the notes and hides are changed one at a time', async () => {
  const s = setup({ items: [item(1), item(2)], fetchedAt: 1 })
  await Promise.all([s.note({ key: 'o/r#1', text: 'one' }), s.note({ key: 'o/r#2', text: 'two' }), s.hide('o/r#1', 'h1'), s.hide('o/r#2', 'h2')])
  assert.deepEqual(Object.keys(s.notes()!).sort(), ['o/r#1', 'o/r#2'])
  assert.deepEqual(s.hidden(), { 'o/r#1': 'h1', 'o/r#2': 'h2' })
})

test('a note outlives a card that left the lists for 60 days, then goes at the next save', async () => {
  const s = setup({ items: [item(1)], fetchedAt: 1 }, { notes: { 'o/r#7': { text: 'old', savedAt: NOW - NOTE_KEEP_MS + DAY } } })
  await s.note({ key: 'o/r#1', text: 'new' })
  assert.ok(s.notes()!['o/r#7'])
  s.tick(2 * DAY)
  await s.note({ key: 'o/r#1', text: 'newer' })
  assert.equal(s.notes()!['o/r#7'], undefined)
})

test("Show hidden brings back that list's hidden cards and ends their snoozes, keeping the notes' text", async () => {
  const s = setup({ items: [item(1), item(2), item(3)], fetchedAt: 1 }, {
    hidden: { 'o/r#1': 'h1', 'o/r#3': 'h3' },
    notes: { 'o/r#2': { text: 'after lunch', savedAt: NOW, until: NOW + DAY, mark: 'h2' }, 'o/r#3': { text: '', savedAt: NOW, until: NOW + DAY, mark: 'h3' } },
  })
  await s.show(['o/r#1', 'o/r#2'])
  assert.deepEqual(s.hidden(), { 'o/r#3': 'h3' })
  assert.deepEqual(s.notes(), { 'o/r#2': { text: 'after lunch', savedAt: NOW }, 'o/r#3': { text: '', savedAt: NOW, until: NOW + DAY, mark: 'h3' } })
})

const snoozedOn = (key: string, mark: string, until = NOW + DAY, text = ''): Record<string, Note> => ({ [key]: { text, savedAt: NOW, until, mark } })

test('a snoozed card is away from its group and the sidebar count until its day, and Show hidden counts it', () => {
  const items = [item(1), item(2)]
  const at = { items, hidden: {}, unchanged: 'show' as const, notes: snoozedOn('o/r#1', 'h1') }
  assert.deepEqual(reviewGroups(at, NOW).direct.map(i => i.number), [2])
  assert.deepEqual(reviewGroups(at, NOW).hidden, ['o/r#1'])
  assert.equal(sidebarCount(at, NOW), 1)
  assert.deepEqual(reviewGroups(at, NOW + DAY).direct.map(i => i.number), [1, 2])
})

test('a snoozed card comes back early on the news that would end a hide', () => {
  const at = { items: [item(1, { headSha: 'h1-new' })], hidden: {}, unchanged: 'show' as const, notes: snoozedOn('o/r#1', 'h1') }
  assert.deepEqual(reviewGroups(at, NOW).direct.map(i => i.number), [1])
  const mention = issue(3, 'mention')
  const work = { mine: [], issues: [{ ...mention, at: '2026-12-01T00:00:00Z' }], hidden: {}, notes: snoozedOn(issueHideKey(mention), mention.at) }
  assert.deepEqual(workGroups(work, NOW).issues.map(i => i.number), [3])
  assert.deepEqual(workGroups({ ...work, issues: [mention] }, NOW).hidden, [issueHideKey(mention)])
})

test('a card back from its snooze is announced once with its note; one unsnoozed by hand is not', () => {
  const items = [item(1), item(2)]
  const notes = { ...snoozedOn('o/r#1', 'h1', NOW + DAY, 'ask Ann'), ...snoozedOn('o/r#2', 'h2') }
  const view = { items, mine: [], issues: [], notes }
  const first = backFromSnooze(undefined, view, NOW)
  assert.deepEqual(first, { away: ['o/r#1', 'o/r#2'], back: [] })
  // #1's day came; #2 was shown again by hand, which ends its snooze.
  const later = backFromSnooze(first.away, { ...view, notes: { ...notes, 'o/r#2': { text: '', savedAt: NOW } } }, NOW + DAY)
  assert.deepEqual(later, { away: [], back: [{ name: 'o/r #1', text: 'ask Ann', focus: 'o/r#1' }] })
  assert.deepEqual(backFromSnooze(later.away, view, NOW + DAY).back, [])
})

test('the search looks through every tab, hidden and snoozed cards too, by the description and my notes as well', () => {
  const view = {
    items: [item(1, { body: 'Moves the billing cron to the queue' }), item(2, { why: 'fixes the login loop' })],
    mine: [pr(4, 'waiting', { body: 'Billing export' })],
    issues: [issue(5, 'mention', { by: 'bob', target: 'o/r#4' })],
    notes: { 'o/r#2': { text: 'billing team asked', savedAt: NOW } },
  }
  const found = search(view, 'BILLING')
  assert.deepEqual(found.review.map(i => i.number), [1, 2])
  assert.deepEqual(found.mine.map(p => p.number), [4])
  assert.deepEqual(search(view, 'bob').issues.map(i => i.number), [5])
  assert.deepEqual(search(view, 'login loop').review.map(i => i.number), [2])
  assert.deepEqual(search(view, 'o/r #4').mine.map(p => p.number), [4])
})
