import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRepoPaths, setRepoPath } from '../shared/sessions'
import { skillNames } from '../shared/settings'
import { folderKind, ghLogins, joinSeverityNames, linesAsRules, rulesAsLines, skillGroups, splitSeverityNames } from '../shared/pickers'

test('the skills setting reads as names: trimmed, a leading slash dropped, each once', () => {
  assert.deepEqual(skillNames(' /review-playbook, harness-skills:design-check,,review-playbook '), ['review-playbook', 'harness-skills:design-check'])
  assert.deepEqual(skillNames(''), [])
})

test("a repository's folder picked in the settings replaces its own entry and keeps the owner's wildcard", () => {
  const text = 'my-org/*=~/code/*, My-Org/API=~/old/api'
  const next = setRepoPath(text, 'my-org/api', '~/code/api-main')
  assert.deepEqual(parseRepoPaths(next), { 'my-org/*': '~/code/*', 'my-org/api': '~/code/api-main' })
})

test("Auto drops a repository's own entry, leaving the rest as written", () => {
  assert.equal(setRepoPath('my-org/*=~/code/*, my-org/api=~/old/api', 'my-org/api', undefined), 'my-org/*=~/code/*')
  assert.equal(setRepoPath('', 'my-org/api', '~/code/api'), 'my-org/api=~/code/api')
})

test('skills are grouped by where they come from: my own first, then each plugin by name, a picked one no longer installed apart', () => {
  const installed = [{ name: 'zeta:a', description: '' }, { name: 'mine', description: '' }, { name: 'alpha:b', description: '' }, { name: 'alpha:c', description: '' }]
  assert.deepEqual(
    skillGroups(installed, ['alpha:c', 'gone']).map(g => [g.source, g.skills.map(s => s.name), g.picked]),
    [['missing', ['gone'], 1], ['', ['mine'], 0], ['alpha', ['alpha:b', 'alpha:c'], 1], ['zeta', ['zeta:a'], 0]],
  )
})

test("a repository's folder reads as picked, gone, found by Auto, still being read, or not found", () => {
  assert.equal(folderKind('~/code/api', undefined, false), 'picked')
  assert.equal(folderKind(null, '/home/me/api', false), 'gone')
  assert.equal(folderKind(undefined, '/home/me/api', true), 'auto')
  assert.equal(folderKind(undefined, undefined, true), 'reading')
  assert.equal(folderKind(undefined, undefined, false), 'missing')
})

test("the accounts gh is signed in to on github.com are listed with the active one marked; another host's are left out", () => {
  const json = JSON.stringify({ hosts: {
    'github.com': [{ login: 'work', active: true, state: 'success' }, { login: 'me', active: false, state: 'success' }, { login: 'old', active: false, state: 'error' }],
    'ghe.example.com': [{ login: 'corp', active: true, state: 'success' }],
  } })
  assert.deepEqual(ghLogins(json), [{ login: 'work', active: true }, { login: 'me', active: false }])
  assert.deepEqual(ghLogins('not json'), [])
})

test('severity names split into four fields, and an empty field takes its default when another is filled', () => {
  const fallback = ['blocker', 'major', 'minor', 'nit']
  assert.deepEqual(splitSeverityNames('Must fix, Should fix, Could fix, nit'), ['Must fix', 'Should fix', 'Could fix', 'nit'])
  assert.deepEqual(splitSeverityNames(''), ['', '', '', ''])
  assert.equal(joinSeverityNames(['Must fix', '', ' Could, fix ', ''], fallback), 'Must fix, major, Could fix, nit')
  assert.equal(joinSeverityNames(['', ' ', '', ''], fallback), '')
})

test('repository folder rules show one a line and save comma-separated, blank lines dropped', () => {
  assert.equal(rulesAsLines('my-org/*=~/code/*, acme/api=~/work/api'), 'my-org/*=~/code/*\nacme/api=~/work/api')
  assert.equal(linesAsRules('my-org/*=~/code/*\n\n acme/api=~/work/api \n'), 'my-org/*=~/code/*, acme/api=~/work/api')
})
