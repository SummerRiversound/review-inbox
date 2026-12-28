import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ModelChoice } from '../shared/models'
import { DEFAULT_CONFIG, inboxSettings } from '../shared/settings'
import { inboxFacts } from '../shared/autoreview'
import { applySetting, type SetupContext, SETUP_FIELDS, setupList } from '../shared/setup'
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
// The daemon as most people have it: two Claude models that can review, read without any skills or inbox line.
const daemon: SetupContext = { models: [model('claude/claude-sonnet-5-5', true), model('claude/claude-opus-5-5', true)], skills: undefined, inbox: undefined }

test("the settings tool lists each auto review setting with its choices, its default and its value now, leaving the switch out", () => {
  const list = setupList({ ...DEFAULT_CONFIG, reviewer: 'claude/claude-opus-5-5', daily: null, instructions: 'Check the SQL first.' }, daemon)
  assert.equal(list.split('\n').length, SETUP_FIELDS.length)
  assert.equal(list.includes('- autoReview:'), false)
  assert.match(list, /- reviewer: .*Takes auto \| claude\/claude-sonnet-5-5 \| claude\/claude-opus-5-5; default auto; now claude\/claude-opus-5-5$/m)
  assert.match(list, /- daily: .*Takes 3 \| 5 \| 10 \| 20 \| unlimited; default 5; now unlimited$/m)
  assert.match(list, /- post: .*Takes pending \| comment \| verdict; default pending; now pending \(default\)$/m)
  assert.match(list, /- icons: .*Takes circles \| squares \| none; default circles; now circles \(default\)$/m)
  assert.match(list, /- verify: .*default off; now off \(default\)$/m)
  assert.match(list, /- lenses: .*over 50 files or 2,000 changed lines.*Takes on \| off; default off; now off \(default\)$/m)
  assert.match(list, /- skills: .*default empty; now empty \(default\)$/m)
  assert.match(list, /now Check the SQL first\.$/m)
})

test("the set tool changes one setting to one of its choices, as the settings screen saves it", () => {
  const set = (setting: string, value: string) => {
    const out = applySetting(DEFAULT_CONFIG, setting, value, daemon)
    assert.ok('values' in out, `${setting}=${value}: ${'refused' in out ? out.refused : ''}`)
    return out.values
  }
  assert.equal(set('verify', 'on').verify, true)
  assert.equal(set('lenses', 'on').lenses, true)
  assert.equal(set('large', 'off').large, false)
  assert.equal(set('post', 'verdict').post, 'verdict')
  assert.equal(set('maxTurns', '80').maxTurns, 80)
  assert.equal(set('maxMinutes', '120').maxMinutes, 120)
  assert.equal(set('tools', 'all').tools, 'all')
  assert.equal(set('daily', '10').daily, 10)
  assert.equal(set('daily', 'unlimited').daily, null)
  assert.equal(set('settleMinutes', '0').settleMinutes, 0)
  assert.equal(set('settleMinutes', '120').settleMinutes, 120)
  assert.equal(set('hours', '22-7').hours, '22-7')
  assert.equal(set('hours', 'mon-fri 09:30-18:00; 0 10 * * sat').hours, 'mon-fri 09:30-18:00; 0 10 * * sat')
  assert.equal(set('hours', 'always').hours, 'always')
  assert.equal(set('reviewer', ' claude/claude-opus-5-5 ').reviewer, 'claude/claude-opus-5-5')
  assert.equal(set('reviewer', 'auto').reviewer, 'auto')
  assert.equal(set('severityNames', 'Blocker, Decision needed, Follow-up, nit').severityNames, 'Blocker, Decision needed, Follow-up, nit')
  assert.equal(set('icons', 'squares').icons, 'squares')
  assert.equal(set('icons', 'none').icons, 'none')
  // Nothing else moves.
  const { verify: _, ...rest } = set('verify', 'on')
  const { verify: __, ...before } = DEFAULT_CONFIG
  assert.deepEqual(rest, before)
})

