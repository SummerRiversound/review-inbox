import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatConditions, parseConditions, suggestions } from '../shared/conditions'

test('a scope reads as conditions: labels any of, excluded labels none of, organizations and repositories any of, the rest as typed', () => {
  assert.deepEqual(parseConditions('org:acme org:beta -label:wip -label:"on hold" label:bug,security draft:false is:public'), [
    { key: 'org', not: false, values: ['acme', 'beta'] },
    { key: 'label', not: true, values: ['wip', 'on hold'] },
    { key: 'label', not: false, values: ['bug', 'security'] },
    { key: 'draft', not: false, values: ['false'] },
    { key: 'other', not: false, values: ['is:public'] },
  ])
  assert.deepEqual(parseConditions('  '), [])
})

test('conditions write back as GitHub search qualifiers, quoting a value with a space or comma', () => {
  assert.equal(
    formatConditions([
      { key: 'org', not: false, values: ['acme', 'beta'] },
      { key: 'label', not: true, values: ['wip', 'on hold'] },
      { key: 'label', not: false, values: ['bug', 'security'] },
      { key: 'author', not: true, values: ['app/dependabot'] },
      { key: 'draft', not: false, values: ['false'] },
      { key: 'other', not: false, values: ['is:public'] },
    ]),
    'org:acme org:beta -label:wip -label:"on hold" label:bug,security -author:app/dependabot draft:false is:public',
  )
})

test('a condition with no values writes nothing, and a scope read and written back keeps its meaning', () => {
  assert.equal(formatConditions([{ key: 'label', not: false, values: [] }, { key: 'org', not: false, values: ['acme'] }]), 'org:acme')
  for (const text of ['org:acme -label:wip', 'label:"needs review",bug repo:acme/api', '-author:app/renovate -author:app/dependabot', 'archived:false sort:updated'])
    assert.equal(formatConditions(parseConditions(text)), text)
})

test('included authors stay one a condition, so the screen never offers them as any of', () => {
  assert.deepEqual(parseConditions('author:ana author:bo'), [
    { key: 'author', not: false, values: ['ana'] },
    { key: 'author', not: false, values: ['bo'] },
  ])
})

test('values are suggested from the cards on the lists, the most seen first, and organizations from my account too', () => {
  const cards = [
    { repo: 'acme/api', author: 'ana', labels: ['bug', 'wip'] },
    { repo: 'acme/web', author: 'bo', labels: ['bug'] },
    { repo: 'beta/cli', author: 'ana' },
  ]
  assert.deepEqual(suggestions('label', cards, []), ['bug', 'wip'])
  assert.deepEqual(suggestions('repo', cards, []), ['acme/api', 'acme/web', 'beta/cli'])
  assert.deepEqual(suggestions('author', cards, []), ['ana', 'bo'])
  assert.deepEqual(suggestions('org', cards, ['gamma', 'acme']), ['acme', 'beta', 'gamma'])
  assert.deepEqual(suggestions('draft', cards, []), [])
})
