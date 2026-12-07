import assert from 'node:assert/strict'
import { test } from 'node:test'
import { UNDO_MS } from '../shared/activity'
import type { Gh } from '../shared/fetch'
import { groupQuery, searchGroups } from '../shared/searches'
import { MESSAGES } from '../shared/i18n'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'
import type { InboxFile, SearchGroup, Thread } from '../shared/types'
import { notifications, toView } from '../shared/view'
import { createSync } from '../server/sync'
import { createThreads } from '../server/threads'

const team: SearchGroup = { id: 'team', name: 'Team PRs', query: 'org:acme', scope: 'prs' }
const bugs: SearchGroup = { id: 'bugs', name: 'Bugs', query: 'label:bug', scope: 'issues' }
const hit = { number: 7, title: 'Fix login', url: 'h7', updatedAt: '2026-11-20T00:00:00Z', author: { login: 'kim' }, repository: { nameWithOwner: 'acme/app' } }
const raw = (id: string, over: Record<string, unknown> = {}) => ({ id, unread: true, reason: 'comment', updated_at: '2026-11-20T00:00:00Z', title: `n${id}`, url: `https://api.github.com/repos/o/n/issues/${id}`, repo: 'o/n', ...over })
const empty = JSON.stringify({ viewer: { login: 'me' }, search: { pageInfo: { hasNextPage: false }, nodes: [] } })

// gh answering the lists with nothing, the saved searches by their query, and the notifications as `notify` says.
function fakeGh(notify: (args: string[]) => string = () => `HTTP/2.0 200 OK\nLast-Modified: Fri, 20 Nov 2026 00:00:00 GMT\nX-Poll-Interval: 60\n\n${JSON.stringify([raw('1')])}`) {
  const calls: string[][] = []
  const gh: Gh = async args => {
    calls.push(args)
    if (args[0] === 'auth') return 'tok\n'
    if (args[1] === '-i') return notify(args)
    const q = args.find(a => a.startsWith('q=')) ?? ''
    if (q.includes('label:bug')) throw new Error('HTTP 403: no')
    if (q.includes('org:acme')) return JSON.stringify({ search: { issueCount: 25, pageInfo: { hasNextPage: false }, nodes: [hit] } })
    return empty
  }
  const groupSearches = () => calls.filter(a => a[1] === 'graphql' && a.some(x => x.startsWith('q=') && (x.includes('org:acme') || x.includes('label:bug'))))
  const notificationReads = () => calls.filter(a => a[1] === '-i')
  return { gh, calls, groupSearches, notificationReads }
}

function setup(gh: Gh, groups: () => SearchGroup[]) {
  let now = Date.parse('2026-11-20T12:00:00Z')
  let file: InboxFile | undefined
  const sync = createSync({
    gh,
    env: async () => ({}),
    summarizer: () => ({ summary: async h => ({ summary: h.title, why: '', impact: [] }), since: async () => undefined }),
    config: async () => DEFAULT_CONFIG,
    load: async () => file,
    save: async (_: InboxConfig, f) => void (file = f),
    groups: async () => groups(),
    timeout: 'timed out',
    now: () => now,
    refreshMs: 600_000,
  })
  return { ...sync, file: () => file!, tick: (ms: number) => (now += ms) }
}

test('a refresh runs each saved search once and reads the notifications once, beside the lists; a failed search keeps its reason', async () => {
  const g = fakeGh()
  const s = setup(g.gh, () => [team, bugs])
  await s.sync()
  const file = s.file()
  assert.equal(file.error, undefined)
  assert.deepEqual(file.groups?.team, { query: groupQuery(team), count: 25, hits: [{ repo: 'acme/app', number: 7, title: 'Fix login', url: 'h7', author: 'kim', updatedAt: '2026-11-20T00:00:00Z' }] })
  assert.deepEqual(file.groups?.bugs, { query: groupQuery(bugs), count: 0, hits: [], error: 'HTTP 403: no' })
  assert.deepEqual(file.activity?.threads.map(t => [t.id, t.url, t.unread]), [['1', 'https://github.com/o/n/issues/1', true]])
  assert.equal(g.groupSearches().length, 2)
  assert.equal(g.notificationReads().length, 1)
  assert.ok(g.notificationReads()[0]!.some(a => a.startsWith('notifications?all=true&participating=true&per_page=50&page=1')))
})

test('the notifications are not read again within GitHub’s poll interval, and an unchanged list (a 304) keeps the last ones', async () => {
  let status = 200
  const g = fakeGh(() => {
    if (status === 304) throw new Error('gh: HTTP 304')
    return `HTTP/2.0 200 OK\nLast-Modified: Fri, 20 Nov 2026 00:00:00 GMT\nX-Poll-Interval: 60\n\n${JSON.stringify([raw('1')])}`
  })
  const s = setup(g.gh, () => [])
  await s.sync()
  s.tick(30_000)
  await s.sync(true)
  assert.equal(g.notificationReads().length, 1)
  s.tick(31_000)
  status = 304
  await s.sync(true)
  const asked = g.notificationReads()
  assert.equal(asked.length, 2)
  assert.ok(asked[1]!.includes('If-Modified-Since: Fri, 20 Nov 2026 00:00:00 GMT'))
  assert.deepEqual(s.file().activity?.threads.map(t => t.id), ['1'])
})

test('a token without access to notifications says so, and the lists still update', async () => {
  const g = fakeGh(() => {
    throw new Error('gh: Resource not accessible by personal access token (HTTP 403)')
  })
  const s = setup(g.gh, () => [team])
  await s.sync()
  assert.deepEqual(s.file().activity, { threads: [], noAccess: true })
  assert.equal(s.file().error, undefined)
  assert.equal(s.file().groups?.team?.count, 25)
})

