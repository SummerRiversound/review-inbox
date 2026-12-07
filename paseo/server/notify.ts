import type { Messages } from '../shared/i18n'
import { cacheKey, itemKey } from '../shared/inbox'
import type { InboxConfig } from '../shared/settings'
import type { InboxFile, InboxItem, Note } from '../shared/types'
import { backFromSnooze, type News, news, type Shown } from '../shared/view'

// `open` takes a press to the inbox screen on that card, or on the inbox itself for a count (Paseo 0.18 notifications).
export type Notice = { title: string; body: string; key: string; data: Record<string, string>; open: { type: 'screen'; screenId: string; params: Record<string, string> } }

const notice = (n: News): Notice => ({
  title: n.title,
  body: n.body,
  key: n.key.slice(0, 128),
  data: n.url ? { url: n.url } : {},
  open: { type: 'screen', screenId: 'inbox', params: n.focus ? { focus: n.focus } : {} },
})

export type AnnouncerDeps = {
  // What was announced, kept per account and scope so a restart does not announce it again; undefined before the first fetch.
  shown: { load: (config: InboxConfig) => Promise<Shown | undefined>; save: (config: InboxConfig, shown: Shown) => Promise<void> }
  // My notes and snoozes; undefined when they cannot be read.
  notes: (config: InboxConfig) => Promise<Record<string, Note> | undefined>
  send: (notice: Notice) => Promise<unknown>
  // The words of the notices, in the settings' language.
  m: (config: InboxConfig) => Messages
  now: () => number
}

// The drawer's toasts as device notices, after each fetch. The daemon's first look at an account and scope since it started compares
// with what was announced before, and sums up what changed in one notice, as a new session's first look does; a first fetch after
// install has nothing to compare with and announces nothing. Hidden and snoozed cards announce their news as in the drawer, a card
// back from its snooze is announced with its note, and GitHub notifications on Browse never are. One look at a time, so two fetches
// finishing together announce each news once and write what was announced one after the other.
export function createAnnouncer(deps: AnnouncerDeps) {
  const last = new Map<string, Shown>()
  const snoozed = new Map<string, string[]>()

  const look = async (config: InboxConfig, file: InboxFile | undefined) => {
    // An empty file from before the first fetch, or a failed one, must not become what was announced, or everything reads as new.
    if (file?.fetchedAt === undefined || file.error !== undefined) return
    const id = cacheKey(config.githubUser, config.scope)
    const isFirst = !last.has(id)
    // Lists older than a refresh are about to be fetched again; taken as the baseline, their news would come one by one after the fetch.
    if (isFirst && deps.now() - file.fetchedAt > config.refreshMinutes * 60_000) return
    const before = last.get(id) ?? (await deps.shown.load(config))
    const out = news(before, file, config.unchangedRerequests, deps.m(config), isFirst, file.fetchedAt)
    last.set(id, out.shown)
    for (const n of out.news) await deps.send(notice(n))
    if (JSON.stringify(out.shown) !== JSON.stringify(before)) await deps.shown.save(config, out.shown)

    const notes = await deps.notes(config)
    if (notes === undefined) return
    const { away, back } = backFromSnooze(snoozed.get(id), { items: file.items, mine: file.mine ?? [], issues: file.issues ?? [], notes }, deps.now())
    snoozed.set(id, away)
    for (const card of back) await deps.send(notice({ title: `${deps.m(config).toast.back} · ${card.name}`, body: card.text, key: `back:${card.focus}@${file.fetchedAt}`, focus: card.focus }))
  }

  let queue: Promise<unknown> = Promise.resolve()
  return {
    announce: (config: InboxConfig, file: InboxFile | undefined): Promise<void> => {
      const out = queue.then(() => look(config, file))
      queue = out.catch(() => undefined)
      return out
    },
    // A finished auto review, as the drawer's toast says it: what it suggests, how it was posted, or why posting it failed.
    reviewed: (item: InboxItem, text: string) =>
      deps.send(notice({ title: `${text} · ${item.repo} #${item.number}`, body: item.title, key: `auto:${itemKey(item)}@${item.headSha}`, focus: itemKey(item), url: item.url })),
  }
}
