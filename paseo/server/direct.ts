import { checksHead, directOffer, failedRunsArgs, headArgs, rerunArgs, writeArgs } from '../shared/direct'
import type { Gh } from '../shared/fetch'
import { type Language, MESSAGES } from '../shared/i18n'
import type { InboxConfig } from '../shared/settings'
import type { InboxFile } from '../shared/types'
import { cardKey } from '../shared/view'

// A press of a card's Direct GitHub action: `key` is the card's, `sha` the head it showed, `undo` takes an Assign me back.
export type DirectPress = { key: string; action: 'approve' | 'ready' | 'update-branch' | 'rerun' | 'assign'; sha?: string | undefined; undo?: boolean | undefined }

export type DirectDeps = {
  gh: Gh
  env: (githubUser: string) => Promise<Record<string, string>>
  config: () => Promise<InboxConfig>
  loadInbox: (config: InboxConfig) => Promise<InboxFile | undefined>
  // Who the write goes out as, which Assign me names.
  login: (config: InboxConfig) => Promise<string>
  // The language setting as read on this machine, for the messages a press gets back.
  language: (config: InboxConfig) => Language
}

// The drawer's sendDirect on the daemon, checked against the lists the server holds: the setting must be on, the card's head the list's,
// and the action one the card still offers. A head GitHub moved since stops an approval or a branch update; a refusal says why.
export function createDirect(deps: DirectDeps) {
  const writing = new Set<string>()
  return async ({ key, action, sha, undo = false }: DirectPress): Promise<{ ok: boolean; message: string }> => {
    const config = await deps.config()
    if (!config.directActions) return { ok: false, message: '' }
    const m = MESSAGES[deps.language(config)]
    const file = await deps.loadInbox(config)
    const card = [...(file?.items ?? []), ...(file?.mine ?? []), ...(file?.issues ?? [])].find(c => cardKey(c) === key)
    if (card === undefined || ('headSha' in card ? card.headSha : undefined) !== sha) return { ok: false, message: m.direct.newCommits }
    const isUndo = undo && action === 'assign'
    if (!isUndo && !directOffer(card).includes(action)) return { ok: false, message: '' }
    // A second press while the first is on its way does nothing.
    if (writing.has(key)) return { ok: false, message: '' }
    writing.add(key)
    try {
      const env = await deps.env(config.githubUser)
      const target = { repo: card.repo, number: card.number, title: card.title, ...(sha ? { sha } : {}) }
      // GitHub takes an approval of an older commit, so a head that moved since I looked stops it here.
      if (checksHead(action) && (await deps.gh(headArgs(target), env)).trim() !== sha) return { ok: false, message: m.direct.newCommits }
      if (action === 'rerun') {
        const runs = (await deps.gh(failedRunsArgs(target), env)).split('\n').filter(Boolean)
        if (runs.length === 0) return { ok: false, message: m.direct.noRun }
        for (const run of runs) await deps.gh(rerunArgs(target, run), env)
      } else {
        await deps.gh(writeArgs(action, target, action === 'assign' ? await deps.login(config) : '', isUndo), env)
      }
      return { ok: true, message: isUndo ? '' : `${m.direct.done[action]} · ${card.repo} #${card.number}` }
    } catch (error) {
      return { ok: false, message: m.direct.failed(error instanceof Error ? error.message : String(error)) }
    } finally {
      writing.delete(key)
    }
  }
}
