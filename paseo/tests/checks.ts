import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setupChecks } from '../shared/checks'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'
import type { AutoState } from '../shared/types'

const config = (over: Partial<InboxConfig> = {}): InboxConfig => ({ ...DEFAULT_CONFIG, ...over })
const turnFailed: AutoState = { kind: 'failed', error: 'turns', outOfTurns: true }
const kinds = (checks: ReturnType<typeof setupChecks>) => checks.map(c => c.kind)

test('nothing to suggest when no review ran out of turns, none waits on the daily limit and every folder is found', () => {
  const auto: Record<string, AutoState> = { a: { kind: 'failed', error: 'gh down' }, b: { kind: 'queued', ahead: 0 } }
  assert.deepEqual(setupChecks(config(), auto, []), [])
})

test('reviews the turn limit stopped suggest the next turns choice, counting them', () => {
  const checks = setupChecks(config({ maxTurns: 40 }), { a: turnFailed, b: turnFailed, c: { kind: 'failed', error: 'other' } }, [])
  assert.deepEqual(checks, [{ id: 'turns:40', kind: 'turns', failed: 2, next: 60 }])
  assert.deepEqual(setupChecks(config({ maxTurns: 80 }), { a: turnFailed }, []), [{ id: 'turns:80', kind: 'turns', failed: 1, next: 120 }])
})

test('at 120 turns there is no higher choice, so the turn limit suggests nothing', () => {
  assert.deepEqual(setupChecks(config({ maxTurns: 120 }), { a: turnFailed }, []), [])
})

test('requests waiting only on the daily limit suggest the next daily choice, up to unlimited', () => {
  const capped: Record<string, AutoState> = { a: { kind: 'capped' }, b: { kind: 'capped' }, c: { kind: 'queued', ahead: 0 } }
  assert.deepEqual(setupChecks(config({ daily: 5 }), capped, []), [{ id: 'daily:5', kind: 'daily', waiting: 2, next: 10 }])
  assert.deepEqual(setupChecks(config({ daily: 20 }), capped, []), [{ id: 'daily:20', kind: 'daily', waiting: 2, next: null }])
  assert.deepEqual(setupChecks(config({ daily: null }), capped, []), [])
})

test('repositories whose folder is not found suggest connecting folders, named in a stable order', () => {
  assert.deepEqual(setupChecks(config(), {}, ['o/b', 'o/a']), [{ id: 'folders:o/a,o/b', kind: 'folders', repos: ['o/a', 'o/b'] }])
})

test('every kind at once comes in the order turns, daily, folders', () => {
  assert.deepEqual(kinds(setupChecks(config(), { a: turnFailed, b: { kind: 'capped' } }, ['o/a'])), ['turns', 'daily', 'folders'])
})

test('a dismissed suggestion stays away until its situation changes', () => {
  const auto = { a: turnFailed, b: { kind: 'capped' } as AutoState }
  const dismissed = config({ dismissedChecks: ['turns:40', 'daily:5', 'folders:o/a'] })
  assert.deepEqual(setupChecks(dismissed, auto, ['o/a']), [])
  // Another turns or daily value, or another set of missing folders, is a new situation.
  assert.deepEqual(kinds(setupChecks({ ...dismissed, maxTurns: 60 }, auto, ['o/a'])), ['turns'])
  assert.deepEqual(kinds(setupChecks({ ...dismissed, daily: 10 }, auto, ['o/a'])), ['daily'])
  assert.deepEqual(kinds(setupChecks(dismissed, auto, ['o/a', 'o/b'])), ['folders'])
})


test('a repository folder too stale to lend a review its packages suggests the command to run there, and a dismissed one comes back when the reason changes', () => {
  const stale = { 'o/web': { reason: 'behind' as const, ecosystem: 'npm' as const, at: 1 }, 'o/api': { reason: 'cache' as const, ecosystem: 'uv' as const, at: 1 } }
  assert.deepEqual(setupChecks(config(), {}, [], stale), [
    { id: 'env:o/api:uv:cache', kind: 'env', repo: 'o/api', reason: 'cache', command: 'uv sync' },
    { id: 'env:o/web:npm:behind', kind: 'env', repo: 'o/web', reason: 'behind', command: 'git pull && npm ci' },
  ])
  const dismissed = config({ dismissedChecks: ['env:o/web:npm:behind'] })
  assert.deepEqual(kinds(setupChecks(dismissed, {}, [], { 'o/web': stale['o/web'] })), [])
  assert.deepEqual(setupChecks(dismissed, {}, [], { 'o/web': { reason: 'unsynced', ecosystem: 'npm', at: 2 } }), [{ id: 'env:o/web:npm:unsynced', kind: 'env', repo: 'o/web', reason: 'unsynced', command: 'npm ci' }])
})
