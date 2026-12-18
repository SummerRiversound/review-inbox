import { ACTIVITY_LIMIT, hasNextPage, notificationsPath, pollAfter, type RawThread, splitResponse, THREAD_JQ, toThread } from './activity'
import { BODY_CHARS } from './notes'
import { detailsOf, headCommittedAt, INBOX_QUERY, itemKey, lastReviewedSha, repliesSince, requestedAt, requestedTeam, reusableSummary, searchQuery, sortItems, toDetail } from './inbox'
import type { GqlPr, PrDetail, SearchHit, Summary } from './inbox'
import { type MergeConfig, NO_RULE } from './axes'
import { isGatewayTimeout, readPages, SEARCH_LIMIT } from './pages'
import type { Page, Pages } from './pages'
import { AUTHORED_DAYS, REFERENCE_DAYS, REFERENCE_PAGE, REFERENCES_QUERY, referencesQuery, TAB_QUERIES, tabQueries, toIssues, toMyPrs, toReferences } from './tabs'
import type { GqlMyPr, GqlReferenced, GqlTouched } from './tabs'
import { type GqlHit, GROUP_HITS, GROUP_QUERY, groupQuery, toHits } from './searches'
import type { Activity, Capped, GroupResult, InboxFile, InboxItem, IssueItem, MyPr, SearchGroup, Thread } from './types'

// How the inbox is read from GitHub, the same for the mod and the Paseo plugin: each passes in how it
// runs `gh` (and, for the review list, how it asks a model), so only the running differs.

// Runs `gh` with these arguments and extra environment, `stdin` on its input, and gives its output; throws when gh fails.
export type Gh = (args: string[], env: Record<string, string>, stdin?: string) => Promise<string>
// The error a fetch keeps when the daemon machine has no `gh` at all; the panel words it as setup help.
export const GH_MISSING = 'gh-missing'
// The command that signs gh in, which the panel offers to copy when gh says it is signed out.
export const GH_LOGIN = 'gh auth login'
// gh signed out, or its token refused: a fetch fails the same way until someone signs in, so waiting for the next one does not help.
export const isSignedOut = (error: string) => /\bgh auth login\b|\bHTTP 401\b|Bad credentials|no oauth token/i.test(error)

// Lists fetched so far, merged into the claimed file as each one arrives.
export type Save = (lists: Partial<InboxFile>) => Promise<void>

// A pull request's summary, and the line on what changed since my last review.
export type Summarizer = {
  summary: (hit: SearchHit, detail: PrDetail, prev: InboxItem | undefined) => Promise<Summary>
  since: (repo: string, from: string, to: string) => Promise<string | undefined>
}

// One search, read a page at a time; `jq` cuts each page below gh's output cap.
export function searchAll<T>(gh: Gh, query: string, vars: Record<string, string>, env: Record<string, string>, limit: number, jq = '.data', pageSize?: number) {
  const fields = Object.entries(vars).flatMap(([name, value]) => ['-f', `${name}=${value}`])
  return readPages<T>(
    async (first, after) =>
      JSON.parse(
        await gh(['api', 'graphql', '-f', `query=${query}`, ...fields, '-F', `first=${first}`, ...(after ? ['-f', `after=${after}`] : []), '--jq', jq], env),
      ) as Page<T>,
    limit,
    pageSize,
  )
}

// My PRs carry each check, thread and review request: measured on an account with 29 open PRs, a page of 25 took
// 5-10 s against GitHub's ~10 s limit, a page of 15 under 5 s.
const MINE_PAGE = 15

export const trimBodies = (chars: number) => `.data | .search.nodes |= map(if .body then .body |= .[:${chars}] else . end)`

