import type { Capped, IssueItem, MyPr, MyPrAxes, MyPrNext, MyPrState, Sort, TaskKind } from './types'
import type { Messages } from './i18n'
import { DETAILS_FIELDS, detailsOf, hasRequest } from './inbox'
import type { GqlDetails } from './inbox'
import { PAGE, PAGE_ARGS } from './pages'
import type { Place } from './sessions'
import { knownFailures, baseKey, type MergeConfig, myPrAxes, NO_RULE, type GqlThread, type PrFacts, stateOf } from './axes'

type Repo = { repository: { nameWithOwner: string; defaultBranchRef?: { name: string } | null } }
type Item = Repo & { number: number; title: string; url: string }
type Body = { body?: string | null }

export type GqlMyPr = Item & Body & GqlDetails & {
  headRefName?: string
  baseRefName?: string
  isDraft: boolean
  createdAt: string
  updatedAt?: string
  isInMergeQueue?: boolean
  headRefOid?: string
  mergeStateStatus?: string
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
  commits: PrFacts['commits']
  reviews: PrFacts['reviews']
  latestOpinionatedReviews?: PrFacts['reviews']
  reviewRequests?: PrFacts['reviewRequests']
  reviewThreads?: { nodes: GqlThread[] }
}

export type GqlTouched = Item & Body & GqlDetails & { updatedAt: string }

export type GqlReferenced = Repo & {
  number: number
  timelineItems: {
    nodes: { createdAt: string; actor: { login: string } | null; source: Partial<Item> }[]
  }
}

const tabSearch = (nodes: string) => `query($q: String!, ${PAGE_ARGS}) {
  viewer { login }
  search(query: $q, type: ISSUE, ${PAGE}) { pageInfo { hasNextPage endCursor } nodes { ${nodes} } }
}`

// One search per tab list, each paged on its own: together they outran GitHub's ~10 s limit on accounts with many PRs.
export const TAB_QUERIES = {
  mine: tabSearch(`... on PullRequest {
    number title url body headRefName baseRefName isDraft createdAt updatedAt isInMergeQueue headRefOid mergeStateStatus repository { nameWithOwner defaultBranchRef { name } } reviewDecision mergeable
    ${DETAILS_FIELDS}
    commits(last: 1) { nodes { commit { committedDate authoredDate statusCheckRollup { state
      contexts(first: 50) { nodes { __typename ... on CheckRun { name conclusion startedAt } ... on StatusContext { context state createdAt } } } } } } }
    reviews(last: 30) { nodes { id state submittedAt body author { login __typename } } }
    latestOpinionatedReviews(first: 20) { nodes { id state submittedAt author { login __typename } } }
    reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } ... on Bot { login } } } }
    reviewThreads(first: 100) { nodes { isResolved
      comments(first: 1) { nodes { body createdAt author { login __typename } pullRequestReview { id submittedAt } } }
      last: comments(last: 1) { nodes { author { login __typename } } } } } }`),
  assigned: tabSearch(`... on Issue { number title url body updatedAt repository { nameWithOwner } ${DETAILS_FIELDS} }`),
  mentioned: tabSearch(
    `... on Issue { number title url body updatedAt repository { nameWithOwner } ${DETAILS_FIELDS} }
    ... on PullRequest { number title url body updatedAt repository { nameWithOwner } ${DETAILS_FIELDS} }`,
  ),
}

// My PRs and issues touched lately, with who pointed at them from elsewhere.
export const REFERENCES_QUERY = `query($q: String!, $since: DateTime!, ${PAGE_ARGS}) {
  search(query: $q, type: ISSUE, ${PAGE}) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest { number repository { nameWithOwner }
        timelineItems(itemTypes: [CROSS_REFERENCED_EVENT], since: $since, last: 20) { nodes { ...ref } } }
      ... on Issue { number repository { nameWithOwner }
        timelineItems(itemTypes: [CROSS_REFERENCED_EVENT], since: $since, last: 20) { nodes { ...ref } } }
    }
  }
}
fragment ref on CrossReferencedEvent {
  createdAt actor { login }
  source { ... on PullRequest { number title url repository { nameWithOwner } }
           ... on Issue { number title url repository { nameWithOwner } } }
}`

