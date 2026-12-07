import type { InboxConfig } from '../shared/settings'

// A save the plugin's settings document is asked for, by id.
export type SettingsWant = { id: string; revision: string; values: InboxConfig }

// How long a save waits for an open app to make it.
export const SAVE_MS = 15_000
const NO_APP = 'no Paseo app is connected to save it; open Paseo on any device and ask again'
// An app that answers after this was still asked, so the change may yet land: the person looks before asking again.
const NO_ANSWER = 'no Paseo app answered within 15 seconds; check the auto review settings before asking again'

// The plugin's server can read its settings but not write them: Paseo saves a settings document only from an app. So a change
// the person's agent asks for goes to every connected app of this plugin, which saves it as the settings screen does. The first
// save stands; another app's save of the same revision is refused by Paseo as a conflict and changes nothing, so a refusal stands
// only once every app asked has refused.
export function createSettingsBridge(deps: { id: () => string; after: (ms: number, run: () => void) => () => void; ms?: number }) {
  const apps = new Set<(want: SettingsWant) => Promise<void>>()
  const waiting = new Map<string, { left: number; done: (error: string | undefined) => void }>()
  return {
    // An app listening until `signal` aborts.
    listen(push: (want: SettingsWant) => Promise<void>, signal: AbortSignal) {
      apps.add(push)
      signal.addEventListener('abort', () => apps.delete(push), { once: true })
    },
    // An app's answer: saved, or why Paseo refused the save.
    answer(id: string, error: string | undefined) {
      const save = waiting.get(id)
      if (save && (error === undefined || --save.left === 0)) save.done(error)
    },
    // Undefined once saved, else why not.
    save(values: InboxConfig, revision: string): Promise<string | undefined> {
      if (apps.size === 0) return Promise.resolve(NO_APP)
      const id = deps.id()
      return new Promise(resolve => {
        const stop = deps.after(deps.ms ?? SAVE_MS, () => done(NO_ANSWER))
        const done = (error: string | undefined) => {
          stop()
          waiting.delete(id)
          resolve(error)
        }
        waiting.set(id, { left: apps.size, done })
        for (const push of apps) void push({ id, revision, values }).catch(() => undefined)
      })
    },
  }
}
