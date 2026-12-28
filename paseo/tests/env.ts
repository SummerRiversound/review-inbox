import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { type Exec, prepareEnv, withFindings } from '../server/env'

const lock = (pkgs: Record<string, string>) => JSON.stringify({ name: 'app', lockfileVersion: 3, packages: { '': { name: 'app' }, ...Object.fromEntries(Object.entries(pkgs).map(([k, v]) => [`node_modules/${k}`, { version: v }])) } })
const LOCK = lock({ left: '1.0.0', right: '2.0.0' })
const OLD = lock({ left: '0.9.0', right: '2.0.0' })

// A run folder whose checkout holds `files`, and my folder of the repository holding `mine`.
function folders(files: Record<string, string>, mine: Record<string, string> = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'review-inbox-env-'))
  const my = mkdtempSync(join(tmpdir(), 'review-inbox-mine-'))
  const put = (root: string, all: Record<string, string>) => {
    for (const [path, text] of Object.entries(all)) {
      mkdirSync(join(root, path, '..'), { recursive: true })
      writeFileSync(join(root, path), text)
    }
  }
  put(join(folder, 'repo'), files)
  put(my, mine)
  return { folder, mine: my }
}

// Package managers that answer as `answers` says for each command line, and keep what they were asked.
function commands(answers: Record<string, { ok: boolean; out?: string }> = {}) {
  const calls: { line: string; cwd: string; env?: Record<string, string> }[] = []
  const exec: Exec = async (command, args, cwd, env) => {
    const line = [command, ...args].join(' ')
    calls.push({ line, cwd, ...(env ? { env } : {}) })
    const key = Object.keys(answers).find(k => line.startsWith(k))
    return { ok: key ? answers[key]!.ok : true, out: key ? (answers[key]!.out ?? '') : '' }
  }
  return { exec, calls, lines: () => calls.map(c => c.line) }
}
const deps = (exec: Exec, base?: string) => ({ exec, platform: 'darwin' as const, bases: ['main'], baseFile: async (): Promise<string | undefined> => base })

test('uv: a checkout with uv.lock gets its environment from the cache, offline, in the run folder, and env.md says how to use it', async () => {
  const { folder, mine } = folders({ 'uv.lock': 'x', 'pyproject.toml': 'x' })
  const run = commands()
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), { uv: 'fresh' })
  assert.deepEqual(run.calls, [{ line: 'uv sync --frozen --offline', cwd: join(folder, 'repo'), env: { UV_PROJECT_ENVIRONMENT: join(folder, 'venv') } }])
  assert.match(readFileSync(join(folder, 'env.md'), 'utf8'), new RegExp(`${join(folder, 'venv')}/bin/python -m pytest`))
})

test('uv: a package missing from the cache is downloaded, as this run may, and the cache is recorded stale', async () => {
  const { folder, mine } = folders({ 'uv.lock': 'x' })
  const run = commands({ 'uv sync --frozen --offline': { ok: false, out: "error: Failed to download `left==1.0`\n  Caused by: Network connectivity is disabled, but the requested data wasn't found in the cache" } })
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), { uv: 'cache' })
  assert.deepEqual(run.lines(), ['uv sync --frozen --offline', 'uv sync --frozen'])
  assert.match(readFileSync(join(folder, 'env.md'), 'utf8'), /environment is ready/)
})

test('uv: a failure other than the cache records nothing stale, and env.md leaves the install to the reviewer', async () => {
  const { folder, mine } = folders({ 'uv.lock': 'x' })
  const run = commands({ uv: { ok: false, out: 'spawn uv ENOENT' } })
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), {})
  assert.deepEqual(run.lines(), ['uv sync --frozen --offline'])
  assert.match(readFileSync(join(folder, 'env.md'), 'utf8'), /failed here; install what the tests need inside the run folder yourself/)
})

test('npm: the same lockfile as my folder, whose node_modules matches it, clones my node_modules and installs nothing', async () => {
  const { folder, mine } = folders({ 'package-lock.json': LOCK }, { 'package-lock.json': LOCK, 'node_modules/.package-lock.json': LOCK })
  const run = commands()
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), { npm: 'fresh' })
  assert.deepEqual(run.lines(), [`cp -cR ${join(mine, 'node_modules')} ${join(folder, 'repo', 'node_modules')}`])
  assert.match(readFileSync(join(folder, 'env.md'), 'utf8'), /node_modules is in place, cloned/)
  // Linux clones with reflink where the file system has it.
  const linux = commands()
  await prepareEnv({ ...deps(linux.exec), platform: 'linux' }, folder, mine)
  assert.deepEqual(linux.lines(), [`cp -R --reflink=auto ${join(mine, 'node_modules')} ${join(folder, 'repo', 'node_modules')}`])
})

test('npm: a clone that fails installs instead, offline first', async () => {
  const { folder, mine } = folders({ 'package-lock.json': LOCK }, { 'package-lock.json': LOCK, 'node_modules/.package-lock.json': LOCK })
  const run = commands({ cp: { ok: false }, 'npm ci --offline': { ok: false } })
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), { npm: 'fresh' })
  assert.deepEqual(run.lines().slice(1), ['npm ci --offline', 'npm ci'])
  assert.match(readFileSync(join(folder, 'env.md'), 'utf8'), /installed with `npm ci`/)
})

