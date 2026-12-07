import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applySetting, SETUP_FIELDS, setupList } from '../shared/setup'
import { DEFAULT_CONFIG } from '../shared/settings'

test('the settings tool lists each auto review setting with what it takes, its default and its value now, leaving the switch out', () => {
  const list = setupList({ ...DEFAULT_CONFIG, reviewer: 'claude/claude-opus-5-5', daily: null, instructions: 'Check the SQL first.' })
  assert.equal(list.split('\n').length, SETUP_FIELDS.length)
  assert.equal(list.includes('- autoReview:'), false)
  assert.match(list, /- reviewer: .*default claude\/claude-sonnet-5-5; now claude\/claude-opus-5-5$/m)
  assert.match(list, /- daily: .*default 5; now unlimited$/m)
  assert.match(list, /- post: .*Takes pending \| comment \| verdict; default pending; now pending \(default\)$/m)
  assert.match(list, /- verify: .*default off; now off \(default\)$/m)
  assert.match(list, /- skills: .*default empty; now empty \(default\)$/m)
  assert.match(list, /now Check the SQL first\.$/m)
})

test('the set tool changes one setting as the settings screen saves it', () => {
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
  assert.equal(set('daily', '').daily, null)
  assert.equal(set('settleMinutes', '0').settleMinutes, 0)
  assert.equal(set('settleMinutes', '').settleMinutes, 0)
  assert.equal(set('reviewer', ' claude/claude-opus-5-5 ').reviewer, 'claude/claude-opus-5-5')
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
  assert.match(refused('daily', '-1'), /^daily takes a whole number from 0, or unlimited$/)
  assert.match(refused('daily', '2.5'), /^daily takes/)
  assert.match(refused('settleMinutes', 'soon'), /^settleMinutes takes/)
  assert.match(refused('reviewer', '  '), /^reviewer takes a Paseo provider\/model/)
})
