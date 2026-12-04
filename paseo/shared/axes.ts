import { MESSAGES } from './i18n'
import type { MyPrAxes, MyPrNext, MyPrState, ReviewerMark } from './types'

// How one of my PRs stands, fact by fact: each reviewer, the threads, CI and mergeability, then whose turn it is
// and the one next action. The merge rule is docs/merge-rule.md; docs/merge-rule-cases.json holds its cases.

export type GqlActor = { login: string; __typename?: string }
// A check run or a commit status; the same check can run more than once on a commit.
export type GqlCheck = { __typename?: string; name?: string; conclusion?: string | null; startedAt?: string | null; context?: string; state?: string; createdAt?: string }
// A review thread: its first comment, and who wrote its last one.
export type GqlThread = {
  isResolved: boolean
  comments: { nodes: { body: string; createdAt?: string; author?: GqlActor | null; pullRequestReview?: { id: string; submittedAt?: string | null } | null }[] }
  last?: { nodes: { author: GqlActor | null }[] }
}
type Review = { id?: string; state: string; submittedAt: string | null; body?: string | null; author: GqlActor | null }

// What the judging reads of a PR.
export type PrFacts = {
  body?: string | null
  isDraft: boolean
  isInMergeQueue?: boolean
  baseRefName?: string
  repository: { nameWithOwner: string }
  reviewDecision: string | null
  mergeable: string
  mergeStateStatus?: string
  commits: { nodes: { commit: { committedDate: string; authoredDate?: string; statusCheckRollup: { state: string; contexts?: { nodes: GqlCheck[] } } | null } }[] }
  reviews: { nodes: Review[] }
  latestOpinionatedReviews?: { nodes: Review[] }
  reviewRequests?: { nodes: { requestedReviewer: { login?: string } | null }[] }
  reviewThreads?: { nodes: GqlThread[] }
}

// The approver a one-way door waits for, and the label of the PR body line that names the door (`Door: one-way`).
// Either left empty, a PR needs any one approval.
export type MergeConfig = { approver: string; doorLabel: string }
export const NO_RULE: MergeConfig = { approver: '', doorLabel: '' }

// Reviewers and bots often post a must-fix finding as a plain comment, which GitHub's review decision never counts,
// so a thread whose first line marks it P0, P1 or P2 asks for changes too; P3 is optional.
const BLOCKING = /\bP([0-2])\b/
// A review written without P marks counts too when it carries the auto review's own marks for a blocker or major finding, in any language it
// posts in: `**<severity> · ` opening a comment, or a `### <severity>` heading in a review body.
const SEVERE = [...new Set(Object.values(MESSAGES).flatMap(m => [m.auto.severities.blocker, m.auto.severities.major]))]
const isSevereMark = (line: string) => SEVERE.some(name => line.startsWith(`**${name} · `) || (/^#{1,6}\s/.test(line) && line.replace(/^#{1,6}\s+/, '') === name))
// Only symbols, emoji or table pipes may come before the mark: \W also matches Hangul, which read "확인된 P1 문제는 없습니다" as a P1.
const PRIORITY_MARK = /^[\p{P}\p{S}\p{M}\s]*P([0-2])\b/u
const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])

type Severity = NonNullable<MyPrAxes['reviewers'][number]['severity']>
const threadSeverity = (body: string): Severity | undefined => {
  const line = body.split('\n')[0] ?? ''
  const mark = line.match(BLOCKING)
  return mark ? (`P${mark[1]}` as Severity) : isSevereMark(line) ? 'changes' : undefined
}
const bodySeverity = (body: string): Severity | undefined => {
  const line = body.split('\n').map(l => l.trim()).find(l => PRIORITY_MARK.test(l) || isSevereMark(l))
  return line === undefined ? undefined : PRIORITY_MARK.test(line) ? (`P${line.match(PRIORITY_MARK)![1]}` as Severity) : 'changes'
}

const isBot = (a: GqlActor | null | undefined) => a?.__typename === 'Bot' || /\[bot\]$/.test(a?.login ?? '')
const time = (at: string | null | undefined) => Date.parse(at ?? '') || 0

export function doorOf(body: string | null | undefined, label: string): MyPrAxes['door'] {
  if (!label.trim()) return null
  const escaped = label.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const found = (body ?? '').match(new RegExp(`^[\\p{P}\\p{S}\\s]*${escaped}[\\p{P}\\p{S}\\s]*(one|two)`, 'imu'))
  return found ? (found[1]!.toLowerCase() as 'one' | 'two') : null
}

// The newest run of each check: GitHub's rollup keeps every run, so a run a newer one replaced still reads as a failure.
function latestChecks(nodes: GqlCheck[]): GqlCheck[] {
  const newest = new Map<string, GqlCheck>()
  for (const n of nodes) {
    const name = n.name ?? n.context ?? ''
    const prev = newest.get(name)
    if (!prev || time(n.startedAt ?? n.createdAt) >= time(prev.startedAt ?? prev.createdAt)) newest.set(name, n)
  }
  return [...newest.values()]
}

