import { byReason, isThreadHidden, shownThreads } from './activity'
import type { Messages } from './i18n'
import { isAwayUnchanged, isHidden, isMuted, itemKey, mutedLast, newArrivals, shownReady, type UnchangedRerequests } from './inbox'
import { isSnoozed, matches } from './notes'
import type { InboxView } from './rpc'
import { bandSearchCount } from './searches'
import { atLeast, awayText, BAND_KEYS, type BandCounts, bandCounts, bandLabels, issueAlerts, issueKey, isIssueHidden, isPrHidden, issueHideKey, prAlerts, prAlertText, prHideKey, prSeenKeys } from './tabs'
import type { AutoReviewFile, AutoState, Capped, InboxFile, InboxItem, IssueItem, MyPr, Note, PermissionRequest, PostedReview, SearchGroup } from './types'

// The fetched file as the panel reads it, with what the server alone knows beside it.
export function toView(file: InboxFile | undefined, fetching: boolean, extra: { auto: Record<string, AutoState>; autoToday?: number; hidden: Record<string, string>; notes: Record<string, Note>; unchanged: InboxView['unchanged']; notifies: boolean; settling?: InboxView['settling']; settleErrors?: InboxView['settleErrors']; seenAt?: number; folders?: InboxView['folders']; home?: string; posted?: PostedReview[]; permissions?: PermissionRequest[]; staleFolders?: InboxView['staleFolders'] }): InboxView {
  const status = fetching ? 'loading' : file?.error !== undefined ? 'error' : file?.fetchedAt === undefined ? 'empty' : 'ready'
  return {
    status,
    fetchedAt: file?.fetchedAt ?? null,
    error: file?.error ?? null,
    items: file?.items ?? [],
    mine: file?.mine ?? [],
    issues: file?.issues ?? [],
    capped: file?.capped ?? {},
    groups: file?.groups ?? {},
    activity: file?.activity ?? { threads: [] },
    settling: {},
    settleErrors: {},
    seenAt: 0,
    folders: {},
    home: '',
    posted: [],
    permissions: [],
    staleFolders: {},
    ...extra,
  }
}

// GitHub's author_association values of people on the team; anyone else, or an association that could not be read, is outside it.
const TEAM = ['OWNER', 'MEMBER', 'COLLABORATOR']

// The run requests waiting for my decision, oldest first: only those whose PR is still on the list at the head the request was made on.
export function permissionsOf(file: AutoReviewFile | undefined, items: InboxItem[]): PermissionRequest[] {
  return Object.entries(file?.jobs ?? {})
    .flatMap(([key, job]) => {
      const item = items.find(i => itemKey(i) === key && i.headSha === job.headSha)
      const asked = job.status === 'permission' ? job.permission : undefined
      if (!item || !asked) return []
      const { what, why, association, askedAt } = asked
      return [{ key, repo: item.repo, number: item.number, title: item.title, url: item.url, head: job.headSha, author: item.author, association, outside: !TEAM.includes(association), private: asked.private === true, what, why, askedAt }]
    })
    .sort((a, b) => a.askedAt - b.askedAt)
}

const VERDICTS = ['comment', 'approve', 'request-changes']
// The auto reviews posted by themselves and not checked yet, newest first, as the drawer's Auto review done group lists them: every post,
// a PR posted on again at a new head once more, its PR closed or not. One posted before the group was there (`postedFrom`, none before
// the first start that keeps it) counts as checked, and an entry of another shape is left out.
export function postedOf(file: AutoReviewFile | undefined): PostedReview[] {
  const list: unknown = file?.posted
  const from = file?.postedFrom
  if (!Array.isArray(list) || typeof from !== 'number') return []
  const ok = (p: Partial<Record<keyof PostedReview, unknown>>) =>
    typeof p.repo === 'string' && typeof p.number === 'number' && typeof p.title === 'string' && typeof p.url === 'string' && typeof p.at === 'number' && p.at >= from && VERDICTS.includes(p.verdict as string)
  return list
    .filter((p): p is PostedReview => typeof p === 'object' && p !== null && ok(p))
    .map(({ repo, number, title, url, verdict, at }) => ({ repo, number, title, url, verdict, at }))
    .reverse()
}