export async function fetchTabs(
  gh: Gh,
  scope: string,
  env: Record<string, string>,
  previous: IssueItem[],
  save: Save,
  rule: MergeConfig = NO_RULE,
): Promise<{ mine: MyPr[]; issues: IssueItem[]; capped: Capped }> {
  const q = tabQueries(scope)
  const tabSearch = <T,>(key: keyof typeof q): Promise<Pages<T>> =>
    searchAll(gh, TAB_QUERIES[key], { q: q[key] }, env, SEARCH_LIMIT, trimBodies(BODY_CHARS), key === 'mine' ? MINE_PAGE : undefined)
  const [minePrs, assigned, mentioned] = await Promise.all([tabSearch<GqlMyPr>('mine'), tabSearch<GqlTouched>('assigned'), tabSearch<GqlTouched>('mentioned')])
  const me = minePrs.login ?? assigned.login ?? ''
  const real = <T,>(nodes: Partial<T & { number: number }>[]) =>
    nodes.filter((n): n is T & { number: number } => typeof n.number === 'number')
  const mine = toMyPrs(real<GqlMyPr>(minePrs.nodes), me, rule)
  const withReferences = (references: IssueItem[]) => toIssues(real<GqlTouched>(assigned.nodes), real<GqlTouched>(mentioned.nodes), references)
  const capped = { mine: minePrs.capped, issues: assigned.capped || mentioned.capped }
  const lastReferences = previous.filter(i => i.kind === 'reference')
  // References are the slowest search, so the other lists show first, beside the last references.
  await save({ mine, issues: withReferences(lastReferences), capped })

  const since = new Date(Date.now() - REFERENCE_DAYS * 86_400_000).toISOString()
  const touchedSince = new Date(Date.now() - AUTHORED_DAYS * 86_400_000).toISOString()
  let references: IssueItem[]
  try {
    // ponytail: at most 500 items touched in the window, newest first; past that the rest are left out
    const referenced: Pages<GqlReferenced> = await searchAll(gh, REFERENCES_QUERY, { q: referencesQuery(scope, touchedSince), since }, env, 500, '.data', REFERENCE_PAGE)
    references = toReferences(real<GqlReferenced>(referenced.nodes), me)
  } catch {
    // References are the costliest search; when GitHub refuses it, keep the last ones instead of failing every tab.
    references = lastReferences
  }

  return { mine, issues: withReferences(references), capped }
}

export async function fetchInbox(
  gh: Gh,
  scopes: string[],
  env: Record<string, string>,
  previous: InboxItem[],
  summarizer: Summarizer,
  heartbeat: () => Promise<void>,
): Promise<{ items: InboxItem[]; capped: boolean }> {
  const found: Pages<GqlPr> = await searchAll(gh, INBOX_QUERY, { q: searchQuery(...scopes) }, env, SEARCH_LIMIT, trimBodies(12_000))
  const me = found.login ?? ''
  // Search can return non-PR nodes as empty objects.
  const prs = found.nodes.filter((n): n is GqlPr => typeof n.number === 'number')
  const before = new Map(previous.map(i => [itemKey(i), i]))

  const next: InboxItem[] = []
  // ponytail: fixed batches of 3 model calls; a work queue only matters past a few dozen PRs
  for (let i = 0; i < prs.length; i += 3) {
    const batch = await Promise.all(
      prs.slice(i, i + 3).map(async pr => {
        const repo = pr.repository.nameWithOwner
        const prev = before.get(`${repo}#${pr.number}`)
        const detail = toDetail(pr)
        const head = pr.headRefOid
        const summary = reusableSummary(prev, head) ?? (await summarizer.summary(pr, detail, prev))
        const reviewedSha = lastReviewedSha(detail.reviews, me)
        const team = requestedTeam(detail.reviewRequests, me)
        const replies = repliesSince(detail.reviews, me)
        const sinceLastReview =
          !reviewedSha || reviewedSha === head
            ? undefined
            : prev?.headSha === head && prev.reviewedSha === reviewedSha
              ? prev.sinceLastReview
              : await summarizer.since(pr.repository.nameWithOwner, reviewedSha, head)
        return {
          repo,
          number: pr.number,
          title: pr.title,
          url: pr.url,
          headSha: head,
          ...(headCommittedAt(pr) ? { headCommittedAt: headCommittedAt(pr) } : {}),
          isRerequest: reviewedSha !== undefined,
          ...(reviewedSha ? { reviewedSha } : {}),
          ...(sinceLastReview ? { sinceLastReview } : {}),
          ...(replies > 0 ? { repliesSince: replies } : {}),
          ...(pr.body ? { body: pr.body.slice(0, BODY_CHARS) } : {}),
          author: pr.author?.login ?? 'ghost',
          ...(pr.author?.__typename === 'Bot' ? { isBot: true as const } : {}),
          createdAt: pr.createdAt,
          ...(pr.updatedAt ? { updatedAt: pr.updatedAt } : {}),
          ...(pr.headRefName && pr.headRefName !== pr.baseRefName ? { headRef: pr.headRefName } : {}),
          requestedAt: requestedAt(pr, me),
          isDraft: pr.isDraft,
          ...(team ? { team } : {}),
          files: pr.changedFiles,
          additions: pr.additions,
          deletions: pr.deletions,
          ...detailsOf(pr),
          ...summary,
        } satisfies InboxItem
      }),
    )
    next.push(...batch)
    await heartbeat()
  }
  return { items: sortItems(next), capped: found.capped }
}