export const failingChecks = (pr: PrFacts): string[] =>
  latestChecks(pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts?.nodes ?? [])
    .filter(n => FAILED.has(n.conclusion ?? n.state ?? ''))
    .map(n => n.name ?? n.context ?? '')

// Checks failing on two or more of my PRs into the same base are likely broken on the base itself.
export const KNOWN_FAILURE_PRS = 2
export const baseKey = (pr: PrFacts) => `${pr.repository.nameWithOwner}:${pr.baseRefName ?? ''}`
export function knownFailures(prs: PrFacts[]): Map<string, Set<string>> {
  const counts = new Map<string, Map<string, number>>()
  for (const pr of prs) {
    const byName = counts.get(baseKey(pr)) ?? new Map<string, number>()
    for (const name of new Set(failingChecks(pr))) byName.set(name, (byName.get(name) ?? 0) + 1)
    counts.set(baseKey(pr), byName)
  }
  return new Map([...counts].map(([key, byName]) => [key, new Set([...byName].filter(([, n]) => n >= KNOWN_FAILURE_PRS).map(([name]) => name))]))
}

function ciOf(pr: PrFacts, known: Set<string>): MyPrAxes['ci'] {
  const rollup = pr.commits.nodes[0]?.commit.statusCheckRollup
  if (!rollup) return 'none'
  if (rollup.state === 'SUCCESS') return 'pass'
  if (rollup.state !== 'FAILURE' && rollup.state !== 'ERROR') return 'running'
  // Without the checks themselves, as in a file from an older release, the rollup stands.
  if (!rollup.contexts) return 'fail'
  const failing = failingChecks(pr)
  if (failing.length > 0) return failing.every(name => known.has(name)) ? 'fail-known' : 'fail'
  return latestChecks(rollup.contexts.nodes).some(n => !(n.conclusion ?? n.state) || ['PENDING', 'EXPECTED', 'QUEUED', 'IN_PROGRESS'].includes(n.conclusion ?? n.state ?? '')) ? 'running' : 'pass'
}

const mergeOf = (pr: PrFacts): MyPrAxes['merge'] =>
  pr.mergeable === 'CONFLICTING' ? 'conflict' : pr.mergeStateStatus === 'BEHIND' ? 'behind' : pr.mergeable === 'UNKNOWN' ? 'unknown' : 'clean'

type Event = { at: number; kind: 'approve' | 'block' | 'comment'; severity?: Severity; answered?: boolean; body?: boolean }

