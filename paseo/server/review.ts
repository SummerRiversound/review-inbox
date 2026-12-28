/// <reference types="node" />
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import {
  autoStates,
  type AutoSettings,
  carried,
  CONTEXT_FILES,
  contentKey,
  decisionPrompt,
  contextArgs,
  createArgs,
  createInput,
  deleteReviewArgs,
  diffArgs,
  ELSEWHERE_MS,
  filesArgs,
  type GhComment,
  type GhReview,
  isLockPath,
  isTooBig,
  jsonLines,
  LENSES,
  lensPrompt,
  NO_RUN,
  lockMs,
  lockArgs,
  lockPath,
  markLenses,
  MAX_ATTEMPTS,
  MAX_FILES,
  mergeLenses,
  type OpenPr,
  myReview,
  nextJob,
  parseReview,
  parseSeverityNames,
  placeFindings,
  type PrFile,
  readLock,
  replacesPending,
  reviewBody,
  reviewBodyArgs,
  reviewCommentsArgs,
  reviewerPrompt,
  reviewerRules,
  type ReviewerTools,
  reviewProblem,
  reviewsArgs,
  ruleDocPaths,
  runName,
  siblingRepos,
  askableRepos,
  sinceArgs,
  stackOf,
  STACK_FILE,
  startedToday,
  trackHeads,
  verifierPrompt,
} from '../shared/autoreview'
import { isAuto, isClaude } from '../shared/models'
import { type AutoAction, autoPost, checksHead, headArgs, writeArgs } from '../shared/direct'
import type { Gh } from '../shared/fetch'
import { type Language, MESSAGES } from '../shared/i18n'
import { itemKey } from '../shared/inbox'
import { mappedPath, parseRepoPaths } from '../shared/sessions'
import { parseSchedule } from '../shared/schedule'
import { type InboxConfig, skillNames } from '../shared/settings'
import type { AutoJob, AutoResult, AutoReviewFile, InboxFile, InboxItem, PostedReview, RunRequest } from '../shared/types'
import { type Exec, prepareEnv, withFindings } from './env'
import { answerReads, parseReadRequest, parseRunRequest } from './requests'

// One review run handed to an agent: its answer, the last message of its turn, or why there is none.
// `check` says why an answer cannot stand, so the reviewer can correct it before its turn ends; `outOfTurns` and `outOfTime` say which limit stopped it.
export type Reviewer = (run: {
  folder: string
  system: string
  prompt: string
  title: string
  provider: string
  // The model's thinking level; empty keeps the model's own.
  thinking: string
  tools: RunTools
  // With every tool, start in the mode that asks nothing.
  skipApprovals: boolean
  maxTurns: number
  maxMinutes: number
  check: (answer: AutoResult) => string | undefined
  // Called with each answer the reviewer ends a turn on: a follow-up to send the same reviewer, which goes on, or undefined when that answer stands.
  followUp: (answer: string) => Promise<string | undefined>
  // Aborted when the PR got new commits, closed or stopped asking for me: the reviewer stops and gives no answer.
  signal: AbortSignal
}) => Promise<{ answer: string } | { error: string; outOfTurns?: true; outOfTime?: true }>

export type ReviewDeps = {
  gh: Gh
  // Runs git in a folder, with `env` over the daemon's; false when it fails.
  git: (cwd: string, args: string[], env?: Record<string, string>) => Promise<boolean>
  env: (githubUser: string) => Promise<Record<string, string>>
  config: () => Promise<InboxConfig>
  loadInbox: (config: InboxConfig) => Promise<InboxFile | undefined>
  loadAuto: (config: InboxConfig) => Promise<AutoReviewFile | undefined>
  saveAuto: (config: InboxConfig, file: AutoReviewFile) => Promise<void>
  runsDir: string
  // Where the inbox keeps its own copy of each repository I have no folder for, kept between runs.
  clonesDir: string
  reviewer: Reviewer
  // The provider/model a review runs on, from the reviewer setting it asks for, as it stands now; throws why none can run.
  pickModel: (wanted: string) => Promise<string>
  // The folder of a skill the settings name, or undefined when it is not installed.
  skill: (name: string) => Promise<string | undefined>
  now: () => number
  // The language setting as read on this machine: what the reviewer writes in and its messages.
  language: (config: InboxConfig) => Language
  // Runs the package managers that prepare a review's test environment, under a time limit.
  exec: Exec
  // Says a run finished, as the drawer's toast does; left out where the host cannot notify.
  announce?: (item: InboxItem, text: string) => Promise<unknown>
  // How I usually sound, as learned from my own review comments; undefined while none is learned.
  style?: (config: InboxConfig) => Promise<string | undefined>
}

// The mod's auto-review settings from this plugin's.
export const autoSettings = (config: InboxConfig): AutoSettings => ({ isOn: config.autoReview, daily: config.daily ?? undefined, large: config.large, backlog: config.backlog, settleMs: config.settleMinutes * 60_000, hours: { text: config.hours, entries: parseSchedule(config.hours) ?? [] } })

// A press on a review card: one of the pending review's writes, or `run`, Try again and the start of a card auto review left alone.
export type CardAction = { key: string; action: AutoAction | 'run'; sha: string }

// What a finished, failed or skipped run leaves on its job; the run's own fields are cleared.
// `refused` is why the post the settings ask for did not go out.
type Outcome = Pick<AutoJob, 'status' | 'attempts' | 'error' | 'outOfTurns' | 'reviewId' | 'result' | 'staleFrom' | 'contentKey' | 'carriedFrom' | 'prev' | 'elsewhere' | 'permission' | 'checkout'> & {
  posted?: PostedReview
  refused?: string
}
const IDLE: Partial<AutoJob> = { status: undefined, startedAt: undefined, error: undefined, outOfTurns: undefined, staleFrom: undefined, lock: undefined, checkout: undefined, elsewhere: undefined }
// A run asked for by hand, as the drawer's runAuto asks: it skips the wait, the size limit and the daily limit for this head only, and starts afresh.
const BY_HAND: Partial<AutoJob> = { ...IDLE, manual: true, attempts: 0, reviewId: undefined, prev: undefined }
// The tools one run gets, and the settings as that run reads them.
export type RunTools = 'read' | 'all'
type RunConfig = Omit<InboxConfig, 'tools'> & { tools: RunTools }

