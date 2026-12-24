import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startEach, type EachJob, type EachPaseo } from '../shared/each'
import { canCheckOut } from '../shared/link'

const job = (repo: string, number: number, title = `Change ${number}`): EachJob => ({ repo, number, title, folder: `/x/${repo.split('/')[1]}`, request: dir => `Review ${repo}#${number} in ${dir}` })

// A Paseo that keeps what was asked of it; a pull request in `noFolder` or `noAgent` fails at that step.
function fakePaseo({ noFolder = [] as number[], noAgent = [] as number[] } = {}) {
  const log: string[] = []
  const agents: Record<string, unknown>[] = []
  const paseo: EachPaseo = {
    workspaces: {
      create: async ({ title, source }) => {
        const n = source.checkoutSource.number
        log.push(`folder ${n}`)
        await new Promise(resolve => setTimeout(resolve, 5))
        if (noFolder.includes(n)) throw new Error('Pull request not found\nquery PullRequest { … }')
        log.push(`folder ${n} ready`)
        return {
          directory: `/wt/${n}`,
          agents: {
            create: async options => {
              if (noAgent.includes(n)) throw new Error(`Provider is not configured ${'x'.repeat(200)}`)
              agents.push({ ...options, workspace: title, source })
              return { id: `agent-${n}` }
            },
          },
          archive: async () => log.push(`archived ${n}`),
        }
      },
    },
  }
  return { paseo, log, agents }
}
const config = { provider: 'claude/sonnet' }

test('each pull request gets an agent of its own, started on its request in a new worktree with that pull request checked out', async () => {
  const { paseo, agents } = fakePaseo()
  const shown: string[] = []
  const failed = await startEach(paseo, config, [job('acme/web', 1), job('acme/web', 2), job('acme/api', 7)], id => shown.push(id))
  assert.deepEqual(failed, [])
  assert.deepEqual(agents.map(a => [a.title, a.workspace, a.prompt]), [
    ['web#1 Change 1', 'web#1 Change 1', 'Review acme/web#1 in /wt/1'],
    ['web#2 Change 2', 'web#2 Change 2', 'Review acme/web#2 in /wt/2'],
    ['api#7 Change 7', 'api#7 Change 7', 'Review acme/api#7 in /wt/7'],
  ])
  assert.deepEqual(agents[2]!.source, { kind: 'worktree', cwd: '/x/api', action: 'checkout', checkoutSource: { kind: 'change_request', number: 7 } })
  assert.deepEqual(agents[2]!.config, config)
  // Only the first is brought to the screen.
  assert.deepEqual(shown, ['agent-1'])
})

test('the worktrees are made one after another, as two made at once in one repository can take the same branch name', async () => {
  const { paseo, log } = fakePaseo()
  await startEach(paseo, config, [job('acme/web', 1), job('acme/web', 2)], () => undefined)
  assert.deepEqual(log, ['folder 1', 'folder 1 ready', 'folder 2', 'folder 2 ready'])
})

test('one that cannot open does not stop the others, is named with the first line of why, and leaves no empty worktree behind', async () => {
  const { paseo, log, agents } = fakePaseo({ noFolder: [1], noAgent: [2] })
  const shown: string[] = []
  const failed = await startEach(paseo, config, [job('acme/web', 1), job('acme/web', 2), job('acme/web', 3)], id => shown.push(id))
  assert.deepEqual(failed[0], { name: 'web#1', message: 'Pull request not found' })
  // A long line is cut, as it goes in a toast.
  assert.equal(failed[1]!.name, 'web#2')
  assert.match(failed[1]!.message, /^Provider is not configured x+…$/)
  assert.equal(failed[1]!.message.length, 101)
  assert.deepEqual(agents.map(a => a.title), ['web#3 Change 3'])
  assert.deepEqual(log.filter(line => line.startsWith('archived')), ['archived 2'])
  assert.deepEqual(shown, ['agent-3'])
})

test('a title over the 200 characters Paseo takes is cut', async () => {
  const { paseo, agents } = fakePaseo()
  await startEach(paseo, config, [job('acme/web', 1, 'x'.repeat(256))], () => undefined)
  assert.equal((agents[0]!.title as string).length, 200)
})

test('a pull request is checked out only from a folder that holds its repository, since its number means another one elsewhere', () => {
  const places = { '/wt/fix': { repos: ['acme/api'], main: '/x/api' }, '/x/web': { repos: ['acme/web'], main: '/x/web' } }
  assert.equal(canCheckOut('acme/api', '/x/api', {}, places), true)
  assert.equal(canCheckOut('Acme/API', '/x/api/', {}, places), true)
  assert.equal(canCheckOut('acme/api', '/x/web', {}, places), false)
  assert.equal(canCheckOut('acme/api', '/x/elsewhere', {}, places), false)
  // The folder repoPaths names for it is mine to vouch for.
  assert.equal(canCheckOut('acme/api', '/x/elsewhere', { 'acme/api': '/x/elsewhere' }, places), true)
})
