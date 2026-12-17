import { DAILY_CHOICES, type InboxConfig, TURN_CHOICES } from './settings'
import type { AutoState, StaleFolder } from './types'

// A setting the Check section at the top of the settings suggests changing, from what the inbox saw go wrong. `id` names the situation
// (the setting's value now, or the repositories missing), so a dismissed one comes back once that changes.
export type SetupCheck =
  | { id: string; kind: 'turns'; failed: number; next: number }
  | { id: string; kind: 'daily'; waiting: number; next: number | null }
  | { id: string; kind: 'folders'; repos: string[] }
  | { id: string; kind: 'env'; repo: string; reason: StaleFolder['reason']; command: string }

const after = <T,>(choices: readonly T[], value: T) => {
  const i = choices.indexOf(value)
  return i >= 0 && i < choices.length - 1 ? { next: choices[i + 1]! } : undefined
}

// What to run in my folder of a repository so the next review with every tool can borrow from it. Only suggested: the plugin never
// changes my folder, which may hold uncommitted work.
const UPDATE: Record<StaleFolder['ecosystem'], Record<StaleFolder['reason'], string>> = {
  npm: { behind: 'git pull && npm ci', unsynced: 'npm ci', cache: 'npm ci' },
  uv: { behind: 'git pull && uv sync', unsynced: 'uv sync', cache: 'uv sync' },
}

// `auto` is each card's auto-review line (autoStates), `missing` the repositories on the lists whose folder is not found, `stale` my folders
// a review with every tool found too stale to borrow from. Only a setting with a higher choice is suggested; tools and Skip approvals never are.
export function setupChecks(config: Pick<InboxConfig, 'maxTurns' | 'daily' | 'dismissedChecks'>, auto: Record<string, AutoState>, missing: readonly string[], stale: Record<string, StaleFolder> = {}): SetupCheck[] {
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
    ...Object.entries(stale)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([repo, { reason, ecosystem }]) => ({ id: `env:${repo}:${ecosystem}:${reason}`, kind: 'env' as const, repo, reason, command: UPDATE[ecosystem][reason] })),
  ]
  return checks.filter(check => !config.dismissedChecks.includes(check.id))
}
