import type { Places } from '../shared/link'
import { mainCheckout, repoOf } from '../shared/sessions'

export type PlacesDeps = {
  // git's output in that folder, undefined when it fails.
  git: (cwd: string, args: string[]) => Promise<string | undefined>
  home: string
}

// Which GitHub repositories each Paseo workspace folder holds, by its git remotes, and its main checkout, as the drawer remembers a session's
// folder: a worktree counts as its main checkout. A folder with no GitHub remote, a bare repository or my home folder maps nothing.
// An answer is kept for the daemon's life, as a folder's remotes rarely change; one that failed is asked again next time.
export function createPlaces({ git, home }: PlacesDeps) {
  const known = new Map<string, Promise<Places[string] | undefined>>()
  const read = async (dir: string): Promise<Places[string] | undefined> => {
    const remotes = await git(dir, ['remote', '-v'])
    const repos = [...new Set((remotes ?? '').split('\n').flatMap(line => repoOf(line.split(/\s+/)[1] ?? '') ?? []))]
    if (repos.length === 0) return undefined
    const common = await git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
    const main = common === undefined ? undefined : mainCheckout(common, home)
    return main === undefined ? undefined : { repos, main }
  }
  const of = (dir: string) => {
    let answer = known.get(dir)
    if (answer === undefined) {
      answer = read(dir)
      known.set(dir, answer)
      void answer.then(place => place === undefined && known.delete(dir), () => known.delete(dir))
    }
    return answer
  }
  return async (dirs: string[]): Promise<Places> => {
    const unique = [...new Set(dirs)]
    const found = await Promise.all(unique.map(dir => of(dir).catch(() => undefined)))
    return Object.fromEntries(unique.flatMap((dir, n) => (found[n] ? [[dir, found[n]]] : [])))
  }
}
