import { fillTemplate } from './actions'
import type { Messages } from './i18n'
import { hasRequest } from './inbox'
import type { AutoState, DirectAction, DirectTarget, InboxItem, IssueItem, MyPr, Verdict } from './types'

// A confirm row left alone goes back to the card's buttons.
export const CONFIRM_MS = 10_000
// A confirm this soon after the press that asked is that press's key repeat or a double tap, not a decision.
export const CONFIRM_GUARD_MS = 300

export type AutoAction = 'post-comment' | 'post-approve' | 'post-changes' | 'discard' | 'review-again'
export const AUTO_ACTIONS: AutoAction[] = ['post-comment', 'post-approve', 'post-changes', 'discard']
// On a card whose pending review is on an older commit: posting it would review code that is gone.
export const STALE_ACTIONS: AutoAction[] = ['review-again', 'discard']
export const isAutoAction = (action: DirectAction): action is AutoAction => [...AUTO_ACTIONS, ...STALE_ACTIONS].includes(action as AutoAction)

export type AskedAction = 'approve' | 'ready' | 'update-branch' | AutoAction
// Others see these, and none can be taken back, so each is asked on the card first; a discard loses the review's text.
export const needsConfirm = (action: DirectAction): action is AskedAction =>
  action === 'approve' || action === 'ready' || action === 'update-branch' || isAutoAction(action)

// GitHub moves a pending review on with an event; a head that moved since stops it first, as it stops an approve.
export const checksHead = (action: DirectAction) => action === 'approve' || action === 'update-branch' || (isAutoAction(action) && action !== 'discard' && action !== 'review-again')

const EVENTS = { 'post-comment': 'COMMENT', 'post-approve': 'APPROVE', 'post-changes': 'REQUEST_CHANGES' } as const
const VERDICT_POSTS = { comment: 'post-comment', approve: 'post-approve', 'request-changes': 'post-changes' } as const

// What a stored auto review posts itself as under autoReviewPost: nothing while pending, a comment, or the verdict it suggests.
export const autoPost = (mode: string | undefined, verdict: Verdict): AutoAction | undefined =>
  mode === 'comment' ? 'post-comment' : mode === 'verdict' ? VERDICT_POSTS[verdict] : undefined

// What a review card offers for its auto review, as the drawer's card does: my pending review's posts and Discard with the verdict's post suggested,
// Review again on one an older commit left stale, Try again on a failed run, a start by hand on a card auto review left alone.
// `refine`: the Review button works on that pending review instead of starting one.
export type AutoOffer = { actions: AutoAction[]; suggested?: AutoAction; run?: 'retry' | 'start'; refine: boolean }
export function autoOffer(state: AutoState | undefined): AutoOffer {
  if (state?.kind === 'done' && state.reviewId) return { actions: AUTO_ACTIONS, ...(state.result ? { suggested: VERDICT_POSTS[state.result.verdict] } : {}), refine: true }
  if (state?.kind === 'stale') return { actions: STALE_ACTIONS, refine: false }
  if (state?.kind === 'failed') return { actions: [], run: 'retry', refine: false }
  if (state?.kind === 'manual') return { actions: [], run: 'start', refine: false }
  return { actions: [], refine: false }
}

// A card's writes as buttons: a finished review's posts and Discard go under one Post review menu, the post it suggests first and Discard
// last, so the row keeps one main button; Review again, Try again and the direct writes stay buttons of their own.
const POSTS: AutoAction[] = ['post-comment', 'post-approve', 'post-changes', 'discard']
export function writeButtons(actions: DirectAction[], suggested?: DirectAction): { posts: DirectAction[]; buttons: DirectAction[] } {
  const posts = actions.filter(a => POSTS.includes(a as AutoAction))
  if (posts.length < 2) return { posts: [], buttons: actions }
  const first: DirectAction[] = suggested !== undefined && suggested !== 'discard' && posts.includes(suggested) ? [suggested] : []
  return { posts: [...first, ...posts.filter(a => !first.includes(a))], buttons: actions.filter(a => !POSTS.includes(a as AutoAction)) }
}

