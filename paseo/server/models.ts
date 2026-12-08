import type { PluginHandlerContext } from '@getpaseo/plugin/server'
import { isClaude, modelChoices, type ProviderModel, resolvePick, type Usage } from '../shared/models'

type PaseoApi = PluginHandlerContext['paseo']

export const notOffered = (provider: string) => `${provider} is not among the models the daemon offers now; pick another reviewer in the auto review settings`
export const notUnattended = (provider: string) => `${provider} may review only when you start the review from its card; a review that starts by itself runs on Claude, so pick a Claude reviewer in the auto review settings`
export const noModel = 'no model the reviewer can run on is offered now: sign in to Claude in Paseo, or pick a reviewer in the auto review settings'

// The reviewer's provider/model as it stands when a review starts. A review that starts by itself runs on Claude, the one provider
// held to the run folder; one a person started from the card for its head may run on any provider that can be held to reading.
// `auto` takes the default model of a provider with usage left, Claude first.
export const modelResolver =
  (paseo: () => PaseoApi | undefined) =>
  async (wanted: string, approved: boolean): Promise<string> => {
    const api = paseo()
    if (api === undefined) throw new Error('Paseo is not connected yet')
    const { entries } = await api.providers.snapshot()
    const ready = entries.filter(e => e.enabled !== false && e.status === 'ready')
    const lists = await Promise.all(ready.map(e => api.providers.listModels(e.provider).then(r => [e.provider, (r.models ?? []) as ProviderModel[]] as const, () => [e.provider, []] as const)))
    // Usage is a hint: a daemon that cannot report it leaves every provider in.
    const usage: Usage = await api.providers.listUsage().then(
      r => Object.fromEntries(r.providers.map(p => [p.providerId, p.windows])),
      () => ({}),
    )
    const choices = modelChoices(ready, Object.fromEntries(lists))
    const { choice, auto } = resolvePick(wanted, choices, usage, c => (approved ? c.lockable : isClaude(c.provider)), ['claude'])
    if (choice === undefined) throw new Error(auto ? noModel : choices.some(c => c.value === wanted) ? notUnattended(wanted) : notOffered(wanted))
    return choice.value
  }
