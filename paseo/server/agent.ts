/// <reference types="node" />
import { basename, resolve, sep } from 'node:path'
import { type AgentToolDefinition, defineAgentTool, type PluginHandlerContext } from '@getpaseo/plugin/server'
import { z } from 'zod'
import { SUBMIT_TOOL } from '../shared/autoreview'
import type { AutoResult } from '../shared/types'

// Paseo's API as handlers receive it; @getpaseo/client is not installed beside a plugin from Git.
type PaseoApi = PluginHandlerContext['paseo']
import type { Reviewer } from './review'

// A review given up on after this long; its agent is archived, which stops it.
const RUN_MS = 30 * 60_000
// Said by a run stopped because its PR got new commits, closed or stopped asking for me; it is never stored.
const STOPPED = 'the review was stopped'
const DENIED = 'Nobody can answer a permission request during an auto review. Do without it and finish the review.'
// A helper the reviewer starts is not waited for, and the harness's own findings tool is not this review's answer.
const HIDDEN = ['Agent', 'Task', 'ReportFindings']

// Runs waiting for their answer, by run folder name: the submit tool is attached only to an agent opened in one.
type Waiting = { check: (answer: AutoResult) => string | undefined; answer?: AutoResult }
const waiting = new Map<string, Waiting>()

const ANSWER = z.object({
  verdict: z.enum(['approve', 'request-changes']),
  summary: z.string().min(1),
  findings: z.array(z.object({ severity: z.enum(['blocker', 'major', 'minor', 'nit']), path: z.string().min(1), line: z.number().int().positive(), body: z.string().min(1) })),
  note: z.string().optional(),
})

// The schema is the answer's shape; the run's check refuses a verdict or count its findings do not bear out, so the reviewer corrects it in the same turn.
export const submitTool = defineAgentTool({
  name: SUBMIT_TOOL,
  description: 'Submit your review of the pull request: the verdict, the summary and the findings. Call it once, when the review is done.',
  input: ANSWER,
  execute: ({ note: _note, ...answer }, { agent }) => {
    const run = waiting.get(basename(agent.cwd))
    if (!run) return { isError: true, text: 'No review is waiting for an answer in this folder.' }
    const problem = run.check(answer)
    if (problem) return { isError: true, text: `Not taken: ${problem}. Correct the answer and call again.` }
    run.answer = answer
    return { text: 'Taken. The review is done; end your turn.' }
  },
})

export const reviewTools = (cwd: string): AgentToolDefinition[] => (waiting.has(basename(cwd)) ? [submitTool] : [])

const outsidePrivate = (path: string) => resolve(path).replace(/^\/private(?=\/)/, '')
const inside = (folder: string, path: string) => {
  const [root, target] = [outsidePrivate(folder), outsidePrivate(resolve(folder, path))]
  return target === root || target.startsWith(root + sep)
}

// What the reviewer may do without a person: answer and read the run folder. Everything else is refused.
export function allows(request: { name: string; input?: Record<string, unknown> }, folder: string): boolean {
  if (request.name.endsWith(SUBMIT_TOOL)) return true
  const input = request.input ?? {}
  if (['Read', 'Grep', 'Glob', 'LS'].includes(request.name)) {
    const path = input.file_path ?? input.path
    return path === undefined || (typeof path === 'string' && inside(folder, path))
  }
  return false
}

