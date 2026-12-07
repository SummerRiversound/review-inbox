import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type {
  Actions,
  Activity,
  AutoJob,
  AutoResult,
  AutoReviewFile,
  AutoState,
  ButtonScope,
  Capped,
  Confirming,
  DirectAction,
  DirectResult,
  DirectTarget,
  GroupHit,
  GroupResult,
  InboxFile,
  InboxItem,
  InboxStatus,
  IssueItem,
  MyPr,
  Note,
  PostedReview,
  Presence,
  RepoPaths,
  SearchGroup,
  Settling,
  Sort,
  Tab,
  Thread,
} from '../types'
import {
  AGENT_TYPE,
  DAILY_DEFAULT,
  SETTLE_MS,
  ELSEWHERE_MS,
  LOCK_MS,
  MAX_ATTEMPTS,
  RUN_STALE_MS,
  autoStates,
  bandFocus,
  bandTickMs,
  switchedOn,
  mayStart,
  reviewerAway,
  bySeverity,
  createArgs,
  createInput,
  contentKey,
  diffArgs,
  filesArgs,
  jsonLines,
  carried,
  deleteReviewArgs,
  isLockPath,
  replacesPending,
  lockArgs,
  lockPath,
  myReview,
  readLock,
  reviewBodyArgs,
  reviewCommentsArgs,
  nextJob,
  parseDaily,
  parseSettle,
  parseTools,
  parseTurns,
  ranOutOfTurns,
  TURNS_DEFAULT,
  parseSeverityNames,
  parseReview,
  reviewProblem,
  parseSkills,
  placeFindings,
  reviewBody,
  reviewerPrompt,
  verifierPrompt,
  reviewerSpec,
  reviewsArgs,
  runName,
  agentName,
  CONTEXT_FILES,
  contextArgs,
  siblingRepos,
  setupList,
  AUTO_SETTINGS,
  choicesOf,
  settingRowKey,
  installedId,
  severityCounts,
  sinceArgs,
  startedToday,
  tokensOf,
  trackHeads,
} from '../paseo/shared/autoreview'
import type { AutoSettingKey, AutoSettings, GhComment, GhReview, PrFile, ReviewerTools, RunFacts } from '../paseo/shared/autoreview'
import { ACTIONS_FILE, MAX_PER_SCOPE, VARIABLES, builtInButtons, errorText, fillTemplate, mergeById, parseActions } from '../paseo/shared/actions'
import type { Vars } from '../paseo/shared/actions'
import { AUTO_ACTIONS, STALE_ACTIONS, CONFIRM_GUARD_MS, CONFIRM_MS, autoPost, canMerge, checksHead, failedRunsArgs, headArgs, isAutoAction, issueActions, needsConfirm, prActions, rerunArgs, reviewActions, writeArgs } from '../paseo/shared/direct'
import { ACTIVITY_LIMIT, THREAD_JQ, UNDO_MS, byReason, hasNextPage, isThreadHidden, notificationsPath, pollAfter, shownThreads, splitResponse, threadKey, toThread } from '../paseo/shared/activity'
import type { RawThread } from '../paseo/shared/activity'
import { GROUP_HITS, GROUP_QUERY, bandSearchCount, groupQuery, resultOf, searchGroups, searchUrl, toHits } from '../paseo/shared/searches'
import type { GqlHit } from '../paseo/shared/searches'
import {
  CLAIM_MS,
  cacheKey,
  inboxKey,
  INBOX_FORMAT,
  RETRY_MS,
  ageColor,
  detailsText,
  failedSummary,
  hasRequest,
  isAwayUnchanged,
  isHidden,
  isMuted,
  isTorn,
  isUnchangedRerequest,
  itemKey,
  minutesSince,
  mutedLast,
  newArrivals,
  parseReviewSkill,
  parseSummary,
  parseUnchanged,
  requestedAt,
  reviewPrompts,
  shouldFetch,
  shownReady,
  sincePrompt,
  sinceRules,
  summaryPrompt,
  summaryRules,
  waitingDays,
} from '../paseo/shared/inbox'
import type { PendingReview, PrDetail, SearchHit, Summary, UnchangedRerequests } from '../paseo/shared/inbox'
import { isLanguage, MESSAGES, pickLanguage } from '../paseo/shared/i18n'
import { isSnoozed, keptNotes, matches, snoozeUntil } from '../paseo/shared/notes'
import { DISPLAY_PARTS, parseHidden, toggled, type DisplayPart } from '../paseo/shared/display'
import { hereFirst, isHere, liveSessions, mainCheckout, mappedPath, olderSessions, parseRepoPaths, placeOf, remember, repoOf, shouldReload, thisRepos, workingOn } from '../paseo/shared/sessions'
import type { Place, ReloadRequest } from '../paseo/shared/sessions'
import type { Language, Messages } from '../paseo/shared/i18n'
import { isGatewayTimeout } from '../paseo/shared/pages'
import type { Pages } from '../paseo/shared/pages'
import { STYLE_JQ, STYLE_PRS, STYLE_QUERY, STYLE_RETRY_MS, STYLE_RULES, learnedStyle, parseStyle, shouldBuildStyle, stylePrompt, styleQuery, styleRules, styleSamples } from '../paseo/shared/style'
import type { GqlReviewed, StyleFile } from '../paseo/shared/style'
import {
  SORTS,
  REFERENCE_DAYS,
  atLeast,
  BAND_KEYS,
  bandCounts,
  sortCards,
  bandLabels,
  droppedCounts,
  isIssueHidden,
  isPrHidden,
  issueAlerts,
  issueHide,
  issueHideKey,
  issueKey,
  awayText,
  prAlertText,
  prAlerts,
  prHide,
  prHideKey,
  prSeenKeys,
  byTurn,
  nextText,
  nextTone,
  prChips,
  reviewerLines,
  reviewers,
  taskOf,
  taskPrompts,
  workWhere,
} from '../paseo/shared/tabs'
import type { BandCounts, Task, Tone } from '../paseo/shared/tabs'
import { type MergeConfig, NO_RULE } from '../paseo/shared/axes'
import { fetchInbox, fetchTabs, searchAll } from '../paseo/shared/fetch'
import type { Gh, Save, Summarizer } from '../paseo/shared/fetch'
const PANE = 'review-inbox'
// Reading the shared file is a local disk read, so every session can afford it often.
const SYNC_MS = 30_000
const SUMMARY_MODEL = 'sonnet'
const MODEL_TIMEOUT_MS = 60_000
// A toast stays about four seconds and an inline session shows only the latest, so several are shown one after another.
const TOAST_GAP_MS = 4_500

const items = atom({ plugin: 'review-inbox', key: 'items' } as const, [] as InboxItem[])
const status = atom({ plugin: 'review-inbox', key: 'status' } as const, {
  kind: 'idle',
} as InboxStatus)
const hidden = atom({ plugin: 'review-inbox', key: 'hidden' } as const, {} as Record<string, string>)
const mine = atom({ plugin: 'review-inbox', key: 'mine' } as const, [] as MyPr[])
const issues = atom({ plugin: 'review-inbox', key: 'issues' } as const, [] as IssueItem[])
const capped = atom({ plugin: 'review-inbox', key: 'capped' } as const, {} as Capped)
const tab = atom({ plugin: 'review-inbox', key: 'tab' } as const, 'review' as Tab)
const collapsed = atom({ plugin: 'review-inbox', key: 'collapsed' } as const, [] as string[])
const pages = atom({ plugin: 'review-inbox', key: 'pages' } as const, {} as Record<string, number>)
const notes = atom({ plugin: 'review-inbox', key: 'notes' } as const, {} as Record<string, Note>)
const query = atom({ plugin: 'review-inbox', key: 'query' } as const, '')
// The card parts this person turned off, for every account and session on this computer.
const display = atom({ plugin: 'review-inbox', key: 'display' } as const, [] as DisplayPart[])
const editing = atom({ plugin: 'review-inbox', key: 'editing' } as const, '')
const sessions = atom({ plugin: 'review-inbox', key: 'sessions' } as const, {} as Record<string, Presence>)
const repos = atom({ plugin: 'review-inbox', key: 'repos' } as const, {} as RepoPaths)
// The cards whose review request is in the prompt, so pressing Review again adds nothing.
// PRs Review was pressed on since the drawer opened, filled when it closes; requested ones the draft already asked for when it opened.
const added = atom({ plugin: 'review-inbox', key: 'added' } as const, [] as string[])
const requested = atom({ plugin: 'review-inbox', key: 'requested' } as const, [] as string[])
const onlyHere = atom({ plugin: 'review-inbox', key: 'onlyHere' } as const, false)
const sort = atom({ plugin: 'review-inbox', key: 'sort' } as const, 'default' as Sort)
const reloadAsked = atom({ plugin: 'review-inbox', key: 'reloadAsked' } as const, '')
const dropped = atom({ plugin: 'review-inbox', key: 'dropped' } as const, [] as string[])
const actions = atom({ plugin: 'review-inbox', key: 'actions' } as const, { buttons: [], groups: [], errors: [] } as Actions)
const groupResults = atom({ plugin: 'review-inbox', key: 'groups' } as const, {} as Record<string, GroupResult>)
const activity = atom({ plugin: 'review-inbox', key: 'activity' } as const, { threads: [] } as Activity)
const settling = atom({ plugin: 'review-inbox', key: 'settling' } as const, {} as Record<string, Settling>)
const settleErrors = atom({ plugin: 'review-inbox', key: 'settleErrors' } as const, {} as Record<string, string>)
const more = atom({ plugin: 'review-inbox', key: 'more' } as const, '')
const opened = atom({ plugin: 'review-inbox', key: 'opened' } as const, '')
const seenAt = atom({ plugin: 'review-inbox', key: 'seenAt' } as const, 0)
const confirming = atom({ plugin: 'review-inbox', key: 'confirming' } as const, null as Confirming | null)
const directs = atom({ plugin: 'review-inbox', key: 'directs' } as const, {} as Record<string, DirectResult>)
const autoReview = atom({ plugin: 'review-inbox', key: 'autoReview' } as const, { jobs: {} } as AutoReviewFile)
const autoAsking = atom({ plugin: 'review-inbox', key: 'autoAsking' } as const, null as number | null)
const autoSettings = atom({ plugin: 'review-inbox', key: 'autoSettings' } as const, false)
const spin = atom({ plugin: 'review-inbox', key: 'spin' } as const, 0)
const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'
// The spinner off the terminal: it turns inside the picture, so nothing is drawn again for it. The colours are Claude Code's suggestion colour.
// The desktop app makes a new picture whenever any plugin writes state (anthropics/claude-code#99211), so each starts where the wall clock has the turn, not at the top.
const spinSvg = (now: number) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><style>circle{stroke:#5769f7}@media (prefers-color-scheme:dark){circle{stroke:#b1b9f9}}</style>' +
  '<circle cx="8" cy="8" r="6" fill="none" stroke-width="2" stroke-linecap="round" stroke-dasharray="24 14">' +
  `<animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="1s" begin="-${(now % 1000) / 1000}s" repeatCount="indefinite"/></circle></svg>`
// The band's tick while a review runs, and how often it comes.
let spinTimer: { ms: number; timer: ReturnType<EngineInterface['clock']['every']> } | undefined
// The autoReview setting itself: where auto review starts until the switch atop the Review tab is first pressed.
let autoOption = false
// The settings as set, for the setup request to show their values now.
let optionValues: Options = {}
// The tools Claude reads and changes the auto review settings with, as the engine names them.
const SETTING_TOOLS = { list: 'mcp__review-inbox__auto_review_settings', set: 'mcp__review-inbox__set_auto_review_setting' } as const

type Options = {
  scope?: string
  reviewScope?: string
  defaultSearch?: string
  githubUser?: string
  language?: string
  refreshMinutes?: string
  repoPaths?: string
  motion?: string
  directActions?: string
  reviewSkill?: string
  autoReview?: string
  autoReviewModel?: string
  autoReviewVerify?: string
  autoReviewPost?: string
  autoReviewDaily?: string
  autoReviewSettleMinutes?: string
  autoReviewSkills?: string
  autoReviewInstructions?: string
  autoReviewSeverityNames?: string
  autoReviewLarge?: string
  autoReviewBacklog?: string
  autoReviewMaxTurns?: string
  autoReviewTools?: string
  unchangedRerequests?: string
  mergeApprover?: string
  mergeDoorLabel?: string
}

// A fact's tone as the terminal colours it: blocking in error or warning, ready in success, mine to do as a suggestion.
const TONE_COLOR: Record<Tone, 'error' | 'warning' | 'success' | 'suggestion' | 'subtle'> = { error: 'error', warning: 'warning', success: 'success', text: 'suggestion', subtle: 'subtle' }

// A band count that goes down shows in the success color this long; no tween, nothing moves.
const FLASH_MS = 250

let config = { scope: '', reviewScope: '', defaultSearch: '', githubUser: '', language: 'en' as Language, refreshMs: 10 * 60_000, repoPaths: {} as Record<string, string>, motion: 'auto', directActions: false, reviewSkill: '', unchanged: 'show' as UnchangedRerequests, rule: NO_RULE as MergeConfig, auto: { isOn: false, daily: DAILY_DEFAULT, large: true, backlog: true, settleMs: SETTLE_MS } as AutoSettings, autoModel: 'sonnet', autoVerify: false, autoSkills: [] as string[], autoTurns: TURNS_DEFAULT, autoTools: 'read' as ReviewerTools, autoInstructions: '', autoSeverityNames: '', autoPost: 'pending' }
// Off by the motion option, or under auto by Claude Code's prefersReducedMotion setting.
let isStill = false
let lastBand: BandCounts | undefined
// GH_REPO, which gh itself treats as the current repository.
let ghRepo: string | undefined
// Where actions.json lives, shown by /review-inbox buttons.
let actionsPath = ''
// A press of a card's own button is added as the card's key and the button's id.
const buttonKey = (key: string, id: string) => `${key}::${id}`
// The Merge button fills the prompt like a card's own button, under an id actions.json cannot give one.
const MERGE = '@merge'
// The All actions row's place in `more`; no card key has this shape.
const ALL = 'all:review'
// The sort choices' place in `more`, so they open one row at a time like a card's.
const SORT = 'sort:choices'
const DISPLAY = 'display:choices'
const DISPLAY_FILE = 'display.json'
let languageOption: string | undefined
let m: Messages = MESSAGES.en
let isFetching = false
// In a Claude session Paseo opened, the Paseo plugin reads GitHub: this session shows the shared file and never fetches or auto-reviews.
let isResting = false
// The newest lists that came in while a card was added, shown once the picks are cleared.
let heldFile: InboxFile | undefined
let terminalColumns = 160
// What this session has already shown; undefined until its first look, which compares with the last session's instead.
let shownKeys: string[] | undefined
let shownPrKeys: string[] | undefined
let shownIssueKeys: string[] | undefined
// What any session last saw, shared through shownFile, and what this one last wrote there.
type Shown = { reviews?: string[]; prs?: string[]; issues?: string[] }
let shownWritten = ''
let shownSnoozed: string[] | undefined
// What the open note field holds; a button beside it saves this.
let draft = ''
// A button's or a command's dispatch ends before a fetch would, so they only ask; the session's timer does it.
let wanted: 'sync' | 'fetch' | undefined
let toastFreeAt = 0
const sessionToken = Math.random().toString(36).slice(2)
// The session's own id, which a reload keeps, and the PRs its prompts linked to.
let selfId = ''
// When this load of the module started; a reload request older than this is not for it.
let loadedAt = 0
let linked: string[] = []
// This session's release, from plugin.json, so other sessions can tell it is current.
let version: string | undefined
// Shortens the folders shown on cards to ~.
let home = ''

// Claude Code's per-plugin data folder; a mod is not told its id, so it falls back to a fixed name there.
async function configDir($: EngineInterface) {
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
  const dir = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (home ? `${home}/.claude` : undefined)
  // Without it a relative path would land inside whatever repo the session is in.
  if (!dir) throw new Error('neither HOME nor USERPROFILE is set')
  return dir
}

async function cacheDir($: EngineInterface) {
  return `${await configDir($)}/plugins/data/review-inbox`
}

// undefined when the file exists but does not parse: another session may be mid-write, so skip this look.
// One that stays unparsable was cut short, by a crash or an older version of the mod; it reads as missing so the next write replaces it.
async function readJson<T>($: EngineInterface, name: string, missing: T): Promise<T | undefined> {
  const path = `${await cacheDir($)}/${name}`
  if (!(await $.fs.exists(path))) return missing
  try {
    return JSON.parse(await $.fs.read(path)) as T
  } catch {
    const stat = await $.fs.stat(path).catch(() => undefined)
    return stat !== undefined && isTorn(stat.mtimeMs, Date.now()) ? missing : undefined
  }
}

// Whether mv runs here; Windows has none, so the file is written in place there.
let canMove: Promise<boolean> | undefined

async function writeJson($: EngineInterface, name: string, value: unknown) {
  const path = `${await cacheDir($)}/${name}`
  const text = JSON.stringify(value)
  canMove ??= $.process.run(['mv']).then(() => true, () => false)
  if (await canMove) {
    // Written aside and moved over, so a reader never sees half a file.
    const temp = `${path}.${sessionToken}.tmp`
    await $.fs.write(temp, text)
    if ((await $.process.run(['mv', '-f', temp, path])).exitCode === 0) return
  }
  await $.fs.write(path, text)
}

// One shared file per account, scope and language, so sessions configured differently never overwrite each other
// and a summary is never shown in another language than the cards around it.
const inboxFile = () => `inbox-${inboxKey(config.githubUser, config.scope, config.reviewScope, config.language)}-f${INBOX_FORMAT}.json`
// Keyed like the inbox: a hide prunes the entries its own list no longer has, so it must not share a file with another list.
const hiddenFile = () => `hidden-${cacheKey(config.githubUser, config.scope, config.language)}.json`
// Not keyed by language: a note I wrote stays when the language changes.
const notesFile = () => `notes-${cacheKey(config.githubUser, config.scope)}.json`
// Not keyed by language either: the last close of the drawer is the same whatever it was drawn in.
const seenFile = () => `seen-${cacheKey(config.githubUser, config.scope)}.json`
// Card keys carry no language, so the news a session announced holds whatever the language.
const shownFile = () => `shown-${cacheKey(config.githubUser, config.scope)}.json`
const styleFile = () => `style-${cacheKey(config.githubUser, config.scope, config.language)}.json`
// Not by language: a job is the same whatever language the cards are drawn in.
const autoFile = () => `autoreview-${cacheKey(config.githubUser, config.scope)}.json`
// One for every account: a session's branch and links say nothing about who is signed in.
const SESSIONS_FILE = 'sessions.json'
const RELOAD_FILE = 'reload.json'
// Also one for every account: a folder holds the same repository whoever is signed in.
const REPOS_FILE = 'repos.json'

async function resolveLanguage($: EngineInterface): Promise<Language> {
  const read = async <T,>(get: () => Promise<T>) => {
    try {
      return await get()
    } catch {
      // A policy can refuse any call; the language then falls through to the next source.
      return undefined
    }
  }
  if (isLanguage(languageOption)) return languageOption
  // Only the one key: the settings also hold env values and credentials helpers.
  const claudeLanguage = await read(async () => (await $.settings.read()).language)
  const locale = await read(
    async () => (await $.env.get('LC_ALL')) || (await $.env.get('LC_MESSAGES')) || (await $.env.get('LANG')),
  )
  return pickLanguage(languageOption, claudeLanguage, locale)
}

async function gh($: EngineInterface, args: string[], env: Record<string, string>, stdin?: string) {
  const run = await $.process.run(['gh', ...args], { env, timeoutMs: 120_000, ...(stdin === undefined ? {} : { stdin }) })
  if (run.exitCode !== 0) throw new Error(run.stderr.trim().split('\n')[0] || `gh ${args[0]} failed`)
  if (run.isStdoutTruncated) throw new Error(`gh ${args[0]} output too large`)
  return run.stdout
}

async function ask($: EngineInterface, rules: string, prompt: string, maxTokens: number) {
  try {
    // Rules go first in `prompt`, marked: that is where every provider's prompt cache finds them.
    const reply = await $.model.complete({
      model: SUMMARY_MODEL,
      prompt: [{ text: rules, cache: true }, { text: prompt }],
      maxTokens,
      timeoutMs: MODEL_TIMEOUT_MS,
    })
    return reply.isAnswered ? { text: reply.text } : { reason: reply.reason }
  } catch (error) {
    // A model this setup blocks rejects instead of answering.
    return { reason: error instanceof Error ? error.message : String(error) }
  }
}

async function summarize(
  $: EngineInterface,
  hit: SearchHit,
  detail: PrDetail,
  prev: InboxItem | undefined,
): Promise<Summary> {
  const reply = await ask($, summaryRules(config.language), summaryPrompt(hit, detail), 800)
  const parsed = reply.text !== undefined ? parseSummary(reply.text) : undefined
  return parsed ?? failedSummary(hit.title, reply.reason ?? 'unreadable reply', prev, detail.headRefOid, m)
}

// A failed comparison (a force-push rewrote the reviewed commit) just leaves the line out.
async function summarizeSince(
  $: EngineInterface,
  repo: string,
  from: string,
  to: string,
  env: Record<string, string>,
): Promise<string | undefined> {
  try {
    const diff = JSON.parse(
      await gh(
        $,
        ['api', `repos/${repo}/compare/${from}...${to}`, '--jq',
          '{commits: [.commits[].commit.message], files: [.files[].filename]}'],
        env,
      ),
    ) as { commits: string[]; files: string[] }
    const reply = await ask($, sinceRules(config.language), sincePrompt(diff.commits, diff.files), 300)
    return reply.text?.trim() || undefined
  } catch {
    return undefined
  }
}

async function ghEnv($: EngineInterface): Promise<Record<string, string>> {
  if (!config.githubUser) return {}
  return { GH_TOKEN: (await gh($, ['auth', 'token', '-u', config.githubUser], {})).trim() }
}

// The shared fetch runs gh and asks models through this session's engine.
const ghOf = ($: EngineInterface): Gh => (args, env) => gh($, args, env)
const summarizerOf = ($: EngineInterface, env: Record<string, string>): Summarizer => ({
  summary: (hit, detail, prev) => summarize($, hit, detail, prev),
  since: (repo, from, to) => summarizeSince($, repo, from, to, env),
})

// Each group is its own paged search, three at a time; one that fails keeps its error and leaves the others.
async function fetchGroups($: EngineInterface, env: Record<string, string>): Promise<Record<string, GroupResult>> {
  // Read here too: the fetching session may have opened no drawer since the file changed.
  await loadActions($)
  const { groups } = searchGroups(m, (await read($, actions)).groups)
  const results: Record<string, GroupResult> = {}
  for (let i = 0; i < groups.length; i += 3) {
    await Promise.all(
      groups.slice(i, i + 3).map(async group => {
        const q = groupQuery(group)
        try {
          const found: Pages<GqlHit> = await searchAll(ghOf($), GROUP_QUERY, { q }, env, GROUP_HITS)
          results[group.id] = { query: q, count: found.count ?? found.nodes.length, hits: toHits(found.nodes) }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          results[group.id] = { query: q, count: 0, hits: [], error: isGatewayTimeout(message) ? m.status.timeout : message }
        }
      }),
    )
  }
  return results
}

// The notifications, newest first; GitHub's poll interval or an unchanged list (a 304) keeps the last ones.
async function fetchActivity($: EngineInterface, env: Record<string, string>, prev: Activity | undefined): Promise<Activity> {
  const now = Date.now()
  if (prev?.pollAfter !== undefined && now < prev.pollAfter) return prev
  const threads: Thread[] = []
  let first: Record<string, string> = {}
  const unchanged = prev?.lastModified && !prev.error && !prev.noAccess ? ['-H', `If-Modified-Since: ${prev.lastModified}`] : []
  try {
    for (let page = 1; threads.length < ACTIVITY_LIMIT; page++) {
      const { headers, body } = splitResponse(await gh($, ['api', '-i', ...(page === 1 ? unchanged : []), notificationsPath(page, now), '--jq', THREAD_JQ], env))
      if (page === 1) first = headers
      threads.push(...(JSON.parse(body || '[]') as RawThread[]).map(toThread))
      if (!hasNextPage(headers)) break
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // A 304 has no body, so gh's --jq fails on it before gh reports the status.
    if (prev && unchanged.length > 0 && /HTTP 304|unexpected end of JSON input/.test(message)) return prev
    if (/HTTP 40[34]/.test(message)) return { threads: [], noAccess: true }
    return { threads: prev?.threads ?? [], error: isGatewayTimeout(message) ? m.status.timeout : message }
  }
  const lastModified = first['last-modified']
  const after = pollAfter(first, now)
  return { threads: threads.slice(0, ACTIVITY_LIMIT), ...(lastModified ? { lastModified } : {}), ...(after ? { pollAfter: after } : {}) }
}

const without = <T,>(record: Record<string, T>, key: string) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key))

