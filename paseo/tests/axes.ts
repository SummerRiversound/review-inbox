import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { type GqlMyPr, toMyPrs } from '../shared/tabs'

// docs/merge-rule-cases.json is shared with other implementations of docs/merge-rule.md; every case must pass here.
type Thread = { isResolved: boolean; comments: { nodes: { author: unknown }[] } }
type Case = {
  name: string
  only?: string
  config: { approver: string; doorLabel: string }
  pr: GqlMyPr & { reviewThreads: { nodes: Thread[] } }
  others?: GqlMyPr[]
  expect: { reviewers: Record<string, string>; next: object; turn: string; ci?: string; merge?: string; threads?: object; rule?: { met: boolean } }
}
const file = JSON.parse(readFileSync(new URL('../../docs/merge-rule-cases.json', import.meta.url), 'utf8')) as { me: string; cases: Case[] }

// The case lists every comment of a thread; the query here reads the first and, as `last`, the last.
const asQueried = (pr: Case['pr']): GqlMyPr => ({
  ...pr,
  reviewThreads: { nodes: pr.reviewThreads.nodes.map(t => ({ ...t, comments: { nodes: t.comments.nodes.slice(0, 1) }, last: { nodes: t.comments.nodes.slice(-1) } })) as GqlMyPr['reviewThreads'] extends { nodes: infer N } | undefined ? N : never },
})

for (const c of file.cases) {
  test(c.name, () => {
    const [mine] = toMyPrs([c.pr, ...(c.others ?? [])].map(p => asQueried(p as Case['pr'])), file.me, c.config).filter(p => p.number === c.pr.number)
    const axes = mine!.axes!
    assert.deepEqual(Object.fromEntries(axes.reviewers.map(r => [r.login, r.mark])), c.expect.reviewers)
    assert.deepEqual(axes.next, c.expect.next)
    assert.equal(axes.turn, c.expect.turn)
    if (c.expect.ci) assert.equal(axes.ci, c.expect.ci)
    if (c.expect.merge) assert.equal(axes.merge, c.expect.merge)
    if (c.expect.threads) assert.deepEqual(axes.threads, c.expect.threads)
    if (c.expect.rule) assert.equal(axes.ruleMet, c.expect.rule.met)
  })
}
