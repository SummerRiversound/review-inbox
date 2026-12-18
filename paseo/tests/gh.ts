import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GH_MISSING, isSignedOut } from '../shared/fetch'
import { spawnFailure } from '../server/gh'

test('a machine without gh gets setup help, and any other start failure keeps its message', () => {
  assert.equal(spawnFailure(Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' })), GH_MISSING)
  assert.equal(spawnFailure(Object.assign(new Error('spawn gh EACCES'), { code: 'EACCES' })), 'spawn gh EACCES')
})

test('gh signed out or refused its token is told apart from a failure that the next fetch may clear', () => {
  for (const error of ['To get started with GitHub CLI, please run:  gh auth login', 'HTTP 401: Bad credentials (https://api.github.com/graphql)', 'no oauth token found for github.com account octo'])
    assert.ok(isSignedOut(error), error)
  for (const error of ['HTTP 502: Bad Gateway', 'gh api timed out', GH_MISSING, 'error connecting to api.github.com']) assert.ok(!isSignedOut(error), error)
})