// Off the terminal a drawing has three bounds. The desktop app drops a tree of 2,000 nodes or 262,144 characters (its check on each ui_render answer): the pane says it has not drawn, and presses on what it still shows go unhandled. Before that the engine draws only the first 100,000 characters of text, turning what comes after into cut text and dropped Buttons.
const SURFACE_LIMIT = { nodes: 1_999, chars: 262_143, text: 100_000 }

type Size = { nodes: number; chars: number; text: number }
const NO_SIZE: Size = { nodes: 0, chars: 0, text: 0 }
const plus = (a: Size, b: Size): Size => ({ nodes: a.nodes + b.nodes, chars: a.chars + b.chars, text: a.text + b.text })
const lengths = (...values: unknown[]) => values.reduce((n: number, v) => n + (typeof v === 'string' ? v.length : 0), 0)
const propChars = (props: unknown) =>
  Object.entries(props ?? {}).reduce((n, [k, v]) => n + k.length + (typeof v === 'string' ? v.length : 0), 0)
// The app counts a press with the plugin name the engine stamps on it.
const PRESS = 'review-inbox'.length

// A tree's size as the app counts nodes and characters and the engine counts text; where the two differ by element type, this follows each.
const sizeOf = (node: unknown): Size => {
  if (typeof node === 'string' || typeof node === 'number') {
    const n = String(node).length
    return { nodes: 1, chars: n, text: n }
  }
  if (Array.isArray(node)) return node.reduce((size: Size, child) => plus(size, sizeOf(child)), NO_SIZE)
  if (node === null || typeof node !== 'object' || !('type' in node)) return NO_SIZE
  const { type, props = {}, children } = node as { type: unknown; props?: Record<string, unknown>; children?: unknown }
  const { hover, ...p } = props as Record<string, unknown>
  const options = Array.isArray(p.options) ? (p.options as { value?: unknown; label?: unknown }[]) : []
  const links = Array.isArray(p.pressableLinks) ? p.pressableLinks : []
  const own = ((): Size => {
    switch (type) {
      case 'Button':
        return { nodes: 1, chars: lengths(p.key, p.label, p.hotkey, p.action) + PRESS + propChars(hover), text: lengths(p.label) }
      case 'Input':
        return { nodes: 1, chars: lengths(p.key, p.label, p.placeholder, p.value, p.submitLabel) + PRESS, text: lengths(p.label, p.placeholder, p.submitLabel, p.value) }
      case 'Select': {
        const labels = options.reduce((n, o) => n + lengths(o.label ?? o.value), 0)
        return { nodes: 1 + options.length, chars: lengths(p.key, p.label, p.value) + PRESS + options.reduce((n, o) => n + lengths(o.value, o.label), 0), text: lengths(p.label) + labels }
      }
      case 'Link':
        return { nodes: 1, chars: lengths(p.href, p.label), text: lengths(p.href, p.label) }
      case 'Code':
        return { nodes: 1, chars: lengths(p.source, p.language, p.path), text: lengths(p.source) }
      case 'Markdown':
        return { nodes: 1 + links.length, chars: lengths(p.text, p.key, ...links) + PRESS, text: lengths(p.text, ...links) }
      default:
        return { nodes: 1, chars: propChars(p) + propChars(hover), text: type === 'Box' ? lengths(p.key) : 0 }
    }
  })()
  return plus(own, sizeOf(children))
}

// Done or Unsubscribe pressed: the row waits out its Undo, then this sends it.
async function settleLater($: EngineInterface, thread: Thread, kind: Settling['kind']) {
  const at = Date.now()
  await update($, settleErrors, errors => without(errors, thread.id))
  await update($, settling, s => ({ ...s, [thread.id]: { kind, at } }))
  $.clock.after(UNDO_MS, () => void settle($, thread.id, at))
}

const sending = new Set<string>()

// `at` is the press the timer belongs to; the drawer's close sends every pending one without it. A failure brings the row back with the error.
async function settle($: EngineInterface, id: string, at?: number) {
  const pending = (await read($, settling))[id]
  if (!pending || (at !== undefined && pending.at !== at) || sending.has(id)) return
  sending.add(id)
  try {
    const env = await ghEnv($)
    if (pending.kind === 'unsubscribe') await gh($, ['api', '-X', 'DELETE', `notifications/threads/${id}/subscription`], env)
    await gh($, ['api', '-X', 'DELETE', `notifications/threads/${id}`], env)
    const thread = (await read($, activity)).threads.find(t => t.id === id)
    if (thread) await setHidden($, hideMap => ({ ...hideMap, [threadKey(thread)]: thread.updatedAt }))
  } catch (error) {
    await update($, settleErrors, errors => ({ ...errors, [id]: error instanceof Error ? error.message : String(error) }))
  } finally {
    sending.delete(id)
    await update($, settling, s => without(s, id))
  }
}

// Who a write goes out as, named on its confirm row: the configured account, else gh's active one.
let login: Promise<string> | undefined
function loginName($: EngineInterface) {
  login ??= ghEnv($).then(env => gh($, ['api', 'user', '--jq', '.login'], env)).then(text => text.trim())
  // A failed look is tried again at the next press.
  login.catch(() => (login = undefined))
  return login
}

const setDirect = ($: EngineInterface, key: string, result: DirectResult | undefined) =>
  update($, directs, d => (result ? { ...d, [key]: result } : without(d, key)))

// A write others see asks first, on the card; the focus goes to Cancel, so a stray Enter does nothing.
async function pressDirect($: EngineInterface, key: string, action: DirectAction, target: DirectTarget) {
  if (!needsConfirm(action)) return sendDirect($, key, action, target)
  const at = await $.clock.now()
  await setDirect($, key, undefined)
  await update($, confirming, () => ({ key, action, target, at }))
  void $.ui.focus({ requestId: PANE, key: `direct-cancel-${key}` }).catch(() => undefined)
  $.clock.after(CONFIRM_MS, () => void update($, confirming, c => (c?.at === at ? null : c)))
  const name = await loginName($).catch(() => '')
  await update($, confirming, c => (c?.at === at ? { ...c, login: name } : c))
}

async function confirmDirect($: EngineInterface) {
  const asking = await read($, confirming)
  if (!asking || (await $.clock.now()) - asking.at < CONFIRM_GUARD_MS) return
  await update($, confirming, () => null)
  await sendDirect($, asking.key, asking.action, asking.target)
}

// The mod's own refusal, shown as it is rather than as GitHub's.
class Refused extends Error {}
const writing = new Set<string>()

// The card shows the write going, then how it went; a failure stays on the card until the next press.
async function sendDirect($: EngineInterface, key: string, action: DirectAction, target: DirectTarget) {
  if (writing.has(key)) return
  writing.add(key)
  await setDirect($, key, { action, phase: 'sending', at: Date.now() })
  try {
    const env = await ghEnv($)
    // GitHub takes an approval of an older commit, so a head that moved since I looked stops it here.
    if (checksHead(action) && (await gh($, headArgs(target), env)).trim() !== target.sha) {
      throw new Refused(m.direct.newCommits)
    }
    if (action === 'rerun') {
      const runs = (await gh($, failedRunsArgs(target), env)).split('\n').filter(Boolean)
      if (runs.length === 0) throw new Refused(m.direct.noRun)
      for (const run of runs) await gh($, rerunArgs(target, run), env)
    } else {
      await gh($, writeArgs(action, target, action === 'assign' ? await loginName($) : ''), env)
    }
    // My pending review is gone, posted or deleted: this head is not reviewed again, unless I asked for that.
    if (action === 'review-again') await runAuto($, key)
    else if (target.reviewId) await setJob($, key, { ...IDLE, status: 'closed', reviewId: undefined, result: undefined })
    const at = Date.now()
    await setDirect($, key, { action, phase: 'done', at, ...(action === 'assign' ? { undo: true } : {}) })
    $.ui.toast(`${m.direct.done[action]} · ${target.repo} #${target.number}`)
    if (action !== 'assign') wanted = 'fetch'
    // Fetched only once the Undo is gone: the card would move to Assigned and take its Undo with it.
    else
      $.clock.after(UNDO_MS, async () => {
        await update($, directs, d => {
          const result = d[key]
          return result?.at === at ? { ...d, [key]: { ...result, undo: false } } : d
        })
        wanted = 'fetch'
      })
  } catch (error) {
    const message = error instanceof Refused ? error.message : m.direct.failed(error instanceof Error ? error.message : String(error))
    await setDirect($, key, { action, phase: 'failed', at: Date.now(), message })
  } finally {
    writing.delete(key)
  }
}

// Assign me is the one write with an opposite, so its Undo really takes it back.
async function undoAssign($: EngineInterface, key: string, target: DirectTarget) {
  try {
    await gh($, writeArgs('assign', target, await loginName($), true), await ghEnv($))
    await setDirect($, key, undefined)
  } catch (error) {
    await setDirect($, key, { action: 'assign', phase: 'failed', at: Date.now(), message: m.direct.failed(error instanceof Error ? error.message : String(error)) })
  }
}

function toast($: EngineInterface, text: string) {
  const now = Date.now()
  const at = Math.max(now, toastFreeAt)
  toastFreeAt = at + TOAST_GAP_MS
  if (at === now) $.ui.toast(text)
  else $.clock.after(at - now, () => $.ui.toast(text))
}

// Run by the session that just fetched; a failure keeps the last style and tries again a day later.
async function refreshStyle($: EngineInterface, env: Record<string, string>) {
  // Only auto review reads the style, so nothing is learned, and no comment of mine is sent, while it is off.
  if (!config.auto.isOn) return
  const file = await readJson($, styleFile(), {} as StyleFile)
  if (file === undefined || !shouldBuildStyle(file, Date.now())) return
  try {
    const reviewed: Pages<GqlReviewed> = await searchAll(ghOf($), STYLE_QUERY, { q: styleQuery(config.scope) }, env, STYLE_PRS, STYLE_JQ)
    const samples = styleSamples(reviewed.nodes, reviewed.login ?? '')
    const prompt = stylePrompt(samples)
    if (prompt === undefined) {
      await writeJson($, styleFile(), { rules: STYLE_RULES, checkedAt: Date.now(), samples: samples.length } satisfies StyleFile)
      return
    }
    const reply = await ask($, styleRules(config.language), prompt, 400)
    const profile = reply.text === undefined ? undefined : parseStyle(reply.text)
    if (profile === undefined) throw new Error(reply.reason ?? 'empty reply')
    await writeJson($, styleFile(), { profile, rules: STYLE_RULES, checkedAt: Date.now(), samples: samples.length } satisfies StyleFile)
  } catch {
    await writeJson($, styleFile(), { ...file, retryAt: Date.now() + STYLE_RETRY_MS } satisfies StyleFile).catch(() => undefined)
  }
}

// The fetching session records each head it sees, so every session counts the same wait from the same moment.
async function trackAuto($: EngineInterface, list: InboxItem[]) {
  if (!config.auto.isOn) return
  const file = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
  if (file === undefined) return
  const next = trackHeads(file, list, Date.now())
  if (JSON.stringify(next) !== JSON.stringify(file)) await writeJson($, autoFile(), next)
  await update($, autoReview, () => next)
  // A run whose job went is never stored; its session stops the subagent on its next tick, and its folder goes now.
  for (const [key, job] of Object.entries(file.jobs)) if (job.status === 'running' && next.jobs[key] !== job) await removeRun($, job)
}

// Turning it on, by the setting or the switch, is what older requests are measured against; turning it off forgets it, so on again starts afresh.
async function syncEnabled($: EngineInterface) {
  const file = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
  if (file === undefined) return
  config.auto = { ...config.auto, isOn: switchedOn(file, autoOption) }
  if (config.auto.isOn === (file.enabledAt !== undefined)) return update($, autoReview, () => file)
  const { enabledAt: _, ...off } = file
  const next = config.auto.isOn ? { ...file, enabledAt: Date.now() } : off
  await writeJson($, autoFile(), next)
  await update($, autoReview, () => next)
  toast($, config.auto.isOn ? m.auto.turnedOn : m.auto.turnedOff)
}

// Pressed in one session, it holds in all of them: the shared file carries it.
// Turned on, this session becomes the one that runs reviews; turned off, none is named.
async function switchAuto($: EngineInterface) {
  await editAuto($, ({ reviewer: _, ...file }) => {
    const isOn = !switchedOn(file, autoOption)
    return { ...file, switch: { isOn }, ...(isOn ? { reviewer: selfId } : {}) }
  })
  await syncEnabled($)
}

