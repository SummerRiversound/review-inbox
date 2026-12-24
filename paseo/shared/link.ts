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

// A Paseo workspace as the panel keys it: id, name, branch, project root and own folder. A workspace made outside any project comes with
// a null project root although the SDK types it as a string, so its own folder stands in; one with no folder at all is left out.
export type Space = { id: string; name: string; branch: string | null; root: string; directory: string }
export function spaceOf([id, name, branch, root, directory]: [string, string, string | null, string | null, string | null]): Space | undefined {
  const dir = directory ?? root
  return dir === null ? undefined : { id, name, branch, root: root ?? dir, directory: dir }
}

const trimmed = (path: string) => path.replace(/[\\/]+$/, '')

// The GitHub repositories each Paseo workspace folder holds by its git remotes, and the main checkout it is a worktree of (or itself), by
// folder; a folder with no GitHub remote has no entry.
export type Places = Record<string, { repos: string[]; main: string }>

const placeAt = (dir: string, places: Places) => places[dir] ?? places[trimmed(dir)]

// The drawer's This repo, in Paseo: a workspace holds the repository repoPaths sends to its folder or to the main checkout it is a worktree
// of, or, where repoPaths names no folder for it, the one its git remotes name. `folders` is repoFolders' answer; null there names a folder
// that is not on the machine.
export function isRepoAt(repo: string, dir: string, folders: Record<string, string | null>, places: Places): boolean {
  const at = placeAt(dir, places)
  const folder = folders[repo]
  if (folder !== undefined) return folder !== null && [dir, at?.main].some(path => path !== undefined && trimmed(path) === trimmed(folder))
  return at !== undefined && at.repos.some(r => r.toLowerCase() === repo.toLowerCase())
}

// Where a card's next step is worked on, as the drawer's remembered checkouts: none when the folder repoPaths names is missing; this
// panel's workspace (`here`, its folder) when it holds the repository; the folder repoPaths names; else the main checkout of a Paseo
// workspace (`dirs`, their folders) that holds it; else no local clone.
export function placeFor(repo: string, folders: Record<string, string | null>, here: string | undefined, dirs: readonly string[], places: Places): Place {
  const folder = folders[repo]
  if (folder === null) return { kind: 'unknown' }
  if (here !== undefined && isRepoAt(repo, here, folders, places)) return { kind: 'here' }
  if (folder !== undefined) return { kind: 'folder', path: folder }
  const dir = dirs.find(d => isRepoAt(repo, d, folders, places))
  const main = dir === undefined ? undefined : placeAt(dir, places)?.main
  return main === undefined ? { kind: 'unknown' } : { kind: 'folder', path: main }
}

// Whether a pull request of `repo` can be checked out from `path`, a clone: the folder repoPaths names for it, or a main checkout whose git
// remotes name it. In any other repository its number is another pull request.
export function canCheckOut(repo: string, path: string, folders: Record<string, string | null>, places: Places): boolean {
  const same = (other: string) => trimmed(other) === trimmed(path)
  const folder = folders[repo]
  return (typeof folder === 'string' && same(folder)) || Object.values(places).some(p => same(p.main) && p.repos.some(r => r.toLowerCase() === repo.toLowerCase()))
}

// Requests sent from the inbox's screen, by the folder each repository is worked in (`placeOf`, as placeFor reads it), in the order
// first met; requests with no folder of their own (no local clone, or this workspace, which the screen has not) go last, with no path.
export function byFolder<T extends { repo: string }>(cards: readonly T[], placeOf: (repo: string) => Place): { path?: string; cards: T[] }[] {
  const groups = new Map<string | undefined, T[]>()
  for (const card of cards) {
    const place = placeOf(card.repo)
    const path = place.kind === 'folder' ? place.path : undefined
    groups.set(path, [...(groups.get(path) ?? []), card])
  }
  const found = [...groups].filter(([path]) => path !== undefined).map(([path, cards]) => ({ path: path!, cards }))
  const none = groups.get(undefined)
  return none ? [...found, { cards: none }] : found
}

// A Paseo agent as the inbox reads it: its id, its workspace's project folder and own folder, and the branch that workspace has out.
export type AgentAt = { id: string; root: string; directory: string; branch: string | null }

// The agent a request to work in `path` goes to, so it never lands in another repository's folder: one whose workspace is that folder, a
// worktree of its project, or a worktree whose main checkout it is, the one on the card's branch first; none when no agent is open there.
export function agentIn(path: string, agents: readonly AgentAt[], branch: string | undefined, places: Places): string | undefined {
  const at = trimmed(path)
  const main = (dir: string) => placeAt(dir, places)?.main
  const inside = agents.filter(a => [a.root, a.directory, main(a.directory)].some(p => p !== undefined && trimmed(p) === at))
  return (inside.find(a => branch !== undefined && a.branch === branch) ?? inside[0])?.id
}

// A folder under the daemon's home with ~ for it, as the drawer names the folder beside a button.
export const shortPath = (path: string, home: string) => (home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path)

// Where an agent is opened for a request no open agent can take: the card's own folder, else the panel's workspace, else the home folder.
export const openFolder = (card: string | undefined, workspace: string | undefined, home: string): string | undefined => card ?? workspace ?? (home || undefined)
