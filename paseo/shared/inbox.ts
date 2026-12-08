import type { CardDetails, Impact, InboxFile, InboxItem } from './types'
import { MESSAGES } from './i18n'
import { PAGE, PAGE_ARGS } from './pages'
import type { Language, Messages } from './i18n'

export type SearchHit = {
  repository: { nameWithOwner: string }
  number: number
  title: string
  url: string
  author: { login: string; __typename?: string } | null
  createdAt: string
  updatedAt?: string
  isDraft: boolean
}

export type PrDetail = {
  headRefOid: string
  body: string
  additions: number
  deletions: number
  changedFiles: number
  reviewRequests: { login?: string; name?: string; slug?: string }[]
  files?: { path: string }[]
  reviews?: Review[]
}

// One submitted review; `comments` tells a lone thread reply, which GitHub files as a review too, from a real one.
export type Review = {
  state?: string
  body?: string
  author: { login: string } | null
  commit?: { oid: string } | null
  comments?: { totalCount: number; nodes: { replyTo: { id: string } | null }[] }
}

type Reviewer = { login?: string; name?: string; slug?: string } | null

// What a card shows beside its state, asked for in every search.
// shortcut: the first 10 labels only; a card shows two and a count, so more only matters for the count
export const DETAILS_FIELDS = 'labels(first: 10) { nodes { name } } comments { totalCount }'

// One GraphQL search returns every PR with what the cards need, so one PR can't fail the rest.
export type GqlPr = SearchHit & GqlDetails & {
  body: string
  additions: number
  deletions: number
  changedFiles: number
  headRefOid: string
  headRefName?: string
  commits?: { nodes: { commit: { committedDate: string } }[] }
  files: { nodes: { path: string }[] } | null
  reviewRequests: { nodes: { requestedReviewer: Reviewer }[] }
  reviews: { nodes: Review[] }
  timelineItems: { nodes: { createdAt?: string; requestedReviewer?: Reviewer }[] }
}

export const INBOX_QUERY = `query($q: String!, ${PAGE_ARGS}) {
  viewer { login }
  search(query: $q, type: ISSUE, ${PAGE}) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number title url isDraft createdAt updatedAt body additions deletions changedFiles headRefOid headRefName baseRefName ${DETAILS_FIELDS}
        author { __typename login }
        repository { nameWithOwner defaultBranchRef { name } }
        files(first: 80) { nodes { path } }
        commits(last: 1) { nodes { commit { committedDate } } }
        reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } ... on Team { name slug } } } }
        reviews(last: 50) { nodes { state body author { login } commit { oid } comments(first: 10) { totalCount nodes { replyTo { id } } } } }
        timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: 50) {
          nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { ... on User { login } ... on Team { slug } } } }
        }
      }
    }
  }
}`

// The user's scope, then the review scope, narrow the base query; empty means every PR on GitHub that asks for my review.
export function searchQuery(...scopes: string[]): string {
  return ['is:pr is:open review-requested:@me', ...scopes.map(s => s.trim())].filter(Boolean).join(' ')
}

// The lists file's name: a review scope counts only when set, so without one the file is the one the scope alone names.
export const inboxKey = (githubUser: string, scope: string, reviewScope: string, language: string) =>
  cacheKey(githubUser, scope, language, ...(reviewScope.trim() ? [reviewScope.trim()] : []))