// Each saved search is its own paged search, three at a time; one that fails keeps its error and leaves the others.
// `timeout` is the words for a GitHub timeout.
export async function fetchGroups(gh: Gh, groups: SearchGroup[], env: Record<string, string>, timeout: string): Promise<Record<string, GroupResult>> {
  const results: Record<string, GroupResult> = {}
  for (let i = 0; i < groups.length; i += 3) {
    await Promise.all(
      groups.slice(i, i + 3).map(async group => {
        const q = groupQuery(group)
        try {
          const found: Pages<GqlHit> = await searchAll(gh, GROUP_QUERY, { q }, env, GROUP_HITS)
          results[group.id] = { query: q, count: found.count ?? found.nodes.length, hits: toHits(found.nodes) }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          results[group.id] = { query: q, count: 0, hits: [], error: isGatewayTimeout(message) ? timeout : message }
        }
      }),
    )
  }
  return results
}

// The notifications, newest first; GitHub's poll interval or an unchanged list (a 304) keeps the last ones.
export async function fetchActivity(gh: Gh, env: Record<string, string>, prev: Activity | undefined, now: number, timeout: string): Promise<Activity> {
  if (prev?.pollAfter !== undefined && now < prev.pollAfter) return prev
  const threads: Thread[] = []
  let first: Record<string, string> = {}
  const unchanged = prev?.lastModified && !prev.error && !prev.noAccess ? ['-H', `If-Modified-Since: ${prev.lastModified}`] : []
  try {
    for (let page = 1; threads.length < ACTIVITY_LIMIT; page++) {
      const { headers, body } = splitResponse(await gh(['api', '-i', ...(page === 1 ? unchanged : []), notificationsPath(page, now), '--jq', THREAD_JQ], env))
      if (page === 1) first = headers
      threads.push(...(JSON.parse(body || '[]') as RawThread[]).map(toThread))
      if (!hasNextPage(headers)) break
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // A 304 has no body, so gh's --jq fails on it before gh reports the status.
    if (prev && unchanged.length > 0 && /HTTP 304|unexpected end of JSON input/.test(message)) return prev
    if (/HTTP 40[34]/.test(message)) return { threads: [], noAccess: true }
    return { threads: prev?.threads ?? [], error: isGatewayTimeout(message) ? timeout : message }
  }
  const lastModified = first['last-modified']
  const after = pollAfter(first, now)
  return { threads: threads.slice(0, ACTIVITY_LIMIT), ...(lastModified ? { lastModified } : {}), ...(after ? { pollAfter: after } : {}) }
}
