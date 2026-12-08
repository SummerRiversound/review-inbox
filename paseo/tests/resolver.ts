import assert from 'node:assert/strict'
import { test } from 'node:test'
import { modelResolver, noModel, notOffered, notUnattended } from '../server/models'

// The daemon's providers as Paseo reports them: Claude and Codex ready, with each one's usage windows.
function daemon(usage: Record<string, { remainingPct: number }[]> = {}, claudeReady = true) {
  const api = {
    providers: {
      snapshot: async () => ({
        entries: [
          { provider: 'claude', label: 'Claude', status: claudeReady ? 'ready' : 'unavailable' },
          { provider: 'codex', label: 'Codex', status: 'ready', modes: [{ id: 'auto' }, { id: 'auto-review' }, { id: 'full-access' }] },
        ],
      }),
      listModels: async (provider: string) => ({
        models: provider === 'claude' ? [{ id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', isDefault: true }, { id: 'claude-opus-5-5', label: 'Opus 5.5' }] : [{ id: 'gpt-6-sol', label: 'GPT-6-Sol', isDefault: true }],
      }),
      listUsage: async () => ({ providers: Object.entries(usage).map(([providerId, windows]) => ({ providerId, windows })) }),
    },
  }
  return modelResolver(() => api as never)
}

test('a review that starts by itself runs on Claude: auto takes its default, and Codex set by name is refused', async () => {
  const pick = daemon()
  assert.equal(await pick('auto', false), 'claude/claude-sonnet-5-5')
  assert.equal(await pick('claude/claude-opus-5-5', false), 'claude/claude-opus-5-5')
  await assert.rejects(pick('codex/gpt-6-sol', false), { message: notUnattended('codex/gpt-6-sol') })
  await assert.rejects(pick('claude/gone', false), { message: notOffered('claude/gone') })
})

test('a review I started may run on Codex, and auto passes over Claude when its usage ran out', async () => {
  assert.equal(await daemon()('codex/gpt-6-sol', true), 'codex/gpt-6-sol')
  assert.equal(await daemon({ claude: [{ remainingPct: 2 }] })('auto', true), 'codex/gpt-6-sol')
  // Nothing but Claude may run unattended, so a review that starts by itself stays on Claude even with little usage left.
  assert.equal(await daemon({ claude: [{ remainingPct: 2 }] })('auto', false), 'claude/claude-sonnet-5-5')
})

test('with no model to run on, auto says so and a model set by name is named', async () => {
  const pick = daemon({}, false)
  await assert.rejects(pick('auto', false), { message: noModel })
  await assert.rejects(pick('claude/claude-opus-5-5', false), { message: notOffered('claude/claude-opus-5-5') })
})