// Whether each kind of card is out of view, as the drawer tells: hidden until its news, or snoozed until its day or its news.
export function awayTests(view: Pick<InboxView, 'hidden' | 'notes'>, now: number) {
  const away = (key: string, test: (hidden: Record<string, string>) => boolean) => test(view.hidden) || isSnoozed(view.notes[key], key, now, test)
  return {
    review: (i: InboxItem) => away(itemKey(i), hidden => isHidden(hidden, i)),
    pr: (pr: MyPr) => away(prHideKey(pr), hidden => isPrHidden(hidden, pr)),
    issue: (i: IssueItem) => away(issueHideKey(i), hidden => isIssueHidden(hidden, i)),
  }
}

type ReviewView = Pick<InboxView, 'items' | 'hidden' | 'notes' | 'unchanged'>

// The review tab's groups in the mod's order: in progress in a session (`busy`, drafts too), asked of me directly, asked of my team, and
// drafts, each without what I hid or snoozed, a muted request last. `hidden` holds the keys of the cards I put away, which Show hidden brings
// back; the hide setting's are away until a new commit.
export function reviewGroups(view: ReviewView, now = Date.now(), busy: (item: InboxItem) => boolean = () => false) {
  const away = awayTests(view, now)
  const listed = view.items.filter(i => !isAwayUnchanged(i, view.unchanged))
  const shown = mutedLast(listed.filter(i => !away.review(i)), view.unchanged)
  const idle = shown.filter(i => !busy(i))
  return {
    session: shown.filter(busy),
    direct: idle.filter(i => !i.isDraft && i.team === undefined),
    team: idle.filter(i => !i.isDraft && i.team !== undefined),
    drafts: idle.filter(i => i.isDraft),
    hidden: listed.filter(away.review).map(itemKey),
  }
}

// My work: my open PRs, then issues assigned to me or mentioning me, then mentions of my work elsewhere. `session` holds the PRs in progress
// in a session (`busy`), which the tab draws above the rest; `prs` still holds every PR, as the tab counts them all.
export function workGroups(view: Pick<InboxView, 'mine' | 'issues' | 'hidden' | 'notes'>, now = Date.now(), busy: (pr: MyPr) => boolean = () => false) {
  const away = awayTests(view, now)
  const issues = view.issues.filter(i => !away.issue(i))
  const prs = view.mine.filter(pr => !away.pr(pr))
  return {
    prs,
    session: prs.filter(busy),
    issues: issues.filter(i => i.kind !== 'reference'),
    references: issues.filter(i => i.kind === 'reference'),
    hidden: [...view.mine.filter(away.pr).map(prHideKey), ...view.issues.filter(away.issue).map(issueHideKey)],
  }
}

// What the sidebar row counts: the review requests shown, drafts and muted requests left out as the mod's band leaves them.
export const counted = (view: ReviewView, now = Date.now()): InboxItem[] => {
  const { session, direct, team } = reviewGroups(view, now)
  return [...session.filter(i => !i.isDraft), ...direct, ...team].filter(i => !isMuted(i, view.unchanged))
}

// The drawer's This repo: cards from this workspace's repository first in every group and, with `only`, the others left out of the tabs,
// which only happens while the tabs mix repositories (`isMixed`, when the panel shows This repo and All and tags its cards). `counts` holds
// each tab's This repo and All numbers.
export function thisRepoFirst(view: ReviewView & Pick<InboxView, 'mine' | 'issues'>, isHere: (repo: string) => boolean, only: boolean, now = Date.now(), busy: { review?: (item: InboxItem) => boolean; pr?: (pr: MyPr) => boolean } = {}) {
  const review = reviewGroups(view, now, busy.review)
  const work = workGroups(view, now, busy.pr)
  const reviewCards = [...review.session, ...review.direct, ...review.team, ...review.drafts]
  const workCards = [...work.prs, ...work.issues, ...work.references]
  const all = [...reviewCards, ...workCards]
  const isMixed = all.some(c => isHere(c.repo)) && !all.every(c => isHere(c.repo))
  const order = <T extends { repo: string }>(cards: T[]) => {
    const here = cards.filter(c => isHere(c.repo))
    return mutedLast(isMixed && only ? here : [...here, ...cards.filter(c => !isHere(c.repo))], view.unchanged)
  }
  const count = (cards: { repo: string }[]) => [cards.filter(c => isHere(c.repo)).length, cards.length]
  return {
    isMixed,
    review: { ...review, session: order(review.session), direct: order(review.direct), team: order(review.team), drafts: order(review.drafts) },
    work: { ...work, prs: order(work.prs), session: order(work.session), issues: order(work.issues), references: order(work.references) },
    counts: { review: count(reviewCards), work: count(workCards) },
  }
}