// A short, filename-safe digest (FNV-1a) of what decides the inbox's contents.
export function cacheKey(...parts: string[]): string {
  let hash = 0x811c9dc5
  for (const ch of parts.join('\n')) {
    hash ^= ch.codePointAt(0)!
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

// Part of the shared inbox file's name, so a session still running an older release, which keeps writing its own file,
// never hands a newer one its lists or errors. Raise it in a release that changes what the file holds or how it is fetched.
export const INBOX_FORMAT = 8

export function toDetail(pr: GqlPr): PrDetail {
  return {
    headRefOid: pr.headRefOid,
    body: pr.body,
    additions: pr.additions,
    deletions: pr.deletions,
    changedFiles: pr.changedFiles,
    reviewRequests: pr.reviewRequests.nodes.map(n => n.requestedReviewer ?? {}),
    files: pr.files?.nodes ?? [],
    reviews: pr.reviews.nodes,
  }
}

// When the head commit was made, which auto review waits from; a rebase or amend makes it anew.
export const headCommittedAt = (pr: GqlPr): string | undefined => pr.commits?.nodes[0]?.commit.committedDate

// The latest time my review was asked for, directly or through a team still on the PR.
export function requestedAt(pr: GqlPr, me: string): string {
  const mine = (r: Reviewer | undefined) =>
    r?.login?.toLowerCase() === me.toLowerCase() ||
    (r?.slug !== undefined && pr.reviewRequests.nodes.some(n => n.requestedReviewer?.slug === r.slug))
  const times = pr.timelineItems.nodes.filter(n => n.createdAt && mine(n.requestedReviewer)).map(n => n.createdAt!)
  return times.sort().at(-1) ?? pr.createdAt
}

export type Summary = { summary: string; why: string; impact: Impact[]; summaryFailed?: number }

const DAY_MS = 86_400_000
export const REFRESH_MS = 10 * 60_000
export const RETRY_MS = 60_000
// A claim not renewed for this long belongs to a session that died mid-fetch.
export const CLAIM_MS = 3 * 60_000
// A write takes milliseconds; a file still unreadable this long after it was written was cut short and never completes.
export const TORN_MS = 10_000
const MAX_SUMMARY_TRIES = 3

export function waitingDays(since: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(since)) / DAY_MS))
}

export function ageColor(days: number): 'error' | 'warning' | 'subtle' {
  return days >= 14 ? 'error' : days >= 3 ? 'warning' : 'subtle'
}

// The team my review was asked of; undefined when it was asked of me directly, which wins when both were.
export function requestedTeam(requests: PrDetail['reviewRequests'], me: string): string | undefined {
  if (requests.some(r => r.login?.toLowerCase() === me.toLowerCase())) return undefined
  const team = requests.find(r => r.login === undefined && (r.name || r.slug))
  return team ? (team.name ?? team.slug) : undefined
}

export function sortItems(items: InboxItem[]): InboxItem[] {
  const isDirect = (i: InboxItem) => (i.team === undefined ? 0 : 1)
  return [...items].sort(
    (a, b) => isDirect(a) - isDirect(b) || Date.parse(a.requestedAt) - Date.parse(b.requestedAt),
  )
}

export function shouldFetch(file: InboxFile, now: number, force: boolean, refreshMs = REFRESH_MS): boolean {
  if (file.fetchingSince !== undefined && now - file.fetchingSince < CLAIM_MS) return false
  if (force || file.fetchedAt === undefined) return true
  if (file.retryAt !== undefined) return now >= file.retryAt
  // A file written by an older version of the mod has no tabs; refresh it rather than show them empty.
  return file.mine === undefined || now - file.fetchedAt >= refreshMs
}

export type GqlDetails = {
  labels?: { nodes: { name: string }[] } | null
  comments?: { totalCount: number } | null
  baseRefName?: string
  repository: { defaultBranchRef?: { name: string } | null }
}

export function detailsOf(node: GqlDetails): CardDetails {
  const labels = node.labels?.nodes.map(l => l.name) ?? []
  const main = node.repository.defaultBranchRef?.name
  return {
    ...(labels.length > 0 ? { labels } : {}),
    ...(node.comments?.totalCount ? { comments: node.comments.totalCount } : {}),
    ...(node.baseRefName && main && node.baseRefName !== main ? { offBase: node.baseRefName } : {}),
  }
}

export function detailsText(card: CardDetails, m: Messages): string {
  const labels = card.labels ?? []
  return [
    card.offBase && `→ ${card.offBase}`,
    labels.length > 0 && [labels.slice(0, 2).join(', '), labels.length > 2 && `+${labels.length - 2}`].filter(Boolean).join(' '),
    card.comments && m.card.comments(card.comments),
  ]
    .filter(Boolean)
    .join(' · ')
}

export function isTorn(writtenAt: number, now: number): boolean {
  return now - writtenAt >= TORN_MS
}

// Summaries are tied to the head commit, so an unchanged PR keeps its own; a failed one is retried a few times, then kept.
export function reusableSummary(prev: InboxItem | undefined, headSha: string): Summary | undefined {
  if (!prev || prev.headSha !== headSha) return undefined
  if (prev.summaryFailed !== undefined && prev.summaryFailed < MAX_SUMMARY_TRIES) return undefined
  return {
    summary: prev.summary,
    why: prev.why,
    impact: prev.impact,
    ...(prev.summaryFailed !== undefined ? { summaryFailed: prev.summaryFailed } : {}),
  }
}

