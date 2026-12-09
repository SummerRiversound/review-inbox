import { useRpc } from '@getpaseo/plugin/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InboxView } from '../shared/rpc'
import { autoCheckRpc, autoRpc, autoSetupRpc, buttonsRpc, directRpc, hideRpc, inboxRpc, noteRpc, permissionRpc, placesRpc, refreshRpc, seenRpc, skillsRpc, threadRpc, accountsRpc, orgsRpc } from '../shared/rpc'

// The server writes each list as it arrives; a few seconds behind is close enough.
// shortcut: polling, not a subscription; push from the server if the delay shows.
const POLL_MS = 5000
const KEY = ['review-inbox', 'inbox'] as const

export const useInbox = () => {
  const read = useRpc(inboxRpc)
  return useQuery({ queryKey: KEY, queryFn: () => read({}), refetchInterval: POLL_MS })
}

export const useRefresh = () => {
  const refresh = useRpc(refreshRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: () => refresh({}), onSuccess: () => client.invalidateQueries({ queryKey: KEY }) })
}

// Hides one card, or with `show` brings back the cards named; the lists are read again at once.
export const useHide = () => {
  const hide = useRpc(hideRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: (input: Parameters<typeof hide>[0]) => hide(input), onSuccess: () => client.invalidateQueries({ queryKey: KEY }) })
}

// Saves, snoozes or clears a card's note; the lists are read again at once, so the card shows it or goes away.
export const useNote = () => {
  const note = useRpc(noteRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: (input: Parameters<typeof note>[0]) => note(input), onSettled: () => client.invalidateQueries({ queryKey: KEY }) })
}

// A press on a card's auto review; the lists are read again at once, so the card shows the job's new state.
export const useAuto = () => {
  const act = useRpc(autoRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: (input: Parameters<typeof act>[0]) => act(input), onSettled: () => client.invalidateQueries({ queryKey: KEY }) })
}

// A press of a card's Direct GitHub action; the lists are read again once the server has fetched them.
export const useDirect = () => {
  const act = useRpc(directRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: (input: Parameters<typeof act>[0]) => act(input), onSettled: () => client.invalidateQueries({ queryKey: KEY }) })
}

// My card buttons and where their file is; read as often as the lists, so an edit to the file shows without a reload.
export const useButtons = () => {
  const read = useRpc(buttonsRpc)
  return useQuery({ queryKey: ['review-inbox', 'buttons'], queryFn: () => read({}), refetchInterval: POLL_MS })
}

// Done, Unsubscribe or Undo on a notification; the lists are read again at once, so the row shows its Undo or comes back.
export const useThread = () => {
  const act = useRpc(threadRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: (input: Parameters<typeof act>[0]) => act(input), onSettled: () => client.invalidateQueries({ queryKey: KEY }) })
}

// The inbox closing: the server keeps when, and the lists already read take it too, so opening it again right away marks nothing seen.
export const useSeen = () => {
  const mark = useRpc(seenRpc)
  const client = useQueryClient()
  return () => {
    client.setQueryData<InboxView>(KEY, view => view && { ...view, seenAt: Date.now() })
    void mark({}).catch(() => undefined)
  }
}

// Grant or Deny on run requests, one or all; the lists are read again at once, so the decided ones leave the group.
export const usePermission = () => {
  const decide = useRpc(permissionRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: (input: Parameters<typeof decide>[0]) => decide(input), onSettled: () => client.invalidateQueries({ queryKey: KEY }) })
}

// Check all on Auto review done; the lists are read again at once, so the group goes.
export const useAutoCheck = () => {
  const check = useRpc(autoCheckRpc)
  const client = useQueryClient()
  return useMutation({ mutationFn: (ats: number[]) => check({ ats }), onSettled: () => client.invalidateQueries({ queryKey: KEY }) })
}

// Whether the switch just turned auto review on for the first time ever, when the settings open by themselves.
export const useAutoSetup = () => {
  const setup = useRpc(autoSetupRpc)
  return () => setup({})
}

// The repositories the daemon's workspace folders hold by their git remotes, read once per set of folders.
export const usePlaces = (dirs: string[]) => {
  const read = useRpc(placesRpc)
  const key = [...new Set(dirs)].sort()
  return useQuery({ queryKey: ['review-inbox', 'places', key], queryFn: () => read({ dirs: key }).then(out => out.places), staleTime: Infinity, enabled: key.length > 0 })
}

// The skills installed for the person's Claude, read when the skills picker opens.
export const useSkills = (enabled: boolean) => {
  const read = useRpc(skillsRpc)
  return useQuery({ queryKey: ['review-inbox', 'skills'], queryFn: () => read({}).then(out => out.skills), enabled, staleTime: 60_000 })
}

// The accounts gh is signed in to, read once while the settings are open.
export const useAccounts = () => {
  const read = useRpc(accountsRpc)
  return useQuery({ queryKey: ['review-inbox', 'accounts'], queryFn: () => read({}).then(out => out.logins), staleTime: 60_000 })
}

// The organizations the configured account belongs to, read when a search scope is edited.
export const useOrgs = (enabled: boolean) => {
  const read = useRpc(orgsRpc)
  return useQuery({ queryKey: ['review-inbox', 'orgs'], queryFn: () => read({}).then(out => out.orgs), enabled, staleTime: 5 * 60_000 })
}
