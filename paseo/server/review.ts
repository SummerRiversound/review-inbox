/// <reference types="node" />
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  autoStates,
  type AutoSettings,
  CONTEXT_FILES,
  contentKey,
  contextArgs,
  createArgs,
  createInput,
  deleteReviewArgs,
  diffArgs,
  filesArgs,
  type GhReview,
  jsonLines,
  MAX_ATTEMPTS,
  MAX_FILES,
  type OpenPr,
  myReview,
  nextJob,
  parseReview,
  parseSeverityNames,
  placeFindings,
  type PrFile,
  replacesPending,
  reviewBody,
  reviewerPrompt,
  reviewerRules,
  reviewProblem,
  reviewsArgs,
  ruleDocPaths,
  runName,
  sinceArgs,
  stackOf,
  startedToday,
  trackHeads,
  verifierPrompt,
} from '../shared/autoreview'
import { type AutoAction, autoPost, checksHead, headArgs, writeArgs } from '../shared/direct'
import type { Gh } from '../shared/fetch'
import { type Language, MESSAGES } from '../shared/i18n'
import { itemKey } from '../shared/inbox'
import type { InboxConfig } from '../shared/settings'
import type { AutoJob, AutoResult, AutoReviewFile, InboxFile, InboxItem, PostedReview } from '../shared/types'

// One review run handed to an agent: its answer, the last message of its turn, or why there is none.
// `check` says why an answer cannot stand, so the reviewer can correct it before its turn ends; `outOfTurns` says the turn limit stopped it.
export type Reviewer = (run: {
  folder: string
  system: string
  prompt: string
  title: string
  provider: string
  tools: InboxConfig['tools']
  maxTurns: number
  check: (answer: AutoResult) => string | undefined
}) => Promise<{ answer: string } | { error: string; outOfTurns?: true }>

export type ReviewDeps = {
  gh: Gh
  env: (githubUser: string) => Promise<Record<string, string>>
  config: () => Promise<InboxConfig>
  loadInbox: (config: InboxConfig) => Promise<InboxFile | undefined>
  loadAuto: (config: InboxConfig) => Promise<AutoReviewFile | undefined>
  saveAuto: (config: InboxConfig, file: AutoReviewFile) => Promise<void>
  runsDir: string
  reviewer: Reviewer
  // The folder of a skill the settings name, or undefined when it is not installed.
  skill: (name: string) => Promise<string | undefined>
  now: () => number
  language: Language
  // Says a run finished, as the drawer's toast does; left out where the host cannot notify.
  announce?: (item: InboxItem, text: string) => Promise<unknown>
}

// The mod's auto-review settings from this plugin's.
export const autoSettings = (config: InboxConfig): AutoSettings => ({ isOn: config.autoReview, daily: config.daily ?? undefined, large: config.large, backlog: config.backlog, settleMs: config.settleMinutes * 60_000 })

// A press on a review card: one of the pending review's writes, or `run`, Try again and the start of a card auto review left alone.
export type CardAction = { key: string; action: AutoAction | 'run'; sha: string }

// What a finished, failed or skipped run leaves on its job; the run's own fields are cleared.
// `refused` is why the post the settings ask for did not go out.
type Outcome = Pick<AutoJob, 'status' | 'attempts' | 'error' | 'reviewId' | 'result' | 'staleFrom'> & { posted?: PostedReview; refused?: string }
const IDLE: Partial<AutoJob> = { status: undefined, startedAt: undefined, error: undefined, staleFrom: undefined }
// A run asked for by hand, as the drawer's runAuto asks: it skips the wait, the size limit and the daily limit for this head only, and starts afresh.
const BY_HAND: Partial<AutoJob> = { ...IDLE, manual: true, attempts: 0, reviewId: undefined, prev: undefined, elsewhere: undefined }

// A reviewer stopped by its turn limit: the same limit would stop it again, so it is not tried once more.
class OutOfTurns extends Error {}

// The first lines of every task: nobody answers a permission request here, so the run folder is where to look.
const runFolderFirst = (folder: string, tools: InboxConfig['tools']) =>
  tools === 'all'
    ? `Nobody can answer a permission request in this run. Read the run folder ${folder} first; it holds what GitHub has on this pull request.`
    : `Nobody can answer a permission request in this run, and you can only read files in the run folder ${folder}. Read it first; it holds what GitHub has on this pull request.`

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