export function myPrAxes(pr: PrFacts, me: string, config: MergeConfig = NO_RULE, known: Set<string> = new Set()): MyPrAxes {
  const isMe = (a: GqlActor | null | undefined) => (a?.login ?? '').toLowerCase() === me.toLowerCase()
  const head = pr.commits.nodes[0]?.commit
  // The author date survives a rebase, where the commit date would make every finding look fixed.
  const myLast = Math.max(time(head?.authoredDate ?? head?.committedDate), ...pr.reviews.nodes.filter(r => isMe(r.author)).map(r => time(r.submittedAt)))
  const threads = pr.reviewThreads?.nodes ?? []

  // Each person's reviews and the findings their threads open, in time order.
  const events = new Map<string, Event[]>()
  const add = (login: string, e: Event) => events.set(login, [...(events.get(login) ?? []), e])
  const seen = new Set<string>()
  for (const r of [...pr.reviews.nodes, ...(pr.latestOpinionatedReviews?.nodes ?? [])]) {
    if (!r.author || isMe(r.author) || isBot(r.author) || r.state === 'PENDING' || r.state === 'DISMISSED') continue
    if (r.id) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
    }
    const at = time(r.submittedAt)
    if (r.state === 'APPROVED') add(r.author.login, { at, kind: 'approve' })
    else if (r.state === 'CHANGES_REQUESTED') add(r.author.login, { at, kind: 'block', severity: 'changes', answered: myLast > at, body: true })
    else {
      const severity = bodySeverity(r.body ?? '')
      // A body that only tallies the findings it posted as threads is answered once every one of them is resolved.
      const own = threads.filter(t => r.id && t.comments.nodes[0]?.pullRequestReview?.id === r.id)
      add(r.author.login, severity ? { at, kind: 'block', severity, answered: myLast > at || (own.length > 0 && own.every(t => t.isResolved)), body: true } : { at, kind: 'comment' })
    }
  }
  const counts = { blocking: 0, minor: 0, bot: 0, resolveLeft: 0 }
  for (const t of threads) {
    const first = t.comments.nodes[0]
    if (!first || isMe(first.author)) continue
    const severity = threadSeverity(first.body)
    const mine = isMe(t.last?.nodes[0]?.author)
    // A person's finding stands until they approve after it, resolved or not.
    if (severity && first.author && !isBot(first.author)) add(first.author.login, { at: time(first.pullRequestReview?.submittedAt ?? first.createdAt), kind: 'block', severity, answered: t.isResolved || mine })
    if (t.isResolved) continue
    if (mine) counts.resolveLeft++
    else if (severity) counts.blocking++
    else if (isBot(first.author)) counts.bot++
    else counts.minor++
  }

  const requested = new Set((pr.reviewRequests?.nodes ?? []).map(r => r.requestedReviewer?.login).filter((l): l is string => !!l && l.toLowerCase() !== me.toLowerCase()))
  const reviewers: MyPrAxes['reviewers'] = []
  const blocked: string[] = []
  let openBodies = 0
  for (const [login, list] of events) {
    // At one instant a finding sorts after an approval, so an approval carrying its own P2 thread still blocks.
    const sorted = [...list].sort((a, b) => a.at - b.at || Number(a.kind === 'block') - Number(b.kind === 'block'))
    const lastVerdict = sorted.filter(e => e.kind !== 'comment').at(-1)
    const open = lastVerdict?.kind === 'block' ? sorted.slice(sorted.map(e => e.kind).lastIndexOf('approve') + 1).filter(e => e.kind === 'block') : []
    const severity = open.at(-1)?.severity
    if (lastVerdict?.kind === 'block') blocked.push(login)
    const unanswered = open.filter(e => !e.answered)
    let mark: ReviewerMark
    if (requested.has(login)) mark = 'rerequested'
    else if (lastVerdict?.kind === 'approve') mark = 'approved'
    else if (lastVerdict?.kind === 'block') {
      mark = unanswered.length > 0 ? 'blocking' : 'fixed-not-asked'
      openBodies += unanswered.filter(e => e.body).length
    } else mark = 'commented'
    reviewers.push({ login, mark, ...(lastVerdict?.kind === 'block' && severity ? { severity } : {}) })
  }
  for (const login of requested) if (!events.has(login)) reviewers.push({ login, mark: 'requested' })

  const door = doorOf(pr.body, config.doorLabel)
  const approved = reviewers.filter(r => r.mark === 'approved').map(r => r.login)
  const pending = reviewers.filter(r => r.mark === 'requested' || r.mark === 'rerequested').map(r => r.login)
  const byApprover = door === 'one' && config.approver.trim() !== ''
  const approver = config.approver.trim()
  const enough = byApprover ? approved.some(l => l.toLowerCase() === approver.toLowerCase()) : approved.length > 0
  // GitHub asking for more approvals than this rule (a branch needing two) still holds the merge.
  const github = pr.reviewDecision === 'REVIEW_REQUIRED' && approved.length > 0
  const ruleMet = enough && blocked.length === 0 && !github
  const missing = [
    ...reviewers.filter(r => r.mark === 'rerequested' && blocked.includes(r.login)).map(r => r.login),
    ...(byApprover && !enough ? [reviewers.find(r => r.login.toLowerCase() === approver.toLowerCase())?.login ?? approver] : []),
    ...((!byApprover && !enough) || github ? pending : []),
  ]

  const ci = ciOf(pr, known)
  const merge = mergeOf(pr)
  const ask = reviewers.filter(r => r.mark === 'fixed-not-asked').map(r => r.login)
  const blockingN = counts.blocking + openBodies
  const pick = (): [MyPrNext, MyPrAxes['turn']] => {
    if (pr.isDraft) return [{ kind: 'draft' }, 'draft']
    // Nothing left for me: GitHub merges it once the queue's checks pass.
    if (pr.isInMergeQueue) return [{ kind: 'queued' }, 'merge']
    // First, since resolving it makes a new commit that CI and the reviewers judge again.
    if (merge === 'conflict') return [{ kind: 'conflict' }, 'me']
    if (blockingN > 0) return [{ kind: 'answer-blocking', n: blockingN }, 'me']
    if (ask.length > 0) return [{ kind: 'rerequest', who: ask }, 'me']
    if (ci === 'fail') return [{ kind: 'fix-ci' }, 'me']
    if (counts.minor > 0) return [{ kind: 'answer-minor', n: counts.minor }, 'me']
    if (counts.bot > 0) return [{ kind: 'answer-bot', n: counts.bot }, 'me']
    if (!ruleMet) return [{ kind: 'wait', who: [...new Set(missing)] }, 'reviewer']
    if (merge === 'behind') return [{ kind: 'update-branch' }, 'me']
    // A thread I answered but did not resolve does not hold the merge.
    if (counts.resolveLeft > 0) return [{ kind: 'resolve', n: counts.resolveLeft }, 'merge']
    return [{ kind: ci === 'fail-known' ? 'merge-local' : ci === 'running' ? 'merge-after-ci' : 'merge' }, 'merge']
  }
  const [next, turn] = pick()
  return { reviewers, threads: counts, ci, failing: ci === 'fail' || ci === 'fail-known' ? failingChecks(pr) : [], merge, door, ...(byApprover ? { approver } : {}), ruleMet, turn, next }
}

// The single state word the band, toasts and hiding read, rebuilt from the axes.
export function stateOf(axes: MyPrAxes): MyPrState {
  switch (axes.next.kind) {
    case 'draft':
      return 'draft'
    case 'queued':
      return 'queued'
    case 'conflict':
      return 'conflict'
    case 'answer-blocking':
    case 'rerequest':
      return 'changes'
    case 'fix-ci':
      return 'ci-failing'
    default:
      return axes.ruleMet ? 'approved' : 'waiting'
  }
}
