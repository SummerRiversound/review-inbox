import { usePaseo } from '@getpaseo/plugin/client'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { type ModelChoice, modelChoices, type ProviderModel } from '../shared/models'

const KEY = ['review-inbox', 'models'] as const

// The models the daemon offers now, read again when its providers change (one signs in, one finishes loading), as Paseo's other
// plugins keep their model menus current.
export function useModelChoices() {
  const paseo = usePaseo()
  const client = useQueryClient()
  useEffect(() => paseo.providers.subscribe(() => void client.invalidateQueries({ queryKey: KEY })), [paseo, client])
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<ModelChoice[]> => {
      const { entries } = await paseo.providers.snapshot()
      const ready = entries.filter(e => e.enabled !== false && e.status === 'ready')
      // One provider's list failing leaves its models out rather than the whole menu.
      const lists = await Promise.all(ready.map(e => paseo.providers.listModels(e.provider).then(r => [e.provider, (r.models ?? []) as ProviderModel[]] as const, () => [e.provider, []] as const)))
      return modelChoices(ready, Object.fromEntries(lists))
    },
    staleTime: 60_000,
  })
}