// The drawer's ●: a card changed since the inbox was last closed, as GitHub's own inbox marks what changed since the last visit. `seenAt` is
// that close, 0 before the first, when nothing is marked.
export const isUnread = (updatedAt: string | undefined, seenAt: number) => seenAt > 0 && updatedAt !== undefined && Date.parse(updatedAt) > seenAt

// What the drawer's band counts, hides and snoozes left out: the review requests counted, my PRs that are my turn, my issues (which only
// Nothing needs you reads) and what the saved searches counted in the band found.
export function band(view: ReviewView & Pick<InboxView, 'mine' | 'issues' | 'groups'>, searches: SearchGroup[], now = Date.now()): BandCounts {
  const away = awayTests(view, now)
  return bandCounts(counted(view, now).length, view.mine.filter(pr => !away.pr(pr)), view.issues.filter(i => !away.issue(i)), bandSearchCount(searches, view.groups))
}

// The drawer's ✓ Nothing needs you: the lists read and nothing the band counts, issues included.
export const needsNothing = (view: Pick<InboxView, 'status' | 'fetchedAt'>, counts: BandCounts) =>
  view.status === 'ready' && view.fetchedAt !== null && Object.values(counts).every(n => n === 0)

// The sidebar row's count, as the drawer's band reads: its counts and auto-reviewed N in one number, with `+` when a list it counts was cut
// at a page, and the band's words for a screen reader. None while the band would be hidden, which auto-reviewed N alone does not show.
export function sidebarBadge(counts: BandCounts, posted: number, capped: Capped, m: Messages): { count: string; label: string } | undefined {
  const labels = bandLabels(counts, m, capped)
  if (labels.length === 0) return undefined
  // The band names auto-reviewed N after its counts and counts only what needs me, so the number leaves those out and the words say them.
  const total = BAND_KEYS.reduce((n, k) => n + counts[k], 0)
  const isCut = (counts.reviews > 0 && capped.review === true) || (counts.prTodo > 0 && capped.mine === true)
  return { count: atLeast(total, isCut), label: `${labels.join(' · ')}${posted > 0 ? m.band.autoDone(posted) : ''}` }
}

// The Notifications on Browse, as the drawer shows them: none that is a card on another tab (hidden ones too) or of a reason left out, none
// marked done until it has news, in sections by reason. `unread` is the tab's number: the unread ones not on their way to Done.
export function notifications(view: Pick<InboxView, 'items' | 'mine' | 'issues' | 'activity' | 'hidden' | 'settling'>) {
  const cardUrls = new Set([...view.items, ...view.mine, ...view.issues].map(c => c.url))
  const threads = shownThreads(view.activity.threads, cardUrls).filter(t => !isThreadHidden(view.hidden, t))
  return { sections: byReason(threads), unread: threads.filter(t => t.unread && view.settling[t.id] === undefined).length }
}

type Lists = Pick<InboxView, 'items' | 'mine' | 'issues' | 'notes'>

// The drawer's search: every tab, hidden and snoozed cards included, by repository and number, title, author, the first 2,000 characters
// of the description (cut at the fetch), the summary and my note; every word must match.
export function search(view: Lists, query: string) {
  const note = (key: string) => view.notes[key]?.text
  return {
    review: view.items.filter(i => matches(query, [`${i.repo} #${i.number}`, i.title, i.author, i.summary, i.why, i.body, note(itemKey(i))])),
    mine: view.mine.filter(pr => matches(query, [`${pr.repo} #${pr.number}`, pr.title, pr.body, note(prHideKey(pr))])),
    issues: view.issues.filter(i => matches(query, [`${i.repo} #${i.number}`, i.title, i.body, i.by, i.target, note(issueHideKey(i))])),
  }
}

