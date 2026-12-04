import type { MyPrAxes, MyPrNext } from '../shared/types'

// Test fixtures: a PR's facts for a given next step, with the turn the merge rule gives it.
const TURN: Record<MyPrNext['kind'], MyPrAxes['turn']> = {
  conflict: 'me', 'answer-blocking': 'me', rerequest: 'me', 'fix-ci': 'me', 'answer-minor': 'me', 'answer-bot': 'me', 'update-branch': 'me',
  wait: 'reviewer', resolve: 'merge', merge: 'merge', 'merge-local': 'merge', 'merge-after-ci': 'merge', queued: 'merge', draft: 'draft',
}

export const axesOf = (next: MyPrNext, over: Partial<MyPrAxes> = {}): MyPrAxes => ({
  reviewers: [], threads: { blocking: 0, minor: 0, bot: 0, resolveLeft: 0 }, ci: next.kind === 'fix-ci' ? 'fail' : 'pass', failing: [], merge: next.kind === 'conflict' ? 'conflict' : 'clean',
  door: null, ruleMet: TURN[next.kind] === 'merge', turn: TURN[next.kind], next, ...over,
})

// The facts behind each of the old one-word states, for fixtures that name a PR by one.
const WORD: Record<string, MyPrNext> = {
  changes: { kind: 'answer-blocking', n: 1 }, 'ci-failing': { kind: 'fix-ci' }, conflict: { kind: 'conflict' }, waiting: { kind: 'wait', who: [] },
  approved: { kind: 'merge' }, queued: { kind: 'queued' }, draft: { kind: 'draft' },
}
export const axesFor = (word: string): MyPrAxes => axesOf(WORD[word]!)
