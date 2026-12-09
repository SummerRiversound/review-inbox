import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ModelChoice } from '../shared/models'
import { DEFAULT_CONFIG } from '../shared/settings'
import { applySetting, inboxFacts, type SetupContext, setupList } from '../shared/setup'
import type { InboxItem } from '../shared/types'

const model = (value: string, lockable: boolean, thinking: string[] = []): ModelChoice => ({
  value, provider: value.split('/')[0]!, label: value, model: value.split('/')[1]!, providerLabel: value.split('/')[0]!, isDefault: false,
  thinking: thinking.map(id => ({ id, label: id })), lockable,
})
const ctx: SetupContext = {
  models: [model('claude/opus', true, ['low', 'high']), model('codex/gpt', true), model('other/free', false)],
  skills: ['review-playbook', 'harness:design-check'],
  inbox: undefined,
}
const line = (list: string, field: string) => list.split('\n').find(l => l.startsWith(`- ${field}:`))!

test('the reviewers take Auto or a model the daemon offers that can be held to reading, by the value the settings screen stores', () => {
  const list = setupList(DEFAULT_CONFIG, ctx)
  assert.match(line(list, 'reviewer'), /Takes auto \| claude\/opus \| codex\/gpt;/)
  assert.match(line(list, 'manualReviewer'), /Takes auto \| claude\/opus \| codex\/gpt;/)
  const set = applySetting(DEFAULT_CONFIG, 'reviewer', 'codex/gpt', ctx)
  assert.ok('values' in set && set.values.reviewer === 'codex/gpt')
  assert.deepEqual(applySetting(DEFAULT_CONFIG, 'reviewer', 'other/free', ctx), { refused: 'reviewer takes auto | claude/opus | codex/gpt' })
})

test("a reviewer's thinking level is one its model offers, or default; on Auto there is none to set", () => {
  const onOpus = { ...DEFAULT_CONFIG, reviewer: 'claude/opus' }
  assert.match(line(setupList(onOpus, ctx), 'reviewerThinking'), /Takes default \| low \| high;/)
  const high = applySetting(onOpus, 'reviewerThinking', 'high', ctx)
  assert.ok('values' in high && high.values.reviewerThinking === 'high')
  const back = applySetting({ ...onOpus, reviewerThinking: 'high' }, 'reviewerThinking', 'default', ctx)
  assert.ok('values' in back && back.values.reviewerThinking === '')
  assert.deepEqual(applySetting(DEFAULT_CONFIG, 'reviewerThinking', 'high', ctx), { refused: 'reviewerThinking applies to a chosen model; set reviewer to one first' })
})

test("changing a reviewer's model drops a thinking level the new model does not offer", () => {
  const next = applySetting({ ...DEFAULT_CONFIG, reviewer: 'claude/opus', reviewerThinking: 'high' }, 'reviewer', 'codex/gpt', ctx)
  assert.ok('values' in next && next.values.reviewerThinking === '')
})

test('review skills take only installed skills, which the list names', () => {
  assert.match(line(setupList(DEFAULT_CONFIG, ctx), 'skills'), /installed: review-playbook, harness:design-check/)
  const set = applySetting(DEFAULT_CONFIG, 'skills', '/review-playbook, harness:design-check', ctx)
  assert.ok('values' in set && set.values.skills === 'review-playbook, harness:design-check')
  assert.deepEqual(applySetting(DEFAULT_CONFIG, 'skills', 'review-playbook, made-up', ctx), { refused: 'not installed: made-up; installed: review-playbook, harness:design-check' })
})

test('tools take read or all as the plugin means them, and all tools for every review is left to the settings screen', () => {
  assert.match(line(setupList(DEFAULT_CONFIG, ctx), 'tools'), /reviews I start from a card.*only on the settings screen/)
  assert.deepEqual(applySetting(DEFAULT_CONFIG, 'tools', 'always', ctx), { refused: 'tools takes read | all' })
})

test('the inbox facts count the review requests waiting, asked of me or my teams, the large ones and the ones from the last week', () => {
  const now = Date.parse('2026-12-09T00:00:00Z')
  const item = (team: string | undefined, files: number, daysAgo: number) =>
    ({ team, files, additions: 10, deletions: 0, isDraft: false, requestedAt: new Date(now - daysAgo * 86_400_000).toISOString() }) as InboxItem
  assert.equal(
    inboxFacts([item(undefined, 3, 1), item(undefined, 80, 2), item('core', 3, 20)], now),
    'My inbox now: 3 review requests waiting, 2 asked of me directly and 1 of my teams; 1 large (over 50 files or 2,000 changed lines); 2 asked in the last 7 days.',
  )
  assert.equal(inboxFacts([], now), 'My inbox now: no review requests waiting.')
})
