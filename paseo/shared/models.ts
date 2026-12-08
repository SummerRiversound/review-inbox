// The models an agent can be started on, as the daemon's providers offer them now. Read the way Paseo's other plugins read them:
// the providers' snapshot for which are on and ready, each one's model list for its models and thinking levels.

export type ProviderEntry = { provider: string; label?: string; enabled?: boolean; status: string; modes?: readonly { id: string }[] }
export type ProviderModel = {
  id: string
  label: string
  isSelectable?: boolean
  isDefault?: boolean
  thinkingOptions?: { id: string; label: string }[]
  defaultThinkingOptionId?: string
}
// One model as a setting stores it, `provider/model`, with what a menu shows of it.
export type ModelChoice = {
  value: string
  provider: string
  label: string
  isDefault: boolean
  thinking: { id: string; label: string }[]
  defaultThinking?: string
  // Whether auto review can run on it: a provider whose reviewer can be held to reading.
  autoReview: boolean
}

// Auto review runs with nobody to answer, so its reviewer runs only where it can be held to reading before a tool runs:
// Claude, held to the run folder's files, and Codex, held to a read-only sandbox with no network.
export const isClaude = (provider: string) => provider === 'claude' || provider.startsWith('claude/')
const CODEX_MODE_IDS = ['auto', 'auto-review', 'full-access']
// Codex, or a provider that extends it, which lists Codex's exact modes.
export const isCodexFamily = (provider: string, modes: readonly { id: string }[] | undefined) =>
  provider === 'codex' || (modes?.length === CODEX_MODE_IDS.length && CODEX_MODE_IDS.every(id => modes.some(m => m.id === id)))
export const canAutoReview = (provider: string, modes: readonly { id: string }[] | undefined) => isClaude(provider) || isCodexFamily(provider, modes)

// Every selectable model of every provider that is on and ready, the provider's default model first.
export function modelChoices(entries: readonly ProviderEntry[], models: Readonly<Record<string, readonly ProviderModel[]>>): ModelChoice[] {
  return entries
    .filter(e => e.enabled !== false && e.status === 'ready')
    .flatMap(e =>
      (models[e.provider] ?? [])
        .filter(model => model.isSelectable !== false)
        .map(model => ({
          value: `${e.provider}/${model.id}`,
          provider: e.provider,
          label: `${e.label ?? e.provider} · ${model.label}`,
          isDefault: model.isDefault === true,
          thinking: model.thinkingOptions ?? [],
          autoReview: canAutoReview(e.provider, e.modes),
          ...(model.defaultThinkingOptionId ? { defaultThinking: model.defaultThinkingOptionId } : {}),
        }))
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
    )
}

// A stored thinking level the model still offers; empty keeps the model's own default.
export const resolveThinking = (saved: string, choice: ModelChoice | undefined) => (choice?.thinking.some(t => t.id === saved) ? saved : '')

// An agent as the daemon lists it: enough of it to start another the same way.
export type AgentModel = { provider: string; model: string | null; thinkingOptionId?: string | null; currentModeId?: string | null }
export type AgentLaunch = { provider: string; thinkingOptionId?: string; modeId?: string }

// What a new agent for a request starts on: the model the settings name, else my latest agent's model, thinking and mode,
// else the reviewer's model when I have no agent yet or the latest one names no model (Paseo starts an agent only on a provider/model).
export function launchFor(set: { model: string; thinking: string }, latest: AgentModel | undefined, reviewer: string): AgentLaunch {
  if (set.model) return { provider: set.model, ...(set.thinking ? { thinkingOptionId: set.thinking } : {}) }
  if (!latest?.model) return { provider: reviewer }
  return {
    provider: `${latest.provider}/${latest.model}`,
    ...(latest.thinkingOptionId ? { thinkingOptionId: latest.thinkingOptionId } : {}),
    ...(latest.currentModeId ? { modeId: latest.currentModeId } : {}),
  }
}