test("npm: my lockfile differs from the pull request's: install, and my folder is behind when it also differs from the base branch's", async () => {
  const { folder, mine } = folders({ 'package-lock.json': LOCK }, { 'package-lock.json': OLD, 'node_modules/.package-lock.json': OLD })
  const run = commands()
  assert.deepEqual(await prepareEnv(deps(run.exec, LOCK), folder, mine), { npm: 'behind' })
  assert.deepEqual(run.lines(), ['npm ci --offline'])
  // The pull request itself changes the lockfile: my folder matches the base branch, so it is fresh.
  assert.deepEqual(await prepareEnv(deps(commands().exec, OLD), folder, mine), { npm: 'fresh' })
  // The base branch's lockfile could not be read: behind is not checked.
  assert.deepEqual(await prepareEnv(deps(commands().exec), folder, mine), { npm: 'fresh' })
})

test('npm: my node_modules not matching my own lockfile: install, and my folder is recorded unsynced', async () => {
  const { folder, mine } = folders({ 'package-lock.json': LOCK }, { 'package-lock.json': LOCK, 'node_modules/.package-lock.json': OLD })
  const run = commands()
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), { npm: 'unsynced' })
  assert.deepEqual(run.lines(), ['npm ci --offline'])
  // A package installed that the lockfile does not list is out of sync too.
  const extra = folders({ 'package-lock.json': LOCK }, { 'package-lock.json': LOCK, 'node_modules/.package-lock.json': lock({ left: '1.0.0', right: '2.0.0', stray: '1.0.0' }) })
  assert.deepEqual(await prepareEnv(deps(commands().exec), extra.folder, extra.mine), { npm: 'unsynced' })
})

test('npm: optional packages npm leaves out on this machine do not make my folder unsynced, and it is cloned; a required one missing does', async () => {
  const entry = (extra: object) => JSON.stringify({ lockfileVersion: 3, packages: { '': {}, 'node_modules/left': { version: '1.0.0' }, 'node_modules/@esbuild/linux-x64': { version: '0.28.2', os: ['linux'], ...extra } } })
  const installed = JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/left': { version: '1.0.0' } } })
  for (const [extra, found, command] of [[{ optional: true }, 'fresh', 'cp -cR'], [{}, 'unsynced', 'npm ci --offline']] as const) {
    const { folder, mine } = folders({ 'package-lock.json': entry(extra) }, { 'package-lock.json': entry(extra), 'node_modules/.package-lock.json': installed })
    const run = commands()
    assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), { npm: found })
    assert.equal(run.lines().length, 1)
    assert.ok(run.lines()[0]!.startsWith(command), run.lines()[0])
  }
  // An optional package installed at another version is out of sync.
  const other = folders({ 'package-lock.json': entry({ optional: true }) }, { 'package-lock.json': entry({ optional: true }), 'node_modules/.package-lock.json': lock({ left: '1.0.0', '@esbuild/linux-x64': '0.27.0' }) })
  assert.deepEqual(await prepareEnv(deps(commands().exec), other.folder, other.mine), { npm: 'unsynced' })
})

test('npm: in a stack, my folder is behind only when its lockfile differs from that of every branch down the stack', async () => {
  const { folder, mine } = folders({ 'package-lock.json': LOCK }, { 'package-lock.json': OLD, 'node_modules/.package-lock.json': OLD })
  const found = (locks: Record<string, string | undefined>) => prepareEnv({ ...deps(commands().exec), bases: Object.keys(locks), baseFile: async (_, branch) => locks[branch] }, folder, mine)
  assert.deepEqual(await found({ 'feat/a': LOCK, main: OLD }), { npm: 'fresh' })
  // A release pull request open from develop to master: my folder is on develop.
  assert.deepEqual(await found({ develop: OLD, master: LOCK }), { npm: 'fresh' })
  assert.deepEqual(await found({ 'feat/a': LOCK, main: LOCK }), { npm: 'behind' })
  // One that could not be read may be the one my folder matches.
  assert.deepEqual(await found({ 'feat/a': undefined, main: LOCK }), { npm: 'fresh' })
  assert.deepEqual(await found({}), { npm: 'fresh' })
})

test('npm: a workspace link in my node_modules into my own folder is not cloned, since it would test my code: install', async () => {
  const { folder, mine } = folders({ 'package-lock.json': LOCK }, { 'package-lock.json': LOCK, 'node_modules/.package-lock.json': LOCK, 'packages/ui/index.js': '' })
  mkdirSync(join(mine, 'node_modules', '@app'), { recursive: true })
  symlinkSync('../../packages/ui', join(mine, 'node_modules', '@app', 'ui'))
  const run = commands()
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), { npm: 'fresh' })
  assert.deepEqual(run.lines(), ['npm ci --offline'])
})

test('without a lockfile it knows, nothing is prepared and no env.md is written', async () => {
  const { folder, mine } = folders({ 'Cargo.lock': 'x', 'requirements.txt': 'x' })
  const run = commands()
  assert.deepEqual(await prepareEnv(deps(run.exec), folder, mine), {})
  assert.deepEqual(run.calls, [])
  assert.equal(existsSync(join(folder, 'env.md')), false)
})

test('a stale reason replaces its repository entry, and a fresh run of that ecosystem removes it', () => {
  const stale = withFindings({ 'o/x': { reason: 'cache', ecosystem: 'uv', at: 1 } }, 'o/r', { npm: 'behind' }, 5)
  assert.deepEqual(stale, { 'o/x': { reason: 'cache', ecosystem: 'uv', at: 1 }, 'o/r': { reason: 'behind', ecosystem: 'npm', at: 5 } })
  assert.deepEqual(withFindings(stale, 'o/r', { uv: 'fresh' }, 6)['o/r'], { reason: 'behind', ecosystem: 'npm', at: 5 })
  assert.deepEqual(withFindings(stale, 'o/r', { npm: 'fresh' }, 6), { 'o/x': { reason: 'cache', ecosystem: 'uv', at: 1 } })
})