test('the set tool refuses a setting or a value the list does not have', () => {
  const refused = (setting: string, value: string) => {
    const out = applySetting(DEFAULT_CONFIG, setting, value, daemon)
    assert.ok('refused' in out, `${setting}=${value} was taken`)
    return out.refused
  }
  assert.match(refused('autoReview', 'on'), /no auto review setting is called autoReview; the settings are post, reviewer/)
  assert.match(refused('scope', 'org:x'), /no auto review setting is called scope/)
  assert.equal(refused('verify', 'yes'), 'verify takes on | off')
  assert.equal(refused('maxTurns', '50'), 'maxTurns takes 40 | 60 | 80 | 120')
  assert.equal(refused('maxMinutes', '45'), 'maxMinutes takes 30 | 60 | 90 | 120')
  assert.equal(refused('post', 'approve'), 'post takes pending | comment | verdict')
  assert.equal(refused('icons', 'stars'), 'icons takes circles | squares | none')
  assert.equal(refused('daily', '7'), 'daily takes 3 | 5 | 10 | 20 | unlimited')
  assert.equal(refused('daily', ''), 'daily takes 3 | 5 | 10 | 20 | unlimited')
  assert.equal(refused('settleMinutes', '15'), 'settleMinutes takes 0 | 10 | 30 | 60 | 120')
  for (const hours of ['', '9', '9-9', '9-25', '0 9 * *', '-1-5']) assert.match(refused('hours', hours), /^hours takes always, or one or more entries/)
  assert.equal(refused('reviewer', 'opus'), 'reviewer takes auto | claude/claude-sonnet-5-5 | claude/claude-opus-5-5')
})

test('a stored value the settings do not offer reads as its default, so the settings never fail to load', () => {
  const read = inboxSettings.schema.parse({ refreshMinutes: 7, maxTurns: 50, maxMinutes: 45, daily: 2, settleMinutes: 45, reviewer: 'no-slash', language: 'xx', icons: 'stars' })
  assert.deepEqual([read.refreshMinutes, read.maxTurns, read.maxMinutes, read.daily, read.settleMinutes, read.reviewer, read.language, read.icons], [10, 40, 60, 5, 30, 'auto', 'auto', 'circles'])
  const kept = inboxSettings.schema.parse({ refreshMinutes: 60, maxTurns: 120, daily: null, settleMinutes: 0, reviewer: 'codex/gpt-5.5', language: 'ko', icons: 'none' })
  assert.deepEqual([kept.refreshMinutes, kept.maxTurns, kept.daily, kept.settleMinutes, kept.reviewer, kept.language, kept.icons], [60, 120, null, 0, 'codex/gpt-5.5', 'ko', 'none'])
})

test('stored auto review hours that cannot be read never hold reviews back', () => {
  const hours = (value: unknown) => inboxSettings.schema.parse({ hours: value }).hours
  assert.deepEqual([hours(undefined), hours('9-18'), hours('9-9'), hours('25-3'), hours(9)], ['always', '9-18', 'always', 'always', 'always'])
})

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

test('tools take read or all as the plugin means them, and nothing gives every tool to a review that starts by itself', () => {
  assert.match(line(setupList(DEFAULT_CONFIG, ctx), 'tools'), /reviews I start from a card/)
  assert.doesNotMatch(line(setupList(DEFAULT_CONFIG, ctx), 'tools'), /every review/i)
  assert.deepEqual(applySetting(DEFAULT_CONFIG, 'tools', 'always', ctx), { refused: 'tools takes read | all' })
})

test('a stored All tools for every review reads as All tools when I start a review, never as read only, and the other settings stay', () => {
  const stored = inboxSettings.schema.parse({ tools: 'always', verify: true, post: 'verdict' })
  assert.equal(stored.tools, 'all')
  assert.equal(stored.verify, true)
  assert.equal(stored.post, 'verdict')
  assert.equal(inboxSettings.schema.parse({}).tools, 'read')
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
