import { fetchActivity, fetchGroups, fetchInbox, fetchTabs, type Gh, type Save, type Summarizer } from '../shared/fetch'
import { RETRY_MS, shouldFetch } from '../shared/inbox'
import { resultOf } from '../shared/searches'
import type { InboxConfig } from '../shared/settings'
import type { InboxFile, SearchGroup } from '../shared/types'

export type SyncDeps = {
  gh: Gh
  env: (githubUser: string) => Promise<Record<string, string>>
  // How a fetch summarizes the PRs it reads, under the account's environment and in the settings' language.
  summarizer: (env: Record<string, string>, config: InboxConfig) => Summarizer
  config: () => Promise<InboxConfig>
  load: (config: InboxConfig) => Promise<InboxFile | undefined>
  save: (config: InboxConfig, file: InboxFile) => Promise<void>
  // The saved searches to run, built-in and mine, read at each fetch so an edit to actions.json counts.
  groups: () => Promise<SearchGroup[]>
  // The words a saved search or the notifications keep for a GitHub timeout, in the settings' language.
  timeout: (config: InboxConfig) => string
  now: () => number
  // Run after a fetch that read the lists whole, under the account's environment, as the drawer learns my review style then.
  after?: (config: InboxConfig, env: Record<string, string>) => Promise<void>
}

// The mod's fetch without its claim between sessions: one daemon fetches, one fetch at a time.
export function createSync(deps: SyncDeps) {
  let running: Promise<void> | null = null

  const run = async (force: boolean) => {
    const config = await deps.config()
    const file = (await deps.load(config)) ?? { items: [] }
    const groups = await deps.groups()
    // A saved search added or edited since the last fetch has nothing to show yet, so it is fetched now, as the drawer does when it opens.
    const isNewGroup = file.fetchedAt !== undefined && file.retryAt === undefined && groups.some(g => !resultOf(g, file.groups ?? {}))
    if (!shouldFetch(file, deps.now(), force, config.refreshMinutes * 60_000) && !isNewGroup) return

    // Each list is written as it arrives; writes go in order, and none after the fetch ends.
    let partial: InboxFile = file
    let saving = Promise.resolve()
    let isDone = false
    const save: Save = lists => {
      if (isDone) return saving
      partial = { ...partial, ...lists, capped: { ...partial.capped, ...lists.capped } }
      const next = partial
      saving = saving.then(() => deps.save(config, next)).catch(() => undefined)
      return saving
    }

    let result: InboxFile
    let env: Record<string, string> | undefined
    try {
      env = await deps.env(config.githubUser)
      const [tabs, found, activity, fetched] = await Promise.all([
        // Who must approve is GitHub's to say (branch protection, CODEOWNERS); the mod's approver and door line are a house rule the plugin leaves out.
        fetchTabs(deps.gh, config.scope, env, file.issues ?? [], save),
        fetchGroups(deps.gh, groups, env, deps.timeout(config)).then(async found => (await save({ groups: found }), found)),
        fetchActivity(deps.gh, env, file.activity, deps.now(), deps.timeout(config)).then(async found => (await save({ activity: found }), found)),
        fetchInbox(deps.gh, [config.scope, config.reviewScope], env, file.items, deps.summarizer(env, config), () => save({})).then(async found => (await save({ items: found.items }), found)),
      ])
      result = { ...file, items: fetched.items, ...tabs, groups: found, activity, capped: { ...tabs.capped, review: fetched.capped }, fetchedAt: deps.now() }
      delete result.retryAt
      delete result.error
    } catch (error) {
      // Keep the lists this fetch did get, the last good ones otherwise, and try again in a minute.
      // A first fetch that failed keeps no time, so nothing reads as fetched.
      result = { ...partial, fetchedAt: file.fetchedAt, retryAt: deps.now() + RETRY_MS, error: error instanceof Error ? error.message : String(error) }
    }
    isDone = true
    await saving
    await deps.save(config, result)
    if (env !== undefined && result.error === undefined) await deps.after?.(config, env).catch(() => undefined)
  }

  return {
    // A call while one runs joins it, so a refresh pressed twice fetches once.
    sync: (force = false): Promise<void> => (running ??= run(force).finally(() => (running = null))),
    isFetching: () => running !== null,
  }
}
