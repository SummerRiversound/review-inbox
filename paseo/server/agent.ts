/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { type AgentToolDefinition, defineAgentTool, type PluginHandlerContext } from '@getpaseo/plugin/server'
import { z } from 'zod'
import { MAX_READ_ITEMS, REQUEST_TOOL, SUBMIT_TOOL } from '../shared/autoreview'
import { isClaude, isCodexFamily } from '../shared/models'
import type { AutoResult } from '../shared/types'

// Paseo's API as handlers receive it; @getpaseo/client is not installed beside a plugin from Git.
type PaseoApi = PluginHandlerContext['paseo']
import type { Reviewer } from './review'
import { READ_ITEM, RUN_ASK } from './requests'

// Said by a run stopped because its PR got new commits, closed or stopped asking for me; it is never stored.
const STOPPED = 'the review was stopped'
const DENIED = 'Nobody can answer a permission request during an auto review. Do without it and finish the review.'
// A helper the reviewer starts is not waited for, and the harness's own findings tool is not this review's answer.
const HIDDEN = ['Agent', 'Task', 'ReportFindings']

// Runs waiting for their answer, by the workspace each reviewer has to itself: several reviewers of one pull request can read its run
// folder at once. `request` is what the reviewer asked for instead of answering, until the plugin sends it what it fetched.
type Waiting = { folder: string; check: (answer: AutoResult) => string | undefined; answer?: AutoResult; request?: string }
const waiting = new Map<string, Waiting>()
// How many reviewers each run folder has opening or running, by folder name: the answering tools are attached only to an agent opened in one.
const folders = new Map<string, number>()
// The run an agent answers for: its workspace's, or, where the host names no workspace, the one run in its folder.
const runOf = (agent: { cwd: string; workspaceId?: string | null }) => {
  const own = agent.workspaceId ? waiting.get(agent.workspaceId) : undefined
  if (own) return own
  const inFolder = [...waiting.values()].filter(w => w.folder === basename(agent.cwd))
  return inFolder.length === 1 ? inFolder[0] : undefined
}

const ANSWER = z.object({
  verdict: z.enum(['comment', 'approve', 'request-changes']),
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
    const run = runOf(agent)
    if (!run) return { isError: true, text: 'No review is waiting for an answer in this folder.' }
    const problem = run.check(answer)
    if (problem) return { isError: true, text: `Not taken: ${problem}. Correct the answer and call again.` }
    run.answer = answer
    return { text: 'Taken. The review is done; end your turn.' }
  },
})

// A reviewer held to reading asks for data the run folder lacks; the plugin fetches it when the turn ends and sends a follow-up.
export const requestTool = defineAgentTool({
  name: REQUEST_TOOL,
  description: `Instead of answering, ask the plugin for data the run folder lacks (items, up to ${MAX_READ_ITEMS}), or to run code a finding cannot be settled without (run); one of the two. End your turn after calling it.`,
  input: z.object({ items: z.array(READ_ITEM).min(1).max(MAX_READ_ITEMS).optional(), run: RUN_ASK.optional() }),
  execute: ({ items, run: asked }, { agent }) => {
    const run = runOf(agent)
    if (!run) return { isError: true, text: 'No review is waiting in this folder.' }
    if ((items === undefined) === (asked === undefined)) return { isError: true, text: 'Ask for items or for a run, one of the two.' }
    run.request = JSON.stringify(asked ? { request: 'run', ...asked } : { request: 'read', items })
    return { text: asked ? 'Asked. End your turn now; the review waits for the person to decide.' : 'Asked. End your turn now; the plugin fetches it and sends you a message naming the files.' }
  },
})

export const reviewTools = (cwd: string): AgentToolDefinition[] => (folders.has(basename(cwd)) ? [submitTool, requestTool] : [])

const outsidePrivate = (path: string) => resolve(path).replace(/^\/private(?=\/)/, '')
const inside = (folder: string, path: string) => {
  const [root, target] = [outsidePrivate(folder), outsidePrivate(resolve(folder, path))]
  return target === root || target.startsWith(root + sep)
}

// What the reviewer may do without a person: answer and read the run folder. Everything else is refused.
export function allows(request: { name: string; input?: Record<string, unknown> }, folder: string): boolean {
  if (request.name.endsWith(SUBMIT_TOOL) || request.name.endsWith(REQUEST_TOOL)) return true
  const input = request.input ?? {}
  if (['Read', 'Grep', 'Glob', 'LS'].includes(request.name)) {
    const path = input.file_path ?? input.path
    return path === undefined || (typeof path === 'string' && inside(folder, path))
  }
  return false
}

