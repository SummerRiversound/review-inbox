import { DAILY_CHOICES, type InboxConfig, TURN_CHOICES } from './settings'
import type { AutoState } from './types'

// A setting the Check section at the top of the settings suggests changing, from what the inbox saw go wrong. `id` names the situation
// (the setting's value now, or the repositories missing), so a dismissed one comes back once that changes.
export type SetupCheck =
  | { id: string; kind: 'turns'; failed: number; next: number }
  | { id: string; kind: 'daily'; waiting: number; next: number | null }
  | { id: string; kind: 'folders'; repos: string[] }

const after = <T,>(choices: readonly T[], value: T) => {
  const i = choices.indexOf(value)
  return i >= 0 && i < choices.length - 1 ? { next: choices[i + 1]! } : undefined
}

// `auto` is each card's auto-review line (autoStates), `missing` the repositories on the lists whose folder is not found. Only a setting
// with a higher choice is suggested; tools and Skip approvals never are.
export function setupChecks(config: Pick<InboxConfig, 'maxTurns' | 'daily' | 'dismissedChecks'>, auto: Record<string, AutoState>, missing: readonly string[]): SetupCheck[] {
  const states = Object.values(auto)
  const failed = states.filter(s => s.kind === 'failed' && s.outOfTurns).length
  // autoStates marks a request capped only while today's starts have reached the daily limit and nothing else holds it.
  const waiting = states.filter(s => s.kind === 'capped').length
  const turns = after(TURN_CHOICES, config.maxTurns as (typeof TURN_CHOICES)[number])
  const daily = after(DAILY_CHOICES, config.daily as (typeof DAILY_CHOICES)[number])
  const repos = [...missing].sort((a, b) => a.localeCompare(b))
  const checks: SetupCheck[] = [
    ...(failed > 0 && turns ? [{ id: `turns:${config.maxTurns}`, kind: 'turns' as const, failed, next: turns.next }] : []),
    ...(waiting > 0 && daily ? [{ id: `daily:${config.daily}`, kind: 'daily' as const, waiting, next: daily.next }] : []),
    ...(repos.length > 0 ? [{ id: `folders:${repos.join(',')}`, kind: 'folders' as const, repos }] : []),
  ]
  return checks.filter(check => !config.dismissedChecks.includes(check.id))
}
