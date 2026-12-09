import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRepoPaths, setRepoPath } from '../shared/sessions'
import { skillNames } from '../shared/settings'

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
