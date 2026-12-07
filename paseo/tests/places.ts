import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPlaces } from '../server/places'

// git in three folders: a worktree named after its branch, its main checkout with an upstream remote, and a folder that is no checkout.
function folders() {
  const calls: string[] = []
  const answers: Record<string, Record<string, string>> = {
    '/wt/17351-name-label-limits': {
      'remote -v': 'origin\tgit@github.com:acme/web.git (fetch)\norigin\tgit@github.com:acme/web.git (push)',
      'rev-parse --path-format=absolute --git-common-dir': '/code/web/.git',
    },
    '/code/web': {
      'remote -v': 'origin\thttps://github.com/acme/web (fetch)\nupstream\thttps://github.com/up/web.git (fetch)',
      'rev-parse --path-format=absolute --git-common-dir': '/code/web/.git',
    },
    '/home/me': { 'remote -v': 'origin\tgit@github.com:me/dotfiles.git (fetch)', 'rev-parse --path-format=absolute --git-common-dir': '/home/me/.git' },
  }
  const git = async (cwd: string, args: string[]) => {
    calls.push(`${cwd}: ${args.join(' ')}`)
    return answers[cwd]?.[args.join(' ')]
  }
  return { git, calls, answers }
}

test("a workspace folder maps to the repositories its git remotes name and the main checkout it is a worktree of, read once", async () => {
  const { git, calls } = folders()
  const places = createPlaces({ git, home: '/home/me' })
  const out = await places(['/wt/17351-name-label-limits', '/code/web', '/tmp/notes', '/home/me'])
  assert.deepEqual(out, {
    '/wt/17351-name-label-limits': { repos: ['acme/web'], main: '/code/web' },
    '/code/web': { repos: ['acme/web', 'up/web'], main: '/code/web' },
  })
  const before = calls.length
  await places(['/wt/17351-name-label-limits', '/code/web'])
  assert.equal(calls.length, before)
})

test('a folder whose remotes could not be read is asked again next time', async () => {
  const { git, calls, answers } = folders()
  const places = createPlaces({ git, home: '/home/me' })
  assert.deepEqual(await places(['/code/api']), {})
  answers['/code/api'] = { 'remote -v': 'origin\tgit@github.com:acme/api.git (fetch)', 'rev-parse --path-format=absolute --git-common-dir': '/code/api/.git' }
  assert.deepEqual(await places(['/code/api']), { '/code/api': { repos: ['acme/api'], main: '/code/api' } })
  assert.equal(calls.filter(c => c.startsWith('/code/api: remote')).length, 2)
})
