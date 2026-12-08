import { usePaseo } from '@getpaseo/plugin/client'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { type ModelChoice, modelChoices, type ProviderModel, type ProviderNote, providerNotes, type Usage } from '../shared/models'

const KEY = ['review-inbox', 'models'] as const
export type Models = { choices: ModelChoice[]; notes: ProviderNote[]; usage: Usage }

// The models the daemon offers now, the providers it cannot use yet with why, and how much usage each has left, read again when
// its providers change (one signs in, one finishes loading), as Paseo's other plugins keep their model menus current.
export function useModelChoices() {
  const paseo = usePaseo()
  const client = useQueryClient()
  useEffect(() => paseo.providers.subscribe(() => void client.invalidateQueries({ queryKey: KEY })), [paseo, client])
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<Models> => {
      const { entries } = await paseo.providers.snapshot()
      const ready = entries.filter(e => e.enabled !== false && e.status === 'ready')
      // One provider's list failing leaves its models out rather than the whole menu; usage is a hint a daemon may not give.
      const [lists, usage] = await Promise.all([
        Promise.all(ready.map(e => paseo.providers.listModels(e.provider).then(r => [e.provider, (r.models ?? []) as ProviderModel[]] as const, () => [e.provider, []] as const))),
        paseo.providers.listUsage().then(r => Object.fromEntries(r.providers.map(p => [p.providerId, p.windows])) as Usage, () => ({}) as Usage),
      ])
      return { choices: modelChoices(ready, Object.fromEntries(lists)), notes: providerNotes(entries), usage }
    },
    staleTime: 60_000,
  })
}
