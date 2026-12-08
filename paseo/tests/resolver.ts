import assert from 'node:assert/strict'
import { test } from 'node:test'
import { modelResolver, noModel, notOffered } from '../server/models'

// The daemon's providers as Paseo reports them: Claude and Codex ready, with each one's usage windows.
function daemon(usage: Record<string, { remainingPct: number }[]> = {}, claudeReady = true, codexReady = true) {
  const api = {
    providers: {
      snapshot: async () => ({
        entries: [
          { provider: 'claude', label: 'Claude', status: claudeReady ? 'ready' : 'unavailable' },
          { provider: 'codex', label: 'Codex', status: codexReady ? 'ready' : 'unavailable', modes: [{ id: 'auto' }, { id: 'auto-review' }, { id: 'full-access' }] },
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

test('a reviewer runs on Claude or Codex, set by name or picked by auto, which passes over Claude when its usage ran out', async () => {
  const pick = daemon()
  assert.equal(await pick('auto'), 'claude/claude-sonnet-5-5')
  assert.equal(await pick('claude/claude-opus-5-5'), 'claude/claude-opus-5-5')
  assert.equal(await pick('codex/gpt-6-sol'), 'codex/gpt-6-sol')
  await assert.rejects(pick('claude/gone'), { message: notOffered('claude/gone') })
  assert.equal(await daemon({ claude: [{ remainingPct: 2 }] })('auto'), 'codex/gpt-6-sol')
})

test('with Claude not ready auto takes Codex, and with neither ready auto says so while a model set by name is named', async () => {
  assert.equal(await daemon({}, false)('auto'), 'codex/gpt-6-sol')
  const pick = daemon({}, false, false)
  await assert.rejects(pick('auto'), { message: noModel })
  await assert.rejects(pick('claude/claude-opus-5-5'), { message: notOffered('claude/claude-opus-5-5') })
})
