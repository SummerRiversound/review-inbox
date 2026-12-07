import { byReason, isThreadHidden, shownThreads } from './activity'
import { isAwayUnchanged, isHidden, isMuted, itemKey, mutedLast } from './inbox'
import { isSnoozed, matches } from './notes'
import type { InboxView } from './rpc'
import { isIssueHidden, isPrHidden, issueHideKey, prHideKey } from './tabs'
import type { AutoState, InboxFile, InboxItem, IssueItem, MyPr, Note } from './types'

// The fetched file as the panel reads it, with what the server alone knows beside it.
export function toView(file: InboxFile | undefined, fetching: boolean, extra: { auto: Record<string, AutoState>; autoToday?: number; hidden: Record<string, string>; notes: Record<string, Note>; unchanged: InboxView['unchanged']; notifies: boolean; settling?: InboxView['settling']; settleErrors?: InboxView['settleErrors'] }): InboxView {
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
    ...extra,
  }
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

// The review tab's groups in the mod's order: asked of me directly, asked of my team, and drafts, each without what I hid or snoozed,
// a muted request last. `hidden` holds the keys of the cards I put away, which Show hidden brings back; the hide setting's are away until a new commit.
export function reviewGroups(view: ReviewView, now = Date.now()) {
  const away = awayTests(view, now)
  const listed = view.items.filter(i => !isAwayUnchanged(i, view.unchanged))
  const shown = mutedLast(listed.filter(i => !away.review(i)), view.unchanged)
  return {
    direct: shown.filter(i => !i.isDraft && i.team === undefined),
    team: shown.filter(i => !i.isDraft && i.team !== undefined),
    drafts: shown.filter(i => i.isDraft),
    hidden: listed.filter(away.review).map(itemKey),
  }
}

// My work: my open PRs, then issues assigned to me or mentioning me, then mentions of my work elsewhere.
export function workGroups(view: Pick<InboxView, 'mine' | 'issues' | 'hidden' | 'notes'>, now = Date.now()) {
  const away = awayTests(view, now)
  const issues = view.issues.filter(i => !away.issue(i))
  return {
    prs: view.mine.filter(pr => !away.pr(pr)),
    issues: issues.filter(i => i.kind !== 'reference'),
    references: issues.filter(i => i.kind === 'reference'),
    hidden: [...view.mine.filter(away.pr).map(prHideKey), ...view.issues.filter(away.issue).map(issueHideKey)],
  }
}

// What the sidebar row counts: the review requests shown, drafts and muted requests left out as the mod's band leaves them.
export const counted = (view: ReviewView, now = Date.now()): InboxItem[] => {
  const { direct, team } = reviewGroups(view, now)
  return [...direct, ...team].filter(i => !isMuted(i, view.unchanged))
}

export const sidebarCount = (view: ReviewView, now = Date.now()): number => counted(view, now).length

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
    ...view.items.map(i => ({ key: itemKey(i), name: `${i.repo} #${i.number}`, isAway: snoozed.review(i) })),
    ...view.mine.map(pr => ({ key: prHideKey(pr), name: `${pr.repo} #${pr.number}`, isAway: snoozed.pr(pr) })),
    ...view.issues.map(i => ({ key: issueHideKey(i), name: `${i.repo} #${i.number}`, isAway: snoozed.issue(i) })),
  ]
  return {
    away: cards.filter(c => c.isAway).map(c => c.key),
    back: cards.filter(c => before?.includes(c.key) && !c.isAway && view.notes[c.key]?.until !== undefined).map(c => ({ name: c.name, text: view.notes[c.key]?.text ?? '' })),
  }
}

export const cardKey = (card: InboxItem | MyPr | IssueItem) => ('kind' in card ? `${card.kind}:${itemKey(card)}` : 'newReviews' in card ? `pr:${itemKey(card)}` : itemKey(card))
