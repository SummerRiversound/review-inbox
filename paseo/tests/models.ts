import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isClaude, launchFor, modelChoices, resolveThinking } from '../shared/models'

const entries = [
  { provider: 'claude', label: 'Claude', status: 'ready' },
  { provider: 'codex', label: 'Codex', status: 'ready' },
  { provider: 'opencode', status: 'ready', enabled: false },
  { provider: 'pi', status: 'error' },
]
const models = {
  claude: [
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', thinkingOptions: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }], defaultThinkingOptionId: 'low' },
    { id: 'claude-opus-5-5', label: 'Opus 5.5', isDefault: true },
    { id: 'claude-legacy', label: 'Legacy', isSelectable: false },
  ],
  codex: [{ id: 'gpt-5.5', label: 'GPT-5.5', isDefault: true }],
  opencode: [{ id: 'x', label: 'X' }],
  pi: [{ id: 'y', label: 'Y' }],
}

test('the models offered are the selectable ones of providers that are on and ready, each default first', () => {
  const choices = modelChoices(entries, models)
  assert.deepEqual(choices.map(c => c.value), ['claude/claude-opus-5-5', 'claude/claude-sonnet-5-5', 'codex/gpt-5.5'])
  assert.equal(choices[1]!.label, 'Claude · Sonnet 5.5')
  assert.deepEqual(choices[1]!.thinking.map(t => t.id), ['low', 'high'])
  assert.equal(choices[1]!.defaultThinking, 'low')
})

test('a stored thinking level holds only while the model offers it', () => {
  const sonnet = modelChoices(entries, models).find(c => c.value === 'claude/claude-sonnet-5-5')
  assert.equal(resolveThinking('high', sonnet), 'high')
  assert.equal(resolveThinking('max', sonnet), '')
})

test('only Claude may run an auto review', () => {
  assert.deepEqual(['claude', 'claude/claude-opus-5-5', 'codex', 'claudette'].map(isClaude), [true, true, false, false])
})

test('a new agent for a request starts on the model set, else as my latest agent runs, else on the reviewer model', () => {
  const latest = { provider: 'codex', model: 'gpt-5.5', thinkingOptionId: 'high', currentModeId: 'auto' }
  assert.deepEqual(launchFor({ model: 'claude/claude-opus-5-5', thinking: 'low' }, latest, 'claude/claude-sonnet-5-5'), { provider: 'claude/claude-opus-5-5', thinkingOptionId: 'low' })
  assert.deepEqual(launchFor({ model: '', thinking: '' }, latest, 'claude/claude-sonnet-5-5'), { provider: 'codex/gpt-5.5', thinkingOptionId: 'high', modeId: 'auto' })
  // Paseo refuses a provider with no model, so a latest agent that names none falls back to the reviewer's.
  assert.deepEqual(launchFor({ model: '', thinking: '' }, { provider: 'claude', model: null }, 'claude/claude-sonnet-5-5'), { provider: 'claude/claude-sonnet-5-5' })
  assert.deepEqual(launchFor({ model: '', thinking: '' }, undefined, 'claude/claude-sonnet-5-5'), { provider: 'claude/claude-sonnet-5-5' })
})