// How a Claude reviewer is started, so its limits hold before any tool runs: no setting source drops the person's
// settings files (their allow rules, hooks and plugins), file tools refuse reads outside the working folder, only
// Read, Grep and Glob exist, no MCP server but Paseo's own carries the submit tool, and the mode is Always Ask
// whatever the person's default is. Not Claude Code's --restricted: Paseo always launches Claude with bypass allowed,
// and restricted mode exits at once on that. All of it goes as flags, since Paseo's provider options take neither
// settingSources nor this permission setting; the later --setting-sources wins over the one Paseo passes.
export const LOCKED = {
  modeId: 'default',
  options: {
    disallowedTools: HIDDEN,
    extraArgs: {
      'setting-sources': '',
      settings: JSON.stringify({ permissions: { blockFileToolReadsOutsideWorkingDirectories: true } }),
      'strict-mcp-config': null,
      tools: 'Read,Grep,Glob',
    },
  },
} as const
// The person's own setup, for the `all` tools setting, as the mod's `all` runs: their mode, settings files, tools, skills and MCP servers.
// Both setups hide the helpers and hold the reviewer to its turns; Paseo's provider options take no maxTurns, so it goes as Claude Code's flag.
export function launchConfig(tools: 'read' | 'all', maxTurns: number) {
  const turns = { 'max-turns': String(maxTurns) }
  return tools === 'all'
    ? { options: { disallowedTools: [...HIDDEN], extraArgs: turns } }
    : { modeId: LOCKED.modeId, options: { disallowedTools: [...HIDDEN], extraArgs: { ...LOCKED.options.extraArgs, ...turns } } }
}
// Claude Code ends a run past --max-turns with this error, which Paseo passes on as the turn's.
const OUT_OF_TURNS = /Reached maximum number of turns \(\d+\)/

export const notOffered = (provider: string) => `${provider} is not among the models the daemon offers now; pick another reviewer in the auto review settings`
// Another provider cannot be held to the run folder before its tools run, so auto review refuses it.
export const ONLY_CLAUDE = 'auto review runs only on a Claude model in Paseo, where its tools can be held to the run folder; pick one in the auto review settings'

// The reviewer as a Paseo background agent in the run folder: no tab, no notification. A permission request has
// nobody to answer it, so only the allow list above passes and the review goes on, with either tools setting.
export const paseoReviewer =
  (paseo: () => PaseoApi | undefined): Reviewer =>
  async run => {
    const api = paseo()
    if (api === undefined) return { error: 'Paseo is not connected yet' }
    if (run.provider !== 'claude' && !run.provider.startsWith('claude/')) return { error: ONLY_CLAUDE }
    if (run.signal.aborted) return { error: STOPPED }
    // A model the daemon no longer offers is said as such, rather than as whatever the provider says when it is asked for one.
    const [provider = '', model = ''] = [run.provider.slice(0, run.provider.indexOf('/')), run.provider.slice(run.provider.indexOf('/') + 1)]
    const offered = await Promise.resolve()
      .then(() => api.providers.listModels(provider))
      .then(r => r.models?.map(m => m.id), () => undefined)
    if (offered && offered.length > 0 && !offered.includes(model)) return { error: notOffered(run.provider) }
    const stopped = new Promise<'stopped'>(resolve => run.signal.addEventListener('abort', () => resolve('stopped'), { once: true }))
    const name = basename(run.folder)
    const slot: Waiting = { check: run.check }
    waiting.set(name, slot)
    try {
      const agent = await api.agents.create({
        config: { provider: run.provider, ...(run.thinking ? { thinkingOptionId: run.thinking } : {}), systemPrompt: run.system, ...launchConfig(run.tools, run.maxTurns) },
        cwd: run.folder,
        title: run.title,
        prompt: run.prompt,
        background: true,
      })
      try {
        const deadline = Date.now() + RUN_MS
        for (;;) {
          const left = deadline - Date.now()
          if (left <= 0) return { error: 'the review took longer than 30 minutes' }
          // A stop does not wait for the turn: the agent is archived below, which ends it.
          const finish = agent.waitForFinish(left)
          finish.catch(() => undefined)
          const done = run.signal.aborted ? 'stopped' : await Promise.race([finish, stopped])
          if (done === 'stopped') return { error: STOPPED }
          if (slot.answer) return { answer: JSON.stringify(slot.answer) }
          if (done.status === 'idle') return done.lastMessage ? { answer: done.lastMessage } : { error: 'the reviewer gave no answer' }
          if (done.status !== 'permission') {
            const error = done.error ?? `the reviewer stopped (${done.status})`
            return OUT_OF_TURNS.test(error) ? { error, outOfTurns: true } : { error }
          }
          for (const request of agent.pendingPermissions ?? []) {
            const response = allows(request, run.folder) ? ({ behavior: 'allow' } as const) : ({ behavior: 'deny', message: DENIED } as const)
            await agent.respondToPermission({ requestId: request.id, response })
          }
        }
      } finally {
        await agent.archive().catch(() => undefined)
      }
    } finally {
      waiting.delete(name)
    }
  }