export const REFERENCE_DAYS = 30
// A references node is a few small timeline events, so a page of 100 stays well inside GitHub's time limit:
// measured on one account, 286 items took 3 requests and 6 s instead of 12 requests and 15 s at the default page.
export const REFERENCE_PAGE = 100
// A reference does not bump the referenced item's updatedAt, so items are picked from a wider window than the events.
// ponytail: measured on one account, every missed reference was on an item touched 30-60 days before; older ones are still missed
export const AUTHORED_DAYS = 60
// ponytail: newest references only; a busy month had 50+, more than a drawer can show usefully
const MAX_REFERENCES = 20

// Newest activity first, so the page caps drop the stalest items rather than arbitrary ones.
export function tabQueries(scope: string) {
  const q = (base: string) => [base, 'sort:updated-desc', scope.trim()].filter(Boolean).join(' ')
  return {
    mine: q('is:pr is:open author:@me'),
    assigned: q('is:issue is:open assignee:@me'),
    mentioned: q('is:open mentions:@me'),
  }
}

export function referencesQuery(scope: string, touchedSince: string): string {
  return [`author:@me updated:>=${touchedSince.slice(0, 10)} sort:updated-desc`, scope.trim()].filter(Boolean).join(' ')
}

// Ordered by what I have to do next.
export const ORDER: MyPrState[] = ['changes', 'ci-failing', 'conflict', 'waiting', 'approved', 'queued', 'draft']

// A review submitted after my latest commit is one I have not answered with a commit yet.
// Compared by time, not by the review's commit: a thread reply stays pinned to the commit its thread started on.
export function newReviews(pr: GqlMyPr, me: string): MyPr['newReviews'] {
  const head = Date.parse(pr.commits.nodes[0]?.commit.committedDate ?? '') || 0
  return pr.reviews.nodes
    .filter(r => r.state !== 'PENDING' && r.state !== 'DISMISSED' && r.author && r.author.login.toLowerCase() !== me.toLowerCase())
    .filter(r => r.submittedAt && Date.parse(r.submittedAt) > head)
    .map(r => {
      const body = (r.body ?? '').trim().split('\n')[0]!.slice(0, REVIEW_LINE)
      return { by: r.author!.login, at: r.submittedAt!, verdict: REVIEW_VERDICTS[r.state] ?? 'commented', ...(body ? { body } : {}) }
    })
}

// A review's first line, enough to tell what it asks without opening GitHub.
const REVIEW_LINE = 200
const REVIEW_VERDICTS: Record<string, NonNullable<MyPr['newReviews'][number]['verdict']>> = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes', COMMENTED: 'commented' }

export function toMyPrs(prs: GqlMyPr[], me: string, config: MergeConfig = NO_RULE): MyPr[] {
  const known = knownFailures(prs)
  return prs
    .map(pr => ({ pr, axes: myPrAxes(pr, me, config, known.get(baseKey(pr))) }))
    .map(({ pr, axes }) => ({
      repo: pr.repository.nameWithOwner,
      number: pr.number,
      title: pr.title,
      url: pr.url,
      createdAt: pr.createdAt,
      ...(pr.updatedAt ? { updatedAt: pr.updatedAt } : {}),
      state: stateOf(axes),
      axes,
      ...(pr.headRefOid ? { headSha: pr.headRefOid } : {}),
      ...(pr.mergeStateStatus === 'BEHIND' ? { isBehind: true } : {}),
      ciPending: ['PENDING', 'EXPECTED'].includes(pr.commits.nodes[0]?.commit.statusCheckRollup?.state ?? ''),
      newReviews: newReviews(pr, me),
      ...(pr.body ? { body: pr.body } : {}),
      ...(pr.headRefName ? { branch: pr.headRefName } : {}),
      ...(pr.baseRefName ? { base: pr.baseRefName } : {}),
      ...detailsOf(pr),
    }))
    .sort(
      (a, b) =>
        ORDER.indexOf(a.state) - ORDER.indexOf(b.state) ||
        Number(b.newReviews.length > 0) - Number(a.newReviews.length > 0) ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt),
    )
}

