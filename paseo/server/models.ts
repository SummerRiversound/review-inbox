import type { PluginHandlerContext } from '@getpaseo/plugin/server'
import { type ModelChoice, modelChoices, type ProviderModel, resolvePick, type Usage } from '../shared/models'

type PaseoApi = PluginHandlerContext['paseo']

export const notOffered = (provider: string) => `${provider} is not among the models the daemon offers now; pick another reviewer in the auto review settings`
export const noModel = 'no model the reviewer can run on is offered now: sign in to Claude or Codex in Paseo, or pick a reviewer in the auto review settings'

// The models the daemon offers now on its ready providers, as the settings screen lists them.
export async function offeredModels(api: PaseoApi): Promise<ModelChoice[]> {
  const { entries } = await api.providers.snapshot()
  const ready = entries.filter(e => e.enabled !== false && e.status === 'ready')
  const lists = await Promise.all(ready.map(e => api.providers.listModels(e.provider).then(r => [e.provider, (r.models ?? []) as ProviderModel[]] as const, () => [e.provider, []] as const)))
  return modelChoices(ready, Object.fromEntries(lists))
}

// The reviewer's provider/model as it stands when a review starts, on a provider that can be held to reading: Claude or Codex.
// `auto` takes the default model of a provider with usage left, Claude first.
export const modelResolver =
  (paseo: () => PaseoApi | undefined) =>
  async (wanted: string): Promise<string> => {
    const api = paseo()
    if (api === undefined) throw new Error('Paseo is not connected yet')
    // Usage is a hint: a daemon that cannot report it leaves every provider in.
    const [choices, usage] = await Promise.all([
      offeredModels(api),
      api.providers.listUsage().then(
        r => Object.fromEntries(r.providers.map(p => [p.providerId, p.windows])) as Usage,
        () => ({}) as Usage,
      ),
    ])
    const { choice, auto } = resolvePick(wanted, choices, usage, c => c.lockable, ['claude'])
    if (choice === undefined) throw new Error(auto ? noModel : notOffered(wanted))
    return choice.value
  }