// Turning it on spends tokens and shows on others' PRs, so it asks first, as a card's writes do; off needs no asking.
async function pressSwitch($: EngineInterface) {
  if (config.auto.isOn) return switchAuto($)
  const at = await $.clock.now()
  await update($, autoAsking, () => at)
  void $.ui.focus({ requestId: PANE, key: 'auto-cancel' }).catch(() => undefined)
  $.clock.after(CONFIRM_MS, () => void update($, autoAsking, a => (a === at ? null : a)))
}

async function confirmSwitch($: EngineInterface) {
  const at = await read($, autoAsking)
  if (at === null || (await $.clock.now()) - at < CONFIRM_GUARD_MS) return
  await update($, autoAsking, () => null)
  await switchAuto($)
  // The first time on, the settings open under the switch.
  if (!config.auto.isOn || !(await editAuto($, file => (file.setupAt === undefined ? { ...file, setupAt: Date.now() } : undefined)))) return
  await update($, autoSettings, () => true)
}

// One line asking Claude to go through the settings; the tools carry the list and the writes.
async function fillSetup($: EngineInterface) {
  return $.prompt.fill({ text: m.prompt.autoSetup(SETTING_TOOLS.list, SETTING_TOOLS.set), mode: 'append' })
}

// Writes one auto review setting as /config does; the engine then loads the mod again with it.
// A session whose /config lists no plugin rows saves it with the CLI instead, applied from the next start.
async function setAutoSetting($: EngineInterface, key: AutoSettingKey, value: string): Promise<{ deny?: string; isLater?: boolean }> {
  try {
    const row = settingRowKey((await $.config.list()).map(r => r.key), key)
    if (row) return await $.config.set({ key: row, value })
    const id = installedId((await $.process.run(['claude', 'plugin', 'list', '--json'])).stdout)
    if (!id) return { deny: 'no installed review-inbox is on, so the setting has nowhere to be saved' }
    const run = await $.process.run(['claude', 'plugin', 'configure', id, '--values-stdin'], { stdin: JSON.stringify({ [key]: value }) })
    return run.exitCode === 0 ? { isLater: true } : { deny: (run.stderr || run.stdout).trim().split('\n')[0] || 'claude plugin configure failed' }
  } catch (error) {
    return { deny: error instanceof Error ? error.message : String(error) }
  }
}

// Refuses a setting the list does not have, or a value outside its choices.
function checkSetting(key: string, value: string): string | undefined {
  const setting = AUTO_SETTINGS.find(s => s.key === key)
  if (!setting) return `no auto review setting is called ${key}; the settings are ${AUTO_SETTINGS.map(s => s.key).join(', ')}`
  const choices = choicesOf(setting)
  if (choices && !choices.includes(value)) return `${key} takes ${setting.takes}`
  return undefined
}

// Check all: the posted reviews shown leave their group; one posted since the press stays.
const checkAuto = ($: EngineInterface, ats: number[]) =>
  editAuto($, file => {
    const posted = (file.posted ?? []).filter(p => !ats.includes(p.at))
    return { ...file, posted: posted.length > 0 ? posted : undefined }
  })

// A run asked for by hand skips the wait, the size limit and the daily limit, for this head only; it is also Try again.
async function runAuto($: EngineInterface, key: string) {
  const file = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
  const job = file?.jobs[key]
  if (!file || !job) return
  // Try again after a failure starts afresh.
  const next = { ...file, jobs: { ...file.jobs, [key]: { ...job, manual: true as const, status: undefined, attempts: 0, error: undefined, reviewId: undefined, staleFrom: undefined, prev: undefined, elsewhere: undefined } } }
  await writeJson($, autoFile(), next)
  await update($, autoReview, () => next)
}

// Read, changed and written whole; `change` answering undefined writes nothing.
async function editAuto($: EngineInterface, change: (file: AutoReviewFile) => AutoReviewFile | undefined) {
  const file = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
  const next = file && change(file)
  if (!next) return undefined
  await writeJson($, autoFile(), next)
  await update($, autoReview, () => next)
  return next
}

// With `head`, only while the job is still that head's: a new head replaces the job, and a run of the old one must not write into it.
const setJob = ($: EngineInterface, key: string, fields: Partial<AutoJob>, head?: string) =>
  editAuto($, file => {
    const job = file.jobs[key]
    return job && (head === undefined || job.headSha === head) ? { ...file, jobs: { ...file.jobs, [key]: { ...job, ...fields } } } : undefined
  })

// A job no run holds: undefined fields are left out when the file is written.
const IDLE = { status: undefined, agentId: undefined, runner: undefined, session: undefined, folder: undefined, checkout: undefined, lock: undefined, elsewhere: undefined, draft: undefined }

const prOf = (key: string) => {
  const at = key.lastIndexOf('#')
  return { repo: key.slice(0, at), number: Number(key.slice(at + 1)) }
}

// The 👀 comes off first, so my other machines may review the PR; then the worktree, so the checkout forgets it; then the folder.
async function removeRun($: EngineInterface, job: AutoJob) {
  if (job.lock && isLockPath(job.lock)) await gh($, ['api', '-X', 'DELETE', job.lock], await ghEnv($)).catch(() => undefined)
  // The path comes from a shared file: nothing outside the mod's own runs folder is ever removed.
  if (!job.folder?.startsWith(`${await cacheDir($)}/runs/`) || job.folder.includes('..')) return
  const run = (argv: string[]) => $.process.run(argv, { timeoutMs: 60_000 }).catch(() => undefined)
  if (job.checkout) await run(['git', '-C', job.checkout, 'worktree', 'remove', '--force', `${job.folder}/repo`])
  // shortcut: rm is POSIX only, as mv is above; on Windows without WSL a run folder stays behind
  await run(['rm', '-rf', job.folder])
}

// A run that failed: once more while attempts remain, else the card says why and offers Try again.
async function failRun($: EngineInterface, key: string, error: string, isFinal = false) {
  const file = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
  const job = file?.jobs[key]
  if (!job) return
  await removeRun($, job)
  const attempts = (job.attempts ?? 0) + 1
  // Claude Code refuses an agent for a session that was stopped and got no input since; that English text says nothing of what to do.
  const reason = /nobody has sent input since/.test(error) ? m.auto.sessionStopped : error
  await setJob($, key, attempts < MAX_ATTEMPTS && !isFinal ? { ...IDLE, attempts } : { ...IDLE, attempts, status: 'failed', error: reason }, job.headSha)
}

// My pending review moved from an older commit with the same content: read as it is now (my edits on GitHub kept), deleted, made again on the head.
async function carryReview($: EngineInterface, key: string, item: InboxItem, prev: NonNullable<AutoJob['prev']>, files: PrFile[], env: Record<string, string>) {
  const body = (await gh($, reviewBodyArgs(item, prev.reviewId), env)).replace(/\n$/, '')
  const comments = jsonLines<GhComment>(await gh($, reviewCommentsArgs(item, prev.reviewId), env))
  const moved = carried(body, comments, prev.headSha, item.headSha)
  const create = (head: string, review: ReturnType<typeof carried>) => gh($, createArgs(item), env, createInput(head, review.body, review.comments))
  // GitHub takes no second pending review, so the old one goes first; a refused create puts it back where it was.
  await gh($, deleteReviewArgs(item, prev.reviewId), env)
  const id = await create(item.headSha, moved).catch(async (error: unknown) => {
    await create(prev.headSha, carried(body, comments, prev.headSha, prev.headSha)).catch(() => undefined)
    throw error
  })
  await setJob(
    $,
    key,
    { ...IDLE, status: 'done', reviewId: Number(id.trim()), contentKey: contentKey(files), carriedFrom: prev.headSha, prev: undefined, ...(prev.result ? { result: prev.result } : {}) },
    item.headSha,
  )
}

// The repository's folder, fetched and checked out at the head beside the diff; undefined leaves the diff alone to read.
async function addCheckout($: EngineInterface, item: InboxItem, folder: string): Promise<string | undefined> {
  const place = await placeFor($, item.repo)
  const path = place.kind === 'here' ? await $.session.cwd() : place.kind === 'folder' ? place.path : undefined
  if (path === undefined) return undefined
  const git = (args: string[]) => $.process.run(['git', '-C', path, ...args], { timeoutMs: 120_000 }).catch(() => undefined)
  if ((await git(['fetch', '--quiet', 'origin', `pull/${item.number}/head`]))?.exitCode !== 0) return undefined
  // Detached and inside the mod's folder: nothing in my checkout changes but its list of worktrees.
  return (await git(['worktree', 'add', '--detach', `${folder}/repo`, item.headSha]))?.exitCode === 0 ? path : undefined
}

// My 👀 on the PR, added now or taken over from a machine that stopped an hour ago; no path when the repository takes no reactions, and the run goes ahead.
async function takeLock($: EngineInterface, pr: InboxItem, env: Record<string, string>): Promise<{ path?: string } | { elsewhere: number }> {
  const add = async () => readLock(await gh($, lockArgs(pr), env).catch(() => ''))
  let lock = await add()
  if (lock && !lock.isNew && Date.now() - lock.createdAt > LOCK_MS) {
    // shortcut: two machines taking over the same stale 👀 at once both review; it needs a machine to stop mid-review first
    await gh($, ['api', '-X', 'DELETE', lockPath(pr, lock.id)], env).catch(() => undefined)
    lock = await add()
  }
  if (lock && !lock.isNew) return { elsewhere: lock.createdAt }
  return lock ? { path: lockPath(pr, lock.id) } : {}
}

// What both reviewers of a run are told besides their task.
// What the severities are called on a review: my names when I set all four, else the language's.
const severityNames = () => parseSeverityNames(config.autoSeverityNames, m.auto.severities)

async function runFacts($: EngineInterface, folder: string, hasCheckout: boolean, repo: string): Promise<RunFacts> {
  const style = learnedStyle(await readJson($, styleFile(), {} as StyleFile))
  const context = (await Promise.all(CONTEXT_FILES.map(async f => ((await $.fs.exists(`${folder}/${f.name}`)) ? [f.name] : [])))).flat()
  const siblings = (
    await Promise.all(
      siblingRepos(repo, await read($, repos), config.repoPaths).map(async r => {
        const place = await placeFor($, r)
        const path = place.kind === 'folder' ? place.path : place.kind === 'here' ? await $.session.cwd() : undefined
        return path ? [{ repo: r, path }] : []
      }),
    )
  ).flat()
  return { folder, hasCheckout, context, repos: siblings, ...(config.autoInstructions ? { instructions: config.autoInstructions } : {}), ...(style ? { style } : {}), language: m.model.language, severities: severityNames() }
}

// Started by the session that won the runner claim. GitHub is asked first: another machine may have reviewed this head already.
async function startRun($: EngineInterface, key: string) {
  const item = (await read($, items)).find(i => itemKey(i) === key)
  if (!item) return void (await setJob($, key, IDLE))
  try {
    const env = await ghEnv($)
    // The list can be a refresh behind: a head that already moved waits, uncounted, for the new head's job instead of a review of old code.
    if ((await gh($, headArgs(item), env)).trim() !== item.headSha) return void (await setJob($, key, IDLE, item.headSha))
    const mineNow = myReview(jsonLines<GhReview>(await gh($, reviewsArgs(item), env)), await loginName($), item.headSha)
    const files = jsonLines<PrFile>(await gh($, filesArgs(item), env))
    // My pending review on an older commit: carried when the content is unchanged; else, under an auto post setting, the one the
    // auto review left there is deleted and this head reviewed and posted; else the card offers Review again.
    if (mineNow?.kind === 'pending' && mineNow.commit !== item.headSha) {
      const prev = (await read($, autoReview)).jobs[key]?.prev
      if (prev?.reviewId === mineNow.id && prev.contentKey === contentKey(files)) return await carryReview($, key, item, prev, files, env)
      if (!replacesPending(config.autoPost, prev, mineNow)) return void (await setJob($, key, { ...IDLE, status: 'stale', reviewId: mineNow.id, staleFrom: mineNow.commit }, item.headSha))
      await gh($, deleteReviewArgs(item, mineNow.id), env)
    } else if (mineNow) return void (await setJob($, key, { ...IDLE, status: 'done', ...(mineNow.kind === 'pending' ? { reviewId: mineNow.id } : {}) }, item.headSha))
    const lock = await takeLock($, item, env)
    if ('elsewhere' in lock) return void (await setJob($, key, { ...IDLE, elsewhere: { since: lock.elsewhere, until: Date.now() + ELSEWHERE_MS } }, item.headSha))
    // Stored before anything can fail, so every way out of the run takes it off again.
    if (lock.path) await setJob($, key, { lock: lock.path }, item.headSha)
    const folder = `${await cacheDir($)}/runs/${runName(key, item.headSha)}`
    await $.fs.write(`${folder}/pr.diff`, await gh($, diffArgs(item), env))
    if (item.reviewedSha && item.reviewedSha !== item.headSha) await $.fs.write(`${folder}/since.diff`, await gh($, sinceArgs(item, item.reviewedSha, item.headSha), env))
    // What GitHub will not give is left out; the review goes ahead on the rest.
    const context = contextArgs(item, item.headSha)
    await Promise.all(CONTEXT_FILES.map(({ name }) => gh($, context[name], env).then(text => $.fs.write(`${folder}/${name}`, text)).catch(() => undefined)))
    await setJob($, key, { folder, contentKey: contentKey(files), heartbeatAt: Date.now() }, item.headSha)
    const checkout = await addCheckout($, item, folder)
    if (checkout) await setJob($, key, { checkout, heartbeatAt: Date.now() }, item.headSha)
    await $.agent.register(reviewerSpec(config.autoModel, config.autoSkills, config.autoTurns, config.autoTools))
    const name = agentName('auto-review', key, item.headSha)
    const spawned = await $.agent.spawn({
      name,
      subagentType: AGENT_TYPE,
      description: `Auto review ${item.repo} #${item.number}`,
      prompt: reviewerPrompt(item, await runFacts($, folder, checkout !== undefined, item.repo)),
      model: config.autoModel,
      cwd: folder,
    })
    if (spawned.deny !== undefined) throw new Error(spawned.deny)
    // A spawn a hook answered carries no id (the engine sets it); the agent list still names the run.
    const agentId = spawned.agentId ?? (await $.agent.list()).find(a => a.name === name)?.id
    if (!agentId) throw new Error('no agent started')
    const today = new Date().toDateString()
    await editAuto($, file => {
      const job = file.jobs[key]
      if (job?.headSha !== item.headSha) return undefined
      return { ...file, day: today, started: startedToday(file, Date.now()) + 1, jobs: { ...file.jobs, [key]: { ...job, agentId, heartbeatAt: Date.now() } } }
    })
  } catch (error) {
    await failRun($, key, error instanceof Error ? error.message : String(error))
  }
}

// Stores the subagent's answer as my pending review on the head it read, unless one of mine got there first.
async function finishRun($: EngineInterface, agentId: string, answer: string, tokens: number | undefined, isAborted: boolean) {
  const file = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
  const found = Object.entries(file?.jobs ?? {}).find(([, j]) => j.agentId === agentId && j.status === 'running')
  if (!found) return
  const [key, job] = found
  // Stopped from the task list, say: started again it would only spend the tokens again, so it waits for Try again.
  if (isAborted) {
    await removeRun($, job)
    return void (await setJob($, key, { ...IDLE, status: 'failed', error: m.auto.stopped }, job.headSha))
  }
  // An answer whose verdict or counts its own findings do not bear out is read as no answer, and tried again.
  const parsed = parseReview(answer)
  const result = parsed && !reviewProblem(parsed, severityNames()) ? parsed : undefined
  if (!result) {
    const rows = await $.session.messages({ agentId }).catch(() => undefined)
    return Array.isArray(rows) && ranOutOfTurns(rows) ? failRun($, key, m.auto.turnLimit(config.autoTurns), true) : failRun($, key, m.auto.unreadable)
  }
  // With autoReviewVerify a draft with findings goes to a second reviewer first; its answer is the one stored.
  if (config.autoVerify && !job.draft && result.findings.length > 0) return verifyRun($, key, job, result, tokens)
  const spent = job.draft ? (job.draft.tokens ?? 0) + (tokens ?? 0) || undefined : tokens
  const pr = prOf(key)
  try {
    const env = await ghEnv($)
    const pendingId = async () => {
      const mineNow = myReview(jsonLines<GhReview>(await gh($, reviewsArgs(pr), env)), await loginName($), job.headSha)
      return mineNow ? (mineNow.kind === 'pending' ? mineNow.id : -1) : undefined
    }
    let reviewId = await pendingId()
    if (reviewId === undefined) {
      const { comments, rest } = placeFindings(jsonLines<PrFile>(await gh($, filesArgs(pr), env)), result.findings, severityNames())
      const body = reviewBody(result.summary, result.findings, rest, job.headSha, job.contentKey ?? '', severityNames())
      // GitHub allows one pending review a PR: a create refused because another machine made one adopts that one.
      reviewId = await gh($, createArgs(pr), env, createInput(job.headSha, body, comments)).then(
        id => Number(id.trim()),
        async (error: unknown) => {
          const adopted = await pendingId()
          if (adopted === undefined) throw error
          return adopted
        },
      )
    }
    await removeRun($, job)
    // Posted by itself as autoReviewPost says; a post GitHub refuses leaves it my pending review, to post from the card.
    const post = reviewId > 0 ? autoPost(config.autoPost, result.verdict) : undefined
    // GitHub takes a review of an older commit, so a head that moved while the reviewer read stops the post, as it stops a card's;
    // the review stays pending on the head it read, and the new head's run replaces it.
    const target = { repo: pr.repo, number: pr.number, title: '', sha: job.headSha, reviewId }
    const refused = post
      ? await (async () => {
          if ((await gh($, headArgs(target), env)).trim() !== job.headSha) return m.direct.newCommits
          await gh($, writeArgs(post, target, ''), env)
          return undefined
        })().catch((error: unknown) => (error instanceof Error && error.message) || String(error))
      : undefined
    if (post && refused === undefined) {
      const verdict = post === 'post-comment' ? 'comment' : result.verdict
      const item = (await read($, items)).find(i => itemKey(i) === key)
      await setJob($, key, { ...IDLE, status: 'closed', reviewId: undefined, result: undefined }, job.headSha)
      const posted = { ...pr, title: item?.title ?? '', url: item?.url ?? `https://github.com/${pr.repo}/pull/${pr.number}`, verdict, at: Date.now() }
      await editAuto($, file => ({ ...file, posted: [...(file.posted ?? []), posted] }))
      return toast($, `${m.auto.posted(m.auto.verdicts[verdict])} · ${pr.repo} #${pr.number}`)
    }
    await setJob($, key, { ...IDLE, status: 'done', result, ...(reviewId > 0 ? { reviewId } : {}), ...(spent ? { tokens: spent } : {}) }, job.headSha)
    toast($, `${refused === undefined ? m.auto.finished(m.auto.verdicts[result.verdict]) : m.auto.postFailed(refused)} · ${pr.repo} #${pr.number}`)
  } catch (error) {
    await failRun($, key, error instanceof Error ? error.message : String(error))
  }
}