export function failedSummary(
  title: string,
  reason: string,
  prev: InboxItem | undefined,
  headSha: string,
  m: Messages,
): Summary {
  const tries = prev?.headSha === headSha ? (prev.summaryFailed ?? 0) : 0
  return { summary: title, why: m.summaryFailed(reason), impact: [], summaryFailed: tries + 1 }
}

export function summaryRules(language: Language): string {
  const l = MESSAGES[language].model
  return `You summarize a GitHub pull request for a reviewer who has not opened it yet.
${l.language}

Return only JSON: {"summary": string, "why": string, "impact": [{"text": string, "warn": boolean}]}
- summary: one sentence. What changes for users or teammates, not how the code changes.
- why: one or two sentences. The problem that exists without this PR.
- impact: one to three items. Which screens, APIs, data or services this touches, and whether existing behaviour stays the same.
  Set warn true only for: hard to roll back (DB schema, data migration), a required deploy or merge order, another service affected, permission or security changes.
- ${l.sentence}
- No function names, file paths, class names, internal acronyms or issue numbers. Say what a thing does instead.
- ${l.filler}

Example of a bad summary: "${l.bad}"
Example of a good summary: "${l.good}"`
}

export function summaryPrompt(hit: SearchHit, detail: PrDetail): string {
  const files = (detail.files ?? []).slice(0, 80).map(f => f.path).join('\n')
  return [
    `Repository: ${hit.repository.nameWithOwner}`,
    `Title: ${hit.title}`,
    `Size: ${detail.changedFiles} files, +${detail.additions} / -${detail.deletions}`,
    `Changed files:\n${files}`,
    `Description:\n${(detail.body ?? '').slice(0, 12_000) || '(empty)'}`,
  ].join('\n\n')
}

export function parseSummary(text: string): Summary | undefined {
  const json = text.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return undefined
  try {
    const raw = JSON.parse(json) as Partial<Summary>
    if (typeof raw.summary !== 'string' || typeof raw.why !== 'string') return undefined
    const impact = Array.isArray(raw.impact)
      ? raw.impact
          .filter(i => i && typeof i.text === 'string')
          .map(i => ({ text: i.text, warn: i.warn === true }))
      : []
    return { summary: raw.summary, why: raw.why, impact }
  } catch {
    return undefined
  }
}

export function itemKey(item: Pick<InboxItem, 'repo' | 'number'>): string {
  return `${item.repo}#${item.number}`
}

// GitHub files a lone thread reply as a COMMENTED review with no body, on whatever commit is the head then;
// replying is not reviewing that commit. Comments past the first page count as not replies, so a doubt keeps the review.
const isReplyOnly = (r: Review) =>
  r.state === 'COMMENTED' && !r.body?.trim() && !!r.comments && r.comments.totalCount > 0 && r.comments.totalCount === r.comments.nodes.length && r.comments.nodes.every(c => c.replyTo !== null)

const isMe = (r: Review, me: string) => r.author?.login.toLowerCase() === me.toLowerCase()

// Where my latest submitted review is in the list, thread replies left out; -1 when I never submitted one.
const lastReviewAt = (reviews: Review[], me: string) => reviews.map(r => r.state !== 'PENDING' && isMe(r, me) && !isReplyOnly(r)).lastIndexOf(true)

// The commit my latest submitted review was left on; undefined when I never submitted one.
export function lastReviewedSha(reviews: PrDetail['reviews'], me: string): string | undefined {
  const list = reviews ?? []
  return list[lastReviewAt(list, me)]?.commit?.oid
}

// Thread replies others left after my latest review: often why a request comes back without a new commit.
export function repliesSince(reviews: PrDetail['reviews'], me: string): number {
  const list = reviews ?? []
  const at = lastReviewAt(list, me)
  if (at < 0) return 0
  return list.slice(at + 1).filter(r => !isMe(r, me) && isReplyOnly(r)).reduce((n, r) => n + r.comments!.totalCount, 0)
}

// The unchangedRerequests option: what a request again on the very commit I reviewed does.
// show: listed and counted like any request; quiet: listed last, out of the count and the new-request notices; hide: away until a new commit.
export type UnchangedRerequests = 'show' | 'quiet' | 'hide'

export const parseUnchanged = (option: string | undefined): UnchangedRerequests => (option === 'quiet' || option === 'hide' ? option : 'show')