// References by others to my items, newest first.
export function toReferences(referenced: GqlReferenced[], me: string): IssueItem[] {
  return referenced
    .flatMap(target =>
      target.timelineItems.nodes
        // Links I made between my own PRs are not news.
        .filter(e => e.actor && e.actor.login.toLowerCase() !== me.toLowerCase() && e.source.url)
        .map(e => ({
          kind: 'reference' as const,
          repo: e.source.repository!.nameWithOwner,
          number: e.source.number!,
          title: e.source.title!,
          url: e.source.url!,
          at: e.createdAt,
          by: e.actor!.login,
          target: `${target.repository.nameWithOwner}#${target.number}`,
        })),
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

export function toIssues(assigned: GqlTouched[], mentioned: GqlTouched[], references: IssueItem[]): IssueItem[] {
  const seen = new Set<string>()
  const out: IssueItem[] = []
  const add = (kind: IssueItem['kind'], i: GqlTouched) => {
    // Assigned wins over a mention of the same thread.
    if (seen.has(i.url)) return
    seen.add(i.url)
    out.push({ kind, repo: i.repository.nameWithOwner, number: i.number, title: i.title, url: i.url, at: i.updatedAt, ...(i.body ? { body: i.body } : {}), ...detailsOf(i) })
  }
  assigned.forEach(i => add('assigned', i))
  mentioned.forEach(i => add('mention', i))

  const keys = new Set<string>()
  const rest = references
    // A thread already listed for me directly, or the same link seen twice, shows once.
    .filter(r => !seen.has(r.url) && !keys.has(issueKey(r)) && keys.add(issueKey(r)))
    .slice(0, MAX_REFERENCES)

  return [...out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), ...rest]
}

export function stateColor(state: MyPrState): 'error' | 'warning' | 'success' | 'subtle' | 'inactive' {
  return state === 'changes' || state === 'ci-failing'
    ? 'error'
    : state === 'conflict'
      ? 'warning'
      : state === 'approved' || state === 'queued'
        ? 'success'
        : state === 'draft'
          ? 'inactive'
          : 'subtle'
}

// My PRs grouped by whose turn it is; a PR from a file an older release wrote is not judged yet.
export const TURNS = ['me', 'merge', 'reviewer', 'draft', 'unknown'] as const
export type Turn = (typeof TURNS)[number]
export const turnOf = (pr: MyPr): Turn => pr.axes?.turn ?? 'unknown'
// The order docs/merge-rule.md picks the next step in, which also orders the PRs of one turn.
const NEXT_ORDER: MyPrNext['kind'][] = ['conflict', 'answer-blocking', 'rerequest', 'fix-ci', 'answer-minor', 'answer-bot', 'wait', 'update-branch', 'resolve', 'merge-local', 'merge-after-ci', 'merge', 'queued', 'draft']
const nextRank = (pr: MyPr) => (pr.axes ? NEXT_ORDER.indexOf(pr.axes.next.kind) : NEXT_ORDER.length)

export function byTurn(prs: MyPr[]): { turn: Turn; prs: MyPr[] }[] {
  return TURNS.map(turn => ({
    turn,
    prs: prs.filter(pr => turnOf(pr) === turn).sort((a, b) => nextRank(a) - nextRank(b) || Date.parse(a.createdAt) - Date.parse(b.createdAt)),
  })).filter(g => g.prs.length > 0)
}

// Colour goes only where something blocks; what needs nothing stays muted.
export type Tone = 'error' | 'warning' | 'success' | 'text' | 'subtle'
const NEXT_TONE: Record<MyPrNext['kind'], Tone> = {
  conflict: 'warning', 'answer-blocking': 'error', rerequest: 'warning', 'fix-ci': 'error', 'answer-minor': 'text', 'answer-bot': 'text', wait: 'subtle',
  'update-branch': 'warning', resolve: 'text', merge: 'success', 'merge-local': 'success', 'merge-after-ci': 'success', queued: 'success', draft: 'subtle',
}
export const nextTone = (pr: MyPr): Tone => (pr.axes ? NEXT_TONE[pr.axes.next.kind] : 'subtle')

export function nextText(pr: MyPr, m: Messages): string {
  const next = pr.axes?.next
  if (!next) return m.myPr.next.unknown
  switch (next.kind) {
    case 'answer-blocking':
    case 'answer-minor':
    case 'answer-bot':
    case 'resolve':
      return m.myPr.next[next.kind](next.n)
    case 'rerequest':
      return m.myPr.next.rerequest(next.who.join(', '))
    case 'wait':
      return next.who.length > 0 ? m.myPr.next.wait(next.who.join(', ')) : m.myPr.next.waitAny
    default:
      return m.myPr.next[next.kind]
  }
}

// The next step's button: the task prompt that fits it, if any.
export function nextTask(pr: MyPr): TaskKind | undefined {
  switch (pr.axes?.next.kind) {
    case 'conflict':
      return 'conflict'
    case 'fix-ci':
      return 'ci-failing'
    case 'answer-blocking':
    case 'answer-minor':
    case 'answer-bot':
    case 'resolve':
      return 'changes'
    default:
      return undefined
  }
}

const severityText = (sev: string | undefined, m: Messages) => (sev === undefined || sev === 'changes' ? m.myPr.changes : sev)
type Chip = { text: string; tone: Tone }

function reviewerChip(r: MyPrAxes['reviewers'][number], m: Messages): Chip {
  switch (r.mark) {
    case 'approved':
      return { text: `✓ ${r.login}`, tone: 'success' }
    case 'rerequested':
      return { text: `↻ ${r.login}`, tone: 'text' }
    case 'fixed-not-asked':
      return { text: m.myPr.chip.fixed(severityText(r.severity, m), r.login), tone: 'warning' }
    case 'blocking':
      return { text: `${severityText(r.severity, m)} ${r.login}`, tone: 'error' }
    case 'requested':
      return { text: `· ${r.login}`, tone: 'subtle' }
    case 'commented':
      return { text: r.login, tone: 'subtle' }
  }
}

// The facts in a row under the PR's name: approvals counted, each reviewer, threads, CI, the branch and a one-way door.
export function prChips(pr: MyPr, m: Messages): Chip[] {
  const a = pr.axes
  if (!a) return []
  const c = m.myPr.chip
  const ci: Partial<Record<MyPrAxes['ci'], Chip>> = { pass: { text: c.ciPass, tone: 'subtle' }, fail: { text: c.ciFail, tone: 'error' }, 'fail-known': { text: c.ciKnown, tone: 'warning' }, running: { text: c.ciRunning, tone: 'subtle' } }
  return [
    ...(a.reviewers.length > 0 ? [{ text: m.myPr.approvals(a.reviewers.filter(r => r.mark === 'approved').length, a.reviewers.length), tone: 'text' as const }] : []),
    ...a.reviewers.map(r => reviewerChip(r, m)),
    ...(a.threads.blocking > 0 ? [{ text: c.blocking(a.threads.blocking), tone: 'error' as const }] : []),
    ...(a.threads.minor > 0 ? [{ text: c.minor(a.threads.minor), tone: 'text' as const }] : []),
    ...(a.threads.bot > 0 ? [{ text: c.bot(a.threads.bot), tone: 'text' as const }] : []),
    ...(a.threads.resolveLeft > 0 ? [{ text: c.resolve(a.threads.resolveLeft), tone: 'subtle' as const }] : []),
    ...(ci[a.ci] ? [ci[a.ci]!] : []),
    ...(a.merge === 'conflict' ? [{ text: c.conflict, tone: 'warning' as const }] : a.merge === 'behind' ? [{ text: c.behind, tone: 'warning' as const }] : []),
    ...(a.door === 'one' ? [{ text: c.oneDoor, tone: 'subtle' as const }] : []),
  ]
}

const MARK_SYMBOL: Record<MyPrAxes['reviewers'][number]['mark'], string> = { approved: '✓', blocking: '!', rerequested: '↻', 'fixed-not-asked': '!', commented: '·', requested: '·' }

// The open row: each reviewer with where they stand.
export function reviewerLines(a: MyPrAxes, m: Messages): { mark: string; login: string; text: string; tone: Tone }[] {
  const k = m.myPr.mark
  return a.reviewers.map(r => {
    const sev = severityText(r.severity, m)
    const text =
      r.mark === 'blocking' ? k.blocking(sev) : r.mark === 'fixed-not-asked' ? k['fixed-not-asked'](sev) : r.mark === 'rerequested' ? (r.severity ? k.rerequestedAfter(sev) : k.rerequested) : k[r.mark]
    return { mark: MARK_SYMBOL[r.mark], login: r.login, text, tone: reviewerChip(r, m).tone }
  })
}

// The open row: what the merge rule asks for, met or not.
export function ruleLines(a: MyPrAxes, m: Messages): { ok: boolean; text: string }[] {
  const approved = a.reviewers.filter(r => r.mark === 'approved').map(r => r.login)
  const first = a.approver
    ? { ok: approved.some(l => l.toLowerCase() === a.approver!.toLowerCase()), text: m.myPr.rule.approver(a.approver) }
    : { ok: approved.length > 0, text: [m.myPr.rule.any, approved.join(', ')].filter(Boolean).join(' · ') }
  return [first, ...a.reviewers.filter(r => r.severity && r.mark !== 'approved').map(r => ({ ok: false, text: m.myPr.rule.again(severityText(r.severity, m), r.login) }))]
}

// The open row: CI and the branch.
export function checkLine(a: MyPrAxes, m: Messages): string {
  const k = m.myPr.checks
  const ci = a.ci === 'fail' ? k.fail(a.failing.join(', ')) : a.ci === 'fail-known' ? k.failKnown : k[a.ci]
  return `${ci} · ${k[a.merge]}`
}

// The next step without its counts, so answering one of two P3 threads is not news; who to ask or wait for is.
const nextKey = (pr: MyPr) => {
  const next = pr.axes?.next
  return next ? [next.kind, 'who' in next ? next.who.join(',') : ''].filter(Boolean).join(':') : 'unknown'
}
const stuck = (pr: MyPr) => turnOf(pr) === 'me'
export const needsMe = stuck

export type Task = { kind: TaskKind; repo: string; url: string; base?: string }

export function taskOf(card: MyPr | IssueItem): TaskKind | undefined {
  if ('newReviews' in card) return nextTask(card)
  return card.kind === 'assigned' ? 'work' : undefined
}

// Like the review requests: one per card the draft does not link yet, each saying where to work.
// Where a request says to work: the PR's own worktree in the folder known for its repository, or a question when none is.
export const workWhere = (place: Place, repo: string, isPr: boolean, m: Messages) =>
  place.kind === 'unknown' ? m.prompt.noClone(repo) : m.prompt.workIn(place.kind === 'here' ? m.prompt.here : place.path, isPr)

export function taskPrompts(draft: string, tasks: { task: Task; place: Place }[], m: Messages): string {
  let text = draft
  for (const { task, place } of tasks) {
    if (hasRequest(text, task.url)) continue
    const lines = `${m.prompt.task[task.kind](task.url, task.base)}\n${workWhere(place, task.repo, task.kind !== 'work', m)}\n`
    text += text === '' || text.endsWith('\n') ? lines : `\n${lines}`
  }
  return text.slice(draft.length)
}

export const reviewers = (pr: MyPr) => [...new Set(pr.newReviews.map(r => r.by))].join(', ')

// One alert per PR: it became my turn with a new next step or became ready to merge, new reviews arrived, or both.
export type PrAlert = { pr: MyPr; turned: boolean; ready?: boolean; by?: string }

const stateKey = (pr: MyPr) => `${pr.url}@next:${nextKey(pr)}`
// Ready to merge now: the only success worth a toast, as CI passing alone is no news.
const isReady = (pr: MyPr) => pr.axes?.next.kind === 'merge' || pr.axes?.next.kind === 'merge-local'
const readyKey = (pr: MyPr) => `${pr.url}@ready`
const reviewKey = (pr: MyPr, r: MyPr['newReviews'][number]) => `${pr.url}@review:${r.by}@${r.at}`

export function prAlerts(seen: string[] | undefined, prs: MyPr[]): PrAlert[] {
  if (seen === undefined) return []
  const known = new Set(seen)
  return prs.flatMap(pr => {
    const turned = stuck(pr) && !known.has(stateKey(pr))
    const ready = isReady(pr) && !known.has(readyKey(pr))
    const fresh = pr.newReviews.filter(r => !known.has(reviewKey(pr, r)))
    if (!turned && !ready && fresh.length === 0) return []
    return [{ pr, turned, ...(ready ? { ready } : {}), ...(fresh.length > 0 ? { by: [...new Set(fresh.map(r => r.by))].join(', ') } : {}) }]
  })
}

export function prAlertText({ pr, turned, ready, by }: PrAlert, m: Messages): string {
  const head = turned ? m.alert.turned(nextText(pr, m)) : ready ? m.alert.ready : m.alert.reviewed
  return [head, (turned || ready) && by ? m.alert.by(by) : by, `${pr.repo} #${pr.number}`]
    .filter(Boolean)
    .join(' · ')
}

// One toast for what changed while no session was open: each kind of news with how many, a PR counted once as prAlertText heads it.
export function awayText(requests: number, prNews: PrAlert[], issues: IssueItem[], m: Messages): string | undefined {
  const labels = [
    ...Array<string>(requests).fill(m.toast.newRequest),
    ...prNews.map(({ pr, turned, ready }) => (turned ? nextText(pr, m) : ready ? m.alert.ready : m.alert.reviewed)),
    ...issues.map(i => m.issueKind[i.kind]),
  ]
  if (labels.length === 0) return undefined
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
  return [m.toast.away, ...[...counts].map(([label, n]) => `${label} ${n}`)].join(' · ')
}

export const prSeenKeys = (prs: MyPr[]) =>
  prs.flatMap(pr => [stateKey(pr), ...(isReady(pr) ? [readyKey(pr)] : []), ...pr.newReviews.map(r => reviewKey(pr, r))])

export const issueKey = (i: IssueItem) => `${i.kind}:${i.url}:${i.target ?? ''}`

// Hidden until its next step changes or someone reviews it after the hide; my own push alone does not bring it back.
export const prHideKey = (pr: MyPr) => `pr:${pr.url}`
export const prHide = (pr: MyPr, now: number): [string, string] => [prHideKey(pr), `${nextKey(pr)}@${now}`]

export function isPrHidden(hidden: Record<string, string>, pr: MyPr): boolean {
  const value = hidden[prHideKey(pr)] ?? ''
  const at = value.lastIndexOf('@')
  return at > 0 && value.slice(0, at) === nextKey(pr) && pr.newReviews.every(r => Date.parse(r.at) <= Number(value.slice(at + 1)))
}

// Hidden until the thread has new activity.
export const issueHideKey = (i: IssueItem) => `issue:${issueKey(i)}`
export const issueHide = (i: IssueItem): [string, string] => [issueHideKey(i), i.at]

export const isIssueHidden = (hidden: Record<string, string>, i: IssueItem) => hidden[issueHideKey(i)] === i.at

export function issueAlerts(seen: string[] | undefined, issues: IssueItem[]): IssueItem[] {
  if (seen === undefined) return []
  const known = new Set(seen)
  return issues.filter(i => !known.has(issueKey(i)))
}

// The band counts only what needs action.
export type BandCounts = { reviews: number; prTodo: number; issues: number; searches: number }
// The band's order. Issues are counted but not shown: the band has no room for them.
export const BAND_KEYS = ['reviews', 'prTodo', 'searches'] as const

// Each tab reads one page of search results; past it, a count is only a lower bound.
export const atLeast = (n: number, capped = false) => (capped ? `${n}+` : `${n}`)

// `searches` is what the search groups counted in the band found.
export function bandCounts(reviews: number, prs: MyPr[], issues: IssueItem[], searches = 0): BandCounts {
  return {
    reviews,
    prTodo: prs.filter(needsMe).length,
    issues: issues.filter(i => i.kind !== 'reference').length,
    searches,
  }
}

// Zeros are left out.
export function bandLabels(counts: BandCounts, m: Messages, capped: Capped = {}): string[] {
  // The search groups' count has no cap of its own.
  const tabOf: Record<(typeof BAND_KEYS)[number], keyof Capped | undefined> = { reviews: 'review', prTodo: 'mine', searches: undefined }
  return BAND_KEYS.filter(k => counts[k] > 0).map(k => {
    const tab = tabOf[k]
    return m.band[k](atLeast(counts[k], tab !== undefined && capped[tab] === true))
  })
}

// A count that went down but not to zero, which leaves the band: what the band flashes for a moment.
export function droppedCounts(before: BandCounts | undefined, after: BandCounts): (keyof BandCounts)[] {
  if (before === undefined) return []
  return BAND_KEYS.filter(k => after[k] > 0 && after[k] < before[k])
}

export const SORTS: Sort[] = ['default', 'updated', 'size', 'repo']

type Sortable = { repo?: string; author?: string; updatedAt?: unknown; at?: unknown; additions?: number; deletions?: number }

// The cards of one category in the chosen order: newest activity first, smallest change first, or by repository then author.
// Cards equal under it, or lacking what it reads, keep the list's own order among themselves; the ones lacking it come last.
export function sortCards<T>(cards: T[], sort: Sort): T[] {
  if (sort === 'default') return cards
  const updated = (c: Sortable) => {
    const at = c.updatedAt ?? c.at
    return typeof at === 'string' ? Date.parse(at) || 0 : 0
  }
  const size = (c: Sortable) => (typeof c.additions === 'number' && typeof c.deletions === 'number' ? c.additions + c.deletions : undefined)
  const compare = (a: Sortable, b: Sortable) => {
    if (sort === 'updated') return updated(b) - updated(a)
    if (sort === 'repo') return (a.repo ?? '').localeCompare(b.repo ?? '') || (a.author ?? '').localeCompare(b.author ?? '')
    const [x, y] = [size(a), size(b)]
    return x === undefined || y === undefined ? Number(x === undefined) - Number(y === undefined) : x - y
  }
  return [...cards].sort((a, b) => compare(a as Sortable, b as Sortable))
}