// The second reviewer takes over the run: same folder, same 👀, and the job now waits on its answer.
async function verifyRun($: EngineInterface, key: string, job: AutoJob, draft: AutoResult, tokens: number | undefined) {
  try {
    const name = agentName('auto-review-check', key, job.headSha)
    const spawned = await $.agent.spawn({
      name,
      subagentType: AGENT_TYPE,
      description: `Check auto review ${key}`,
      prompt: verifierPrompt(draft, await runFacts($, job.folder ?? '', job.checkout !== undefined, key.slice(0, key.lastIndexOf('#')))),
      model: config.autoModel,
      ...(job.folder ? { cwd: job.folder } : {}),
    })
    if (spawned.deny !== undefined) throw new Error(spawned.deny)
    const agentId = spawned.agentId ?? (await $.agent.list()).find(a => a.name === name)?.id
    if (!agentId) throw new Error('no agent started')
    await setJob($, key, { agentId, heartbeatAt: Date.now(), draft: { result: draft, ...(tokens ? { tokens } : {}) } }, job.headSha)
  } catch (error) {
    await failRun($, key, error instanceof Error ? error.message : String(error))
  }
}

let isTicking = false
// The running job this session last found quiet, as `key@startedAt`.
let quietRun: string | undefined
const LIVE = ['pending', 'running', 'waiting']

// Every session looks at the shared file on the sync timer; only a local read until a job is due. One review runs at a time across sessions.
async function tickAuto($: EngineInterface) {
  if (!config.auto.isOn || isResting || isTicking) return
  isTicking = true
  try {
    const file = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
    if (!file) return
    // A reviewer of mine no running job holds lost its job to a new head, a closed PR or a withdrawn request: stopped, its result never stored.
    const held = new Set(Object.values(file.jobs).flatMap(j => (j.status === 'running' && j.agentId ? [j.agentId] : [])))
    for (const agent of await $.agent.list())
      if (agent.type === AGENT_TYPE && LIVE.includes(agent.status) && !held.has(agent.id)) await $.tool.call({ tool: 'TaskStop', task_id: agent.id }).catch(() => undefined)
    const running = Object.entries(file.jobs).find(([, j]) => j.status === 'running')
    if (running) {
      const [key, job] = running
      // The session whose agent list has the run renews it, a reload of the mod included; one gone quiet is requeued.
      const isMine = job.agentId !== undefined && (await $.agent.list()).some(a => a.id === job.agentId && LIVE.includes(a.status))
      const run = `${key}@${job.startedAt}`
      const isQuiet = !isMine && Date.now() - (job.heartbeatAt ?? 0) > RUN_STALE_MS
      if (isMine) await setJob($, key, { runner: sessionToken, session: { id: selfId, runner: sessionToken }, heartbeatAt: Date.now() })
      // Its session closed: back to the front of the queue, not counted as an attempt. Quiet on two ticks in a row, as after a sleep every run is quiet until its session renews it.
      else if (isQuiet && quietRun === run) {
        await removeRun($, job)
        await setJob($, key, { ...IDLE, manual: true }, job.headSha)
      }
      quietRun = isQuiet ? run : undefined
      return
    }
    if (!mayStart(file, selfId)) return
    const key = nextJob(autoStates(file, await read($, items), config.auto, Date.now()))
    if (!key) return
    // As sync claims the fetch: write, wait, read back; the last claim written wins.
    await setJob($, key, { status: 'running', runner: sessionToken, session: { id: selfId, runner: sessionToken }, startedAt: Date.now(), heartbeatAt: Date.now() })
    await $.clock.sleep(500)
    const settled = await readJson($, autoFile(), { jobs: {} } as AutoReviewFile)
    if (settled?.jobs[key]?.runner !== sessionToken) return
    await startRun($, key)
  } finally {
    isTicking = false
  }
}

// Every session runs this; only the one that finds the shared file stale and wins the claim goes to GitHub.
async function sync($: EngineInterface, force = false) {
  const file = await readJson($, inboxFile(), { items: [] } as InboxFile)
  if (file === undefined) return
  if (isResting || isFetching || !shouldFetch(file, Date.now(), force, config.refreshMs)) return show($, file)

  isFetching = true
  try {
    // Sessions started together all see the file stale; the last claim written wins, the others back off.
    const claim = { ...file, fetchingSince: Date.now(), fetchingBy: sessionToken }
    await writeJson($, inboxFile(), claim)
    await $.clock.sleep(500)
    const settled = await readJson($, inboxFile(), { items: [] } as InboxFile)
    if (settled?.fetchingBy !== sessionToken) return
    await show($, claim)

    // Each list is written as it arrives, which also renews the claim; writes go in order, and none after the fetch ends.
    let partial: InboxFile = claim
    let saving = Promise.resolve()
    let isDone = false
    const save: Save = lists => {
      if (isDone) return saving
      partial = { ...partial, ...lists, capped: { ...partial.capped, ...lists.capped }, fetchingSince: Date.now() }
      const next = partial
      // shortcut: a list write that fails is skipped; the final write below still lands, or the fetch fails as before
      saving = saving
        .then(async () => {
          await writeJson($, inboxFile(), next)
          await show($, next)
        })
        .catch(() => undefined)
      return saving
    }

    let result: InboxFile
    let env: Record<string, string> | undefined
    try {
      env = await ghEnv($)
      const [tabs, groups, notifications, fetched] = await Promise.all([
        fetchTabs(ghOf($), config.scope, env, file.issues ?? [], save, config.rule),
        fetchGroups($, env).then(async found => (await save({ groups: found }), found)),
        fetchActivity($, env, file.activity).then(async found => (await save({ activity: found }), found)),
        fetchInbox(ghOf($), [config.scope, config.reviewScope], env, file.items, summarizerOf($, env), () => save({})).then(async found => (await save({ items: found.items }), found)),
      ])
      result = { items: fetched.items, ...tabs, groups, activity: notifications, capped: { ...tabs.capped, review: fetched.capped }, fetchedAt: Date.now() }
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error)
      const message = isGatewayTimeout(raw) ? m.status.timeout : raw
      // Keep the lists this fetch did get, the last good ones otherwise, and try again in a minute, not after a full refresh interval.
      result = { items: partial.items, mine: partial.mine, issues: partial.issues, groups: partial.groups, activity: partial.activity, capped: partial.capped, fetchedAt: file.fetchedAt ?? Date.now(), retryAt: Date.now() + RETRY_MS, error: message }
    }
    isDone = true
    await saving
    await writeJson($, inboxFile(), result)
    if (result.error === undefined) await trackAuto($, result.items).catch(() => undefined)
    await show($, result)
    if (env !== undefined && result.error === undefined) await refreshStyle($, env)
  } finally {
    isFetching = false
  }
}

async function show($: EngineInterface, file: InboxFile) {
  // Cards coming or going above would move the ones being picked while the person scrolls on to the next.
  if ((await read($, added)).length > 0) {
    heldFile = file
    return
  }
  const claimed = file.fetchingSince !== undefined && Date.now() - file.fetchingSince < CLAIM_MS
  // A file written by an older version of the mod, in this or another session, lacks newer fields;
  // a missing list keeps what is shown rather than blanking a tab.
  const prs = file.mine?.map(pr => ({ ...pr, newReviews: pr.newReviews ?? [] }))
  const issueList = file.issues
  await update($, items, () => file.items)
  if (prs) await update($, mine, () => prs)
  if (issueList) await update($, issues, () => issueList)
  await update($, capped, () => file.capped ?? {})
  const groupList = file.groups
  if (groupList) await update($, groupResults, () => groupList)
  const notifications = file.activity
  if (notifications) await update($, activity, () => notifications)
  await update($, status, () =>
    claimed
      ? { kind: 'loading' as const, updatedAt: file.fetchedAt }
      : file.error
        ? { kind: 'error' as const, message: file.error, updatedAt: file.fetchedAt }
        : { kind: 'ready' as const, updatedAt: file.fetchedAt },
  )
  const hiddenNow = await readJson($, hiddenFile(), {} as Record<string, string>)
  if (hiddenNow !== undefined) await update($, hidden, () => hiddenNow)
  const notesNow = await readJson($, notesFile(), {} as Record<string, Note>)
  if (notesNow !== undefined) await update($, notes, () => notesNow)
  // The switch may have been pressed in another session.
  await syncEnabled($).catch(() => undefined)

  // An empty file from before the first fetch, or an error result, must not become the baseline, or everything reads as new.
  if (claimed || file.fetchedAt === undefined || file.error !== undefined) return
  // A session's first look compares with what the last session saw, and sums up in one toast what changed while none was open.
  const isFirstLook = shownKeys === undefined
  // A stale file is about to be fetched again; taking it as the baseline would announce its news one by one after the fetch.
  if (isFirstLook && Date.now() - file.fetchedAt > config.refreshMs) return
  const last = isFirstLook ? await readJson($, shownFile(), {} as Shown) : undefined
  const fresh = newArrivals(shownKeys ?? last?.reviews, file.items, config.unchanged)
  const prNews = prs ? prAlerts(shownPrKeys ?? last?.prs, prs) : []
  const newIssues = issueList ? issueAlerts(shownIssueKeys ?? last?.issues, issueList) : []
  if (isFirstLook) {
    const text = awayText(fresh.length, prNews, newIssues, m)
    if (text) toast($, text)
  } else {
    for (const item of fresh.slice(0, 3)) {
      toast($, `${m.toast.newRequest} · ${item.repo} #${item.number} · ${item.summary}`)
    }
    if (fresh.length > 3) toast($, m.toast.moreRequests(fresh.length - 3))
    for (const alert of prNews.slice(0, 3)) toast($, prAlertText(alert, m))
    if (prNews.length > 3) toast($, m.toast.morePrAlerts(prNews.length - 3))
    for (const issue of newIssues.slice(0, 3)) {
      toast($, `${m.issueKind[issue.kind]} · ${issue.repo} #${issue.number} · ${issue.title}`)
    }
    if (newIssues.length > 3) toast($, m.toast.moreIssueAlerts(newIssues.length - 3))
  }
  shownKeys = shownReady(file.items, config.unchanged)
  if (prs) shownPrKeys = prSeenKeys(prs)
  if (issueList) shownIssueKeys = issueList.map(issueKey)
  const shown: Shown = { reviews: shownKeys, prs: shownPrKeys, issues: shownIssueKeys }
  if (JSON.stringify(shown) !== shownWritten) {
    shownWritten = JSON.stringify(shown)
    await writeJson($, shownFile(), shown).catch(() => undefined)
  }
  if (notesNow !== undefined) {
    // Snoozed alone: a card that was away at the last look and no longer is came back by its day or its news.
    const snoozed = awayTests({}, notesNow, Date.now())
    const cards = [
      ...file.items.map(i => ({ key: itemKey(i), name: `${i.repo} #${i.number}`, isAway: snoozed.review(i) })),
      ...(prs ?? []).map(pr => ({ key: prHideKey(pr), name: `${pr.repo} #${pr.number}`, isAway: snoozed.pr(pr) })),
      ...(issueList ?? []).map(i => ({ key: issueHideKey(i), name: `${i.repo} #${i.number}`, isAway: snoozed.issue(i) })),
    ]
    const before = shownSnoozed
    shownSnoozed = cards.filter(c => c.isAway).map(c => c.key)
    // A note cleared or unsnoozed by hand has no snooze left, so it is not announced.
    for (const c of cards.filter(c => before?.includes(c.key) && !c.isAway && notesNow[c.key]?.until !== undefined)) {
      toast($, [m.toast.back, c.name, notesNow[c.key]?.text].filter(Boolean).join(' · '))
    }
  }
  await flashDrops($)
}

// What the band counts, after hides and snoozes: compared with the last count to flash a drop.
async function bandNow($: EngineInterface): Promise<BandCounts> {
  const away = awayTests(await read($, hidden), await read($, notes), Date.now())
  const reviews = (await read($, items)).filter(i => !i.isDraft && !away.review(i) && !isMuted(i, config.unchanged))
  const searches = bandSearchCount(searchGroups(m, (await read($, actions)).groups).groups, await read($, groupResults))
  return bandCounts(reviews.length, (await read($, mine)).filter(pr => !away.pr(pr)), (await read($, issues)).filter(i => !away.issue(i)), searches)
}

async function flashDrops($: EngineInterface) {
  const counts = await bandNow($)
  const drops = droppedCounts(lastBand, counts)
  lastBand = counts
  if (isStill || drops.length === 0) return
  await update($, dropped, () => drops)
  $.clock.after(FLASH_MS, () => void update($, dropped, () => []))
}

// Read as the drawer opens, not while it is up, so a card stays marked until it closes.
async function loadSeen($: EngineInterface) {
  const seen = await readJson($, seenFile(), {} as { at?: number })
  await update($, seenAt, () => seen?.at ?? 0)
}

async function loadDisplay($: EngineInterface) {
  const file = await readJson($, DISPLAY_FILE, {} as { hidden?: unknown })
  if (file) await update($, display, () => parseHidden(file.hidden))
}

async function setDisplay($: EngineInterface, hiddenParts: DisplayPart[]) {
  await update($, display, () => hiddenParts)
  await writeJson($, DISPLAY_FILE, { hidden: hiddenParts })
}

async function openDrawer($: EngineInterface) {
  // Opening an open drawer only brings it forward; its picks wait for the close that fills them.
  if (!(await $.ui.panes()).some(p => p.id === PANE)) {
    // What the draft already asks for shows as added; a sent or cleared draft frees the cards again.
    const { text } = await $.prompt.read()
    const cards = await pickable($)
    await update($, requested, () => cards.filter(c => hasRequest(text, c.url)).map(c => c.key))
    await clearAdded($)
    if (config.defaultSearch) await update($, query, () => config.defaultSearch)
    await loadSeen($)
    await loadDisplay($)
    await loadActions($)
    // A group added or edited since the last fetch has nothing to show yet.
    const results = await read($, groupResults)
    if (searchGroups(m, (await read($, actions)).groups).groups.some(g => !resultOf(g, results))) wanted = 'fetch'
  }
  await $.ui.open({
    id: PANE,
    title: m.title,
    focus: true,
    closeOnEscape: true,
    columns: Math.max(60, Math.floor(terminalColumns / 2)),
    // Inline (not fullscreen) the pane opens a third tall by default: one card. Ask for what the layout spares.
    rows: 200,
  })
}

type Pickable = { key: string; url: string; review?: InboxItem; task?: Task }

// Every card Review or a task button can pick, by the key its hide and note use.
async function pickable($: EngineInterface): Promise<Pickable[]> {
  const task = (card: MyPr | IssueItem, key: string): Pickable[] => {
    const kind = taskOf(card)
    const base = 'base' in card ? card.base : undefined
    return kind ? [{ key, url: card.url, task: { kind, repo: card.repo, url: card.url, ...(base ? { base } : {}) } }] : []
  }
  return [
    ...(await read($, items)).map(i => ({ key: itemKey(i), url: i.url, review: i })),
    ...(await read($, mine)).flatMap(pr => task(pr, prHideKey(pr))),
    ...(await read($, issues)).flatMap(i => task(i, issueHideKey(i))),
  ]
}

// This session's folder when it holds the repository, else the one remembered for it while that folder is still there.
async function placeFor($: EngineInterface, repo: string): Promise<Place> {
  const place = placeOf(repo, (await read($, sessions))[selfId], await read($, repos), mappedPath(repo, config.repoPaths, home))
  return place.kind === 'folder' && !(await $.fs.exists(place.path)) ? { kind: 'unknown' } : place
}

// Filling the prompt takes the keyboard from the drawer, so Review and the task buttons only mark a card and the drawer's close fills them all.
const addCard = ($: EngineInterface, key: string) => addCards($, [key])

// The single press and All actions share this, so a card is marked the same way from either.
async function addCards($: EngineInterface, keys: string[]) {
  const have = await read($, added)
  const asked = await read($, requested)
  const fresh = keys.filter(key => !have.includes(key) && !asked.includes(key))
  if (fresh.length === 0) return
  await update($, added, () => [...have, ...fresh])
  $.ui.toast(m.toast.added(have.length + fresh.length))
}

// Read at each drawer open and each /review-inbox buttons, so an edit to the file shows without a restart.
async function loadActions($: EngineInterface) {
  actionsPath = `${await cacheDir($)}/${ACTIONS_FILE}`
  const text = (await $.fs.exists(actionsPath)) ? await $.fs.read(actionsPath).catch(() => '') : undefined
  await update($, actions, () => parseActions(text))
}

// Scopes with more buttons than a row can take in at a glance.
const crowdedScopes = (buttons: { scope: ButtonScope }[]) =>
  (['review', 'pr', 'issue'] as const)
    .map(scope => [scope, buttons.filter(b => b.scope === scope).length] as const)
    .filter(([, n]) => n > MAX_PER_SCOPE)

// What /review-inbox buttons prints: the file, what of mine it holds, and each entry left out with its reason.
async function buttonsReport($: EngineInterface): Promise<string> {
  await loadActions($)
  const own = await read($, actions)
  const isEmpty = own.buttons.length + own.groups.length + own.errors.length === 0
  return [
    m.buttons.file(home && actionsPath.startsWith(`${home}/`) ? `~${actionsPath.slice(home.length)}` : actionsPath),
    isEmpty ? m.buttons.none : m.buttons.counts(own.buttons.length, own.groups.length),
    ...own.errors.map(error => errorText(error, m)),
    ...crowdedScopes(mergeById(builtInButtons(m), own.buttons)).map(([scope, n]) => m.buttons.tooMany(n, m.buttons.scopes[scope])),
    m.buttons.how,
  ].join('\n')
}

// What a card's own buttons can fill in, by the key its hide and note use.
async function buttonCards($: EngineInterface): Promise<Map<string, Vars>> {
  return new Map<string, Vars>([
    ...(await read($, items)).map(i => [itemKey(i), { RepoName: i.repo, PrNumber: `${i.number}`, PrUrl: i.url, PrTitle: i.title, Author: i.author }] as const),
    ...(await read($, mine)).map(
      pr => [prHideKey(pr), { RepoName: pr.repo, PrNumber: `${pr.number}`, PrUrl: pr.url, PrTitle: pr.title, HeadRefName: pr.branch, BaseRefName: pr.base }] as const,
    ),
    ...(await read($, issues)).map(i => [issueHideKey(i), { RepoName: i.repo, IssueNumber: `${i.number}`, IssueTitle: i.title, IssueUrl: i.url }] as const),
  ])
}

