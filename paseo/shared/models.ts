// The models an agent can be started on, as the daemon's providers offer them now. Read the way Paseo's other plugins read them:
// the providers' snapshot for which are on and ready, each one's model list for its models and thinking levels.

export type ProviderEntry = { provider: string; label?: string; enabled?: boolean; status: string; modes?: readonly { id: string }[] }
export type ProviderModel = {
  id: string
  label: string
  description?: string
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
  // The model's own name and its provider's, and the provider's one line on it, for the model picker.
  model: string
  providerLabel: string
  description?: string
  isDefault: boolean
  thinking: { id: string; label: string }[]
  defaultThinking?: string
  // Whether a reviewer on it can be held to reading: Claude to the run folder, Codex to a read-only sandbox.
  lockable: boolean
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
          model: model.label,
          providerLabel: e.label ?? e.provider,
          ...(model.description ? { description: model.description } : {}),
          isDefault: model.isDefault === true,
          thinking: model.thinkingOptions ?? [],
          lockable: canAutoReview(e.provider, e.modes),
          ...(model.defaultThinkingOptionId ? { defaultThinking: model.defaultThinkingOptionId } : {}),
        }))
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
    )
}

// A stored thinking level the model still offers; empty keeps the model's own default.
export const resolveThinking = (saved: string, choice: ModelChoice | undefined) => (choice?.thinking.some(t => t.id === saved) ? saved : '')

// An agent as the daemon lists it: enough of it to tell when I last wrote to it and to start another on its model.
export type ListedAgent = { provider: string; model: string | null; thinkingOptionId?: string | null; lastUserMessageAt: string | null; labels: Readonly<Record<string, string>> }
export type AgentLaunch = { provider: string; thinkingOptionId?: string }

// Paseo's label on an agent another agent started: its messages are that agent's, not mine.
const PARENT_LABEL = 'paseo.parent-agent-id'
const lastWrittenTo = (agents: readonly ListedAgent[]) =>
  agents.reduce<ListedAgent | undefined>((last, a) => (a.lastUserMessageAt && !a.labels[PARENT_LABEL] && a.lastUserMessageAt > (last?.lastUserMessageAt ?? '') ? a : last), undefined)

// What a new agent for a request starts on: the model the settings name, else (auto) the model and thinking of the agent I last wrote to,
// else `fallback`, auto's pick, when I have none yet or it names no model (Paseo starts an agent only on a provider/model). Its permission
// mode is not followed: agents started at once would all run without asking when that one does.
export async function launchFor(set: { model: string; thinking: string }, listAgents: () => Promise<readonly ListedAgent[]>, fallback: string): Promise<AgentLaunch> {
  if (!isAuto(set.model)) return { provider: set.model, ...(set.thinking ? { thinkingOptionId: set.thinking } : {}) }
  const latest = lastWrittenTo(await listAgents())
  if (!latest?.model) return { provider: fallback }
  return { provider: `${latest.provider}/${latest.model}`, ...(latest.thinkingOptionId ? { thinkingOptionId: latest.thinkingOptionId } : {}) }
}

// A setting's value that leaves the choice to the inbox; an empty one, as older settings stored it, means the same.
export const AUTO = 'auto'
export const isAuto = (value: string) => value === AUTO || value === ''

// A provider's usage windows as Paseo reports them; one at 5% or less left, or marked danger, is out for now.
export type UsageWindow = { remainingPct?: number | null; tone?: string }
export type Usage = Readonly<Record<string, readonly UsageWindow[]>>
const LOW_PCT = 5
export const isExhausted = (windows: readonly UsageWindow[] | undefined) =>
  (windows ?? []).some(w => w.tone === 'danger' || (typeof w.remainingPct === 'number' && w.remainingPct <= LOW_PCT))

// What `auto` stands for: the default model of the first provider in `prefer`, then of any other, among the models `allowed` takes,
// passing over a provider whose usage ran out while another has some left. `skipped` names the providers passed over for usage.
export function pickAuto(choices: readonly ModelChoice[], usage: Usage, allowed: (choice: ModelChoice) => boolean, prefer: readonly string[] = []) {
  const ok = choices.filter(allowed)
  const fresh = ok.filter(c => !isExhausted(usage[c.provider]))
  const pool = fresh.length > 0 ? fresh : ok
  const skipped = [...new Set(ok.filter(c => !pool.includes(c)).map(c => c.provider))]
  for (const provider of [...prefer, ...new Set(pool.map(c => c.provider))]) {
    const choice = pool.find(c => c.provider === provider && c.isDefault) ?? pool.find(c => c.provider === provider)
    if (choice) return { choice, skipped }
  }
  return { choice: undefined, skipped }
}

// A model setting as it stands now: `auto` picked afresh; a model set by name only while it is offered and allowed, else nothing,
// so the caller says it cannot start rather than starting on a model nobody chose.
export function resolvePick(saved: string, choices: readonly ModelChoice[], usage: Usage, allowed: (choice: ModelChoice) => boolean, prefer: readonly string[] = []) {
  if (isAuto(saved)) return { ...pickAuto(choices, usage, allowed, prefer), auto: true }
  const choice = choices.find(c => c.value === saved && allowed(c))
  return { choice, skipped: [] as string[], auto: false }
}

// Providers the picker shows greyed, with why: turned off, or not ready (not installed, signed out, failing).
export type ProviderNote = { provider: string; label: string; why: 'off' | 'not-ready'; error?: string }
export const providerNotes = (entries: readonly (ProviderEntry & { error?: string })[]): ProviderNote[] =>
  entries
    .filter(e => e.enabled === false || e.status !== 'ready')
    .map(e => ({ provider: e.provider, label: e.label ?? e.provider, why: e.enabled === false ? 'off' : 'not-ready', ...(e.error ? { error: e.error } : {}) }))