// What the rule reads; any card can be asked, and only a review request I reviewed has `reviewedSha`.
type Shas = { reviewedSha?: string; headSha?: string }

// Asked again with no commit since my review: nothing new in the code.
export const isUnchangedRerequest = (item: Shas) => item.reviewedSha !== undefined && item.reviewedSha === item.headSha

// Out of the count and the new-request notices under quiet and hide.
export const isMuted = (item: Shas, mode: UnchangedRerequests) => mode !== 'show' && isUnchangedRerequest(item)

// Away under hide only; a new commit brings it back.
export const isAwayUnchanged = (item: Shas, mode: UnchangedRerequests) => mode === 'hide' && isUnchangedRerequest(item)

// Muted requests after the other cards, each part in its own order.
export function mutedLast<T extends object>(cards: T[], mode: UnchangedRerequests): T[] {
  const muted = (c: T) => isMuted(c as Shas, mode)
  return [...cards.filter(c => !muted(c)), ...cards.filter(muted)]
}

// Hidden until the PR gets a new commit.
export function isHidden(hidden: Record<string, string>, item: InboxItem): boolean {
  return hidden[itemKey(item)] === item.headSha
}

// The keys a session has shown as ready; a draft is left out so it announces once it is ready,
// and a muted request so it announces once a new commit lands.
export function shownReady(items: InboxItem[], mode: UnchangedRerequests): string[] {
  return items.filter(i => !i.isDraft && !isMuted(i, mode)).map(itemKey)
}

// A session's first look has nothing to compare against, so it announces nothing.
export function newArrivals(seen: string[] | undefined, items: InboxItem[], mode: UnchangedRerequests): InboxItem[] {
  if (seen === undefined) return []
  const known = new Set(seen)
  return items.filter(i => !i.isDraft && !isMuted(i, mode) && !known.has(itemKey(i)))
}

export function sinceRules(language: Language): string {
  return `You tell a reviewer what changed in a pull request since they last reviewed it.
${MESSAGES[language].model.since}
Say what changed in behaviour, not which files. No function names, file paths or ticket ids.
Reply with the sentences only.`
}

export function sincePrompt(commits: string[], files: string[]): string {
  return [
    `Commits since the last review:\n${commits.map(c => `- ${c.split('\n')[0]}`).join('\n')}`,
    `Files changed since the last review:\n${files.slice(0, 60).join('\n')}`,
  ].join('\n\n')
}

// My pending review on the PR, and where to work on it.
export type PendingReview = { id: number; where: string }

// The request and the link only, unless my pending review is on the PR: how to review is the user's to say, with the review skills or their own buttons.
// `skill`: the review skills as parseReviewSkills reads them, which the request names so Claude reviews with them; empty asks plainly.
export function reviewPrompt(draft: string, item: InboxItem, m: Messages, pending?: PendingReview, skill = ''): string {
  // GitHub takes no new review while mine is pending, so Claude refines that one.
  const ask = skill ? m.prompt.reviewWith(item.url, skill) : m.prompt.review(item.url)
  const lines = pending ? [m.prompt.refine(item.url, item.headSha), m.prompt.pending(pending.id, item.repo, item.number), pending.where] : [ask]
  const text = `${lines.join('\n')}\n`
  return draft === '' || draft.endsWith('\n') ? text : `\n${text}`
}

// The skills setting as the request names it, `a, /b` after the request's own slash; a name typed with its slash, as in /my-review, works the same as without.
export const parseReviewSkills = (option: string | undefined) =>
  (option ?? '').split(',').map(s => s.trim().replace(/^\/+/, '')).filter(Boolean).join(', /')

// What the drawer adds to the draft when it closes: one request per PR not already in it, in the order pressed.
// `pending`: my pending review by card key.
export function reviewPrompts(draft: string, items: InboxItem[], m: Messages, pending: Record<string, PendingReview> = {}, skill = ''): string {
  let text = draft
  for (const item of items) if (!hasRequest(text, item.url)) text += reviewPrompt(text, item, m, pending[itemKey(item)], skill)
  return text.slice(draft.length)
}

// The link must end where the draft's link ends, so /pull/12 is not found inside /pull/123 or /pull/12/files.
export function hasRequest(draft: string, url: string): boolean {
  return new RegExp(`${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w/])`).test(draft)
}

export function minutesSince(at: number | undefined, now: number): number | undefined {
  return at === undefined ? undefined : Math.floor((now - at) / 60_000)
}
