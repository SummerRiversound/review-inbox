import { turnOf } from './tabs'
import type { MyPr } from './types'

// The open PR of mine a workspace is working on: the one whose head branch the workspace has checked out.
// Two repositories can use the same branch name, so a tie goes to the repository named like the project folder.
export function prOfWorkspace(mine: readonly MyPr[], branch: string | null, root: string): MyPr | undefined {
  if (!branch) return undefined
  const same = mine.filter(pr => pr.branch === branch)
  if (same.length < 2) return same[0]
  const folder = root.split('/').filter(Boolean).pop() ?? ''
  return same.find(pr => pr.repo.split('/')[1] === folder)
}

// What a workspace row says about its PR: my turn or ready to merge with the next step, else reviews I have not
// answered with a commit yet. Paseo already shows the PR's number, state and CI.
export type ReviewSignal = { kind: 'me' | 'merge' | 'new'; who: string; count: number }

export function reviewSignal(pr: MyPr | undefined): ReviewSignal | undefined {
  if (pr === undefined) return undefined
  const count = pr.newReviews.length
  const who = [...new Set(pr.newReviews.map(r => r.by))].join(', ')
  const turn = turnOf(pr)
  if (turn === 'me' || turn === 'merge') return { kind: turn, who, count }
  return count > 0 ? { kind: 'new', who, count } : undefined
}
