import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import * as locales from '../client/locales'
import { LANGUAGES } from '../shared/i18n'

type Tree = { [key: string]: string | Tree }
const leaves = (tree: Tree, at = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [[`${at}${key}`, value] as [string, string]] : leaves(value, `${at}${key}.`)))
const holes = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]).sort()

const { en, ...others } = locales as unknown as Record<string, Tree>
const tables = Object.entries(others)

test("the plugin's own words come in every language the mod speaks", () => {
  assert.equal(tables.length + 1, LANGUAGES.length)
})

test('every language has each English entry, filled, with the same placeholders', () => {
  const english = new Map(leaves(en!))
  for (const [name, table] of tables) {
    const mine = new Map(leaves(table))
    assert.deepEqual([...mine.keys()].sort(), [...english.keys()].sort(), name)
    for (const [key, text] of mine) {
      assert.ok(text.trim() !== '', `${name} ${key} is empty`)
      assert.deepEqual(holes(text), holes(english.get(key)!), `${name} ${key}`)
    }
  }
})

test('Simplified Chinese keeps one word for review and for pull request, and full-width punctuation, on screen and on the listing', () => {
  const root = join(import.meta.dirname, '..')
  const manifest = JSON.parse(readFileSync(join(root, 'paseo-plugin.json'), 'utf8')) as { translations: Record<string, { description: string }> }
  const texts: [string, string][] = [
    ...leaves((locales as unknown as Record<string, Tree>).zhCN!).map(([key, text]) => [`client ${key}`, text] as [string, string]),
    ['listing description', manifest.translations['zh-CN']!.description],
    ['OVERVIEW.zh-CN.md', readFileSync(join(root, 'OVERVIEW.zh-CN.md'), 'utf8')],
    ['shared/locales/zh-CN.ts', readFileSync(join(root, 'shared', 'locales', 'zh-CN.ts'), 'utf8')],
  ]
  for (const [where, text] of texts) {
    assert.doesNotMatch(text, /评审|拉取请求/, where)
    // Half-width ? : , ; ! right after a Chinese character; the shared table's English instructions to the reviewer are left alone.
    if (!where.startsWith('shared')) assert.doesNotMatch(text, /[\u4e00-\u9fff][?:,;!]/, where)
  }
})