// The reviewer's own tools, allowed up front: in Always Ask each call would otherwise raise a permission request,
// which reaches the person's Paseo before the plugin answers it.
const OWN_TOOLS = `mcp__paseo__${SUBMIT_TOOL},mcp__paseo__${REQUEST_TOOL}`
// How a Claude reviewer is started, so its limits hold before any tool runs: no setting source drops the person's
// settings files (their allow rules, hooks and plugins), file tools refuse reads outside the working folder, only
// Read, Grep, Glob and ToolSearch (which only loads a tool's definition) exist, no MCP server but Paseo's own carries the submit tool, and the mode is Always Ask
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
      // Without ToolSearch Claude Code loads the definition of every Paseo tool, over 100 of them, into each review.
      tools: 'Read,Grep,Glob,ToolSearch',
      'allowed-tools': OWN_TOOLS,
    },
  },
} as const
// The person's own setup, for the `all` tools setting, as the mod's `all` runs: their settings files, tools, skills and MCP servers, in
// Paseo's default mode (Always Ask, so only what their settings allow runs unattended), or bypassPermissions with approvals skipped.
// Both setups hide the helpers, allow the reviewer's own tools and hold it to its turns; Paseo's provider options take no maxTurns, so it goes as Claude Code's flag.
export function launchConfig(tools: 'read' | 'all', maxTurns: number, skipApprovals = false) {
  const args = { 'allowed-tools': OWN_TOOLS, 'max-turns': String(maxTurns) }
  return tools === 'all'
    ? { ...(skipApprovals ? { modeId: 'bypassPermissions' } : {}), options: { disallowedTools: [...HIDDEN], extraArgs: args } }
    : { modeId: LOCKED.modeId, options: { disallowedTools: [...HIDDEN], extraArgs: { ...LOCKED.options.extraArgs, ...args } } }
}
// Takes the place of Paseo's own MCP server, which Paseo adds unless an agent names one `paseo`: the command exits at once, so a
// Codex reviewer has no Paseo tools (no agents or terminals to start outside its sandbox). It answers in its last message instead.
type McpServers = NonNullable<Parameters<PaseoApi['agents']['create']>[0]['config']['mcpServers']>
const OFF = { type: 'stdio', command: '/usr/bin/false', args: [] } as const
const PASEO_MCP_OFF: McpServers = { paseo: { ...OFF, args: [] } }
const DEAD_MCP_URL = 'http://127.0.0.1:9/mcp'

// Codex also loads the MCP servers in the person's own config.toml, which its sandbox does not cover. An entry of the same name
// is merged over each: an HTTP server gets an address nothing answers, a command server a command that exits at once. Only the
// [mcp_servers.<name>] headers and whether each has a url are read. As better-paseo holds its Codex helpers.
export function codexMcpOverrides(configToml: string): McpServers {
  const overrides: McpServers = {}
  for (const section of configToml.split(/^(?=[ \t]*\[)/m)) {
    const header = /^[ \t]*\[mcp_servers\.(?:"([^"]+)"|([A-Za-z0-9_-]+))\][ \t]*(?:#.*)?$/m.exec(section.split('\n', 1)[0] ?? '')
    const name = header?.[1] ?? header?.[2]
    if (!name) continue
    overrides[name] = /^[ \t]*url[ \t]*=/m.test(section) ? { type: 'http', url: DEAD_MCP_URL } : { ...OFF, args: [] }
  }
  return overrides
}
const readCodexConfig = () => readFile(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'config.toml'), 'utf8').catch(() => null)

// How a Codex reviewer is started: held to reading by its read-only sandbox (no file written, no network), asking nothing, with no
// web search, no Paseo tools and none of the person's MCP servers. Unlike Claude's lock it can read files outside the run folder.
// With All tools it runs as the person set Codex up, in Default Permissions, or full-access with approvals skipped.
export function codexLaunch(tools: 'read' | 'all', configToml: string | null, skipApprovals = false) {
  if (tools === 'all') return skipApprovals ? { modeId: 'full-access' } : {}
  return {
    options: { sandbox_mode: 'read-only', approval_policy: 'never', web_search: 'disabled' },
    mcpServers: { ...(configToml ? codexMcpOverrides(configToml) : {}), ...PASEO_MCP_OFF },
  }
}
// Claude Code ends a run past --max-turns with this error, which Paseo passes on as the turn's.
const OUT_OF_TURNS = /Reached maximum number of turns \(\d+\)/