// The cards away by a snooze alone, and those `before` held that are back by their day or their news, named with their note.
// A note cleared or unsnoozed by hand has no snooze left, so it is not announced.
export function backFromSnooze(before: string[] | undefined, view: Lists, now: number) {
  const snoozed = awayTests({ hidden: {}, notes: view.notes }, now)
  const cards = [
    ...view.items.map(i => ({ key: itemKey(i), card: i, isAway: snoozed.review(i) })),
    ...view.mine.map(pr => ({ key: prHideKey(pr), card: pr, isAway: snoozed.pr(pr) })),
    ...view.issues.map(i => ({ key: issueHideKey(i), card: i, isAway: snoozed.issue(i) })),
  ]
  return {
    away: cards.filter(c => c.isAway).map(c => c.key),
    back: cards
      .filter(c => before?.includes(c.key) && !c.isAway && view.notes[c.key]?.until !== undefined)
      .map(c => ({ name: `${c.card.repo} #${c.card.number}`, text: view.notes[c.key]?.text ?? '', focus: cardKey(c.card) })),
  }
}

// What was announced, as the drawer's shown file holds it: the ready review requests, my PRs' states and reviews, and my issues.
export type Shown = { reviews?: string[]; prs?: string[]; issues?: string[] }
// One announcement: its words, a key no other announcement shares, and the card and link it is about.
export type News = { title: string; body: string; key: string; focus?: string; url?: string }
// As the drawer: up to three of a kind one by one, then how many more.
const ONE_BY_ONE = 3

// The drawer's toasts for what changed since `before`: each new review request, each PR of mine that became my turn, got a new review or
// became ready to merge, and each new assignment, mention or reference. The first look since a start sums it all up in one, which says
// nothing when nothing changed; with nothing before it, nothing is new. `at` is the fetch's time, so each count's key is its own.
export function news(before: Shown | undefined, lists: Pick<InboxFile, 'items' | 'mine' | 'issues'>, unchanged: UnchangedRerequests, m: Messages, isFirst: boolean, at: number) {
  const fresh = newArrivals(before?.reviews, lists.items, unchanged)
  const prNews = lists.mine ? prAlerts(before?.prs, lists.mine) : []
  const newIssues = lists.issues ? issueAlerts(before?.issues, lists.issues) : []
  const shown: Shown = { reviews: shownReady(lists.items, unchanged), prs: lists.mine ? prSeenKeys(lists.mine) : before?.prs, issues: lists.issues ? lists.issues.map(issueKey) : before?.issues }
  const more = (list: unknown[], text: (n: number) => string, kind: string): News[] => (list.length > ONE_BY_ONE ? [{ title: text(list.length - ONE_BY_ONE), body: '', key: `more-${kind}@${at}` }] : [])
  if (isFirst) {
    const text = awayText(fresh.length, prNews, newIssues, m)
    return { news: text ? [{ title: text, body: '', key: `away@${at}` }] : [], shown }
  }
  return {
    news: [
      ...fresh.slice(0, ONE_BY_ONE).map(i => ({ title: `${m.toast.newRequest} · ${i.repo} #${i.number}`, body: `${i.author} · ${i.summary || i.title}`, key: `review:${itemKey(i)}@${i.headSha}`, focus: cardKey(i), url: i.url })),
      ...more(fresh, m.toast.moreRequests, 'requests'),
      ...prNews.slice(0, ONE_BY_ONE).map(alert => {
        const title = prAlertText(alert, m)
        return { title, body: alert.pr.title, key: `pr:${itemKey(alert.pr)}:${title}`, focus: cardKey(alert.pr), url: alert.pr.url }
      }),
      ...more(prNews, m.toast.morePrAlerts, 'prs'),
      ...newIssues.slice(0, ONE_BY_ONE).map(i => ({ title: `${m.issueKind[i.kind]} · ${i.repo} #${i.number}`, body: i.title, key: `issue:${issueKey(i)}@${i.at}`, focus: cardKey(i), url: i.url })),
      ...more(newIssues, m.toast.moreIssueAlerts, 'issues'),
    ] satisfies News[],
    shown,
  }
}

// The tab a pressed notice's card is on, and which of the panel's and desk's section ids hold it, to unfold them.
export const focusTab = (key: string): { tab: 'review' | 'work'; holds: (section: string) => boolean } =>
  /^(pr|assigned|mention|reference):/.test(key)
    ? { tab: 'work', holds: id => id.startsWith('pr:') || id.startsWith('issues:') || id === 'references' }
    : { tab: 'review', holds: id => id === 'session' || id === 'direct' || id === 'team' || id === 'drafts' }

export const cardKey = (card: InboxItem | MyPr | IssueItem) => ('kind' in card ? `${card.kind}:${itemKey(card)}` : 'newReviews' in card ? `pr:${itemKey(card)}` : itemKey(card))
