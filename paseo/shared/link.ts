import type { Place } from './sessions'
import { turnOf } from './tabs'
import type { MyPr } from './types'

// The PR a workspace is working on: the one whose head branch the workspace has checked out.
// Two repositories can use the same branch name, so a tie goes to the repository named like the project folder.
export function prOfWorkspace<T extends { repo: string; branch?: string }>(mine: readonly T[], branch: string | null, root: string): T | undefined {
  if (!branch) return undefined
  const same = mine.filter(pr => pr.branch === branch)
  if (same.length < 2) return same[0]
  const folder = root.split('/').filter(Boolean).pop() ?? ''
  return same.find(pr => pr.repo.split('/')[1] === folder)
}

// What a workspace row says about its PR: my turn or ready to merge with the next step, else reviews I have not
// answered with a commit yet. Paseo already shows the PR's number, state and CI.
export type ReviewSignal = { kind: 'me' | 'merge' | 'new'; who: string; count: number }

export function reviewSignal(pr: MyPr | undefined): ReviewSignal | undefined {
  if (pr === undefined) return undefined
  const count = pr.newReviews.length
  const who = [...new Set(pr.newReviews.map(r => r.by))].join(', ')
  const turn = turnOf(pr)
  if (turn === 'me' || turn === 'merge') return { kind: turn, who, count }
  return count > 0 ? { kind: 'new', who, count } : undefined
}

// A Paseo workspace as the inbox reads it: its name, the branch it has checked out and its project's folder.
export type Workspace = { name: string; branch: string | null; root: string }

// The drawer's In progress in a session, in Paseo: the names of the workspaces on each card's head branch, by card key, linked as a
// workspace's badge links its PR.
export function workspacesOn(cards: readonly { key: string; repo: string; branch?: string }[], workspaces: readonly Workspace[]): Record<string, string[]> {
  const names: Record<string, string[]> = {}
  for (const w of workspaces) {
    const card = prOfWorkspace(cards, w.branch, w.root)
    if (card) names[card.key] = [...(names[card.key] ?? []), w.name]
  }
  return names
}

const trimmed = (path: string) => path.replace(/[\\/]+$/, '')

// The drawer's This repo, in Paseo: a workspace holds the repository repoPaths sends to its project folder, or, where repoPaths names no
// folder for it, the one named like that folder. `folders` is repoFolders' answer; null there names a folder that is not on the machine.
export function isRepoAt(repo: string, root: string, folders: Record<string, string | null>): boolean {
  const folder = folders[repo]
  if (folder !== undefined) return folder !== null && trimmed(folder) === trimmed(root)
  return trimmed(root).split(/[\\/]/).pop()?.toLowerCase() === repo.split('/')[1]?.toLowerCase()
}

// Where a card's next step is worked on, as the drawer's remembered checkouts: none when the folder repoPaths names is missing; this
// panel's workspace (`here`, its project folder) when it holds the repository; the folder repoPaths names; else the project folder of a
// Paseo workspace (`roots`) that holds it; else no local clone.
export function placeFor(repo: string, folders: Record<string, string | null>, here: string | undefined, roots: readonly string[]): Place {
  const folder = folders[repo]
  if (folder === null) return { kind: 'unknown' }
  if (here !== undefined && isRepoAt(repo, here, folders)) return { kind: 'here' }
  if (folder !== undefined) return { kind: 'folder', path: folder }
  const root = roots.find(r => isRepoAt(repo, r, folders))
  return root === undefined ? { kind: 'unknown' } : { kind: 'folder', path: root }
}

// A Paseo agent as the inbox reads it: its id, its workspace's project folder and own folder, and the branch that workspace has out.
export type AgentAt = { id: string; root: string; directory: string; branch: string | null }

// The agent a request to work in `path` goes to, so it never lands in another repository's folder: one whose workspace is that folder or
// a worktree of its project, the one on the card's branch first; none when no agent is open there.
export function agentIn(path: string, agents: readonly AgentAt[], branch?: string): string | undefined {
  const at = trimmed(path)
  const inside = agents.filter(a => trimmed(a.root) === at || trimmed(a.directory) === at)
  return (inside.find(a => branch !== undefined && a.branch === branch) ?? inside[0])?.id
}

// A folder under the daemon's home with ~ for it, as the drawer names the folder beside a button.
export const shortPath = (path: string, home: string) => (home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path)