// The mod's auto review, run by the Paseo daemon: one review at a time, under the daily limit, by an agent
// that has every tool of the person's setup. The plugin, not the agent, makes the pending review.
// shortcut: no 👀 lock, carried review or local checkout yet; the mod still has them.
export function createAutoReview(deps: ReviewDeps) {
  let isRunning = false
  const m = MESSAGES[deps.language]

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

  const run = async (config: InboxConfig, item: InboxItem, prev: AutoJob['prev'], isManual: boolean): Promise<Outcome> => {
    const key = itemKey(item)
    const head = item.headSha
    const env = await deps.env(config.githubUser)
    const login = (await deps.gh(['api', 'user', '--jq', '.login'], env)).trim()
    const mine = async () => myReview(jsonLines<GhReview>(await deps.gh(reviewsArgs(item), env)), login, head)
    // The inbox can be a refresh behind: a head that already moved waits, uncounted, for the new head's job instead of a review of old code.
    if ((await deps.gh(headArgs(item), env)).trim() !== head) return { status: undefined }
    // GitHub is asked first: another machine, or the mod, may have reviewed this head already. No model call either way.
    const before = await mine()
    if (before?.kind === 'pending' && before.commit !== head) {
      if (!replacesPending(config.post, prev, before)) return { status: 'stale', reviewId: before.id, staleFrom: before.commit }
      // GitHub takes one pending review a PR, so the one the older commit stopped goes before this head is reviewed.
      await deps.gh(deleteReviewArgs(item, before.id), env)
    } else if (before) return { status: 'done', ...(before.kind === 'pending' ? { reviewId: before.id } : {}) }

    const files = jsonLines<PrFile>(await deps.gh(filesArgs(item), env))
    const folder = join(deps.runsDir, runName(key, head))
    await mkdir(folder, { recursive: true })
    try {
      await writeFile(join(folder, 'pr.diff'), await deps.gh(diffArgs(item), env))
      if (item.reviewedSha && item.reviewedSha !== head) await writeFile(join(folder, 'since.diff'), await deps.gh(sinceArgs(item, item.reviewedSha, head), env))
      // What GitHub will not give is left out; the review goes ahead on the rest.
      const asks = contextArgs(item, head)
      const context = (
        await Promise.all(CONTEXT_FILES.map(({ name }) => deps.gh(asks[name], env).then(async text => (await writeFile(join(folder, name), text), [name]), () => [])))
      ).flat()
      // The changed files and the rule documents at the head, read one by one: a shallow fetch, not a checkout.
      const description = await readFile(join(folder, 'description.md'), 'utf8').catch(() => '')
      const wanted = [...new Set([...files.slice(0, MAX_FILES).map(f => f.filename), ...ruleDocPaths(await readFile(join(folder, 'pr.diff'), 'utf8'), description)])]
      const fetched = await inTurns(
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
      const stack = await (async () => {
        const open = JSON.parse(await deps.gh(openPrsArgs(item.repo), env)) as OpenPr[]
        const { below, above } = stackOf(open, item.number)
        if (below.length + above.length === 0) return false
        const card = ({ number, title, url }: OpenPr) => ({ number, title, url })
        const lower = await inTurns(
          below.slice(0, STACK_READS).map(pr => async () => ({ ...card(pr), myComments: jsonLines(await deps.gh(myCommentsArgs(item.repo, pr.number, login), env).catch(() => '')) })),
        )
        await writeFile(join(folder, 'stack.json'), JSON.stringify({ below: lower, above: above.map(card) }, null, 2))
        return true
      })().catch(() => false)
      const names = parseSeverityNames(config.severityNames, m.auto.severities)
      const check = (answer: AutoResult) => reviewProblem(answer, names)
      const instructions = config.instructions.trim()
      const facts = {
        folder,
        hasCheckout: false,
        hasFiles: fetched.some(Boolean),
        context: [...context, ...(stack ? ['stack.json'] : [])],
        language: m.model.language,
        severities: names,
        ...(instructions ? { instructions } : {}),
      }
      // The reviewer has no skills of its own: each one named is copied into the run folder for it to read.
      const named = config.skills.split(',').map(s => s.trim()).filter(Boolean)
      const copied = (
        await Promise.all(
          named.map(async name => {
            const from = await deps.skill(name)
            const to = `skills/${name.replace(':', '-')}`
            return from && (await cp(from, join(folder, to), { recursive: true, dereference: true }).then(() => `${to}/SKILL.md`, () => undefined))
          }),
        )
      ).filter((path): path is string => Boolean(path))
      const skills = copied.length > 0 ? `Before you review, read and follow these skills, copied into the run folder: ${copied.join(', ')}.` : ''
      const ask = async (prompt: string, title: string): Promise<AutoResult> => {
        const out = await deps.reviewer({
          folder,
          system: reviewerRules(config.tools === 'all' ? 'daemon-all' : 'daemon'),
          prompt: [runFolderFirst(folder, config.tools), prompt, skills].filter(Boolean).join('\n'),
          title,
          provider: config.reviewer,
          tools: config.tools,
          maxTurns: config.maxTurns,
          check,
        })
        if ('error' in out) throw out.outOfTurns ? new OutOfTurns(out.error) : new Error(out.error)
        const answer = parseReview(out.answer)
        const problem = answer && check(answer)
        if (!answer || problem) throw new Error(problem ? `${m.auto.unreadable}: ${problem}` : m.auto.unreadable)
        return answer
      }
      // Counted as the reviewer starts: a run GitHub stopped before this costs nothing, and one asked for by hand is not counted against the daily limit.
      if (!isManual) await edit(config, file => ({ ...file, day: new Date(deps.now()).toDateString(), started: startedToday(file, deps.now()) + 1 }))
      const draft = await ask(reviewerPrompt(item, facts), `Auto review ${item.repo} #${item.number}`)
      // As the mod: a draft with findings goes to a second reviewer first, and its answer is the one stored.
      const result = config.verify && draft.findings.length > 0 ? await ask(verifierPrompt(draft, facts), `Check auto review ${item.repo} #${item.number}`) : draft

      // A pending review of mine that appeared while the reviewer read is adopted: GitHub allows one a PR.
      const now = await mine()
      if (now) return { status: 'done', result, ...(now.kind === 'pending' ? { reviewId: now.id } : {}) }
      const { comments, rest } = placeFindings(files, result.findings, names)
      const body = reviewBody(result.summary, result.findings, rest, head, contentKey(files), names)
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
      await rm(folder, { recursive: true, force: true })
    }
  }

  const step = async () => {
    const config = await deps.config()
    if (!config.autoReview) return
    const inbox = await deps.loadInbox(config)
    // Only a list that was read whole: a failed fetch's lists may miss a PR and drop its job.
    if (inbox?.fetchedAt === undefined || inbox.error !== undefined) return
    const now = deps.now()
    const picked = await serial(async () => {
      const file = trackHeads((await deps.loadAuto(config)) ?? { jobs: {} }, inbox.items, now)
      file.enabledAt ??= now
      // A run the daemon left when it stopped goes back to the front of the queue, not counted as an attempt.
      for (const [key, job] of Object.entries(file.jobs)) if (job.status === 'running') file.jobs[key] = { ...job, ...IDLE, manual: true }
      const key = nextJob(autoStates(file, inbox.items, autoSettings(config), now))
      const item = inbox.items.find(i => itemKey(i) === key)
      if (key === undefined || item === undefined) return void (await deps.saveAuto(config, file))
      const job = file.jobs[key]!
      await deps.saveAuto(config, { ...file, jobs: { ...file.jobs, [key]: { ...job, status: 'running', startedAt: now } } })
      return { key, item, job }
    })
    if (picked === undefined) return
    const { key, item, job } = picked

    const outcome = await run(config, item, job.prev, job.manual === true).catch((error: unknown): Outcome => {
      const attempts = (job.attempts ?? 0) + 1
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[review-inbox] auto review of ${key} failed (attempt ${attempts}):`, message)
      // The turn limit would stop it again, so the card says which setting allows more and waits for Try again.
      if (error instanceof OutOfTurns) return { status: 'failed', attempts, error: m.auto.turnLimitSettings(config.maxTurns) }
      // Once more while attempts remain, else the job says why; either way the job keeps the reason.
      return attempts < MAX_ATTEMPTS ? { status: undefined, attempts, error: message } : { status: 'failed', attempts, error: message }
    })
    const { posted, refused, ...fields } = outcome
    await setJob(config, key, item.headSha, { ...IDLE, ...fields })
    if (posted) await edit(config, file => ({ ...file, posted: [...(file.posted ?? []), posted] }))
    // A review the reviewer wrote is announced; a head already reviewed or a failed run is not, as in the drawer.
    const text = posted
      ? m.auto.posted(m.auto.verdicts[posted.verdict])
      : fields.result && (refused === undefined ? m.auto.finished(m.auto.verdicts[fields.result.verdict]) : m.auto.postFailed(refused))
    if (text) await deps.announce?.(item, text).catch(error => console.error('[review-inbox] notice failed:', error))
  }

  // A card's press, checked against the state the server holds: the card's head must still be the list's and the job's, and the job in the state
  // the press was offered for. A write GitHub refuses, or one stopped by new commits, says why and changes nothing.
  const writing = new Set<string>()
  const act = async ({ key, action, sha }: CardAction): Promise<{ ok: boolean; message: string }> => {
    const config = await deps.config()
    const item = (await deps.loadInbox(config))?.items.find(i => itemKey(i) === key)
    if (item?.headSha !== sha) return { ok: false, message: m.direct.newCommits }
    if (action === 'run') {
      // Not a run already going or a review already there: only a waiting or failed job is asked for by hand.
      const next = await edit(config, file => {
        const job = file.jobs[key]
        return job?.headSha === sha && (job.status === undefined || job.status === 'failed') ? { ...file, jobs: { ...file.jobs, [key]: { ...job, ...BY_HAND } } } : undefined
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
      await setJob(config, key, sha, action === 'review-again' ? BY_HAND : { ...IDLE, status: 'closed', reviewId: undefined, result: undefined })
      return { ok: true, message: `${m.direct.done[action]} · ${item.repo} #${item.number}` }
    } catch (error) {
      return { ok: false, message: m.direct.failed(error instanceof Error ? error.message : String(error)) }
    } finally {
      writing.delete(key)
    }
  }

  // Ticks that come while a review runs are skipped: one review at a time.
  const tick = async (): Promise<void> => {
    if (isRunning) return
    isRunning = true
    try {
      await step()
    } finally {
      isRunning = false
    }
  }
  return { tick, act }
}
