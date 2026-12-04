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

// Words of a command with no shell syntax beyond quoting; undefined when it chains, redirects, substitutes or expands variables.
function shellWords(command: string): string[] | undefined {
  const words: string[] = []
  let word = ''
  let isWord = false
  let quote = ''
  for (const c of command.trim()) {
    if (quote === "'") {
      if (c === "'") quote = ''
      else word += c
    } else if (quote === '"') {
      if (c === '"') quote = ''
      else if (c === '$' || c === '`' || c === '\\') return undefined
      else word += c
    } else if (c === "'" || c === '"') {
      quote = c
      isWord = true
    } else if (c === '\n' || c === '\r' || /[;&|<>`$(){}\\!#]/.test(c)) {
      return undefined
    } else if (/\s/.test(c)) {
      if (isWord) words.push(word)
      word = ''
      isWord = false
    } else {
      word += c
      isWord = true
    }
  }
  if (quote) return undefined
  if (isWord) words.push(word)
  return words
}

const READ_GH: Record<string, string[]> = {
  pr: ['view', 'diff', 'checks', 'list', 'status'],
  issue: ['view', 'list'],
  run: ['view', 'list'],
  repo: ['view'],
  release: ['view', 'list'],
}
// Any of these makes `gh api` send or change something; without them it only reads.
const WRITES = /^(?:-X|--method|-f|-F|--field|--raw-field|--input)(?:=|$)|^-[XfF]./

// A repository named with its host (HOST/OWNER/REPO), which sends gh's request to that host.
const hostRepo = (repo: string | undefined) => repo !== undefined && repo.split('/').length > 2
// Words that point gh at a host other than GitHub's: a full URL, --hostname, or a repository named with its host.
const otherHost = (words: string[]) =>
  words.some((w, i) => w.includes('://') || /^--hostname(?:=|$)/.test(w) || (/^(?:-R|--repo)$/.test(w) && hostRepo(words[i + 1])) || hostRepo(/^(?:-R=?|--repo=)(.+)$/.exec(w)?.[1]))

// A command that only reads from GitHub: gh's view, list, diff and checks commands or an api read. rg and jq are
// not here: they take any path, and Read, Grep and Glob already read the run folder with a path check.
export function readOnlyCommand(command: string): boolean {
  const words = shellWords(command)
  const [tool, sub, verb] = words ?? []
  if (!words || tool !== 'gh' || sub === undefined || otherHost(words)) return false
  if (sub === 'repo' && hostRepo(words[3])) return false
  if (sub === 'api') return !words.some(w => WRITES.test(w))
  return (READ_GH[sub]?.includes(verb ?? '') ?? false) && !words.some(w => /^(?:--web|-w)$/.test(w))
}

const outsidePrivate = (path: string) => resolve(path).replace(/^\/private(?=\/)/, '')
const inside = (folder: string, path: string) => {
  const [root, target] = [outsidePrivate(folder), outsidePrivate(resolve(folder, path))]
  return target === root || target.startsWith(root + sep)
}

// What the reviewer may do without a person: answer, read the run folder, and run read-only gh on GitHub. Everything else is refused.
export function allows(request: { name: string; input?: Record<string, unknown> }, folder: string): boolean {
  if (request.name.endsWith(SUBMIT_TOOL)) return true
  const input = request.input ?? {}
  if (['Read', 'Grep', 'Glob', 'LS'].includes(request.name)) {
    const path = input.file_path ?? input.path
    return path === undefined || (typeof path === 'string' && inside(folder, path))
  }
  return request.name === 'Bash' && typeof input.command === 'string' && readOnlyCommand(input.command)
}

// The reviewer as a Paseo background agent in the run folder: no tab, no notification, and the person's own
// setup. A permission request has nobody to answer it, so only the allow list above passes and the review goes on.
export const paseoReviewer =
  (paseo: () => PaseoApi | undefined): Reviewer =>
  async run => {
    const api = paseo()
    if (api === undefined) return { error: 'Paseo is not connected yet' }
    const name = basename(run.folder)
    const slot: Waiting = { check: run.check }
    waiting.set(name, slot)
    const isClaude = run.provider === 'claude' || run.provider.startsWith('claude/')
    try {
      const agent = await api.agents.create({
        config: { provider: run.provider, systemPrompt: run.system, ...(isClaude ? { options: { disallowedTools: HIDDEN } } : {}) },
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
          const done = await agent.waitForFinish(left)
          if (slot.answer) return { answer: JSON.stringify(slot.answer) }
          if (done.status === 'idle') return done.lastMessage ? { answer: done.lastMessage } : { error: 'the reviewer gave no answer' }
          if (done.status !== 'permission') return { error: done.error ?? `the reviewer stopped (${done.status})` }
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