// All tools runs the PR's code under my own setup, only on a press on the card for this very head; any other run reads only.
export const toolsFor = (config: InboxConfig, job: AutoJob, head: string): RunTools => (config.tools === 'all' && job.approvedHead === head ? 'all' : 'read')
// What a run holds outside its folder while it runs: my 👀 on the PR and the worktree in my checkout.
type Held = Pick<AutoJob, 'lock' | 'checkout'>

// Run requests, and runs a daemon left when it stopped, whose job a new head, a closed PR or a withdrawn request took away: what they
// hold (folder, worktree, 👀) is no longer waited for.
const droppedRuns = (before: AutoReviewFile, after: AutoReviewFile): [string, AutoJob][] =>
  Object.entries(before.jobs).filter(([key, job]) => (job.permission !== undefined || job.status === 'running') && after.jobs[key]?.headSha !== job.headSha)

// The checkout a run folder's worktree belongs to, from the gitdir line git writes in it; undefined when the folder holds no worktree.
const worktreeOwner = async (folder: string) => {
  const gitdir = /^gitdir: (.+)$/m.exec(await readFile(join(folder, 'repo', '.git'), 'utf8').catch(() => ''))?.[1]
  return gitdir === undefined ? undefined : dirname(dirname(gitdir.trim()))
}
// The base branch pr.json names and those stack.json names below it, nearest first; none when pr.json does not name one.
const basesOf = async (folder: string): Promise<string[]> => {
  const json = async (name: string) => JSON.parse(await readFile(join(folder, name), 'utf8'))
  const base: unknown = await json('pr.json').then(pr => pr.baseRefName, () => undefined)
  if (typeof base !== 'string' || !base) return []
  return [base, ...(await json('stack.json').then(stack => stack.bases ?? [], () => []))]
}

// A reviewer stopped by its turn limit: the same limit would stop it again, so it is not tried once more.
class OutOfTurns extends Error {}

// The first lines of every task: nobody answers a permission request here, so the run folder is where to look.
const runFolderFirst = (folder: string, tools: RunTools) =>
  tools === 'all'
    ? `Nobody can answer a permission request in this run. Read the run folder ${folder} first; it holds what GitHub has on this pull request.`
    : `Nobody can answer a permission request in this run, and you can only read files in the run folder ${folder}. Read it first; it holds what GitHub has on this pull request.`

// Claude answers through the submit tool; another provider has no Paseo tools while held to reading, so it answers in its last message.
const rulesFor = (reviewer: string, tools: RunTools): ReviewerTools =>
  isClaude(reviewer.slice(0, reviewer.indexOf('/'))) ? (tools === 'all' ? 'daemon-all' : 'daemon') : tools === 'all' ? 'daemon-all-text' : 'daemon-sandbox'

// At most this many GitHub reads at once while the run folder is filled.
const AT_ONCE = 8
async function inTurns<T>(tasks: (() => Promise<T>)[]): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < tasks.length; i += AT_ONCE) out.push(...(await Promise.all(tasks.slice(i, i + AT_ONCE).map(t => t()))))
  return out
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
export const contentArgs = (repo: string, path: string, head: string) => ['api', '-H', 'Accept: application/vnd.github.raw', `repos/${repo}/contents/${encodePath(path)}?ref=${head}`]
export const openPrsArgs = (repo: string) => ['pr', 'list', '--repo', repo, '--state', 'open', '--limit', '200', '--json', 'number,title,url,baseRefName,headRefName']
export const myCommentsArgs = (repo: string, number: number, login: string) => [
  'api',
  '--paginate',
  `repos/${repo}/pulls/${number}/comments`,
  '--jq',
  `.[] | select(.user.login == ${JSON.stringify(login)}) | {url: .html_url, path, line: (.line // .original_line), conclusion: (.body | split("\\n")[0])} | tojson`,
]
// The lower pull requests of a stack whose comments of mine are read: the nearest ones.
const STACK_READS = 5
// The failed GitHub Actions jobs at the head whose logs are read, and how much of each log's end is kept.
const CI_LOGS = 5
const CI_LOG_BYTES = 64_000
export const failedJobsArgs = (repo: string, head: string) => [
  'api',
  `repos/${repo}/commits/${head}/check-runs`,
  '--jq',
  '[.check_runs[] | select(.conclusion == "failure" or .conclusion == "timed_out") | {id, name, app: .app.slug}]',
]
// gh refuses to print a log with terminal colours unless allowed; they are dropped here, with the other control characters.
const logArgs = (repo: string, job: number) => ['api', '--allow-escape-sequences', `repos/${repo}/actions/jobs/${job}/logs`]
const plainText = (text: string) => text.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
// The rule files I list, at most this many, each cut to this many bytes.
const RULE_FILES = 10
const RULE_FILE_BYTES = 64_000

