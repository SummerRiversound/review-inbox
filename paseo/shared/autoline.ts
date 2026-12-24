import { bandFocus, severityCounts, topFindings, type SeverityNames } from './autoreview'
import type { Messages } from './i18n'
import { itemKey } from './inbox'
import { momentText } from './schedule'
import type { AutoState, InboxItem } from './types'

export type AutoTone = 'error' | 'warning' | 'success' | 'suggestion' | 'subtle'

// The auto-review line of a review card, as the mod words it; nothing for a card auto review leaves alone. `note` is the dim line under it,
// and `findings` the top three a finished review found, by my severity names.
export function autoLine(state: AutoState | undefined, m: Messages, now: number, names: SeverityNames): { text: string; tone: AutoTone; note?: string; findings?: string[] } | undefined {
  if (state === undefined) return undefined
  switch (state.kind) {
    case 'running':
      return { text: m.auto.running(Math.max(0, Math.floor((now - state.since) / 60_000))), tone: 'warning' }
    case 'done': {
      if (!state.result) return { text: state.reviewId ? m.auto.pending : m.auto.reviewed, tone: 'subtle' }
      // The mod's line: the verdict it suggests, the findings by severity, and the tokens it took.
      const counts = severityCounts(state.result.findings).map(c => `${c.count} ${names[c.severity]}`)
      const head = [m.auto.suggests(m.auto.verdicts[state.result.verdict]), counts.length > 0 ? counts.join(', ') : m.auto.noFindings, state.tokens ? m.auto.tokens(Math.round(state.tokens / 1000)) : '']
      const tone = state.result.verdict === 'request-changes' ? 'error' : state.result.verdict === 'approve' ? 'success' : 'suggestion'
      // A review moved to a new head with the same content, by no model call, says where from.
      return { text: head.filter(Boolean).join(' · '), tone, findings: topFindings(state.result.findings, names), ...(state.carriedFrom ? { note: m.auto.carried(state.carriedFrom.slice(0, 7)) } : {}) }
    }
    case 'stale':
      return { text: m.auto.stale(state.from.slice(0, 7)), tone: 'warning' }
    case 'failed':
      return { text: m.auto.failed(state.error), tone: 'error' }
    case 'permission':
      return { text: m.auto.permission, tone: 'warning' }
    case 'capped':
      return { text: m.auto.capped, tone: 'subtle' }
    case 'queued':
      return { text: m.auto.queued(state.ahead), tone: 'subtle' }
    case 'settling':
      if (state.isOffHours) return { text: m.auto.offHours(momentText(state.startsAt, now)), tone: 'subtle' }
      return { text: m.auto.settling(Math.max(1, Math.ceil((state.startsAt - now) / 60_000))), tone: 'subtle' }
    case 'manual':
      return { text: state.why === 'before' ? m.auto.before : m.auto.tooBig, tone: 'subtle' }
  }
}

// The drawer band's auto review line: the PR it follows (the running review, else the next to start), its state and minutes, and how
// many more wait.
export function focusLine(auto: Record<string, AutoState>, items: InboxItem[], m: Messages, now: number, names: SeverityNames): { text: string; isRunning: boolean } | undefined {
  const focus = bandFocus(auto)
  const item = focus && items.find(i => itemKey(i) === focus.key)
  const line = focus && autoLine(focus.state, m, now, names)
  if (!focus || !item || !line) return undefined
  return { text: `${item.repo} #${item.number} · ${line.text}${focus.waiting > 0 ? m.band.autoWaiting(focus.waiting) : ''}`, isRunning: focus.state.kind === 'running' }
}
