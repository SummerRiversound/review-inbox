/// <reference types="node" />
import { existsSync } from 'node:fs'
import { lstat, readdir, readFile, readlink, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import type { StaleFolder } from '../shared/types'

// A command run in `cwd` with `env` over the daemon's, under a time limit: whether it ended well, and what it printed.
export type Exec = (command: string, args: string[], cwd: string, env?: Record<string, string>) => Promise<{ ok: boolean; out: string }>
export const ENV_MS = 5 * 60_000

export type EnvDeps = {
  exec: Exec
  platform: NodeJS.Platform
  // The file at the pull request's base branch on GitHub; undefined when it cannot be read.
  baseFile: (path: string) => Promise<string | undefined>
}

type Ecosystem = StaleFolder['ecosystem']
// Per ecosystem prepared: my folder was fresh enough, or why it was not.
export type EnvFindings = Partial<Record<Ecosystem, StaleFolder['reason'] | 'fresh'>>

const read = (path: string) => readFile(path, 'utf8').catch(() => undefined)

// The packages a lockfile lists, name → version, without the root entry.
const packages = (text: string | undefined): Record<string, string> | undefined => {
  try {
    const all = (JSON.parse(text ?? '') as { packages?: Record<string, { version?: string }> }).packages
    if (!all) return undefined
    return Object.fromEntries(Object.entries(all).filter(([key]) => key !== '').map(([key, p]) => [key, p.version ?? '']))
  } catch {
    return undefined
  }
}
// npm's hidden lockfile in node_modules lists what is installed: it matches the lockfile when both name the same packages at the same versions.
export const isSynced = (lock: string | undefined, hidden: string | undefined) => {
  const want = packages(lock)
  const have = packages(hidden)
  if (!want || !have) return false
  const keys = Object.keys(want)
  return keys.length === Object.keys(have).length && keys.every(key => have[key] === want[key])
}

// A link in node_modules into my folder outside node_modules (a workspace package): a clone would test my code, not the pull request's.
async function linksIntoMine(mine: string): Promise<boolean> {
  const modules = join(mine, 'node_modules')
  const entries = async (dir: string) => (await readdir(dir).catch(() => [] as string[])).map(name => join(dir, name))
  const top = await entries(modules)
  const all = [...top, ...(await Promise.all(top.filter(p => p.split(sep).pop()!.startsWith('@')).map(entries))).flat()]
  for (const path of all) {
    if (!(await lstat(path)).isSymbolicLink()) continue
    const to = resolve(dirname(path), await readlink(path))
    if (to.startsWith(mine + sep) && !to.startsWith(modules + sep)) return true
  }
  return false
}

// The run's Python (uv) and Node (npm) test environment, made before the reviewer starts, from local caches or my folder; never in my folder.
// Writes env.md in the run folder saying what is ready and what is left to the reviewer, and answers how fresh my folder was.
export async function prepareEnv(deps: EnvDeps, folder: string, mine: string | undefined): Promise<EnvFindings> {
  const repo = join(folder, 'repo')
  const lines: string[] = []
  const found: EnvFindings = {}

  if (existsSync(join(repo, 'uv.lock'))) {
    const venv = join(folder, 'venv')
    const env = { UV_PROJECT_ENVIRONMENT: venv }
    const offline = await deps.exec('uv', ['sync', '--frozen', '--offline'], repo, env)
    const missed = !offline.ok && /Network connectivity is disabled|Failed to download/.test(offline.out)
    if (offline.ok || missed) found.uv = missed ? 'cache' : 'fresh'
    // This run was granted every tool, so what uv's cache lacks is downloaded.
    const ok = offline.ok || (missed && (await deps.exec('uv', ['sync', '--frozen'], repo, env)).ok)
    lines.push(
      ok
        ? `- Python: the environment is ready in ${venv}. Run the tests with \`${venv}/bin/python -m pytest\`, or \`uv run\` with UV_PROJECT_ENVIRONMENT=${venv}; do not make another one.`
        : `- Python: \`uv sync --frozen\` failed here; install what the tests need inside the run folder yourself.\n  ${tail(offline.out)}`,
    )
  }

  if (existsSync(join(repo, 'package-lock.json'))) {
    const theirs = await read(join(repo, 'package-lock.json'))
    const at = mine !== undefined && existsSync(mine) ? mine : undefined
    const myLock = at && (await read(join(at, 'package-lock.json')))
    const same = myLock !== undefined && myLock === theirs
    const synced = at !== undefined && isSynced(myLock, await read(join(at, 'node_modules', '.package-lock.json')))
    if (at !== undefined) {
      const base = same ? undefined : await deps.baseFile('package-lock.json')
      found.npm = base !== undefined && base !== myLock ? 'behind' : !synced ? 'unsynced' : 'fresh'
    }
    const modules = join(repo, 'node_modules')
    const cloned =
      same && synced && !(await linksIntoMine(at!)) && deps.platform !== 'win32'
        ? (await deps.exec('cp', [...(deps.platform === 'darwin' ? ['-cR'] : ['-R', '--reflink=auto']), join(at!, 'node_modules'), modules], repo)).ok
        : false
    if (cloned) lines.push('- Node: node_modules is in place, cloned from my folder at the same lockfile; do not install again.')
    else {
      await rm(modules, { recursive: true, force: true })
      const installed = (await deps.exec('npm', ['ci', '--offline'], repo)).ok || (await deps.exec('npm', ['ci'], repo)).ok
      lines.push(installed ? '- Node: node_modules is in place, installed with `npm ci`; do not install again.' : '- Node: `npm ci` failed here; install what the tests need inside the run folder yourself.')
    }
  }

  if (lines.length > 0) await writeFile(join(folder, 'env.md'), `# Test environment the plugin prepared\n\n${lines.join('\n')}\n\nAnything not named here (other languages, tools, browsers) is left to you, inside the run folder.\n`)
  return found
}

// The stale folders after a run's findings for `repo`: a reason replaces its entry, and a fresh ecosystem removes the entry it had.
export function withFindings(stale: Record<string, StaleFolder> | undefined, repo: string, found: EnvFindings, at: number): Record<string, StaleFolder> {
  const next = { ...stale }
  for (const [ecosystem, reason] of Object.entries(found) as [Ecosystem, NonNullable<EnvFindings[Ecosystem]>][]) {
    if (reason !== 'fresh') next[repo] = { reason, ecosystem, at }
    else if (next[repo]?.ecosystem === ecosystem) delete next[repo]
  }
  return next
}

const tail = (out: string) => out.trim().split('\n').slice(-3).join(' ').slice(0, 400)