// One line per press of a card's own button, in the order pressed.
async function buttonPrompts($: EngineInterface, keys: string[]): Promise<string> {
  const buttons = mergeById(builtInButtons(m), (await read($, actions)).buttons)
  const cards = await buttonCards($)
  let text = ''
  for (const key of keys) {
    const at = key.lastIndexOf('::')
    const vars = at > 0 ? cards.get(key.slice(0, at)) : undefined
    const id = key.slice(at + 2)
    const button = id === MERGE ? { prompt: m.direct.mergePrompt } : buttons.find(b => b.id === id)
    if (!vars || !button) continue
    const place = await placeFor($, vars.RepoName ?? '')
    const repoPath = place.kind === 'folder' ? place.path : place.kind === 'here' ? await $.session.cwd() : ''
    text += `${fillTemplate(button.prompt, { ...vars, RepoPath: repoPath })}\n`
  }
  return text
}

// False only when a dialog holds the keys: that passes, so the drawer stays open with its picks and the next close tries again.
async function fillAdded($: EngineInterface): Promise<boolean> {
  const byKey = new Map((await pickable($)).map(c => [c.key, c]))
  const keys = await read($, added)
  const chosen = keys.flatMap(key => byKey.get(key) ?? [])
  if (keys.length > 0) {
    const { text } = await $.prompt.read()
    const jobs = (await read($, autoReview)).jobs
    const reviewsOn = chosen.flatMap(c => c.review ?? [])
    const pending: Record<string, PendingReview> = {}
    for (const i of reviewsOn) {
      const job = jobs[itemKey(i)]
      if (job?.headSha === i.headSha && job.reviewId) pending[itemKey(i)] = { id: job.reviewId, where: workWhere(await placeFor($, i.repo), i.repo, true, m) }
    }
    const reviews = reviewPrompts(text, reviewsOn, m, pending, config.reviewSkill)
    const tasks = await Promise.all(chosen.flatMap(c => c.task ?? []).map(async task => ({ task, place: await placeFor($, task.repo) })))
    const queued = reviews + taskPrompts(text + reviews, tasks, m)
    const own = await buttonPrompts($, keys)
    const before = text + queued
    const all = queued + (own && before !== '' && !before.endsWith('\n') ? `\n${own}` : own)
    const filled = all ? await $.prompt.fill({ text: all, mode: 'append' }) : undefined
    if (filled?.isFilled === false) {
      $.ui.toast(m.toast.promptBusy)
      if (filled.refusal === 'dialog') return false
    }
  }
  await clearAdded($)
  return true
}

async function clearAdded($: EngineInterface) {
  await update($, added, () => [])
  const file = heldFile
  heldFile = undefined
  if (file) await show($, file)
}

// A running review names the session it runs in, as every session shows the same line; one an older release or another machine runs has no session to name.
function runningText(s: Extract<AutoState, { kind: 'running' }>, now: number, known: Record<string, Presence>): string {
  const text = m.auto.running(Math.max(0, Math.floor((now - s.since) / 60_000)))
  if (s.session === undefined) return text
  return `${text} · ${s.session === selfId ? m.auto.runHere : m.auto.runOther(known[s.session]?.folder)}`
}

// A card's auto review line, and the band's; a done review with a result draws its own.
function autoText(s: AutoState, now: number, isAway: boolean, known: Record<string, Presence>): string {
  return s.kind === 'manual'
    ? s.why === 'before'
      ? m.auto.before
      : m.auto.tooBig
    : s.kind === 'settling'
      ? m.auto.settling(Math.max(1, Math.ceil((s.startsAt - now) / 60_000)))
      : s.kind === 'capped'
        ? m.auto.capped
        : s.kind === 'running'
          ? runningText(s, now, known)
          : s.kind === 'done'
            ? s.reviewId
              ? m.auto.pending
              : m.auto.reviewed
            : s.kind === 'failed'
              ? m.auto.failed(s.error)
              : s.kind === 'stale'
                ? m.auto.stale(s.from.slice(0, 7))
                : isAway
                  ? m.auto.waitingSession
                  : m.auto.queued(s.ahead)
}

// Whether each kind of card is out of view: hidden until its news, or snoozed until its day or its news.
function awayTests(hiddenMap: Record<string, string>, notesMap: Record<string, Note>, now: number) {
  const away = (key: string, test: (hideMap: Record<string, string>) => boolean) => test(hiddenMap) || isSnoozed(notesMap[key], key, now, test)
  return {
    review: (i: InboxItem) => away(itemKey(i), hideMap => isHidden(hideMap, i)),
    pr: (pr: MyPr) => away(prHideKey(pr), hideMap => isPrHidden(hideMap, pr)),
    issue: (i: IssueItem) => away(issueHideKey(i), hideMap => isIssueHidden(hideMap, i)),
  }
}

async function liveKeys($: EngineInterface) {
  return new Set([
    ...(await read($, items)).map(itemKey),
    ...(await read($, mine)).map(prHideKey),
    ...(await read($, issues)).map(issueHideKey),
    ...(await read($, activity)).threads.map(threadKey),
  ])
}

// Read-modify-write on its own file, like a hide.
async function setNotes($: EngineInterface, change: (n: Record<string, Note>) => Record<string, Note>) {
  const current = await readJson($, notesFile(), {} as Record<string, Note>)
  if (current === undefined) {
    $.ui.toast(m.toast.retry)
    return
  }
  const next = keptNotes(change(current), await liveKeys($), Date.now())
  await writeJson($, notesFile(), next)
  await update($, notes, () => next)
  await flashDrops($)
}

// Saving the text keeps a snooze already set; an empty note with no snooze is no note.
async function saveNote($: EngineInterface, key: string, text: string, snooze?: { until: number; mark: string }) {
  await setNotes($, n => {
    const { [key]: old, ...rest } = n
    const note = { ...old, ...snooze, text: text.trim(), savedAt: Date.now() }
    return note.text || note.until !== undefined ? { ...rest, [key]: note } : rest
  })
  await update($, editing, () => '')
}

// Show all ends the snoozes of the same cards; their text stays.
async function unsnooze($: EngineInterface, keys: string[]) {
  await setNotes($, n =>
    Object.fromEntries(
      Object.entries(n)
        .map(([k, note]): [string, Note] => [k, keys.includes(k) ? { text: note.text, savedAt: note.savedAt } : note])
        .filter(([, note]) => note.text || note.until !== undefined),
    ),
  )
}

// Reloads this session once when a newer release asks; the command waits until the session is idle.
async function answerReload($: EngineInterface) {
  const request = await readJson($, RELOAD_FILE, undefined as ReloadRequest | undefined)
  if (!request || !shouldReload(request, version, loadedAt)) return
  // Answered, even if the reload is refused or another session's clock runs ahead.
  loadedAt = Math.max(Date.now(), request.at)
  await $.command.run({ command: 'reload-plugins' })
}

// Tells the other sessions what this one is on, and reads what they are on.
// shortcut: two sessions writing in the same instant can drop one entry until its next check-in, 30 seconds on; lock the file if that shows
async function checkIn($: EngineInterface, leaving = false) {
  const file = await readJson($, SESSIONS_FILE, {} as Record<string, Presence>)
  if (file === undefined) return
  const { [selfId]: old, ...others } = liveSessions(file, Date.now())
  let next = others
  if (!leaving) {
    const cwd = await $.session.cwd()
    const git = (args: string[]) =>
      $.process.run(['git', '-C', cwd, ...args]).then(r => (r.exitCode === 0 ? r.stdout : ''), () => '')
    const branch = (await git(['branch', '--show-current'])).trim()
    const remotes = [...new Set((await git(['remote', '-v'])).split('\n').flatMap(line => repoOf(line.split(/\s+/)[1] ?? '') ?? []))]
    const prs = [...new Set([...(old?.prs ?? []), ...linked])].slice(-20)
    const folder = cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd
    next = { ...others, [selfId]: { at: Date.now(), folder, remotes, prs, ...(branch ? { branch } : {}), ...(version ? { version } : {}) } }
    await rememberFolder($, remotes, () => git(['rev-parse', '--path-format=absolute', '--git-common-dir']))
  }
  await writeJson($, SESSIONS_FILE, next)
  await update($, sessions, () => next)
}

// Remembers which folder holds each of this session's repositories, so a card in another session can name it.
// shortcut: a folder moved or deleted is dropped only when a card's fill finds it gone; prune the file if it grows stale
async function rememberFolder($: EngineInterface, remotes: string[], commonDir: () => Promise<string>) {
  const file = await readJson($, REPOS_FILE, {} as RepoPaths)
  if (file === undefined) return
  home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
  const top = remotes.length > 0 ? mainCheckout(await commonDir(), home) : undefined
  // Written only when a folder changes, not at every check-in.
  const next = top !== undefined && remotes.some(repo => file[repo]?.path !== top) ? remember(file, remotes, top, Date.now()) : file
  if (next !== file) await writeJson($, REPOS_FILE, next)
  await update($, repos, () => next)
}

// Read-modify-write on its own file, so a hide never races a fetch rewriting the inbox.
async function setHidden($: EngineInterface, change: (hideMap: Record<string, string>) => Record<string, string>) {
  const current = await readJson($, hiddenFile(), {} as Record<string, string>)
  if (current === undefined) {
    $.ui.toast(m.toast.retry)
    return
  }
  const live = await liveKeys($)
  const next = Object.fromEntries(Object.entries(change(current)).filter(([key]) => live.has(key)))
  await writeJson($, hiddenFile(), next)
  await update($, hidden, () => next)
  await flashDrops($)
}

