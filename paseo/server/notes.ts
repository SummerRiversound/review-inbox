import { itemKey } from '../shared/inbox'
import { keptNotes } from '../shared/notes'
import type { InboxConfig } from '../shared/settings'
import { issueHide, issueHideKey, prHide, prHideKey } from '../shared/tabs'
import type { InboxFile, Note } from '../shared/types'

// A press on a card's note, by the card's hide key: `text` saved, snoozed until `until` when given, or `clear` to drop note and snooze.
export type NotePress = { key: string; text?: string | undefined; until?: number | undefined; clear?: boolean | undefined }

export type NotesDeps = {
  config: () => Promise<InboxConfig>
  loadInbox: (config: InboxConfig) => Promise<InboxFile | undefined>
  // undefined when the file is there but cannot be read, which is then not written over.
  loadNotes: (config: InboxConfig) => Promise<Record<string, Note> | undefined>
  saveNotes: (config: InboxConfig, notes: Record<string, Note>) => Promise<void>
  loadHidden: (config: InboxConfig) => Promise<Record<string, string>>
  saveHidden: (config: InboxConfig, hidden: Record<string, string>) => Promise<void>
  now: () => number
}

// The drawer's notes, snoozes and hides on the daemon, kept per account and scope beside the lists.
// Every change of either file runs after the one before, so two presses never lose each other's write.
export function createNotes(deps: NotesDeps) {
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(change: () => Promise<T>): Promise<T> => {
    const out = queue.then(change)
    queue = out.catch(() => undefined)
    return out
  }
  const live = (file: InboxFile | undefined) =>
    new Set([...(file?.items ?? []).map(itemKey), ...(file?.mine ?? []).map(prHideKey), ...(file?.issues ?? []).map(issueHideKey)])
  // The hide mark a snooze ends on, from the card the server holds: a new commit, a new next step or review on my PR, new activity on an issue.
  const markOf = (file: InboxFile | undefined, key: string, now: number) => {
    const item = file?.items.find(i => itemKey(i) === key)
    if (item) return item.headSha
    const pr = file?.mine?.find(p => prHideKey(p) === key)
    if (pr) return prHide(pr, now)[1]
    const issue = file?.issues?.find(i => issueHideKey(i) === key)
    return issue && issueHide(issue)[1]
  }
  // Read, changed and written whole; notes of cards gone from the lists for 60 days are dropped on the way.
  const editNotes = async (config: InboxConfig, file: InboxFile | undefined, change: (notes: Record<string, Note>) => Record<string, Note>) => {
    const current = await deps.loadNotes(config)
    if (current === undefined) return false
    await deps.saveNotes(config, keptNotes(change(current), live(file), deps.now()))
    return true
  }

  return {
    // Saving the text keeps a snooze already set; an empty note with no snooze is no note.
    note: ({ key, text = '', until, clear }: NotePress): Promise<{ ok: boolean }> =>
      serial(async () => {
        const config = await deps.config()
        const file = await deps.loadInbox(config)
        const now = deps.now()
        if (clear) return { ok: await editNotes(config, file, ({ [key]: _, ...rest }) => rest) }
        const mark = until === undefined ? undefined : markOf(file, key, now)
        if (until !== undefined && mark === undefined) return { ok: false }
        const ok = await editNotes(config, file, ({ [key]: old, ...rest }) => {
          const note: Note = { ...old, ...(until === undefined ? {} : { until, mark: mark! }), text: text.trim(), savedAt: now }
          return note.text || note.until !== undefined ? { ...rest, [key]: note } : rest
        })
        return { ok }
      }),
    hide: (key: string, value: string) => serial(async () => {
      const config = await deps.config()
      await deps.saveHidden(config, { ...(await deps.loadHidden(config)), [key]: value })
    }),
    // Show hidden: those cards' hides end, and so do their snoozes; their notes' text stays.
    show: (keys: string[]) => serial(async () => {
      const config = await deps.config()
      const hidden = await deps.loadHidden(config)
      await deps.saveHidden(config, Object.fromEntries(Object.entries(hidden).filter(([k]) => !keys.includes(k))))
      await editNotes(config, await deps.loadInbox(config), notes =>
        Object.fromEntries(
          Object.entries(notes)
            .map(([k, note]): [string, Note] => [k, keys.includes(k) ? { text: note.text, savedAt: note.savedAt } : note])
            .filter(([, note]) => note.text || note.until !== undefined),
        ),
      )
    }),
  }
}
