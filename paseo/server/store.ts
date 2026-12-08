/// <reference types="node" />
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { ACTIONS_FILE } from '../shared/actions'
import { pickLanguage } from '../shared/i18n'
import { cacheKey, inboxKey } from '../shared/inbox'
import type { InboxConfig } from '../shared/settings'
import type { StyleFile } from '../shared/style'
import type { AutoReviewFile, InboxFile, Note } from '../shared/types'
import type { Shown } from '../shared/view'

// Under the home of the daemon that runs the plugin, which passes it as PASEO_HOME.
const dir = () => join(process.env.PASEO_HOME ?? join(homedir(), '.paseo'), 'plugin-data', 'review-inbox')
// Where each auto review's diff and context are written for its reviewer, and removed after.
export const runsDir = () => join(dir(), 'runs')
export const clonesDir = () => join(dir(), 'clones')

// Claude's own `language` setting, read as the mod reads it: only that key, since the file also holds env values.
const claudeLanguage = (): unknown => {
  try {
    const path = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json')
    return (JSON.parse(readFileSync(path, 'utf8')) as { language?: unknown }).language
  } catch {
    return undefined
  }
}
const env = process.env
// The language the summaries and reviews are written in, in the mod's order: the language setting, else Claude's setting, then the locale.
// The daemon's own Intl locale comes last, as an app launched from the Dock reports en-US whatever the machine uses.
export const languageOf = (config: Pick<InboxConfig, 'language'>) =>
  pickLanguage(config.language, claudeLanguage(), env.LC_ALL || env.LC_MESSAGES || env.LANG || Intl.DateTimeFormat().resolvedOptions().locale)
// One file per account, scope and language, as the mod keeps them, so changing one never shows another's lists.
const inboxPath = (config: InboxConfig) => join(dir(), `inbox-${inboxKey(config.githubUser, config.scope, config.reviewScope, languageOf(config))}.json`)
const autoPath = (config: InboxConfig) => join(dir(), `autoreview-${cacheKey(config.githubUser, config.scope)}.json`)
const hiddenPath = (config: InboxConfig) => join(dir(), `hidden-${cacheKey(config.githubUser, config.scope)}.json`)
const shownPath = (config: InboxConfig) => join(dir(), `shown-${cacheKey(config.githubUser, config.scope)}.json`)
// When the inbox was last closed, per account and scope as the mod's seen file.
const seenPath = (config: InboxConfig) => join(dir(), `seen-${cacheKey(config.githubUser, config.scope)}.json`)
// Not keyed by language, as the mod keeps it: a note I wrote stays when the language changes.
const notesPath = (config: InboxConfig) => join(dir(), `notes-${cacheKey(config.githubUser, config.scope)}.json`)
// The learned description of how I review, per account, scope and language, as the drawer keeps it.
const stylePath = (config: InboxConfig) => join(dir(), `style-${cacheKey(config.githubUser, config.scope, languageOf(config))}.json`)

const read = async <T>(path: string): Promise<T | undefined> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch {
    return undefined
  }
}

// Written to a temporary file and renamed over the old one, so a crash mid-write never leaves half a file.
const write = async (path: string, value: unknown): Promise<void> => {
  await mkdir(dir(), { recursive: true })
  // One name per write: two saves of the same file at once would otherwise rename one temporary file twice.
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(tmp, JSON.stringify(value))
  await rename(tmp, path)
}

export const loadInbox = (config: InboxConfig) => read<InboxFile>(inboxPath(config))
export const saveInbox = (config: InboxConfig, file: InboxFile) => write(inboxPath(config), file)
export const loadAuto = (config: InboxConfig) => read<AutoReviewFile>(autoPath(config))
export const saveAuto = (config: InboxConfig, file: AutoReviewFile) => write(autoPath(config), file)
export const loadHidden = async (config: InboxConfig) => (await read<Record<string, string>>(hiddenPath(config))) ?? {}
export const saveHidden = (config: InboxConfig, hidden: Record<string, string>) => write(hiddenPath(config), hidden)
// What was announced, as the drawer's shown file holds it; undefined before the first fetch, which announces none.
export const loadShown = (config: InboxConfig) => read<Shown>(shownPath(config))
export const saveShown = (config: InboxConfig, shown: Shown) => write(shownPath(config), shown)
// 0 before the first close.
// The notifier before 0.6 kept an array under this name, whose own `at` is a function: only a number counts.
export const loadSeen = async (config: InboxConfig) => {
  const at = (await read<{ at?: unknown }>(seenPath(config)))?.at
  return typeof at === 'number' ? at : 0
}
export const saveSeen = (config: InboxConfig, at: number) => write(seenPath(config), { at })
// My notes and snoozes: none before the first, undefined when the file is there but cannot be read, so a save does not write over it.
export const loadNotes = async (config: InboxConfig): Promise<Record<string, Note> | undefined> => {
  try {
    return JSON.parse(await readFile(notesPath(config), 'utf8')) as Record<string, Note>
  } catch (error) {
    return (error as { code?: string }).code === 'ENOENT' ? {} : undefined
  }
}
// Only the fields of their own type: a file of another shape reads as none, so the style is learned afresh.
export const loadStyle = async (config: InboxConfig): Promise<StyleFile | undefined> => {
  const file = await read<Record<string, unknown>>(stylePath(config))
  if (typeof file !== 'object' || file === null || Array.isArray(file)) return undefined
  const kept = Object.entries({ profile: 'string', rules: 'number', checkedAt: 'number', samples: 'number', retryAt: 'number' }).filter(([key, type]) => typeof file[key] === type)
  return Object.fromEntries(kept.map(([key]) => [key, file[key]])) as StyleFile
}
export const saveStyle = (config: InboxConfig, file: StyleFile) => write(stylePath(config), file)
export const saveNotes = (config: InboxConfig, notes: Record<string, Note>) => write(notesPath(config), notes)

// My card buttons, written by me or by the agent Add a button asks; the plugin only reads it. One file for every account and scope.
export const actionsPath = () => join(dir(), ACTIONS_FILE)
// Its text, undefined while there is none, and empty when it is there but cannot be read, which then shows as a broken file.
export const loadActions = async (): Promise<string | undefined> => {
  try {
    return await readFile(actionsPath(), 'utf8')
  } catch (error) {
    return (error as { code?: string }).code === 'ENOENT' ? undefined : ''
  }
}