export const register: Register = (on, options) => {
  const opts = options as Options
  optionValues = opts
  languageOption = opts.language
  const minutes = Number(opts.refreshMinutes)
  config = {
    scope: (opts.scope ?? '').trim(),
    reviewScope: (opts.reviewScope ?? '').trim(),
    defaultSearch: (opts.defaultSearch ?? '').trim(),
    githubUser: (opts.githubUser ?? '').trim(),
    language: 'en',
    refreshMs: (Number.isFinite(minutes) && minutes >= 5 ? minutes : 10) * 60_000,
    repoPaths: parseRepoPaths(opts.repoPaths ?? ''),
    motion: opts.motion === 'off' ? 'off' : 'auto',
    directActions: opts.directActions === 'on',
    reviewSkill: parseReviewSkill(opts.reviewSkill),
    unchanged: parseUnchanged(opts.unchangedRerequests),
    rule: { approver: (opts.mergeApprover ?? '').trim(), doorLabel: (opts.mergeDoorLabel ?? '').trim() },
    auto: { isOn: opts.autoReview === 'on', daily: parseDaily(opts.autoReviewDaily), large: opts.autoReviewLarge !== 'off', backlog: opts.autoReviewBacklog !== 'off', settleMs: parseSettle(opts.autoReviewSettleMinutes) },
    autoModel: opts.autoReviewModel === 'opus' ? 'opus' : 'sonnet',
    autoVerify: opts.autoReviewVerify === 'on',
    autoPost: opts.autoReviewPost === 'comment' || opts.autoReviewPost === 'verdict' ? opts.autoReviewPost : 'pending',
    autoSkills: parseSkills(opts.autoReviewSkills),
    autoTurns: parseTurns(opts.autoReviewMaxTurns),
    autoTools: parseTools(opts.autoReviewTools),
    autoInstructions: (opts.autoReviewInstructions ?? '').trim(),
    autoSeverityNames: opts.autoReviewSeverityNames ?? '',
  }
  m = MESSAGES.en
  autoOption = config.auto.isOn

  on('session.start', async ($, e, next) => {
    // Before anything is drawn or fetched: the language decides the strings and which shared file is read.
    config.language = await resolveLanguage($)
    m = MESSAGES[config.language]
    home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
    ghRepo = await $.env.get('GH_REPO')
    // The name is PASEO_ENV in paseo/shared/host.ts, spelled out since $.env.get takes a literal.
    isResting = (await $.env.get('REVIEW_INBOX_PASEO').catch(() => undefined)) === '1'
    await loadActions($).catch(() => undefined)
    // A pane a reload kept open was not opened through openDrawer.
    await loadSeen($).catch(() => undefined)
    isStill =
      config.motion === 'off' || (await $.settings.read({ key: 'prefersReducedMotion' }).then(v => v === true, () => false))
    await syncEnabled($).catch(() => undefined)
    // A reload keeps an open pane, its title and the last drawing; bring them to the language just resolved.
    const pane = (await $.ui.panes()).find(p => p.id === PANE)
    if (pane && pane.title !== m.title) await $.ui.open({ id: PANE, title: m.title, closeOnEscape: true })
    $.ui.invalidate('ui.render')
    await $.command.register({ name: 'review-inbox', description: m.command.description, argumentHint: '[buttons | add-button | add-search | auto-review-config | auto-review-here | auto-review-anywhere]' })
    await Promise.all([
      $.tool.register({ name: 'auto_review_settings', description: "Lists the review inbox's auto review settings: what each does, what it takes, its default and its value now." }),
      $.tool.register({
        name: 'set_auto_review_setting',
        description: "Changes one of the review inbox's auto review settings, as /config does; it applies at once. Only for a value the person chose.",
        inputSchema: { type: 'object', properties: { setting: { type: 'string', enum: AUTO_SETTINGS.map(s => s.key) }, value: { type: 'string' } }, required: ['setting', 'value'] },
      }),
    ]).catch(() => undefined)
    // Spread sessions opened together so they do not all find the file stale in the same second.
    $.clock.after(1_000 + Math.floor(Math.random() * 4_000), () => void sync($))
    $.clock.every(SYNC_MS, () => void sync($))
    // Ticks with auto review off cost a check of a flag: the switch can turn it on at any time.
    $.clock.every(SYNC_MS, () => void tickAuto($).catch(() => undefined))
    selfId = await $.session.id()
    loadedAt = Date.now()
    version = await $.fs
      .read(`${$.plugin.root}/.claude-plugin/plugin.json`)
      .then(text => (JSON.parse(text) as { version?: string }).version)
      .catch(() => undefined)
    $.clock.after(1_000, () => void checkIn($).catch(() => undefined))
    $.clock.every(SYNC_MS, () => void checkIn($).catch(() => undefined))
    $.clock.every(SYNC_MS, () => void answerReload($).catch(() => undefined))
    $.clock.every(1_000, () => {
      if (!wanted) return
      const force = wanted === 'fetch'
      wanted = undefined
      void sync($, force)
    })
    return next(e)
  })

  // The reviewer is the mod's alone: a type the model could see would add a line to every request of the session.
  on('agent.offer', { agent: AGENT_TYPE }, async () => ({ isOffered: false }))

  // A review's answer arrives as its subagent's last turn; the main loop's turns carry no agentId.
  on('turn.complete', async ($, e, next) => {
    // A review turned off while it ran is still stored.
    if (e.agentId) {
      const tokens = e.usage ? tokensOf(e.usage) : undefined
      await finishRun($, e.agentId, e.answer, tokens, e.isAborted).catch(() => undefined)
    }
    return next(e)
  })

  // A prompt that links to a PR on the lists puts it in progress in this session.
  on('prompt.submit', async ($, e, next) => {
    const urls = [...(await read($, items)), ...(await read($, mine))].map(pr => pr.url).filter(url => hasRequest(e.text, url))
    if (urls.length > 0) {
      linked = [...linked, ...urls]
      await checkIn($).catch(() => undefined)
    }
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await checkIn($, true).catch(() => undefined)
    return next(e)
  })

  on('tool.call', { tool: SETTING_TOOLS.list }, async () => ({
    result: `On and off is the Auto review switch's alone, so it is not listed.\n${setupList(optionValues)}`,
  }))

  on('tool.call', { tool: SETTING_TOOLS.set }, async ($, e) => {
    // The tool's arguments arrive beside its name.
    const { setting, value } = e as unknown as { setting: string; value?: string }
    const refused = checkSetting(setting, value ?? '')
    if (refused) return { deny: refused }
    const { deny, isLater } = await setAutoSetting($, setting as AutoSettingKey, value ?? '')
    if (deny) return { deny }
    return { result: isLater ? `${setting} is saved as ${value || 'empty'}; it applies once Claude Code restarts.` : `${setting} is now ${value || 'empty'}; it applies at once.` }
  })

  on('command.run', { command: 'review-inbox' }, async ($, e) => {
    const sub = e.args.trim()
    if (sub === 'buttons') return { text: await buttonsReport($) }
    if (sub === 'auto-review-config') {
      const filled = await fillSetup($)
      return { text: filled.isFilled ? m.command.filled : m.toast.promptBusy }
    }
    if (sub === 'auto-review-here') {
      await editAuto($, file => ({ ...file, reviewer: selfId }))
      return { text: m.command.reviewerHere }
    }
    if (sub === 'auto-review-anywhere') {
      await editAuto($, ({ reviewer: _, ...file }) => file)
      return { text: m.command.reviewerAnywhere }
    }
    if (sub === 'add-button' || sub === 'add-search') {
      await loadActions($)
      const text = sub === 'add-button' ? m.prompt.addButton(actionsPath, VARIABLES.join(', ')) : m.prompt.addGroup(actionsPath)
      const filled = await $.prompt.fill({ text, mode: 'append' })
      return { text: filled.isFilled ? m.command.filled : m.toast.promptBusy }
    }
    terminalColumns = e.presentation.columns
    await openDrawer($)
    wanted ??= 'sync'
    return { text: m.command.opened }
  })

  // Fill before the drawer goes, so a fill a dialog refuses keeps it open; answering without next keeps a pane.
  on('ui.close', { id: PANE }, async ($, e, next) => {
    if (e.origin.kind === 'unload') return next(e)
    await Promise.all(Object.keys(await read($, settling)).map(id => settle($, id)))
    await update($, confirming, () => null)
    const isFilled = await fillAdded($).catch(() => {
      $.ui.toast(m.toast.retry)
      return true
    })
    if (!isFilled) return { value: undefined }
    await writeJson($, seenFile(), { at: Date.now() }).catch(() => undefined)
    return next(e)
  })

  // Each plugin draws its own row of the band; the others' go first, so a plan band stays above this one whichever plugin loads first.
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) => {
    const own = e.props.rows.filter(r => r.plugin === 'review-inbox')
    return next({ ...e, props: { ...e.props, rows: [...e.props.rows.filter(r => r.plugin !== 'review-inbox'), ...own] } })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.viewport) terminalColumns = e.viewport.columns
    const below = await next(e)
    if (e.props.hasSurvey) return below
    const now = Date.now()
    const everything = await read($, items)
    const autoNow = await read($, autoReview)
    const focus = bandFocus(autoStates(autoNow, everything, config.auto, now))
    // Off the terminal the desktop app draws every site again on any state write (anthropics/claude-code#99211), which drops presses in the drawer.
    const tickMs = bandTickMs(focus?.state, selfId, e.surface === 'terminal' && !isStill)
    if (spinTimer?.ms !== tickMs) {
      spinTimer?.timer.cancel()
      spinTimer = tickMs === undefined ? undefined : { ms: tickMs, timer: $.clock.every(tickMs, () => void update($, spin, n => n + 1)) }
    }
    const away = awayTests(await read($, hidden), await read($, notes), now)
    const reviews = everything.filter(i => !i.isDraft && !away.review(i) && !isMuted(i, config.unchanged))
    const band = await bandNow($)
    const counts = bandLabels(band, m, await read($, capped))
    if (counts.length === 0) return below
    // bandLabels keeps this order and leaves out the same zeros.
    const keys = BAND_KEYS.filter(k => band[k] > 0)
    const flashing = await read($, dropped)
    // Auto reviews posted by themselves and not checked yet.
    const finished = autoNow.posted?.length ?? 0
    const focused = focus && everything.find(i => itemKey(i) === focus.key)
    const known = await read($, sessions)
    const isAway = reviewerAway(autoNow, known)
    const frame = SPIN[(await read($, spin)) % SPIN.length]

    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const Svg = 'Svg' in elements && !isStill ? elements.Svg : undefined
    const oldest = reviews.length > 0 ? Math.max(...reviews.map(i => waitingDays(i.requestedAt, now))) : undefined

    // What hooks beneath draw on this row goes first; on builds before AbovePromptList, where the band was one row, that is the other plugins' bands.
    return (
      <Box flexDirection="column">
        {below}
        <Box flexDirection="row" justifyContent="space-between">
          <Box flexDirection="row">
            <Text color={oldest === undefined ? 'subtle' : ageColor(oldest)}>▌ </Text>
            <Text bold>
              {counts.map((label, i) => (
                <Text key={keys[i]} color={flashing.includes(keys[i]!) ? 'success' : undefined}>
                  {i > 0 ? ' · ' : ''}
                  {label}
                </Text>
              ))}
            </Text>
            {finished > 0 && <Text color="suggestion">{m.band.autoDone(finished)}</Text>}
          </Box>
          <Button key="open" label={m.band.open} variant="primary" onPress={() => void openDrawer($)} />
        </Box>
        {focus && focused && (
          <Box flexDirection="row">
            {focus.state.kind === 'running' && Svg ? (
              <Box flexDirection="row" alignItems="center">
                <Text>{'  '}</Text>
                <Svg source={spinSvg(Date.now())} alt={frame!} width={12} height={12} />
                <Text> </Text>
              </Box>
            ) : (
              <Text color={focus.state.kind === 'running' ? 'suggestion' : 'subtle'}>{`  ${focus.state.kind === 'running' ? frame : '◷'} `}</Text>
            )}
            {/* The repository gives way first on a narrow terminal; the number and the time stay. */}
            <Box flexShrink={1} minWidth={0}>
              <Text bold wrap="truncate-end">
                {focused.repo}
              </Text>
            </Box>
            <Box flexShrink={0}>
              <Text color={focus.state.kind === 'running' ? 'suggestion' : 'subtle'}>
                {` #${focused.number} · ${autoText(focus.state, now, isAway, known)}`}
                {focus.waiting > 0 && <Text dimColor>{m.band.autoWaiting(focus.waiting)}</Text>}
              </Text>
            </Box>
          </Box>
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button, Link } = elements
    // The mobile app draws no field yet: no search there, and notes are shown but not written.
    const Input = 'Input' in elements ? elements.Input : undefined
    const Select = 'Select' in elements ? elements.Select : undefined
    const now = Date.now()
    const notesMap = await read($, notes)
    const away = awayTests(await read($, hidden), notesMap, now)
    const rawQuery = await read($, query)
    const hiddenParts = await read($, display)
    const shows = (part: DisplayPart) => !hiddenParts.includes(part)
    // Without a field the search could not be cleared, so a default one is left out there.
    const q = Input ? rawQuery.trim() : ''
    const editingKey = await read($, editing)
    const everything = await read($, items)
    const state = await read($, status)
    const stored = await read($, tab)
    // A tab kept from before the tabs were merged opens To review.
    const active: Tab = stored === 'work' || stored === 'browse' ? stored : 'review'
    const allPrs = await read($, mine)
    const allIssues = await read($, issues)
    const live = liveSessions(await read($, sessions), now)
    const older = olderSessions(live, selfId, version)
    const asked = version !== undefined && (await read($, reloadAsked)) === version
    // This session's repositories come first in every group; the scope buttons narrow the tabs to them.
    const here = thisRepos(live[selfId], ghRepo)
    const shownReviews = hereFirst(everything.filter(i => !away.review(i) && !isAwayUnchanged(i, config.unchanged)), here)
    const shownPrs = hereFirst(allPrs.filter(pr => !away.pr(pr)), here)
    const shownIssues = hereFirst(allIssues.filter(i => !away.issue(i)), here)
    const allShown = [...shownReviews, ...shownPrs, ...shownIssues]
    const isMixed = allShown.some(c => isHere(c.repo, here)) && !allShown.every(c => isHere(c.repo, here))
    const narrow = isMixed && (await read($, onlyHere))
    const scoped = <T extends { repo: string }>(cards: T[]) => (narrow ? cards.filter(c => isHere(c.repo, here)) : cards)
    const list = scoped(shownReviews)
    const ready = list.filter(i => !i.isDraft)
    const drafts = list.filter(i => i.isDraft)
    const myPrs = scoped(shownPrs)
    const myIssues = scoped(shownIssues)
    const cappedTabs = await read($, capped)
    const shut = await read($, collapsed)
    // Size is known for review requests only, so the other tabs keep their own order under it.
    const chosen = await read($, sort)
    const order: Sort = chosen === 'size' && active !== 'review' ? 'default' : chosen
    // A muted request goes after the other cards in any order.
    const sorted = <T extends object>(cards: T[]) => mutedLast(sortCards(cards, order), config.unchanged)
    const pageStarts = await read($, pages)
    // What the cards of one drawing may take, and what they took.
    let budget: Size = { nodes: Infinity, chars: Infinity, text: Infinity }
    let left = budget
    let used = NO_SIZE
    // The cards that fit what is left, in order; the first that does not ends the run.
    const fit = (cards: RenderChildren[]) => {
      const shown: RenderChildren[] = []
      for (const card of cards) {
        const size = sizeOf(card)
        if (size.nodes > left.nodes || size.chars > left.chars || size.text > left.text) break
        left = { nodes: left.nodes - size.nodes, chars: left.chars - size.chars, text: left.text - size.text }
        used = plus(used, size)
        shown.push(card)
      }
      return shown
    }
    const addedKeys = [...(await read($, added)), ...(await read($, requested))]
    const where = (pr: { repo: string; url: string; branch?: string }) =>
      workingOn(live, pr).map(id => (id === selfId ? m.session.here : live[id]!.folder))
    const sessionLine = (pr: { repo: string; url: string; branch?: string }) => {
      const names = where(pr)
      return names.length > 0 && <Text color="suggestion">{m.session.at(names.join(', '))}</Text>
    }
    const repoPaths = await read($, repos)
    // Where the card's task would be worked on, beside its button; whether the folder still exists is checked at the fill.
    const taskRow = (card: MyPr | IssueItem, key: string) => {
      const kind = taskOf(card)
      if (!kind) return undefined
      const place = placeOf(card.repo, live[selfId], repoPaths, mappedPath(card.repo, config.repoPaths, home))
      const hint =
        place.kind === 'here'
          ? m.card.here
          : place.kind === 'folder'
            ? m.card.at(home && place.path.startsWith(`${home}/`) ? `~${place.path.slice(home.length)}` : place.path)
            : m.card.noClone
      const isAdded = addedKeys.includes(key)
      return (
        <Box flexDirection="row" justifyContent="space-between" gap={1}>
          <Box flexShrink={1} minWidth={0}>
            <Text dimColor wrap="truncate-end">
              {hint}
            </Text>
          </Box>
          <Button
            key={`task-${card.url}`}
            label={isAdded ? m.card.added : m.card.task[kind]}
            {...(isAdded ? { dimColor: true } : { variant: 'primary' as const })}
            onPress={() => void addCard($, key)}
          />
        </Box>
      )
    }

    const own = await read($, actions)
    const buttons = mergeById(builtInButtons(m), own.buttons)
    const { groups, extra: extraGroups } = searchGroups(m, own.groups)
    const results = await read($, groupResults)
    const notified = await read($, activity)
    const pendingThreads = await read($, settling)
    const settleFailures = await read($, settleErrors)
    const hiddenMap = await read($, hidden)
    const cardUrls = new Set([...everything, ...allPrs, ...allIssues].map(c => c.url))
    const threads = shownThreads(notified.threads, cardUrls).filter(t => !isThreadHidden(hiddenMap, t))
    const openThreads = threads.filter(t => !pendingThreads[t.id])
    const moreKey = await read($, more)
    const seen = await read($, seenAt)
    // Updated since the drawer was last closed, as GitHub's inbox marks what changed since my last visit.
    const newDot = (updatedAt: string | undefined) =>
      seen > 0 && updatedAt !== undefined && Date.parse(updatedAt) > seen && <Text color="suggestion">● </Text>
    const asking = await read($, confirming)
    const askingAuto = await read($, autoAsking)
    const settingsOpen = await read($, autoSettings)
    const directResults = await read($, directs)
    // A card's writes to GitHub, its confirm row in their place while one is asked; `extra` is the Merge button, which the setting does not hide.
    const directRow = (key: string, target: DirectTarget, offered: DirectAction[], extra?: RenderChildren, suggested?: DirectAction) => {
      if (asking?.key === key && needsConfirm(asking.action)) {
        const action = asking.action
        return (
          <Box flexDirection="column">
            <Text color="warning">{m.direct.ask[action](`${target.repo}#${target.number} "${target.title}"`, asking.login || '…')}</Text>
            <Box flexDirection="row" justifyContent="flex-end" gap={1}>
              <Button key={`direct-cancel-${key}`} label={m.direct.cancel} onPress={() => void update($, confirming, () => null)} />
              <Button key={`direct-confirm-${key}`} label={m.direct.confirm[action]} variant="primary" hotkey="y" onPress={() => void confirmDirect($)} />
            </Box>
          </Box>
        )
      }
      const result = directResults[key]
      // Auto review is its own switch: its post and discard buttons show without Direct GitHub actions.
      const shownActions = offered.filter(a => (config.directActions || isAutoAction(a)) && !(result?.action === a && result.phase !== 'failed'))
      if (!result && shownActions.length === 0 && !extra) return undefined
      return (
        <Box flexDirection="row" justifyContent="space-between" gap={1}>
          <Box flexShrink={1} minWidth={0}>
            {result?.phase === 'sending' && <Text dimColor>{m.direct.sending}</Text>}
            {result?.phase === 'done' && <Text color="success">✓ {m.direct.done[result.action]}</Text>}
            {result?.phase === 'failed' && <Text color="warning">{result.message}</Text>}
          </Box>
          <Box flexDirection="row" gap={1} flexShrink={0}>
            {extra}
            {result?.undo && <Button key={`direct-undo-${key}`} label={m.activity.undo} onPress={() => void undoAssign($, key, target)} />}
            {shownActions.map(a => (
              <Button
                key={`direct-${a}-${key}`}
                label={m.direct.label[a]}
                {...(a === suggested ? { variant: 'primary' as const } : {})}
                onPress={() => void pressDirect($, key, a, target)}
              />
            ))}
          </Box>
        </Box>
      )
    }
    const mergeButton = (key: string) => {
      const isAdded = addedKeys.includes(buttonKey(key, MERGE))
      return (
        <Button
          key={`merge-${key}`}
          label={isAdded ? m.card.added : m.direct.merge}
          {...(isAdded ? { dimColor: true } : { variant: 'primary' as const })}
          onPress={() => void addCard($, buttonKey(key, MERGE))}
        />
      )
    }
    const moreButton = (key: string, name = m.buttons.more) => (
      <Button
        key={`more-${key}`}
        label={`${moreKey === key ? '▾' : '▸'} ${name}`}
        dimColor
        onPress={() => void update($, more, open => (open === key ? '' : key))}
      />
    )
    // One card's row at a time, like the note editor; Note and Hide come first, as they are on every card.
    const moreRow = (key: string, scope: ButtonScope, hide: RenderChildren) =>
      moreKey === key && (
        <Box flexDirection="row" flexWrap="wrap" gap={1} marginTop={1}>
          {noteButton(key)}
          {hide}
          {buttons
            .filter(b => b.scope === scope)
            .map(b => {
              const isAdded = addedKeys.includes(buttonKey(key, b.id))
              return (
                <Button
                  key={`btn-${key}-${b.id}`}
                  label={isAdded ? m.card.added : b.name}
                  {...(isAdded ? { dimColor: true } : {})}
                  onPress={() => void addCard($, buttonKey(key, b.id))}
                />
              )
            })}
        </Box>
      )
    // All actions: what a card's Review and its own buttons do, for every ready review request at once, in the order shown; drafts are left out.
    const allRow = (cards: InboxItem[], name = m.buttons.all) => {
      if (cards.length === 0) return undefined
      const button = (key: string, name: string, keys: string[], isPrimary = false) => {
        const isAdded = keys.every(k => addedKeys.includes(k))
        return (
          <Button
            key={key}
            label={isAdded ? m.card.added : name}
            {...(isAdded ? { dimColor: true } : isPrimary ? { variant: 'primary' as const } : {})}
            onPress={() => void addCards($, keys)}
          />
        )
      }
      return (
        <Box flexDirection="column" marginBottom={1}>
          <Box flexDirection="row" justifyContent="flex-end">
            {moreButton(ALL, name)}
          </Box>
          {moreKey === ALL && (
            <Box flexDirection="row" flexWrap="wrap" justifyContent="flex-end" gap={1}>
              {buttons
                .filter(b => b.scope === 'review')
                .map(b => button(`all-btn-${b.id}`, b.name, cards.map(i => buttonKey(itemKey(i), b.id))))}
              {button('all-review', m.card.review, cards.map(itemKey), true)}
            </Box>
          )}
        </Box>
      )
    }
    // Settings live in /review-inbox buttons; the drawer speaks up only when actions.json needs fixing.
    const crowded = crowdedScopes(buttons)

    // Only when the tabs mix repositories; on every card it would say nothing.
    const hereTag = (repo: string) => isMixed && isHere(repo, here) && <Text dimColor> · {m.card.thisRepo}</Text>
    const detailsLine = (card: Parameters<typeof detailsText>[0]) => {
      const text = shows('details') && detailsText(card, m)
      return (
        text && (
          <Text dimColor wrap="truncate-end">
            {text}
          </Text>
        )
      )
    }

    // My note above the title, with its snooze day.
    const noteLine = (key: string) => {
      const note = notesMap[key]
      const until = note?.until === undefined ? undefined : new Date(note.until)
      const parts = [note?.text && m.note.shown(note.text), until && m.note.until(until.getMonth() + 1, until.getDate())].filter(Boolean)
      if (parts.length === 0) return undefined
      return (
        <Box flexDirection="row" justifyContent="space-between" gap={1}>
          <Box flexShrink={1} minWidth={0}>
            <Text color="suggestion" wrap="truncate-end">
              {parts.join(' · ')}
            </Text>
          </Box>
          <Button
            key={`note-clear-${key}`}
            label={m.note.clear}
            dimColor
            onPress={() => void setNotes($, n => Object.fromEntries(Object.entries(n).filter(([k]) => k !== key)))}
          />
        </Box>
      )
    }
    const noteButton = (key: string) =>
      Input && (
        <Button
          key={`note-${key}`}
          label={m.note.edit}
          dimColor
          onPress={() => {
            draft = notesMap[key]?.text ?? ''
            void update($, editing, () => key)
          }}
        />
      )
    // `mark` is read at the press: the hide mark a snooze ends on.
    const noteEditor = (key: string, mark: () => string) =>
      Input &&
      editingKey === key && (
        <Box flexDirection="column" marginTop={1}>
          <Input
            key={`note-input-${key}`}
            label={m.note.label}
            placeholder={m.note.placeholder}
            value={notesMap[key]?.text ?? ''}
            submitLabel={m.note.save}
            autoFocus
            onInput={value => {
              draft = value
            }}
            onSubmit={value => void saveNote($, key, value)}
          />
          <Box flexDirection="row" gap={1}>
            <Button key={`note-save-${key}`} label={m.note.save} variant="primary" onPress={() => void saveNote($, key, draft)} />
            <Button
              key={`note-tomorrow-${key}`}
              label={m.note.tomorrow}
              onPress={() => void saveNote($, key, draft, { until: snoozeUntil('tomorrow', new Date()), mark: mark() })}
            />
            <Button
              key={`note-week-${key}`}
              label={m.note.nextWeek}
              onPress={() => void saveNote($, key, draft, { until: snoozeUntil('nextWeek', new Date()), mark: mark() })}
            />
            <Button key={`note-cancel-${key}`} label={m.note.cancel} dimColor onPress={() => void update($, editing, () => '')} />
          </Box>
        </Box>
      )

    const autoNow = await read($, autoReview)
    const autoMap = autoStates(autoNow, everything, config.auto, now)
    const known = await read($, sessions)
    const isAway = reviewerAway(autoNow, known)
    // Where the card stands in auto review; nothing when it is off or the card is not one it reviews.
    const autoLine = (item: InboxItem) => {
      const key = itemKey(item)
      const s = autoMap[key]
      if (!s) return undefined
      if (s.kind === 'done' && s.result) {
        const { result } = s
        const counts = severityCounts(result.findings).map(c => `${c.count} ${severityNames()[c.severity]}`)
        const head = [m.auto.suggests(m.auto.verdicts[result.verdict]), counts.length > 0 ? counts.join(', ') : m.auto.noFindings, s.tokens ? m.auto.tokens(Math.round(s.tokens / 1000)) : '']
        return (
          <Box flexDirection="column" marginTop={1}>
            <Text color="suggestion">{head.filter(Boolean).join(' · ')}</Text>
            {s.carriedFrom && <Text dimColor>{m.auto.carried(s.carriedFrom.slice(0, 7))}</Text>}
            {bySeverity(result.findings)
              .slice(0, 3)
              .map((f, i) => (
                <Text key={`auto-finding-${key}-${i}`} dimColor wrap="truncate-end">
                  {severityNames()[f.severity]} · {f.path}:{f.line} · {f.body.split('\n')[0]}
                </Text>
              ))}
          </Box>
        )
      }
      const text = autoText(s, now, isAway, known)
      return (
        <Box flexDirection="row" justifyContent="space-between" gap={1} marginTop={1}>
          <Box flexShrink={1} minWidth={0}>
            <Text color={s.kind === 'failed' || s.kind === 'stale' ? 'warning' : 'suggestion'}>{text}</Text>
          </Box>
          {s.kind === 'failed' && <Button key={`auto-run-${key}`} label={m.auto.retry} onPress={() => void runAuto($, key)} />}
        </Box>
      )
    }
    // A finished auto review replaces Approve: GitHub takes no other review while mine is pending.
    const reviewRow = (item: InboxItem) => {
      const key = itemKey(item)
      const s = autoMap[key]
      const target = { repo: item.repo, number: item.number, title: item.title, sha: item.headSha }
      const open = <Link key={`auto-open-${key}`} href={`${item.url}/files`}>{m.auto.open} ↗</Link>
      if (s?.kind === 'stale') return directRow(key, { ...target, reviewId: s.reviewId }, STALE_ACTIONS, open)
      if (s?.kind !== 'done' || !s.reviewId) return directRow(key, target, reviewActions(item))
      const suggested = s.result ? (`post-${s.result.verdict === 'request-changes' ? 'changes' : s.result.verdict}` as const) : undefined
      return directRow(key, { ...target, reviewId: s.reviewId }, AUTO_ACTIONS, open, suggested)
    }
    // Off the terminal each card folds to a row, as in the Paseo panel: where and its state, then the title and one line; a press opens the rest, one card at a time.
    const isDesk = e.surface !== 'terminal'
    const openKey = await read($, opened)
    const deskRow = (key: string, head: RenderChildren, tag: RenderChildren, name: string, line: string | undefined, body: () => RenderChildren, url: string) => {
      const isOpen = openKey === key
      return (
        <Box key={`row-${key}`} flexDirection="column" paddingX={1} paddingY="xs">
          <Button key={`open-${key}`} plain onPress={() => void update($, opened, k => (k === key ? '' : key))}>
            <Box flexDirection="column">
              <Box flexDirection="row" justifyContent="space-between" gap={1}>
                <Box flexShrink={1} minWidth={0}>
                  <Text dimColor wrap="truncate-end">
                    {head}
                  </Text>
                </Box>
                <Box flexShrink={0}>{tag}</Box>
              </Box>
              <Text bold wrap={isOpen ? 'wrap' : 'truncate-end'}>
                {name}
              </Text>
              {line && !isOpen && (
                <Text dimColor wrap="truncate-end">
                  {line}
                </Text>
              )}
            </Box>
          </Button>
          {isOpen && (
            <Box flexDirection="column" marginTop={1} minWidth={0}>
              <Text>
                <Link href={url}>GitHub ↗</Link>
              </Text>
              {body()}
            </Box>
          )}
        </Box>
      )
    }
    const card = (item: InboxItem) => {
      const days = waitingDays(item.requestedAt, now)
      const isAdded = addedKeys.includes(itemKey(item))
      // With my pending review on the PR, the request works on that review rather than starting one.
      const auto = autoMap[itemKey(item)]
      const isPending = auto?.kind === 'done' && !!auto.reviewId
      const key = itemKey(item)
      const tone = item.isDraft ? 'inactive' : days >= 3 ? ageColor(days) : undefined
      const rerequest = item.isRerequest && <Text color="suggestion"> {isUnchangedRerequest(item) ? m.card.rerequestUnchanged(item.headSha.slice(0, 7)) : m.card.rerequest}</Text>
      // Everything under the title, the same on every surface.
      const rest = () => [
        detailsLine(item),
        autoLine(item),
        item.isRerequest && !!item.repliesSince && <Text color="suggestion">{m.card.repliesSince(item.repliesSince)}</Text>,
        shows('summary') && item.sinceLastReview && (
          <Box flexDirection="column" marginTop={1}>
            <Text color="suggestion">{m.card.sinceMyReview}</Text>
            <Text>{item.sinceLastReview}</Text>
          </Box>
        ),
        shows('summary') && (
          <Box flexDirection="column" marginTop={1}>
            <Text dimColor>{m.card.summary}</Text>
            <Text bold>{item.summary}</Text>
          </Box>
        ),
        shows('why') && item.why && (
          <Box flexDirection="column" marginTop={1}>
            <Text dimColor>{m.card.why}</Text>
            <Text>{item.why}</Text>
          </Box>
        ),
        shows('why') && item.impact.length > 0 && (
          <Box flexDirection="column" marginTop={1}>
            <Text dimColor>{m.card.impact}</Text>
            {item.impact.map(i =>
              i.warn ? (
                <Text color="warning">⚠️ {i.text}</Text>
              ) : (
                <Text>· {i.text}</Text>
              ),
            )}
          </Box>
        ),
        <Box flexDirection="row" justifyContent="space-between" flexWrap="wrap" columnGap={1} marginTop={1}>
          <Text dimColor>
            {shows('author') && `${item.author} · ${m.card.size(item.files, item.additions.toLocaleString(), item.deletions.toLocaleString())}`}
          </Text>
          <Box flexDirection="row" gap={1} flexShrink={0}>
            {moreButton(key)}
            <Button
              key={`review-${key}`}
              label={isAdded ? m.card.added : isPending ? m.auto.refine : m.card.review}
              {...(isAdded ? { dimColor: true } : { variant: 'primary' as const })}
              onPress={() => void addCard($, key)}
            />
          </Box>
        </Box>,
        reviewRow(item),
        moreRow(
          key,
          'review',
          <Button
            key={`hide-${item.repo}-${item.number}`}
            label={m.card.hide}
            dimColor
            onPress={() => void setHidden($, hideMap => ({ ...hideMap, [key]: item.headSha }))}
          />,
        ),
        noteEditor(key, () => item.headSha),
      ]
      if (isDesk)
        return deskRow(
          key,
          <Text>
            {newDot(item.updatedAt)}
            {item.repo} #{item.number}
            {hereTag(item.repo)}
            {rerequest}
          </Text>,
          <Text color={tone} bold={days >= 3 && !item.isDraft}>
            {m.card.waiting(days)}
          </Text>,
          item.title,
          shows('summary') ? item.summary : undefined,
          () => [sessionLine(item), noteLine(key), ...rest()],
          item.url,
        )
      return (
        <Box key={`card-${item.repo}-${item.number}`} flexDirection="row" marginBottom={1}>
          <Box width={1} flexShrink={0} backgroundColor={item.isDraft ? 'inactive' : ageColor(days)} />
          <Box flexDirection="column" paddingLeft={1} flexGrow={1} minWidth={0}>
            <Box flexDirection="row" justifyContent="space-between" flexWrap="wrap" columnGap={1}>
              <Text bold>
                {newDot(item.updatedAt)}
                {item.repo} #{item.number}
                {hereTag(item.repo)}
                {rerequest}
              </Text>
              <Text dimColor>
                <Text color={tone}>
                  {m.card.waiting(days)}
                </Text>
                {' · '}
                {item.team === undefined ? m.card.direct : m.card.team(item.team)}
              </Text>
            </Box>
            {sessionLine(item)}
            {noteLine(key)}
            <Text dimColor wrap="truncate-end">
              <Link href={item.url}>{item.title} ↗</Link>
            </Text>
            {rest()}
          </Box>
        </Box>
      )
    }

    // Each Box that shrinks or grows has minWidth 0: the desktop lays boxes out with CSS, where a box never narrows below its text unless told, so one long title pushed the whole card past the edge.
    const titleRow = (url: string, title: string, actions: RenderChildren) => (
      <Box flexDirection="row" justifyContent="space-between" gap={1}>
        <Box flexShrink={1} minWidth={0}>
          <Text dimColor wrap="truncate-end">
            <Link href={url}>{title} ↗</Link>
          </Text>
        </Box>
        <Box flexDirection="row" gap={1} flexShrink={0}>
          {actions}
        </Box>
      </Box>
    )

    const prCard = (pr: MyPr) => {
      const tone = TONE_COLOR[nextTone(pr)]
      const chips = prChips(pr, m, hiddenParts)
      const key = prHideKey(pr)
      const chipLine = chips.length > 0 && (
        <Text wrap="wrap">
          {chips.map((chip, n) => (
            <Text key={chip.text} color={chip.tone === 'text' ? undefined : TONE_COLOR[chip.tone]} bold={chip.tone === 'error'}>
              {n > 0 ? '  ' : ''}
              {chip.text}
            </Text>
          ))}
        </Text>
      )
      // Everything under the chips, the same on every surface.
      const rest = () => [
        detailsLine(pr),
        pr.newReviews.length > 0 && (
          <Text color="suggestion" wrap="truncate-end">
            {m.card.newReview(reviewers(pr))}
          </Text>
        ),
        taskRow(pr, key),
        directRow(key, { repo: pr.repo, number: pr.number, title: pr.title, sha: pr.headSha }, prActions(pr), canMerge(pr) && mergeButton(key)),
        // The chips only count approvals; who stands where shows with the card's actions.
        moreKey === key && pr.axes && pr.axes.reviewers.length > 0 && (
          <Box flexDirection="column" marginTop={1}>
            <Text dimColor>{m.myPr.detail.reviewers}</Text>
            {reviewerLines(pr.axes, m).map(r => (
              <Text key={`reviewer-${pr.url}-${r.login}`} wrap="truncate-end">
                <Text color={r.tone === 'text' ? undefined : TONE_COLOR[r.tone]}>{r.mark}</Text> {r.login} · {r.text}
              </Text>
            ))}
          </Box>
        ),
        moreRow(
          key,
          'pr',
          <Button
            key={`hide-${pr.url}`}
            label={m.card.hide}
            dimColor
            onPress={() => void setHidden($, hideMap => ({ ...hideMap, ...Object.fromEntries([prHide(pr, Date.now())]) }))}
          />,
        ),
        noteEditor(key, () => prHide(pr, Date.now())[1]),
      ]
      if (isDesk)
        return deskRow(
          key,
          <Text>
            {newDot(pr.updatedAt)}
            {pr.repo} #{pr.number}
            {hereTag(pr.repo)}
            {` · ${m.card.waiting(waitingDays(pr.createdAt, now))}`}
          </Text>,
          <Text color={tone} bold={tone !== 'subtle'}>
            {nextText(pr, m)}
          </Text>,
          pr.title,
          chips.map(c => c.text).join(' · ') || undefined,
          () => [sessionLine(pr), noteLine(key), chipLine, <Box flexDirection="row" justifyContent="flex-end">{moreButton(key)}</Box>, ...rest()],
          pr.url,
        )
      return (
      <Box key={`pr-${pr.url}`} flexDirection="row" marginBottom={1}>
        <Box width={1} flexShrink={0} backgroundColor={tone} />
        <Box flexDirection="column" paddingLeft={1} flexGrow={1} minWidth={0}>
          <Box flexDirection="row" justifyContent="space-between" flexWrap="wrap" columnGap={1}>
            <Text bold>
              {newDot(pr.updatedAt)}
              {pr.repo} #{pr.number}
              {hereTag(pr.repo)}
            </Text>
            <Text>
              <Text color={tone} bold={tone !== 'subtle'}>
                {nextText(pr, m)}
              </Text>
              <Text dimColor> · {m.card.waiting(waitingDays(pr.createdAt, now))}</Text>
            </Text>
          </Box>
          {sessionLine(pr)}
          {noteLine(key)}
          {titleRow(pr.url, pr.title, moreButton(key))}
          {chipLine}
          {rest()}
        </Box>
      </Box>
      )
    }

    const issueCard = (issue: IssueItem) => {
      const key = issueHideKey(issue)
      // Everything under the title, the same on every surface.
      const rest = () => [
        detailsLine(issue),
        issue.kind === 'reference' && (
          <Text dimColor>
            {m.card.referenced(issue.by ?? '', issue.target ?? '')}
          </Text>
        ),
        taskRow(issue, key),
        directRow(key, { repo: issue.repo, number: issue.number, title: issue.title }, issueActions(issue)),
        moreRow(
          key,
          'issue',
          <Button
            key={`hide-${issueKey(issue)}`}
            label={m.card.hide}
            dimColor
            onPress={() => void setHidden($, hideMap => ({ ...hideMap, ...Object.fromEntries([issueHide(issue)]) }))}
          />,
        ),
        noteEditor(key, () => issueHide(issue)[1]),
      ]
      if (isDesk)
        return deskRow(
          key,
          <Text>
            {newDot(issue.at)}
            {issue.repo} #{issue.number}
            {hereTag(issue.repo)}
          </Text>,
          <Text dimColor>
            {m.issueKind[issue.kind]} · {m.card.ago(waitingDays(issue.at, now))}
          </Text>,
          issue.title,
          undefined,
          () => [noteLine(key), <Box flexDirection="row" justifyContent="flex-end">{moreButton(key)}</Box>, ...rest()],
          issue.url,
        )
      return (
        <Box key={`issue-${issueKey(issue)}`} flexDirection="row" marginBottom={1}>
          <Box width={1} flexShrink={0} backgroundColor={issue.kind === 'reference' ? 'inactive' : 'suggestion'} />
          <Box flexDirection="column" paddingLeft={1} flexGrow={1} minWidth={0}>
            <Box flexDirection="row" justifyContent="space-between" flexWrap="wrap" columnGap={1}>
              <Text bold>
                {newDot(issue.at)}
                {issue.repo} #{issue.number}
                {hereTag(issue.repo)}
              </Text>
              <Text dimColor>
                {m.issueKind[issue.kind]} · {m.card.ago(waitingDays(issue.at, now))}
              </Text>
            </Box>
            {noteLine(key)}
            {titleRow(issue.url, issue.title, moreButton(key))}
            {rest()}
          </Box>
        </Box>
      )
    }

    const minutes = minutesSince(state.updatedAt, now)
    const statusLine =
      state.kind === 'loading'
        ? m.status.loading
        : state.kind === 'error'
          ? m.status.error(state.message ?? '')
          : minutes === undefined
            ? ''
            : m.status.updated(minutes)

    const direct = myIssues.filter(i => i.kind !== 'reference')
    const band = bandCounts(shownReviews.filter(i => !i.isDraft && !isMuted(i, config.unchanged)).length, shownPrs, shownIssues, bandSearchCount(groups, results))
    const isZero = state.kind === 'ready' && state.updatedAt !== undefined && Object.values(band).every(n => n === 0)
    const tabCards: { repo: string }[] = active === 'review' ? shownReviews : [...shownPrs, ...shownIssues]
    const unreadCount = `${openThreads.filter(t => t.unread).length}`
    const tabs: { id: Tab; label: string }[] = [
      { id: 'review', label: m.tabs.review(atLeast(ready.length, cappedTabs.review)) },
      // Only my PRs count: issues stay open for weeks and would keep the number from meaning "needs me".
      { id: 'work', label: m.tabs.work(atLeast(myPrs.length, cappedTabs.mine)) },
      { id: 'browse', label: m.tabs.browse(unreadCount) },
    ]
    // The name of a list inside My work or Browse.
    const heading = (text: string) => (
      <Box key={`heading-${text}`} marginBottom={1}>
        <Text bold>{text}</Text>
      </Box>
    )
    const empty = (text: string) =>
      state.kind === 'loading' && everything.length + allPrs.length + allIssues.length === 0 ? (
        <Text dimColor>{m.status.firstFetch}</Text>
      ) : (
        <Text dimColor>{text}</Text>
      )

    // A category with a header that folds it, and `action` at the header's right; an empty one is left out.
    const section = <T extends object>(id: string, label: string, cards: T[], render: (item: T) => RenderChildren, action?: RenderChildren) => {
      if (cards.length === 0) return undefined
      // The posted auto reviews are a log, newest first, whatever the cards' order.
      const list = id === 'review:auto' ? cards : sorted(cards)
      const isShut = shut.includes(id)
      // A list that shrank past where Next left it starts over.
      const from = (pageStarts[id] ?? 0) < list.length ? (pageStarts[id] ?? 0) : 0
      const shown = isShut ? [] : fit(list.slice(from).map(render))
      const to = from + shown.length
      const fold = () => void update($, collapsed, ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))
      // Off the terminal a list is a framed group, its name and fold at the top, as in the Paseo panel.
      if (isDesk)
        return (
          <Box key={`section-${id}`} flexDirection="column" borderStyle="round" borderColor="promptBorder" marginBottom={1}>
            <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap={1} paddingX={1} paddingY="xs">
              <Box flexGrow={1} minWidth={0}>
                <Button key={`fold-${id}`} label={label} plain onPress={fold}>
                  <Box flexDirection="row" justifyContent="space-between" gap={1}>
                    <Text bold wrap="truncate-end">
                      {label}
                    </Text>
                    <Text dimColor>{isShut ? '▸' : '▾'}</Text>
                  </Box>
                </Button>
              </Box>
              {action}
            </Box>
            {shown}
            {!isShut && (from > 0 || to < list.length) && <Box paddingX={1}>{pager(id, from, to, list.length)}</Box>}
          </Box>
        )
      return (
        <Box key={`section-${id}`} flexDirection="column">
          <Box marginBottom={1} flexDirection="row" justifyContent="space-between">
            <Button key={`fold-${id}`} label={`${isShut ? '▸' : '▾'} ${label}`} dimColor onPress={fold} />
            {action}
          </Box>
          {shown}
          {!isShut && (from > 0 || to < list.length) && pager(id, from, to, list.length)}
        </Box>
      )
    }
    // Under a section whose cards did not all fit: which ones show, and the way to the others.
    const pager = (id: string, from: number, to: number, total: number) => (
      <Box key={`pager-${id}`} marginBottom={1} flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Text dimColor>{to > from ? m.sections.range(from + 1, to, total) : m.sections.foldAbove(total - from)}</Text>
        {to > from && to < total && (
          <Button key={`page-next-${id}`} label={m.sections.next} dimColor onPress={() => void update($, pages, p => ({ ...p, [id]: to }))} />
        )}
        {from > 0 && <Button key={`page-first-${id}`} label={m.sections.first} dimColor onPress={() => void update($, pages, p => without(p, id))} />}
      </Box>
    )
    // Show all brings back only that list's hidden cards. It sits under its list: above, it read as part of the cards still to do.
    const unhide = (list: 'review' | 'pr' | 'issue', keys: string[]) =>
      keys.length > 0 && (
        <Box marginBottom={1}>
          <Button
            key={`unhide-${list}`}
            label={m.sections.hidden(keys.length)}
            dimColor
            onPress={async () => {
              await setHidden($, hideMap => Object.fromEntries(Object.entries(hideMap).filter(([k]) => !keys.includes(k))))
              await unsnooze($, keys)
            }}
          />
        </Box>
      )
    // Across every tab, hidden and snoozed cards included, so a card put away can be found again.
    const found = q
      ? {
          review: everything.filter(i => matches(q, [`${i.repo} #${i.number}`, i.title, i.author, i.summary, i.why, i.body, notesMap[itemKey(i)]?.text])),
          mine: allPrs.filter(pr => matches(q, [`${pr.repo} #${pr.number}`, pr.title, pr.body, notesMap[prHideKey(pr)]?.text])),
          issues: allIssues.filter(i =>
            matches(q, [`${i.repo} #${i.number}`, i.title, i.body, i.by, i.target, notesMap[issueHideKey(i)]?.text]),
          ),
        }
      : undefined
    // All actions over the results: the ready ones in the order shown, without drafts or cards put away.
    const foundReady = found && sorted(found.review).filter(i => !i.isDraft && !away.review(i))
    // The repository and number share a line with what sits beside them, which keeps its room; the title has the next line to itself.
    const listRow = (key: string, item: { repo: string; number: number; title: string; url: string }, side: RenderChildren) => (
      <Box key={key} flexDirection="column" marginBottom={1}>
        <Box flexDirection="row" justifyContent="space-between" gap={1}>
          <Box flexShrink={1} minWidth={0}>
            <Text bold wrap="truncate-end">
              {item.repo} #{item.number}
            </Text>
          </Box>
          <Box flexShrink={0}>{side}</Box>
        </Box>
        {titleRow(item.url, item.title, null)}
      </Box>
    )
    // A result is its tab's card; one put away says so above it.
    const resultCard = (key: string, isAway: boolean, drawn: RenderChildren) =>
      isAway ? (
        <Box key={`found-${key}`} flexDirection="column">
          <Text dimColor>{m.search.hidden}</Text>
          {drawn}
        </Box>
      ) : (
        drawn
      )
    const hitRow = (groupId: string, hit: GroupHit) =>
      listRow(
        `hit-${groupId}-${hit.url}`,
        hit,
        <Text dimColor>
          {hit.author} · {m.card.ago(waitingDays(hit.updatedAt, now))}
        </Text>,
      )
    const postedRow = (p: PostedReview) => listRow(`posted-${p.repo}#${p.number}-${p.at}`, p, <Text dimColor>{m.auto.verdicts[p.verdict]}</Text>)
    const reasonText = (reason: string) => (m.activity.reasons as Record<string, string>)[reason] ?? reason.replace(/_/g, ' ')
    // A thread sent off shows its Undo in its place until the call goes.
    const threadRow = (t: Thread) => {
      const pending = pendingThreads[t.id]
      const failure = settleFailures[t.id]
      if (pending)
        return (
          <Box key={`thread-${t.id}`} flexDirection="row" gap={1} marginBottom={1}>
            <Text dimColor>
              {pending.kind === 'done' ? m.activity.wasDone : m.activity.wasUnsubscribed} · {t.repo}
            </Text>
            <Button key={`undo-${t.id}`} label={m.activity.undo} onPress={() => void update($, settling, s => without(s, t.id))} />
          </Box>
        )
      return (
        <Box key={`thread-${t.id}`} flexDirection="column" marginBottom={1}>
          <Box flexDirection="row" justifyContent="space-between" flexWrap="wrap" columnGap={1}>
            <Text bold>
              {t.unread ? '● ' : ''}
              {t.repo}
            </Text>
            <Text dimColor>{m.card.ago(waitingDays(t.updatedAt, now))}</Text>
          </Box>
          {titleRow(t.url, t.title, [
            <Button key={`done-${t.id}`} label={m.activity.done} dimColor onPress={() => void settleLater($, t, 'done')} />,
            <Button key={`unsubscribe-${t.id}`} label={m.activity.unsubscribe} dimColor onPress={() => void settleLater($, t, 'unsubscribe')} />,
          ])}
          {failure !== undefined && <Text color="warning">{m.activity.failed(failure)}</Text>}
        </Box>
      )
    }
    // One folding section per group, shown even when empty so a group never seems lost.
    const groupSection = (group: SearchGroup) => {
      const id = `searches:${group.id}`
      const isShut = shut.includes(id)
      const result = resultOf(group, results)
      const hits = !isShut && result?.error === undefined ? fit(sorted(result?.hits ?? []).map(hit => hitRow(group.id, hit))) : []
      const note = (text: string, color?: 'warning') => (
        <Box marginBottom={1}>
          <Text dimColor={!color} color={color}>
            {text}
          </Text>
        </Box>
      )
      return (
        <Box key={`group-${group.id}`} flexDirection="column">
          <Box marginBottom={1}>
            <Button
              key={`fold-${id}`}
              label={`${isShut ? '▸' : '▾'} ${group.name} ${result ? result.count : '…'}`}
              dimColor
              onPress={() => void update($, collapsed, ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))}
            />
          </Box>
          {!isShut &&
            (result === undefined
              ? note(m.status.loading)
              : result.error !== undefined
                ? note(m.searches.failed(result.error), 'warning')
                : result.hits.length === 0
                  ? note(m.searches.none)
                  : hits)}
          {!isShut && result && result.error === undefined && hits.length < result.hits.length && note(m.sections.foldAbove(result.hits.length - hits.length))}
          {!isShut && result && result.count > result.hits.length && (
            <Box marginBottom={1}>
              <Text>
                <Link href={searchUrl(group)}>{m.searches.more(result.count - result.hits.length)} ↗</Link>
              </Text>
            </Box>
          )}
        </Box>
      )
    }

    // Cards some session is working on gather at the top of their tab; the counts stay as they are.
    const reviewing = list.filter(i => where(i).length > 0)
    // Auto reviews posted by themselves gather under the switch, newest first, so one is not missed once its PR leaves the list.
    const autoDone = [...(autoNow.posted ?? [])].reverse()
    const idle = ready.filter(i => !reviewing.includes(i))
    const directReady = idle.filter(i => i.team === undefined)
    const teamReady = idle.filter(i => i.team !== undefined)
    const idleDrafts = drafts.filter(i => !reviewing.includes(i))
    const working = myPrs.filter(pr => where(pr).length > 0)

    const draw = () => {
      left = budget
      used = NO_SIZE
      return (
      <Box flexDirection="column" paddingX={1}>
        <Box flexDirection="row" justifyContent="space-between">
          <Text bold>{m.title}</Text>
          <Box flexDirection="row" gap={2}>
            <Text color={state.kind === 'error' ? 'error' : undefined} dimColor={state.kind !== 'error'}>
              {statusLine}
            </Text>
            <Button key="refresh" label="↻" dimColor onPress={() => {
                wanted = 'fetch'
              }} />
          </Box>
        </Box>
        {older.length > 0 && (
          <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
            <Text color="warning">{m.status.older(older.length, [...new Set(older)].join(', '))}</Text>
            <Button
              key="reload-all"
              label={asked ? m.status.reloadAsked : m.status.reloadAll}
              dimColor
              onPress={async () => {
                await writeJson($, RELOAD_FILE, { version, at: Date.now() })
                await update($, reloadAsked, () => version ?? '')
              }}
            />
          </Box>
        )}
        {Input && (
          <Box marginTop={1}>
            <Input
              key="search"
              placeholder={m.search.placeholder}
              value={rawQuery}
              submitLabel={m.search.label}
              onInput={value => void update($, query, () => value)}
              onSubmit={value => void update($, query, () => value)}
            />
          </Box>
        )}

        {found && (
          <Box flexDirection="column" marginTop={1}>
            {found.review.length + found.mine.length + found.issues.length === 0 && <Text dimColor>{m.search.empty}</Text>}
            {foundReady && allRow(foundReady, m.buttons.allOf(foundReady.length))}
            {section('search:review', m.tabs.review(`${found.review.length}`), found.review, i => resultCard(itemKey(i), away.review(i), card(i)))}
            {section('search:mine', m.tabs.mine(`${found.mine.length}`), found.mine, pr => resultCard(prHideKey(pr), away.pr(pr), prCard(pr)))}
            {section('search:issues', m.tabs.issues(`${found.issues.length}`), found.issues, i =>
              resultCard(issueHideKey(i), away.issue(i), issueCard(i)),
            )}
          </Box>
        )}

        {!found && (
          <Box flexDirection="column">
            {isZero && (
              <Box marginTop={1}>
                <Text color="success">{m.empty.zero}</Text>
              </Box>
            )}
            {isMixed && active !== 'browse' && (
              <Box flexDirection="row" flexWrap="wrap" columnGap={1} marginTop={1}>
                {[
                  { id: 'here', isOn: narrow, label: m.sections.here(tabCards.filter(c => isHere(c.repo, here)).length) },
                  { id: 'all', isOn: !narrow, label: m.sections.all(tabCards.length) },
                ].map(s => (
                  <Button
                    key={`scope-${s.id}`}
                    label={s.label}
                    {...(s.isOn ? { variant: 'primary' as const } : { dimColor: true })}
                    onPress={() => void update($, onlyHere, () => s.id === 'here')}
                  />
                ))}
              </Box>
            )}
            {/* No hotkeys: number keys are already taken by other plugins' buttons. */}
            <Box flexDirection="row" justifyContent="space-between" columnGap={1} marginY={1}>
              <Box flexDirection="row" flexWrap="wrap" columnGap={1} flexShrink={1} minWidth={0}>
                {tabs.map(t => (
                  <Button
                    key={`tab-${t.id}`}
                    label={t.label}
                    {...(t.id === active ? { variant: 'primary' as const } : { dimColor: true })}
                    onPress={() => void update($, tab, () => t.id)}
                  />
                ))}
              </Box>
              {/* The order in use and what cards show, at the right of the tabs; a press opens the choices under it. */}
              <Box flexDirection="row" columnGap={1} flexShrink={0}>
                <Button key="display-open" label={`${moreKey === DISPLAY ? '▾' : '▸'} ${m.display.button}`} dimColor onPress={() => void update($, more, open => (open === DISPLAY ? '' : DISPLAY))} />
                <Button key="sort-open" label={`⇅ ${m.sort[order]}`} dimColor onPress={() => void update($, more, open => (open === SORT ? '' : SORT))} />
              </Box>
            </Box>
            {moreKey === DISPLAY && (
              <Box flexDirection="row" flexWrap="wrap" justifyContent="flex-end" columnGap={1} marginBottom={1}>
                <Button key="display-simple" label={m.display.simple} {...(hiddenParts.length === DISPLAY_PARTS.length ? { variant: 'primary' as const } : { dimColor: true })} onPress={() => void setDisplay($, [...DISPLAY_PARTS])} />
                <Button key="display-full" label={m.display.full} {...(hiddenParts.length === 0 ? { variant: 'primary' as const } : { dimColor: true })} onPress={() => void setDisplay($, [])} />
                {DISPLAY_PARTS.map(part => (
                  <Button
                    key={`display-${part}`}
                    label={`${shows(part) ? '✓' : '·'} ${m.display.parts[part]}`}
                    {...(shows(part) ? {} : { dimColor: true })}
                    onPress={() => void setDisplay($, toggled(hiddenParts, part))}
                  />
                ))}
              </Box>
            )}
            {moreKey === SORT && (
              <Box flexDirection="row" flexWrap="wrap" justifyContent="flex-end" columnGap={1} marginBottom={1}>
                {SORTS.filter(s => s !== 'size' || active === 'review').map(s => (
                  <Button
                    key={`sort-${s}`}
                    label={m.sort[s]}
                    {...(s === order ? { variant: 'primary' as const } : { dimColor: true })}
                    onPress={async () => {
                      await update($, sort, () => s)
                      await update($, more, () => '')
                    }}
                  />
                ))}
              </Box>
            )}

            {active === 'review' && (
              <Box flexDirection="column">
                {askingAuto !== null ? (
                  <Box flexDirection="column" marginBottom={1}>
                    <Text color="warning">{m.auto.ask}</Text>
                    <Text dimColor>{m.auto.askSettings}</Text>
                    <Text dimColor>{m.auto.askHere}</Text>
                    <Box flexDirection="row" justifyContent="flex-end" gap={1}>
                      <Button key="auto-cancel" label={m.direct.cancel} onPress={() => void update($, autoAsking, () => null)} />
                      <Button key="auto-confirm" label={m.auto.turnOn} variant="primary" onPress={() => void confirmSwitch($).catch(() => undefined)} />
                    </Box>
                  </Box>
                ) : (
                  <Box flexDirection="row" gap={1} marginBottom={1}>
                    <Button
                      key="auto-switch"
                      label={config.auto.isOn ? m.auto.switchOn : m.auto.switchOff}
                      {...(config.auto.isOn ? { variant: 'primary' as const } : { dimColor: true })}
                      onPress={() => void pressSwitch($).catch(() => undefined)}
                    />
                    <Button key="auto-settings" label={settingsOpen ? m.auto.settingsClose : m.auto.settingsOpen} dimColor onPress={() => void update($, autoSettings, open => !open)} />
                    {/* The session that starts the reviews; while it is closed the waiting cards say so. */}
                    {config.auto.isOn && autoNow.reviewer !== undefined && !isAway && (
                      <Box flexShrink={1} minWidth={0}>
                        <Text dimColor wrap="truncate-end">
                          {autoNow.reviewer === selfId ? m.auto.sessionHere : m.auto.sessionOther(known[autoNow.reviewer]?.folder)}
                        </Text>
                      </Box>
                    )}
                  </Box>
                )}
                {settingsOpen && (
                  <Box flexDirection="column" marginLeft={2} marginBottom={1}>
                    {Select && Input &&
                      AUTO_SETTINGS.map(s => {
                        const value = optionValues[s.key]?.trim() || s.fallback
                        const save = (next: string) =>
                          void setAutoSetting($, s.key, next).then(({ deny }) => deny && toast($, m.auto.settingRefused(deny)))
                        const choices = choicesOf(s)
                        const field = choices ? (
                          <Select
                            key={`auto-set-${s.key}`}
                            label={m.auto.settingNames[s.key]}
                            value={value}
                            options={choices.map(c => ({ value: c, label: c === s.fallback ? m.auto.byDefault(c) : c }))}
                            onSelect={next => next !== value && save(next)}
                          />
                        ) : (
                          <Input key={`auto-set-${s.key}`} label={m.auto.settingNames[s.key]} value={value} placeholder={m.auto.empty} onSubmit={next => next.trim() !== value && save(next.trim())} />
                        )
                        return (
                          <Box key={`auto-setting-${s.key}`} flexDirection="column" marginBottom={1}>
                            {field}
                            <Text dimColor>{m.auto.settingHelp[s.key]}</Text>
                          </Box>
                        )
                      })}
                    <Box flexDirection="row" gap={1}>
                      <Button key="auto-setup" label={m.auto.setupWithClaude} onPress={() => void fillSetup($).then(f => toast($, f.isFilled ? m.auto.setupFilled : m.toast.promptBusy)).catch(() => undefined)} />
                    </Box>
                  </Box>
                )}
                {section('review:auto', m.sections.autoDone(autoDone.length), autoDone, postedRow,
                  <Button key="auto-check-all" label={m.auto.checkAll} onPress={() => void checkAuto($, autoDone.map(p => p.at)).catch(() => undefined)} />,
                )}
                {list.length === 0 && empty(m.empty.review)}
                {allRow([reviewing.filter(i => !i.isDraft), directReady, teamReady].flatMap(group => sorted(group)))}
                {section('review:session', m.sections.session(reviewing.length), reviewing, card)}
                {section('review:direct', m.sections.direct(directReady.length), directReady, card)}
                {section('review:team', m.sections.team(teamReady.length), teamReady, card)}
                {section('review:drafts', m.sections.drafts(idleDrafts.length), idleDrafts, card)}
                {unhide('review', everything.filter(away.review).map(itemKey))}
              </Box>
            )}

            {active === 'work' && (
              <Box flexDirection="column">
                {heading(m.tabs.mine(atLeast(myPrs.length, cappedTabs.mine)))}
                {myPrs.length === 0 && empty(m.empty.mine)}
                {section('mine:session', m.sections.session(working.length), working, prCard)}
                {byTurn(myPrs.filter(pr => !working.includes(pr))).map(({ turn, prs }) => section(`mine:${turn}`, `${m.myPr.turn[turn]} ${prs.length}`, prs, prCard))}
                {unhide('pr', allPrs.filter(away.pr).map(prHideKey))}
                {heading(m.tabs.issues(atLeast(direct.length, cappedTabs.issues)))}
                {myIssues.length === 0 && empty(m.empty.issues)}
                {(['assigned', 'mention', 'reference'] as const).map(kind => {
                  const group = myIssues.filter(i => i.kind === kind)
                  const label = kind === 'reference' ? m.sections.references(REFERENCE_DAYS, group.length) : `${m.issueKind[kind]} ${group.length}`
                  return section(`issues:${kind}`, label, group, issueCard)
                })}
                {unhide('issue', allIssues.filter(away.issue).map(issueHideKey))}
              </Box>
            )}

            {active === 'browse' && (
              <Box flexDirection="column">
                {heading(m.tabs.searches)}
                {groups.length === 0 && empty(m.empty.searches)}
                {groups.map(groupSection)}
                {extraGroups > 0 && <Text color="warning">{m.searches.tooMany(extraGroups)}</Text>}
                {heading(m.tabs.activity(unreadCount))}
                {notified.noAccess && <Text color="warning">{m.activity.noAccess}</Text>}
                {notified.error !== undefined && <Text color="warning">{m.status.error(notified.error)}</Text>}
                {!notified.noAccess && threads.length === 0 && empty(m.empty.activity)}
                {byReason(threads).map(([reason, list]) => section(`activity:${reason}`, `${reasonText(reason)} ${list.length}`, list, threadRow))}
              </Box>
            )}

            {own.errors.length + crowded.length > 0 && (
              <Box flexDirection="column" marginTop={1}>
                {own.errors.map(error => (
                  <Text key={`button-error-${error.at}`} color="warning">
                    {errorText(error, m)}
                  </Text>
                ))}
                {crowded.map(([scope, n]) => (
                  <Text key={`crowded-${scope}`} color="warning">
                    {m.buttons.tooMany(n, m.buttons.scopes[scope])}
                  </Text>
                ))}
                <Text dimColor>{m.buttons.hint}</Text>
              </Box>
            )}
          </Box>
        )}
      </Box>
      )
    }
    let drawn = draw()
    // The terminal draws every card. Elsewhere the cards give up what the whole drawing is over by and it is drawn again, until it fits; each pass also counts the pagers the last one added.
    for (let pass = 0; e.surface !== 'terminal' && pass < 5; pass++) {
      const size = sizeOf(drawn)
      const over = (k: keyof Size) => Math.max(0, size[k] - SURFACE_LIMIT[k])
      if (over('nodes') + over('chars') + over('text') === 0) break
      const less = (k: keyof Size) => Math.max(0, used[k] - over(k))
      budget = { nodes: less('nodes'), chars: less('chars'), text: less('text') }
      drawn = draw()
    }
    return drawn
  })
}
