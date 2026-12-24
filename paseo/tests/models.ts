import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canAutoReview, isClaude, isExhausted, launchFor, modelChoices, pickAuto, providerNotes, resolvePick, resolveThinking } from '../shared/models'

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

test('auto review runs on Claude and on Codex or a provider that extends it, and on nothing it cannot hold to reading', () => {
  assert.deepEqual(['claude', 'claude/claude-opus-5-5', 'codex', 'claudette'].map(isClaude), [true, true, false, false])
  const codexModes = [{ id: 'auto' }, { id: 'auto-review' }, { id: 'full-access' }]
  assert.equal(canAutoReview('claude', undefined), true)
  assert.equal(canAutoReview('codex', undefined), true)
  assert.equal(canAutoReview('my-codex', codexModes), true)
  assert.equal(canAutoReview('opencode', [{ id: 'build' }, { id: 'plan' }]), false)
  assert.equal(canAutoReview('pi', undefined), false)
  assert.deepEqual(modelChoices(entries, models).map(c => [c.value, c.lockable]), [['claude/claude-opus-5-5', true], ['claude/claude-sonnet-5-5', true], ['codex/gpt-5.5', true]])
})

const sonnet = 'claude/claude-sonnet-5-5'
const agent = (model: string | null, lastUserMessageAt: string | null, more = {}) => ({ provider: 'codex', model, thinkingOptionId: 'high', currentModeId: 'full-access', lastUserMessageAt, labels: {}, ...more })

test('a new agent starts on the model set, without reading my agents', async () => {
  const unread = () => Promise.reject(new Error('read'))
  assert.deepEqual(await launchFor({ model: 'claude/claude-opus-5-5', thinking: 'low' }, unread, sonnet), { provider: 'claude/claude-opus-5-5', thinkingOptionId: 'low' })
})

test('on auto, a new agent takes the model and thinking of the agent I last wrote to, and never its permission mode', async () => {
  // As the daemon lists them, the last updated first: one still working on an old request comes before the one I just wrote to.
  const mine = async () => [agent('old', '2026-12-22T08:15:22.010Z'), agent('gpt-5.5', '2026-12-24T04:45:54.925Z'), agent('unwritten', null)]
  for (const model of ['auto', '']) assert.deepEqual(await launchFor({ model, thinking: 'low' }, mine, sonnet), { provider: 'codex/gpt-5.5', thinkingOptionId: 'high' })
})

test('on auto, an agent another agent started is not one I wrote to', async () => {
  const worker = agent('worker', '2026-12-24T05:00:00.000Z', { labels: { 'paseo.parent-agent-id': 'a1' } })
  assert.deepEqual(await launchFor({ model: 'auto', thinking: '' }, async () => [worker, agent('gpt-5.5', '2026-12-24T04:00:00.000Z')], sonnet), { provider: 'codex/gpt-5.5', thinkingOptionId: 'high' })
})

test('on auto, with no agent of mine or one that names no model, a new agent starts on the fallback', async () => {
  // Paseo refuses a provider with no model.
  for (const agents of [[], [agent(null, '2026-12-24T04:00:00.000Z')]]) assert.deepEqual(await launchFor({ model: 'auto', thinking: '' }, async () => agents, sonnet), { provider: sonnet })
})

const claudeOnly = (c: { provider: string }) => isClaude(c.provider)
const any = () => true

test('auto picks the first preferred provider default it allows, passing over one whose usage ran out while another has some', () => {
  const choices = modelChoices(entries, models)
  assert.equal(pickAuto(choices, {}, any, ['claude']).choice?.value, 'claude/claude-opus-5-5')
  assert.equal(pickAuto(choices, {}, any, ['codex']).choice?.value, 'codex/gpt-5.5')
  const claudeOut = { claude: [{ remainingPct: 3 }] }
  assert.deepEqual(pickAuto(choices, claudeOut, any, ['claude']), { choice: choices.find(c => c.value === 'codex/gpt-5.5'), skipped: ['claude'] })
  // With nothing else allowed, a provider low on usage is still picked rather than none.
  assert.equal(pickAuto(choices, claudeOut, claudeOnly, ['claude']).choice?.value, 'claude/claude-opus-5-5')
  assert.equal(pickAuto([], {}, any).choice, undefined)
})

test('usage runs out at 5% left or a danger mark, and a provider with no usage report is not out', () => {
  assert.deepEqual([isExhausted([{ remainingPct: 5 }]), isExhausted([{ remainingPct: 6 }]), isExhausted([{ tone: 'danger' }]), isExhausted(undefined), isExhausted([{ remainingPct: null }])], [true, false, true, false, false])
})

test('a model set by name stands only while it is offered and allowed; auto and an empty setting pick afresh', () => {
  const choices = modelChoices(entries, models)
  assert.equal(resolvePick('claude/claude-sonnet-5-5', choices, {}, claudeOnly).choice?.value, 'claude/claude-sonnet-5-5')
  assert.equal(resolvePick('codex/gpt-5.5', choices, {}, claudeOnly).choice, undefined)
  assert.equal(resolvePick('claude/gone', choices, {}, claudeOnly).choice, undefined)
  for (const saved of ['auto', '']) assert.deepEqual([resolvePick(saved, choices, {}, claudeOnly, ['claude']).choice?.value, resolvePick(saved, choices, {}, claudeOnly).auto], ['claude/claude-opus-5-5', true])
})

test('providers turned off or not ready are listed with why, for the picker to grey', () => {
  assert.deepEqual(providerNotes([...entries, { provider: 'muse', status: 'error', error: 'not signed in' }]), [
    { provider: 'opencode', label: 'opencode', why: 'off' },
    { provider: 'pi', label: 'pi', why: 'not-ready' },
    { provider: 'muse', label: 'muse', why: 'not-ready', error: 'not signed in' },
  ])
})