// The one main button on a review card: the post an auto review suggests while it can be posted, else the card's own Review with Claude.
export const postIsMain = (offer: Pick<AutoOffer, 'actions' | 'suggested'>) => offer.suggested !== undefined && offer.actions.includes(offer.suggested)

// Only what the card's state makes useful: an approve on a draft or a rerun on a green PR would only fail.
export const reviewActions = (item: InboxItem): DirectAction[] => (item.isDraft ? [] : ['approve'])

export function prActions(pr: MyPr): DirectAction[] {
  return [
    ...(pr.axes?.turn === 'draft' ? ['ready' as const] : []),
    ...(pr.isBehind && pr.headSha ? ['update-branch' as const] : []),
    ...((pr.axes?.ci === 'fail' || pr.axes?.ci === 'fail-known') && pr.headSha ? ['rerun' as const] : []),
  ]
}

// Mentions only: an assigned issue is mine already, and a reference is about one of mine.
export const issueActions = (issue: IssueItem): DirectAction[] => (issue.kind === 'mention' ? ['assign'] : [])

// Ready to merge now, by the merge rule: the Merge button fills the prompt, it never merges by itself.
export const canMerge = (pr: MyPr) => pr.axes?.next.kind === 'merge' || pr.axes?.next.kind === 'merge-local'

// A card's Direct GitHub actions, as the drawer's card offers them: my pending review, fresh or stale, takes Approve's place.
export function directOffer(card: InboxItem | MyPr | IssueItem, auto?: AutoState): DirectAction[] {
  if ('kind' in card) return issueActions(card)
  if ('newReviews' in card) return prActions(card)
  return autoOffer(auto).actions.length > 0 ? [] : reviewActions(card)
}

// The Merge button's request, once per PR in the draft, on a line of its own.
export function mergePrompt(draft: string, pr: MyPr, m: Messages): string {
  if (hasRequest(draft, pr.url)) return ''
  const text = `${fillTemplate(m.direct.mergePrompt, { RepoName: pr.repo, PrNumber: `${pr.number}`, PrUrl: pr.url })}\n`
  return draft === '' || draft.endsWith('\n') ? text : `\n${text}`
}

// The gh call for each write but rerun, which lists the failed runs first; `assignees` takes a PR's number as well as an issue's.
export function writeArgs(action: Exclude<DirectAction, 'rerun'>, target: DirectTarget, login: string, isUndo = false): string[] {
  const path = `repos/${target.repo}`
  switch (action) {
    case 'approve':
      // Pinned to the commit I looked at, with no body: GitHub's own default is an empty approval.
      return ['api', '-X', 'POST', `${path}/pulls/${target.number}/reviews`, '-f', 'event=APPROVE', '-f', `commit_id=${target.sha}`]
    case 'post-comment':
    case 'post-approve':
    case 'post-changes':
      return ['api', '-X', 'POST', `${path}/pulls/${target.number}/reviews/${target.reviewId}/events`, '-f', `event=${EVENTS[action]}`]
    // Review again deletes it, and the card then asks for a run on the new head.
    case 'discard':
    case 'review-again':
      return ['api', '-X', 'DELETE', `${path}/pulls/${target.number}/reviews/${target.reviewId}`]
    case 'ready':
      return ['pr', 'ready', `${target.number}`, '--repo', target.repo]
    case 'update-branch':
      // Merge, never rebase: a rebase force-pushes the author's branch. GitHub refuses it if the head moved.
      return ['api', '-X', 'PUT', `${path}/pulls/${target.number}/update-branch`, '-f', `expected_head_sha=${target.sha}`]
    case 'assign':
      return ['api', '-X', isUndo ? 'DELETE' : 'POST', `${path}/issues/${target.number}/assignees`, '-f', `assignees[]=${login}`]
  }
}

export const failedRunsArgs = (target: DirectTarget) => ['api', `repos/${target.repo}/actions/runs?head_sha=${target.sha}&status=failure`, '--jq', '.workflow_runs[].id']
export const rerunArgs = (target: DirectTarget, run: string) => ['api', '-X', 'POST', `repos/${target.repo}/actions/runs/${run}/rerun-failed-jobs`]
export const headArgs = (target: DirectTarget) => ['api', `repos/${target.repo}/pulls/${target.number}`, '--jq', '.head.sha']