// Another provider cannot be held to reading before its tools run, so auto review refuses it.
export const UNSUPPORTED = 'auto review runs only on Claude or Codex, whose reviewer can be held to reading; pick one in the auto review settings'

// The one project every run's workspace goes in, rooted at the folder that holds the run folders. Left to itself Paseo registers
// a project for each run folder, and it stays after the folder is gone: a plugin has no call to remove one.
async function runsProject(api: PaseoApi, root: string): Promise<string | undefined> {
  const known = (await api.projects.list()).projects.find(p => p.projectRootPath === root)
  if (known) return known.projectId
  // Opening a workspace there registers the project, which outlives it.
  const opened = await api.workspaces.create({ source: { kind: 'directory', path: root }, background: true })
  await opened.archive().catch(() => undefined)
  return opened.projectId ?? undefined
}

// The reviewer as a Paseo background agent in the run folder: no tab, no notification. A permission request has
// nobody to answer it, so only the allow list above passes and the review goes on, with either tools setting.
export const paseoReviewer =
  (paseo: () => PaseoApi | undefined, codexConfig: () => Promise<string | null> = readCodexConfig): Reviewer =>
  async run => {
    const api = paseo()
    if (api === undefined) return { error: 'Paseo is not connected yet' }
    const provider = run.provider.slice(0, run.provider.indexOf('/'))
    // A provider that extends Codex is known by Codex's modes.
    const modes = isClaude(provider) ? undefined : await Promise.resolve().then(() => api.providers.listModes(provider)).then(r => r.modes, () => undefined)
    const codex = !isClaude(provider) && isCodexFamily(provider, modes)
    if (!isClaude(provider) && !codex) return { error: UNSUPPORTED }
    if (run.signal.aborted) return { error: STOPPED }
    const stopped = new Promise<'stopped'>(resolve => run.signal.addEventListener('abort', () => resolve('stopped'), { once: true }))
    const name = basename(run.folder)
    const slot: Waiting = { folder: name, check: run.check }
    folders.set(name, (folders.get(name) ?? 0) + 1)
    let workspaceId: string | undefined
    try {
      const workspace = await api.workspaces.create({
        source: { kind: 'directory', path: run.folder, projectId: await runsProject(api, dirname(run.folder)) },
        title: run.title,
        background: true,
      })
      waiting.set((workspaceId = workspace.id), slot)
      let agent: Awaited<ReturnType<typeof workspace.agents.create>> | undefined
      try {
        agent = await workspace.agents.create({
          config: {
            provider: run.provider,
            ...(run.thinking ? { thinkingOptionId: run.thinking } : {}),
            systemPrompt: run.system,
            ...(codex ? codexLaunch(run.tools, await codexConfig(), run.skipApprovals) : launchConfig(run.tools, run.maxTurns, run.skipApprovals)),
          },
          title: run.title,
          prompt: run.prompt,
          background: true,
        })
        // A review still going then is given up on; its workspace is archived, which stops its agent.
        const deadline = Date.now() + run.maxMinutes * 60_000
        // The next turn: the first, or a follow-up the plugin sends after a turn that asked for more.
        let next: string | undefined
        for (;;) {
          const left = deadline - Date.now()
          if (left <= 0) return { error: 'the reviewer ran out of time', outOfTime: true }
          // A stop does not wait for the turn: the workspace is archived below, which ends it.
          const finish = next === undefined ? agent.waitForFinish(left) : agent.run(next, { timeoutMs: left })
          next = undefined
          finish.catch(() => undefined)
          const done = run.signal.aborted ? 'stopped' : await Promise.race([finish, stopped])
          if (done === 'stopped') return { error: STOPPED }
          if (slot.answer) return { answer: JSON.stringify(slot.answer) }
          if (done.status === 'idle') {
            const said = slot.request ?? done.lastMessage
            slot.request = undefined
            if (!said) return { error: 'the reviewer gave no answer' }
            next = await run.followUp(said)
            if (next === undefined) return { answer: said }
            continue
          }
          if (done.status === 'timeout') continue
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
        // The agent first, which stops one still working: Paseo refuses to archive a workspace while its agent works, and says so only in the answer.
        await agent?.archive().catch(() => undefined)
        await workspace.archive().catch(() => undefined)
      }
    } finally {
      if (workspaceId !== undefined) waiting.delete(workspaceId)
      const left = (folders.get(name) ?? 1) - 1
      if (left > 0) folders.set(name, left)
      else folders.delete(name)
    }
  }