// The mod's auto review, run by the Paseo daemon: one review at a time, under the daily limit, by an agent
// that has every tool of the person's setup. The plugin, not the agent, makes the pending review.
export function createAutoReview(deps: ReviewDeps) {
  let isRunning = false
  // Run folders no job names are removed once, at the first step that reads the lists whole.
  let swept = false
  // The run going now, stopped when its PR gets new commits, closes or stops asking for me.
  let current: { key: string; head: string; stop: AbortController } | undefined

  // Every read-change-write of the state file, the scheduler's and a card's, runs one after another, so neither loses the other's write.
  // Nothing in one waits on GitHub or the reviewer.
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(change: () => Promise<T>): Promise<T> => {
    const out = queue.then(change)
    queue = out.catch(() => undefined)
    return out
  }
  // Read, changed and written whole; `change` answering undefined writes nothing.
  const edit = (config: InboxConfig, change: (file: AutoReviewFile) => AutoReviewFile | undefined) =>
    serial(async () => {
      const next = change((await deps.loadAuto(config)) ?? { jobs: {} })
      if (next) await deps.saveAuto(config, next)
      return next
    })
  // Only while the job is still that head's: a new head replaces the job, and a run of the old one must not write into it.
  const setJob = (config: InboxConfig, key: string, head: string, fields: Partial<AutoJob>) =>
    edit(config, file => {
      const job = file.jobs[key]
      return job?.headSha === head ? { ...file, jobs: { ...file.jobs, [key]: { ...job, ...fields } } } : undefined
    })

  const unlock = async (held: Held, env: Record<string, string>) => {
    if (held.lock && isLockPath(held.lock)) await deps.gh(['api', '-X', 'DELETE', held.lock], env).catch(() => undefined)
  }
  // The 👀 comes off first, so my other machines may review the PR; then the worktree, so my checkout forgets it; then the folder.
  const removeRun = async (folder: string, held: Held, env: Record<string, string>) => {
    await unlock(held, env)
    if (held.checkout) await deps.git(held.checkout, ['worktree', 'remove', '--force', join(folder, 'repo')])
    await rm(folder, { recursive: true, force: true })
  }

  // My 👀 on the PR, added now or taken over from a machine that stopped mid-review; no path when the repository takes no reactions, and the run goes ahead.
  const takeLock = async (item: InboxItem, maxMinutes: number, env: Record<string, string>): Promise<{ path?: string } | { elsewhere: number }> => {
    const add = async () => readLock(await deps.gh(lockArgs(item), env).catch(() => ''))
    let lock = await add()
    if (lock && !lock.isNew && deps.now() - lock.createdAt > lockMs(maxMinutes)) {
      // shortcut: two machines taking over the same stale 👀 at once both review; it needs a machine to stop mid-review first
      await deps.gh(['api', '-X', 'DELETE', lockPath(item, lock.id)], env).catch(() => undefined)
      lock = await add()
    }
    if (lock && !lock.isNew) return { elsewhere: lock.createdAt }
    return lock ? { path: lockPath(item, lock.id) } : {}
  }

  // The inbox's own copy of a repository I have no folder for: history and trees only, each file fetched as a checkout needs it,
  // signed in through gh as the inbox's other calls are. Undefined when git cannot make it.
  const copyOf = async (repo: string, env: Record<string, string>): Promise<string | undefined> => {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.split('/').includes('..')) return undefined
    const path = join(deps.clonesDir, repo)
    if (existsSync(join(path, 'HEAD'))) return path
    await mkdir(path, { recursive: true })
    const steps = [['init', '--quiet', '--bare'], ['config', 'credential.helper', ''], ['config', '--add', 'credential.helper', '!gh auth git-credential'], ['remote', 'add', 'origin', `https://github.com/${repo}.git`]]
    for (const args of steps) if (!(await deps.git(path, args, env))) return void (await rm(path, { recursive: true, force: true }))
    return path
  }

  // The head checked out inside the run folder: from my folder in repoPaths, else from the inbox's own copy; undefined leaves the files GitHub gives.
  // shortcut: a repository whose files take over git's two minutes to fetch falls back to the files GitHub gives; give git a longer limit if that shows up.
  const addCheckout = async (config: RunConfig, item: InboxItem, folder: string, env: Record<string, string>): Promise<string | undefined> => {
    // Detached: nothing in the checkout changes but its list of worktrees. A reviewer held to the run folder gets links as plain files,
    // so a link the pull request adds cannot point it at a file outside.
    const links = config.tools === 'all' ? [] : ['-c', 'core.symlinks=false']
    const into = join(folder, 'repo')
    const checkOut = async (path: string, fetch: string[]) =>
      (await deps.git(path, fetch, env)) && (await deps.git(path, [...links, 'worktree', 'add', '--detach', into, item.headSha], env)) ? path : undefined
    const mine = mappedPath(item.repo, parseRepoPaths(config.repoPaths), homedir())
    const fromMine = mine !== undefined && existsSync(mine) ? await checkOut(mine, ['fetch', '--quiet', 'origin', `pull/${item.number}/head`]) : undefined
    if (fromMine) return fromMine
    await rm(into, { recursive: true, force: true })
    const copy = await copyOf(item.repo, env)
    return copy && checkOut(copy, ['fetch', '--quiet', '--filter=blob:none', 'origin', `pull/${item.number}/head`])
  }

  // My pending review moved from an older commit with the same content: read as it is now (my edits on GitHub kept), deleted, made again on the head.
  const carry = async (item: InboxItem, prev: NonNullable<AutoJob['prev']>, files: PrFile[], env: Record<string, string>): Promise<Outcome> => {
    const body = (await deps.gh(reviewBodyArgs(item, prev.reviewId), env)).replace(/\n$/, '')
    const comments = jsonLines<GhComment>(await deps.gh(reviewCommentsArgs(item, prev.reviewId), env))
    const create = (head: string) => {
      const review = carried(body, comments, prev.headSha, head)
      return deps.gh(createArgs(item), env, createInput(head, review.body, review.comments))
    }
    // GitHub takes no second pending review, so the old one goes first; a refused create puts it back where it was.
    await deps.gh(deleteReviewArgs(item, prev.reviewId), env)
    const id = await create(item.headSha).catch(async (error: unknown) => {
      await create(prev.headSha).catch(() => undefined)
      throw error
    })
    return { status: 'done', reviewId: Number(id.trim()), contentKey: contentKey(files), carriedFrom: prev.headSha, prev: undefined, ...(prev.result ? { result: prev.result } : {}) }
  }

  const run = async (config: RunConfig, item: InboxItem, job: AutoJob, signal: AbortSignal, inbox?: InboxFile): Promise<Outcome> => {
    const { prev, permission } = job
    const isManual = job.manual === true
    const approved = job.approvedHead === item.headSha
    // The review that follows my decision on a run request, which may not ask to run again.
    const decided = permission?.decision
    const m = MESSAGES[deps.language(config)]
    const key = itemKey(item)
    const head = item.headSha
    const env = await deps.env(config.githubUser)
    const login = (await deps.gh(['api', 'user', '--jq', '.login'], env)).trim()
    const mine = async () => myReview(jsonLines<GhReview>(await deps.gh(reviewsArgs(item), env)), login, head)
    // The inbox can be a refresh behind: a head that already moved waits, uncounted, for the new head's job instead of a review of old code.
    if ((await deps.gh(headArgs(item), env)).trim() !== head) return { status: undefined }
    // GitHub is asked first: another machine, or the mod, may have reviewed this head already. No model call either way.
    const before = await mine()
    const files = jsonLines<PrFile>(await deps.gh(filesArgs(item), env))
    // My pending review on an older commit: carried when the content is unchanged; else, under an auto post setting, the one the
    // auto review left there is deleted and this head reviewed and posted; else the card offers Review again.
    if (before?.kind === 'pending' && before.commit !== head) {
      if (prev?.reviewId === before.id && prev.contentKey === contentKey(files)) return await carry(item, prev, files, env)
      if (!replacesPending(config.post, prev, before)) return { status: 'stale', reviewId: before.id, staleFrom: before.commit }
      // GitHub takes one pending review a PR, so the one the older commit stopped goes before this head is reviewed.
      await deps.gh(deleteReviewArgs(item, before.id), env)
    } else if (before) return { status: 'done', ...(before.kind === 'pending' ? { reviewId: before.id } : {}) }

    // Another machine of mine, or the mod, reviews it: looked at again in a few minutes, uncounted.
    const lock = await takeLock(item, config.maxMinutes, env)
    if ('elsewhere' in lock) return { status: undefined, elsewhere: { since: lock.elsewhere, until: deps.now() + ELSEWHERE_MS } }
    const folder = join(deps.runsDir, runName(key, head))
    // The folder a run request left, read as it is; one that is gone is filled again.
    const kept = decided !== undefined && existsSync(folder)
    // Kept on the job before anything can fail, so a daemon that stops mid-run takes it off at its next start.
    let held: Held = { ...(lock.path ? { lock: lock.path } : {}), ...(kept && job.checkout ? { checkout: job.checkout } : {}) }
    // Set when the reviewer asks to run code: the folder and worktree stay for the review that follows my decision.
    let waits = false
    // Everything the reviewer reads, written into the run folder before it starts.
    const fill = async () => {
      await mkdir(folder, { recursive: true })
      const checkout = await addCheckout(config, item, folder, env)
      if (checkout) await setJob(config, key, head, (held = { ...held, checkout }))
      await writeFile(join(folder, 'pr.diff'), await deps.gh(diffArgs(item), env))
      if (item.reviewedSha && item.reviewedSha !== head) await writeFile(join(folder, 'since.diff'), await deps.gh(sinceArgs(item, item.reviewedSha, head), env))
      // What GitHub will not give is left out; the review goes ahead on the rest.
      const asks = contextArgs(item, head)
      const context = (
        await Promise.all(CONTEXT_FILES.map(({ name }) => deps.gh(asks[name], env).then(async text => (await writeFile(join(folder, name), text), [name]), () => [])))
      ).flat()
      // Without a checkout, the changed files and the rule documents at the head, read one by one: a shallow fetch.
      const description = await readFile(join(folder, 'description.md'), 'utf8').catch(() => '')
      const wanted = checkout ? [] : [...new Set([...files.slice(0, MAX_FILES).map(f => f.filename), ...ruleDocPaths(await readFile(join(folder, 'pr.diff'), 'utf8'), description)])]
      await inTurns(
        wanted
          .filter(path => !path.split('/').includes('..'))
          .map(path => async () => {
            const text = await deps.gh(contentArgs(item.repo, path, head), env).catch(() => undefined)
            if (text === undefined) return false
            await mkdir(dirname(join(folder, 'repo', path)), { recursive: true })
            await writeFile(join(folder, 'repo', path), text)
            return true
          }),
      )
      // The stack this pull request is part of, with my comments on the ones below it, so a shared cause is raised once.
      await (async () => {
        const open = JSON.parse(await deps.gh(openPrsArgs(item.repo), env)) as OpenPr[]
        const { below, above } = stackOf(open, item.number)
        if (below.length + above.length === 0) return
        const card = ({ number, title, url }: OpenPr) => ({ number, title, url })
        const lower = await inTurns(
          below.slice(0, STACK_READS).map(pr => async () => ({ ...card(pr), myComments: jsonLines(await deps.gh(myCommentsArgs(item.repo, pr.number, login), env).catch(() => '')) })),
        )
        await writeFile(join(folder, 'stack.json'), JSON.stringify({ below: lower, above: above.map(card), bases: below.map(pr => pr.baseRefName) }, null, 2))
      })().catch(() => undefined)
      // The ends of the logs of the GitHub Actions jobs that failed at the head, where most failures print.
      await (async () => {
        const failed = (JSON.parse(await deps.gh(failedJobsArgs(item.repo, head), env)) as { id: number; name: string; app: string }[]).filter(j => j.app === 'github-actions')
        await inTurns(
          failed.slice(0, CI_LOGS).map(ci => async () => {
            const log = plainText(await deps.gh(logArgs(item.repo, ci.id), env).catch(() => ''))
            if (!log) return
            await mkdir(join(folder, 'ci-logs'), { recursive: true })
            await writeFile(join(folder, `ci-logs/${ci.name.replace(/[^\w.-]+/g, '-')}.log`), log.slice(-CI_LOG_BYTES))
          }),
        )
      })().catch(() => undefined)
      // The rule files I list; one that is not there is left out.
      await Promise.all(
          config.ruleFiles
            .split(',')
            .map(p => p.trim().replace(/^~(?=\/|$)/, homedir()))
            .filter(Boolean)
            .slice(0, RULE_FILES)
            .map(async (from, i) => {
              const text = await readFile(from, 'utf8').catch(() => undefined)
              if (text === undefined) return
              await mkdir(join(folder, 'rules'), { recursive: true })
              await writeFile(join(folder, `rules/${i}-${basename(from)}`), text.slice(0, RULE_FILE_BYTES))
            }),
      )
    }
    // With every tool and a checkout, the test environment is made before the reviewer starts; a failure leaves it to the reviewer.
    const prepare = async () => {
      const mine = mappedPath(item.repo, parseRepoPaths(config.repoPaths), homedir())
      const baseFile = async (path: string, branch: string) => deps.gh(contentArgs(item.repo, path, branch), env).catch(() => undefined)
      const found = await prepareEnv({ exec: deps.exec, platform: process.platform, bases: await basesOf(folder), baseFile }, folder, mine)
      if (Object.keys(found).length > 0) await edit(config, file => ({ ...file, staleFolders: withFindings(file.staleFolders, item.repo, found, deps.now()) }))
    }
    try {
      await setJob(config, key, head, { ...held, contentKey: contentKey(files) })
      if (!kept) await fill()
      if (config.tools === 'all' && held.checkout) await prepare().catch((error: unknown) => console.error(`[review-inbox] test environment for ${key} failed:`, error))
      // What the reviewer is told is read from the folder, so a review that follows a run request is told the same.
      const listed = async (dir: string) => (await readdir(join(folder, dir)).catch(() => [] as string[])).sort().map(name => `${dir}/${name}`)
      const names = parseSeverityNames(config.severityNames, m.auto.severities)
      const check = (answer: AutoResult) => reviewProblem(answer, names)
      const instructions = config.instructions.trim()
      const style = await deps.style?.(config).catch(() => undefined)
      // My folders of the owner's other repositories, told only to a reviewer that may read outside its run folder.
      const mapped = parseRepoPaths(config.repoPaths)
      const repos =
        config.tools === 'all'
          ? siblingRepos(item.repo, {}, mapped).flatMap(repo => {
              const path = mappedPath(repo, mapped, homedir())
              return path !== undefined && existsSync(path) ? [{ repo, path }] : []
            })
          : []
      const askable = askableRepos(item.repo, [...(inbox?.items ?? []), ...(inbox?.mine ?? []), ...(inbox?.issues ?? [])], mapped)
      const facts = {
        folder,
        hasCheckout: held.checkout !== undefined,
        hasFiles: held.checkout === undefined && existsSync(join(folder, 'repo')),
        context: [...CONTEXT_FILES, STACK_FILE].map(f => f.name).filter(name => existsSync(join(folder, name))),
        ciLogs: await listed('ci-logs'),
        ownerRules: await listed('rules'),
        repos,
        // A reviewer held to reading gets no folder, only the names of the owner's repositories it may ask for files from.
        ...(config.tools === 'all' ? {} : { askable }),
        language: m.model.language,
        severities: names,
        ...(instructions ? { instructions } : {}),
        ...(style ? { style } : {}),
      }
      // The reviewer has no skills of its own: each one named is copied into the run folder for it to read.
      const named = skillNames(config.skills)
      const copied = (
        await Promise.all(
          named.map(async name => {
            const from = await deps.skill(name)
            const to = `skills/${name.replace(':', '-')}`
            return from && (await cp(from, join(folder, to), { recursive: true, dereference: true }).then(() => `${to}/SKILL.md`, () => undefined))
          }),
        )
      ).filter((path): path is string => Boolean(path))
      const skills = copied.length > 0 ? `Before you review, read and follow these skills, copied into the run folder: ${copied.join(', ')}. Where they differ from the default review guide, they win.` : ''
      // A review I started from the card runs on the model for those; auto keeps the picked model's own thinking level.
      const asked = approved ? config.manualReviewer : config.reviewer
      const provider = await deps.pickModel(asked)
      const thinking = isAuto(asked) ? '' : approved ? config.manualReviewerThinking : config.reviewerThinking
      // A read request instead of an answer is fetched into the run folder and the same reviewer goes on; counted across the whole review,
      // apart for each lens reviewer, whose files land under its own name.
      const folderOf = (repo: string) => {
        const path = mappedPath(repo, parseRepoPaths(config.repoPaths), homedir())
        return path !== undefined && existsSync(path) ? path : undefined
      }
      // Only a reviewer held to reading asks to run, and only before I decided on a request.
      const mayAskRun = config.tools === 'read' && decided === undefined
      const reads = (stop: AbortSignal, by = '') => {
        let rounds = 0
        let isToldNoRun = false
        return async (text: string) => {
          // A lens, or a reviewer I refused, is told once that nothing runs; one that asks again fails as an answer that cannot be read.
          if ((by || !mayAskRun) && !stop.aborted && !isToldNoRun && parseRunRequest(text)) {
            isToldNoRun = true
            return NO_RUN
          }
          const items = stop.aborted ? undefined : parseReadRequest(text)
          return items && answerReads({ gh: deps.gh, git: deps.git, env, folder, folderOf }, items, ++rounds, by)
        }
      }
      const followUp = reads(signal)
      // A lens reviewer reads only, as a review that starts by itself does, whatever this run's tools, and never asks to run.
      type LensRun = { signal: AbortSignal; by: string }
      const ask = async (prompt: string, title: string, lens?: LensRun): Promise<AutoResult | { run: RunRequest }> => {
        const tools = lens ? 'read' : config.tools
        const out = await deps.reviewer({
          folder,
          system: reviewerRules(rulesFor(provider, tools), mayAskRun && !lens),
          prompt: [runFolderFirst(folder, tools), prompt, skills].filter(Boolean).join('\n'),
          title,
          provider,
          thinking,
          tools,
          skipApprovals: lens ? false : config.skipApprovals,
          maxTurns: config.maxTurns,
          maxMinutes: config.maxMinutes,
          check,
          followUp: lens ? reads(lens.signal, lens.by) : followUp,
          signal: lens?.signal ?? signal,
        })
        if ('error' in out) throw out.outOfTurns ? new OutOfTurns(out.error) : new Error(out.outOfTime ? m.auto.timeLimitSettings(config.maxMinutes) : out.error)
        const runAsk = mayAskRun && !lens ? parseRunRequest(out.answer) : undefined
        if (runAsk) return { run: runAsk }
        const answer = parseReview(out.answer)
        const problem = answer && check(answer)
        if (!answer || problem) throw new Error(problem ? `${m.auto.unreadable}: ${problem}` : m.auto.unreadable)
        return answer
      }
      // Counted as the reviewer starts: a run GitHub stopped before this costs nothing, and one asked for by hand is not counted against the daily limit.
      if (!isManual) await edit(config, file => ({ ...file, day: new Date(deps.now()).toDateString(), started: startedToday(file, deps.now()) + 1 }))
      // A run request ends the run: nothing goes to GitHub, the 👀 comes off, and the job waits for my decision with the author's standing.
      const toWait = async (asked: RunRequest): Promise<Outcome> => {
        const standing = await deps.gh(['api', `repos/${item.repo}/pulls/${item.number}`, '--jq', '[.author_association, .base.repo.private]'], env).catch(() => '')
        signal.throwIfAborted()
        waits = true
        return { status: 'permission', permission: { ...asked, ...authorStanding(standing), askedAt: deps.now() }, ...(held.checkout ? { checkout: held.checkout } : {}) }
      }
      const task = [reviewerPrompt(item, facts), permission && decided ? decisionPrompt(permission, decided) : ''].filter(Boolean).join('\n')
      // With the lenses setting, a large pull request also gets a reviewer for each lens beside the draft, on the same model; one that
      // fails is left out, and all stop when the draft fails or asks to run.
      // A lens reads only, so it is told what a reviewer held to reading is told: the repositories it may ask for, not folders it cannot open.
      const lensFacts = config.tools === 'all' ? { ...facts, repos: [], askable } : facts
      const lensStop = new AbortController()
      const lensSignal = AbortSignal.any([signal, lensStop.signal])
      const lensRuns =
        config.lenses && isTooBig(item)
          ? LENSES.map(lens =>
              ask(lensPrompt(item, lensFacts, lens), `Auto review lens (${lens.id}) ${item.repo} #${item.number}`, { signal: lensSignal, by: lens.id }).then(
                found => ('run' in found ? undefined : { lens: lens.id, result: found }),
                (error: unknown) => {
                  if (!lensSignal.aborted) console.error(`[review-inbox] ${lens.id} lens of ${key} failed:`, error instanceof Error ? error.message : String(error))
                  return undefined
                },
              ),
            )
          : []
      const lensesDone = () => Promise.all(lensRuns)
      const draft = await ask(task, `Auto review ${item.repo} #${item.number}`).catch(async (error: unknown) => {
        lensStop.abort()
        await lensesDone()
        throw error
      })
      if ('run' in draft) {
        lensStop.abort()
        await lensesDone()
        return await toWait(draft.run)
      }
      const merged = mergeLenses(draft, (await lensesDone()).filter(found => found !== undefined))
      // A lens's finding changes the findings the draft's verdict and summary were written for, so the check runs over them all.
      const withLenses = merged.findings.some(f => f.lenses)
      const joined = { ...merged, findings: merged.findings.map(({ lenses: _, ...f }) => f) }
      // As the mod: a draft with findings goes to a second reviewer first, and its answer is the one stored.
      // A check that runs only for the lenses' findings, with the second reviewer off, and fails leaves the draft as it would be without lenses.
      const checked =
        (config.verify || withLenses) && joined.findings.length > 0
          ? await ask(verifierPrompt(joined, facts, withLenses), `Check auto review ${item.repo} #${item.number}`).catch((error: unknown) => {
              if (config.verify || signal.aborted) throw error
              console.error(`[review-inbox] check of ${key}'s lens findings failed, keeping the draft:`, error instanceof Error ? error.message : String(error))
              return draft
            })
          : joined
      if ('run' in checked) return await toWait(checked.run)
      const result = withLenses ? { ...checked, findings: markLenses(checked.findings, merged.findings, ids => m.auto.foundBy(ids.map(id => m.auto.lenses[id]).join(m.auto.lensJoin))) } : checked

      // A pending review of mine that appeared while the reviewer read is adopted: GitHub allows one a PR.
      const now = await mine()
      if (now) return { status: 'done', result, ...(now.kind === 'pending' ? { reviewId: now.id } : {}) }
      // A run stopped while it read stores nothing.
      signal.throwIfAborted()
      const { comments, rest } = placeFindings(files, result.findings, names, config.icons)
      const body = reviewBody(result, rest, item.repo, head, contentKey(files), names, config.icons)
      const id = Number((await deps.gh(createArgs(item), env, createInput(head, body, comments))).trim())
      // Posted by itself as the setting says. A head that moved while the reviewer read, or a post GitHub refuses,
      // leaves it my pending review on the head it read, as the mod leaves it; the next head's run replaces it.
      const post = autoPost(config.post, result.verdict)
      if (!post) return { status: 'done', result, reviewId: id }
      const target = { repo: item.repo, number: item.number, title: item.title, sha: head, reviewId: id }
      const refused = await (async () => {
        if ((await deps.gh(headArgs(target), env)).trim() !== head) return m.direct.newCommits
        await deps.gh(writeArgs(post, target, login), env)
        return undefined
      })().catch((error: unknown) => (error instanceof Error && error.message) || String(error))
      if (refused !== undefined) return { status: 'done', result, reviewId: id, refused }
      const verdict = post === 'post-comment' ? 'comment' : result.verdict
      return { status: 'closed', reviewId: undefined, result: undefined, posted: { repo: item.repo, number: item.number, title: item.title, url: item.url, verdict, at: deps.now() } }
    } finally {
      await (waits ? unlock(held, env) : removeRun(folder, held, env))
    }
  }

  const step = async () => {
    const config = await deps.config()
    const m = MESSAGES[deps.language(config)]
    if (!config.autoReview) return
    const inbox = await deps.loadInbox(config)
    // Only a list that was read whole: a failed fetch's lists may miss a PR and drop its job.
    if (inbox?.fetchedAt === undefined || inbox.error !== undefined) return
    const now = deps.now()
    const left: [string, AutoJob][] = []
    const named = new Set<string>()
    const picked = await serial(async () => {
      const read = (await deps.loadAuto(config)) ?? { jobs: {} }
      const file = trackHeads(read, inbox.items, now)
      for (const [key, job] of Object.entries(file.jobs)) named.add(runName(key, job.headSha))
      left.push(...droppedRuns(read, file))
      file.enabledAt ??= now
      if (file.hours?.text !== config.hours) file.hours = { text: config.hours, since: now }
      // A run the daemon left when it stopped goes back to the front of the queue, not counted as an attempt; what it held is taken off below.
      for (const [key, job] of Object.entries(file.jobs))
        if (job.status === 'running') {
          left.push([key, job])
          file.jobs[key] = { ...job, ...IDLE, manual: true }
        }
      const key = nextJob(autoStates(file, inbox.items, autoSettings(config), now))
      const item = inbox.items.find(i => itemKey(i) === key)
      if (key === undefined || item === undefined) return void (await deps.saveAuto(config, file))
      const job = file.jobs[key]!
      await deps.saveAuto(config, { ...file, jobs: { ...file.jobs, [key]: { ...job, status: 'running', startedAt: now } } })
      return { key, item, job }
    })
    if (left.length > 0) {
      const env = await deps.env(config.githubUser)
      for (const [key, job] of left) await removeRun(join(deps.runsDir, runName(key, job.headSha)), job, env)
    }
    // A folder no job names was left by a run however it ended, so it goes, worktree first; a waiting run request's job names its folder.
    if (!swept) {
      swept = true
      for (const name of await readdir(deps.runsDir).catch(() => [] as string[]))
        if (!named.has(name)) await removeRun(join(deps.runsDir, name), { checkout: await worktreeOwner(join(deps.runsDir, name)) }, {})
    }
    if (picked === undefined) return
    const { key, item, job } = picked

    const stop = new AbortController()
    current = { key, head: item.headSha, stop }
    // A granted run request continues with every tool for that head, as a review started from the card with All tools does.
    const tools = job.permission?.decision === 'grant' ? 'all' : toolsFor(config, job, item.headSha)
    const outcome = await run({ ...config, tools }, item, job, stop.signal, inbox)
      .catch((error: unknown): Outcome | undefined => {
        if (stop.signal.aborted) return undefined
        const attempts = (job.attempts ?? 0) + 1
        const message = error instanceof Error ? error.message : String(error)
        console.error(`[review-inbox] auto review of ${key} failed (attempt ${attempts}):`, message)
        // The turn limit would stop it again, so the card says which setting allows more and waits for Try again.
        if (error instanceof OutOfTurns) return { status: 'failed', attempts, error: m.auto.turnLimitSettings(config.maxTurns), outOfTurns: true }
        // Once more while attempts remain, else the job says why; either way the job keeps the reason.
        return attempts < MAX_ATTEMPTS ? { status: undefined, attempts, error: message } : { status: 'failed', attempts, error: message }
      })
      .finally(() => (current = undefined))
    // Stopped: its job went with the new head, the closed PR or the withdrawn request, and nothing of the run is stored.
    if (outcome === undefined || stop.signal.aborted) return
    const { posted, refused, ...fields } = outcome
    // A run request is kept until the review that follows it is stored; one that failed keeps it for Try again.
    const isStored = fields.status === 'done' || fields.status === 'closed' || fields.status === 'stale'
    await setJob(config, key, item.headSha, { ...IDLE, ...(isStored ? { permission: undefined } : {}), ...fields })
    // A review that followed a run request but stopped before its run (reviewed elsewhere, a moved head) leaves no folder behind.
    const folder = join(deps.runsDir, runName(key, item.headSha))
    if (job.permission?.decision && fields.status !== 'permission' && existsSync(folder)) await removeRun(folder, { checkout: job.checkout }, await deps.env(config.githubUser))
    if (posted) await edit(config, file => ({ ...file, posted: [...(file.posted ?? []), posted] }))
    // A review the reviewer wrote is announced; a head already reviewed or a failed run is not, as in the drawer.
    const text = fields.status === 'permission'
      ? m.auto.permissionAsked
      : posted
      ? m.auto.posted(m.auto.verdicts[posted.verdict])
      : fields.result && !fields.carriedFrom && (refused === undefined ? m.auto.finished(m.auto.verdicts[fields.result.verdict]) : m.auto.postFailed(refused))
    if (text) await deps.announce?.(item, text).catch(error => console.error('[review-inbox] notice failed:', error))
  }

  // A card's press, checked against the state the server holds: the card's head must still be the list's and the job's, and the job in the state
  // the press was offered for. A write GitHub refuses, or one stopped by new commits, says why and changes nothing.
  const writing = new Set<string>()
  const act = async ({ key, action, sha }: CardAction): Promise<{ ok: boolean; message: string }> => {
    const config = await deps.config()
    const m = MESSAGES[deps.language(config)]
    const item = (await deps.loadInbox(config))?.items.find(i => itemKey(i) === key)
    if (item?.headSha !== sha) return { ok: false, message: m.direct.newCommits }
    if (action === 'run') {
      // Not a run already going or a review already there: only a waiting or failed job is asked for by hand.
      const next = await edit(config, file => {
        const job = file.jobs[key]
        return job?.headSha === sha && (job.status === undefined || job.status === 'failed') ? { ...file, jobs: { ...file.jobs, [key]: { ...job, ...BY_HAND, approvedHead: sha } } } : undefined
      })
      return { ok: next !== undefined, message: '' }
    }
    // A second press while the first is on its way does nothing.
    if (writing.has(key)) return { ok: false, message: '' }
    writing.add(key)
    try {
      const job = (await deps.loadAuto(config))?.jobs[key]
      const offered = action === 'review-again' ? job?.status === 'stale' : action === 'discard' ? job?.status === 'done' || job?.status === 'stale' : job?.status === 'done'
      if (!job?.reviewId || job.headSha !== sha || !offered) return { ok: false, message: m.direct.newCommits }
      const env = await deps.env(config.githubUser)
      const target = { repo: item.repo, number: item.number, title: item.title, sha, reviewId: job.reviewId }
      // GitHub takes a review of an older commit, so a head that moved since the card was read stops the post.
      if (checksHead(action) && (await deps.gh(headArgs(target), env)).trim() !== sha) return { ok: false, message: m.direct.newCommits }
      await deps.gh(writeArgs(action, target, ''), env)
      // My pending review is gone, posted or deleted: this head is not reviewed again, unless I asked for that.
      await setJob(config, key, sha, action === 'review-again' ? { ...BY_HAND, approvedHead: sha } : { ...IDLE, status: 'closed', reviewId: undefined, result: undefined })
      return { ok: true, message: `${m.direct.done[action]} · ${item.repo} #${item.number}` }
    } catch (error) {
      return { ok: false, message: m.direct.failed(error instanceof Error ? error.message : String(error)) }
    } finally {
      writing.delete(key)
    }
  }

  // Grant or Deny on run requests still waiting on the head their row showed; the review that follows runs through the queue, one at a time,
  // as one I started by hand: uncounted, and on the model for those. Grant also approves every tool for that head.
  const decide = async (decision: 'grant' | 'deny', requests: { key: string; sha: string }[]): Promise<{ decided: number }> => {
    const config = await deps.config()
    let decided = 0
    await edit(config, file => {
      const jobs = { ...file.jobs }
      for (const { key, sha } of requests) {
        const job = jobs[key]
        if (job?.headSha !== sha || job.status !== 'permission' || !job.permission) continue
        jobs[key] = { ...job, status: undefined, manual: true, attempts: 0, error: undefined, permission: { ...job.permission, decision }, ...(decision === 'grant' ? { approvedHead: sha } : {}) }
        decided++
      }
      return decided > 0 ? { ...file, jobs } : undefined
    })
    return { decided }
  }

  // A run whose PR got a new head, closed or stopped asking for me loses its job, as the drawer's fetch drops it, and its reviewer is stopped.
  // Read from the inbox file, so it is noticed within a refresh of the change.
  const watch = async () => {
    const running = current
    if (running === undefined) return
    const config = await deps.config()
    const inbox = await deps.loadInbox(config)
    if (inbox?.fetchedAt === undefined || inbox.error !== undefined) return
    const dropped: [string, AutoJob][] = []
    const isLost = await serial(async () => {
      const read = (await deps.loadAuto(config)) ?? { jobs: {} }
      const next = trackHeads(read, inbox.items, deps.now())
      if (next.jobs[running.key]?.headSha === running.head) return false
      dropped.push(...droppedRuns(read, next))
      await deps.saveAuto(config, next)
      return true
    })
    if (isLost) running.stop.abort()
    const env = dropped.length > 0 ? await deps.env(config.githubUser) : {}
    for (const [key, job] of dropped) await removeRun(join(deps.runsDir, runName(key, job.headSha)), { checkout: job.checkout }, env)
  }

  // Ticks that come while a review runs only check whether it should stop: one review at a time.
  const tick = async (): Promise<void> => {
    if (isRunning) return watch()
    isRunning = true
    try {
      await step()
    } finally {
      isRunning = false
    }
  }
  // Turned on, by the panel's switch or the settings, is what older requests are measured against; turned off forgets it, so on again
  // starts afresh, as the drawer's switch does.
  const switched = async (isOn: boolean) => {
    const config = await deps.config()
    await edit(config, ({ enabledAt, ...file }) => (isOn === (enabledAt !== undefined) ? undefined : isOn ? { ...file, enabledAt: deps.now() } : file))
  }

  // The first time ever the panel's switch turns it on; true once, when the settings open by themselves.
  const setup = async () => {
    const config = await deps.config()
    return (await edit(config, file => (file.setupAt === undefined ? { ...file, setupAt: deps.now() } : undefined))) !== undefined
  }

  // Check all on Auto review done: the posted reviews it showed leave the group; one posted since the press stays.
  const check = async (ats: number[]) => {
    const config = await deps.config()
    await edit(config, ({ posted, ...file }) => {
      const left = (Array.isArray(posted) ? posted : []).filter(p => !ats.includes(p?.at))
      return left.length > 0 ? { ...file, posted: left } : file
    })
  }
  // The first start with Auto review done: the reviews posted before, which no group showed, count as checked and leave the file, so a
  // long history does not fill the group; it lists only what is posted from now on, as the drawer's group always has.
  const startDone = async () => {
    const config = await deps.config()
    await edit(config, ({ posted, ...file }) => (file.postedFrom === undefined ? { ...file, postedFrom: deps.now() } : undefined))
  }
  return { tick, act, decide, switched, setup, check, startDone }
}

// gh's answer to `[.author_association, .base.repo.private]`, such as `["OWNER",false]`; anything else reads as off the team in a public repository.
export function authorStanding(text: string): { association: string; private: boolean } {
  try {
    const read: unknown = JSON.parse(text)
    if (Array.isArray(read) && read.length === 2 && typeof read[0] === 'string' && typeof read[1] === 'boolean') return { association: read[0], private: read[1] }
  } catch {}
  return { association: '', private: false }
}
