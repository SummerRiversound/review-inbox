import { threadKey, UNDO_MS } from '../shared/activity'
import type { Gh } from '../shared/fetch'
import type { InboxConfig } from '../shared/settings'
import type { InboxFile, Settling } from '../shared/types'

export type ThreadsDeps = {
  gh: Gh
  env: (githubUser: string) => Promise<Record<string, string>>
  config: () => Promise<InboxConfig>
  loadInbox: (config: InboxConfig) => Promise<InboxFile | undefined>
  // Hides the thread under its key until it has new activity, beside the hidden cards.
  hide: (key: string, value: string) => Promise<void>
  // Runs `run` after `ms`; the returned function cancels it.
  after: (ms: number, run: () => void) => () => void
}

// The drawer's Done and Unsubscribe on a notification: a press waits out its Undo, then is sent as the configured gh account. A failure
// brings the thread back with the reason; one marked done stays hidden until it has new activity.
export function createThreads(deps: ThreadsDeps) {
  const settling = new Map<string, { kind: Settling['kind']; cancel: () => void }>()
  const errors = new Map<string, string>()
  const sending = new Set<string>()

  const send = async (id: string) => {
    const pending = settling.get(id)
    if (!pending || sending.has(id)) return
    sending.add(id)
    try {
      const config = await deps.config()
      const env = await deps.env(config.githubUser)
      if (pending.kind === 'unsubscribe') await deps.gh(['api', '-X', 'DELETE', `notifications/threads/${id}/subscription`], env)
      await deps.gh(['api', '-X', 'DELETE', `notifications/threads/${id}`], env)
      const thread = (await deps.loadInbox(config))?.activity?.threads.find(t => t.id === id)
      if (thread) await deps.hide(threadKey(thread), thread.updatedAt)
    } catch (error) {
      errors.set(id, error instanceof Error ? error.message : String(error))
    } finally {
      sending.delete(id)
      settling.delete(id)
    }
  }

  return {
    press: (id: string, kind: Settling['kind']) => {
      settling.get(id)?.cancel()
      errors.delete(id)
      settling.set(id, { kind, cancel: deps.after(UNDO_MS, () => void send(id)) })
    },
    // Too late once it is being sent.
    undo: (id: string) => {
      if (sending.has(id)) return
      settling.get(id)?.cancel()
      settling.delete(id)
    },
    // Every press still waiting, sent now, as the drawer's close sends them: the plugin is stopping.
    flush: () => Promise.all([...settling].map(([id, p]) => (p.cancel(), send(id)))),
    state: () => ({
      settling: Object.fromEntries([...settling].map(([id, p]) => [id, p.kind])),
      settleErrors: Object.fromEntries(errors),
    }),
  }
}
