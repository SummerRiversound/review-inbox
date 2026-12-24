import type { AgentLaunch } from './models'

// One pull request sent to an agent of its own: `folder` is the clone its worktree is made from, `request` its text once that is known.
export type EachJob = { repo: string; number: number; title: string; folder: string; request: (dir: string) => string }

// The part of Paseo's API this uses.
export type EachPaseo = {
  workspaces: {
    create: (options: { title: string; source: { kind: 'worktree'; cwd: string; action: 'checkout'; checkoutSource: { kind: 'change_request'; number: number } } }) => Promise<{
      readonly directory: string | null
      agents: { create: (options: { config: AgentLaunch; title: string; prompt: string }) => Promise<unknown> }
      archive: () => Promise<unknown>
    }>
  }
}

// Paseo refuses a longer agent title.
const TITLE_CHARS = 200

// An error's first line, cut short: git and gh put a whole command in theirs, and this goes in a toast.
const MESSAGE_CHARS = 100
const firstWords = (error: unknown) => {
  const line = (error instanceof Error ? error.message : String(error)).split('\n')[0]!.trim()
  return line.length > MESSAGE_CHARS ? `${line.slice(0, MESSAGE_CHARS)}…` : line
}

// Starts an agent for each pull request, in a new worktree with it checked out, and says which could not start and why. The worktrees are
// made one after another: two made at once in one repository can take the same branch name.
export async function startEach(paseo: EachPaseo, config: AgentLaunch, jobs: readonly EachJob[]): Promise<{ name: string; message: string }[]> {
  const failed: { name: string; message: string }[] = []
  for (const { repo, number, title: words, folder, request } of jobs) {
    const name = `${repo.split('/').pop()}#${number}`
    const title = `${name} ${words}`.slice(0, TITLE_CHARS).trim()
    try {
      const workspace = await paseo.workspaces.create({ title, source: { kind: 'worktree', cwd: folder, action: 'checkout', checkoutSource: { kind: 'change_request', number } } })
      try {
        await workspace.agents.create({ config, title, prompt: request(workspace.directory ?? folder) })
      } catch (error) {
        // Nothing has worked in it yet, so it goes rather than staying as an empty worktree.
        await workspace.archive().catch(() => undefined)
        throw error
      }
    } catch (error) {
      failed.push({ name, message: firstWords(error) })
    }
  }
  return failed
}