test('a saved search added or edited since the last fetch is fetched at the next look, before the refresh interval', async () => {
  const g = fakeGh()
  let groups = [team]
  const s = setup(g.gh, () => groups)
  await s.sync()
  const first = g.calls.length
  s.tick(60_000)
  await s.sync()
  assert.equal(g.calls.length, first)
  groups = [team, { ...bugs, query: 'org:acme label:bug-free' }]
  s.tick(60_000)
  await s.sync()
  assert.equal(s.file().groups?.bugs?.query, groupQuery(groups[1]!))
})

test('the built-in saved searches run unless mine replace or hide them', () => {
  const m = MESSAGES.en
  assert.deepEqual(searchGroups(m, []).groups.map(g => g.id), ['involves-me', 'reviewed-by-me', 'my-open-issues'])
  assert.deepEqual(searchGroups(m, [{ ...team, id: 'involves-me' }, { id: 'my-open-issues', name: '', query: '', scope: 'prs', hidden: true }]).groups.map(g => g.name), ['Team PRs', 'Reviewed by me, still open'])
})

const thread = (id: string, over: Partial<Thread> = {}): Thread =>
  ({ id, repo: 'o/n', title: `n${id}`, url: `https://github.com/o/n/issues/${id}`, reason: 'comment', updatedAt: '2026-11-20T00:00:00Z', unread: true, ...over })

test('Notifications leave out the cards of other tabs, the reasons they cover and threads marked done, by reason; the number counts the unread not on their way to Done', () => {
  const file: InboxFile = {
    items: [],
    mine: [],
    issues: [{ kind: 'assigned', repo: 'o/n', number: 9, title: 'A card', url: 'https://github.com/o/n/issues/9', at: '2026-11-20T00:00:00Z' } as never],
    activity: { threads: [thread('1'), thread('2', { reason: 'state_change', unread: false }), thread('3'), thread('4', { reason: 'mention' }), thread('9')] },
    fetchedAt: 1,
  }
  const view = toView(file, false, { auto: {}, hidden: { 'thread:3': '2026-11-20T00:00:00Z' }, notes: {}, unchanged: 'show', notifies: false, settling: { '1': 'done' }, settleErrors: {} })
  const shown = notifications(view)
  assert.deepEqual(shown.sections.map(([reason, list]) => [reason, list.map(t => t.id)]), [['comment', ['1']], ['state_change', ['2']]])
  assert.equal(shown.unread, 0)
  assert.equal(notifications({ ...view, settling: {} }).unread, 1)
  // New activity on a thread marked done brings it back.
  assert.deepEqual(notifications({ ...view, hidden: { 'thread:3': '2026-11-01T00:00:00Z' } }).sections[0]![1].map(t => t.id), ['1', '3'])
})

function threadsSetup(fail = false) {
  const sent: string[] = []
  const hidden: Record<string, string> = {}
  const timers: (() => void)[] = []
  const threads = createThreads({
    gh: async args => {
      sent.push(args.slice(1).join(' '))
      if (fail && args[3]!.endsWith('/subscription')) throw new Error('gh: Not Found (HTTP 404)')
      return ''
    },
    env: async () => ({}),
    config: async () => DEFAULT_CONFIG,
    loadInbox: async () => ({ items: [], activity: { threads: [thread('1'), thread('2')] } }),
    hide: async (key, value) => void (hidden[key] = value),
    after: (ms, run) => {
      assert.equal(ms, UNDO_MS)
      let isLive = true
      timers.push(() => isLive && run())
      return () => void (isLive = false)
    },
  })
  const runTimers = async () => {
    timers.splice(0).forEach(run => run())
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  return { threads, sent, hidden, runTimers }
}

test('Done waits out its Undo before it is sent, Undo takes it back, and a thread marked done is hidden until it has news', async () => {
  const t = threadsSetup()
  t.threads.press('1', 'done')
  assert.deepEqual(t.threads.state().settling, { '1': 'done' })
  t.threads.undo('1')
  await t.runTimers()
  assert.deepEqual(t.sent, [])
  assert.deepEqual(t.threads.state().settling, {})

  t.threads.press('1', 'done')
  await t.runTimers()
  assert.deepEqual(t.sent, ['-X DELETE notifications/threads/1'])
  assert.deepEqual(t.hidden, { 'thread:1': '2026-11-20T00:00:00Z' })
  assert.deepEqual(t.threads.state(), { settling: {}, settleErrors: {} })
})

test('Unsubscribe ends the subscription first; one GitHub refuses comes back with the reason', async () => {
  const t = threadsSetup(true)
  t.threads.press('2', 'unsubscribe')
  await t.runTimers()
  assert.deepEqual(t.sent, ['-X DELETE notifications/threads/2/subscription'])
  assert.deepEqual(t.hidden, {})
  assert.deepEqual(t.threads.state(), { settling: {}, settleErrors: { '2': 'gh: Not Found (HTTP 404)' } })
  // Pressed again, the reason goes until GitHub answers again.
  t.threads.press('2', 'done')
  assert.deepEqual(t.threads.state().settleErrors, {})
})

test('a press still waiting when the plugin stops is sent at once, as the drawer sends them on close', async () => {
  const t = threadsSetup()
  t.threads.press('1', 'done')
  await t.threads.flush()
  assert.deepEqual(t.sent, ['-X DELETE notifications/threads/1'])
  await t.runTimers()
  assert.deepEqual(t.sent, ['-X DELETE notifications/threads/1'])
})
