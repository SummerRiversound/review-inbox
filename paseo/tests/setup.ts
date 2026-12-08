import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applySetting, SETUP_FIELDS, setupList } from '../shared/setup'
import { DEFAULT_CONFIG, inboxSettings } from '../shared/settings'

test('the settings tool lists each auto review setting with the drawer\'s choices, its default and its value now, leaving the switch out', () => {
  const list = setupList({ ...DEFAULT_CONFIG, reviewer: 'claude/claude-opus-5-5', daily: null, instructions: 'Check the SQL first.' })
  assert.equal(list.split('\n').length, SETUP_FIELDS.length)
  assert.equal(list.includes('- autoReview:'), false)
  assert.match(list, /- reviewer: .*Takes auto \| sonnet \| opus; default auto; now opus$/m)
  assert.match(list, /- daily: .*Takes 3 \| 5 \| 10 \| 20 \| unlimited; default 5; now unlimited$/m)
  assert.match(list, /- post: .*Takes pending \| comment \| verdict; default pending; now pending \(default\)$/m)
  assert.match(list, /- verify: .*default off; now off \(default\)$/m)
  assert.match(list, /- skills: .*default empty; now empty \(default\)$/m)
  assert.match(list, /now Check the SQL first\.$/m)
})

test('the set tool changes one setting to one of the drawer\'s choices, as the settings screen saves it', () => {
  const set = (setting: string, value: string) => {
    const out = applySetting(DEFAULT_CONFIG, setting, value)
    assert.ok('values' in out, `${setting}=${value}: ${'refused' in out ? out.refused : ''}`)
    return out.values
  }
  assert.equal(set('verify', 'on').verify, true)
  assert.equal(set('large', 'off').large, false)
  assert.equal(set('post', 'verdict').post, 'verdict')
  assert.equal(set('maxTurns', '80').maxTurns, 80)
  assert.equal(set('tools', 'all').tools, 'all')
  assert.equal(set('daily', '10').daily, 10)
  assert.equal(set('daily', 'unlimited').daily, null)
  assert.equal(set('settleMinutes', '0').settleMinutes, 0)
  assert.equal(set('settleMinutes', '120').settleMinutes, 120)
  assert.equal(set('reviewer', ' opus ').reviewer, 'claude/claude-opus-5-5')
  assert.equal(set('reviewer', 'sonnet').reviewer, 'claude/claude-sonnet-5-5')
  assert.equal(set('reviewer', 'auto').reviewer, 'auto')
  assert.equal(set('severityNames', 'Blocker, Decision needed, Follow-up, nit').severityNames, 'Blocker, Decision needed, Follow-up, nit')
  // Nothing else moves.
  const { verify: _, ...rest } = set('verify', 'on')
  const { verify: __, ...before } = DEFAULT_CONFIG
  assert.deepEqual(rest, before)
})

test('the set tool refuses a setting or a value the list does not have', () => {
  const refused = (setting: string, value: string) => {
    const out = applySetting(DEFAULT_CONFIG, setting, value)
    assert.ok('refused' in out, `${setting}=${value} was taken`)
    return out.refused
  }
  assert.match(refused('autoReview', 'on'), /no auto review setting is called autoReview; the settings are post, reviewer/)
  assert.match(refused('scope', 'org:x'), /no auto review setting is called scope/)
  assert.equal(refused('verify', 'yes'), 'verify takes on | off')
  assert.equal(refused('maxTurns', '50'), 'maxTurns takes 40 | 60 | 80 | 120')
  assert.equal(refused('post', 'approve'), 'post takes pending | comment | verdict')
  assert.equal(refused('daily', '7'), 'daily takes 3 | 5 | 10 | 20 | unlimited')
  assert.equal(refused('daily', ''), 'daily takes 3 | 5 | 10 | 20 | unlimited')
  assert.equal(refused('settleMinutes', '15'), 'settleMinutes takes 0 | 10 | 30 | 60 | 120')
  assert.equal(refused('reviewer', 'claude/claude-opus-5-5'), 'reviewer takes auto | sonnet | opus')
})

test('a stored value the drawer does not offer reads as its default, so the settings never fail to load', () => {
  const read = inboxSettings.schema.parse({ refreshMinutes: 7, maxTurns: 50, daily: 2, settleMinutes: 45, reviewer: 'no-slash', language: 'xx' })
  assert.deepEqual([read.refreshMinutes, read.maxTurns, read.daily, read.settleMinutes, read.reviewer, read.language], [10, 40, 5, 30, 'auto', 'auto'])
  const kept = inboxSettings.schema.parse({ refreshMinutes: 60, maxTurns: 120, daily: null, settleMinutes: 0, reviewer: 'codex/gpt-5.5', language: 'ko' })
  assert.deepEqual([kept.refreshMinutes, kept.maxTurns, kept.daily, kept.settleMinutes, kept.reviewer, kept.language], [60, 120, null, 0, 'codex/gpt-5.5', 'ko'])
})
