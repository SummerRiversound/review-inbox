import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allows, codexMcpOverrides, LOCKED, paseoReviewer, requestTool, reviewTools, submitTool, UNSUPPORTED } from '../server/agent'
import { REQUEST_TOOL, SUBMIT_TOOL } from '../shared/autoreview'

test('the reviewer may answer, load a skill and read its run folder, and nothing outside it or else', () => {
  const folder = '/runs/o-r-1-abc1234'
  assert.equal(allows({ name: `mcp__paseo__${SUBMIT_TOOL}` }, folder), true)
  assert.equal(allows({ name: `mcp__paseo__${REQUEST_TOOL}` }, folder), true)
  assert.equal(allows({ name: 'Read', input: { file_path: `${folder}/repo/a.ts` } }, folder), true)
  assert.equal(allows({ name: 'Read', input: { file_path: `/private${folder}/pr.diff` } }, folder), true)
  assert.equal(allows({ name: 'Read', input: { file_path: '/Users/me/.ssh/id_rsa' } }, folder), false)
  assert.equal(allows({ name: 'Grep', input: { path: `${folder}/../other` } }, folder), false)
  assert.equal(allows({ name: 'Skill', input: { skill: 'review' } }, folder), false)
  // No command runs, read-only gh included: the reviewer has no Bash, and a request for it is refused.
  assert.equal(allows({ name: 'Bash', input: { command: 'gh pr diff 1 --repo o/r' } }, folder), false)
  assert.equal(allows({ name: 'WebFetch', input: { url: 'https://example.com/?d=x' } }, folder), false)
  assert.equal(allows({ name: 'Write', input: { file_path: `${folder}/x` } }, folder), false)
})

// A Paseo API whose one agent runs `turn` when waited on, and again on each follow-up it is sent, ending turn n on `messages[n]`;
// it keeps what it was created with, sent and answered.
function fakePaseo(turn: (cwd: string, n: number, workspaceId: string) => Promise<void> | void, permissions: { id: string; name: string; input?: Record<string, unknown> }[] = [], modes: { id: string }[] = [], messages: string[] = []) {
  const created: { config: { provider: string; thinkingOptionId?: string; modeId?: string; mcpServers?: Record<string, unknown>; options?: { disallowedTools?: string[]; extraArgs?: Record<string, string | null> } }; cwd: string }[] = []
  const answered: [string, string][] = []
  const archived: string[] = []
  const sent: string[] = []
  let pending = permissions
  let workspaces = 0
  const projects: { projectId: string; projectRootPath: string }[] = []
  const open = new Map<string, string>()
  // As Paseo does: a folder given no project gets its own, found again by its root, and archiving a workspace leaves its project.
  const openWorkspace = async ({ source }: { source: { path: string; projectId?: string } }) => {
    if (source.projectId !== undefined && !projects.some(p => p.projectId === source.projectId)) throw new Error('unknown_project')
    let project = projects.find(p => (source.projectId === undefined ? p.projectRootPath === source.path : p.projectId === source.projectId))
    if (!project) projects.push((project = { projectId: `prj_${projects.length}`, projectRootPath: source.path }))
    const id = `wks_${workspaces++}`
    open.set(id, source.path)
    return {
      id,
      projectId: project.projectId,
      agents: { create: (options: Omit<(typeof created)[number], 'cwd'>) => createAgent({ ...options, cwd: source.path }, id) },
      // As Paseo does from 0.22: refused, without an error thrown, while an agent there still works.
      archive: async () => (working.has(id) ? { archivedAt: null, error: '1 agent is still running and will be stopped.' } : (open.delete(id), archived.push(source.path), { archivedAt: 'now', error: null })),
    }
  }
  // The workspaces whose agent is on a turn.
  const working = new Set<string>()
  const createAgent = async (options: (typeof created)[number], workspaceId: string) => {
    created.push(options)
    working.add(workspaceId)
    return {
      archive: async () => (working.delete(workspaceId), { archivedAt: 'now' }),
      get pendingPermissions() {
        return pending
      },
      waitForFinish: async () => {
        if (pending.length > 0) return { status: 'permission', error: null, lastMessage: null, final: null }
        await turn(options.cwd, 0, workspaceId)
        working.delete(workspaceId)
        return { status: 'idle', error: null, lastMessage: messages[0] ?? 'Done.', final: null }
      },
      run: async (text: string) => {
        sent.push(text)
        working.add(workspaceId)
        await turn(options.cwd, sent.length, workspaceId)
        working.delete(workspaceId)
        return { status: 'idle', error: null, lastMessage: messages[sent.length] ?? 'Done.', final: null }
      },
      respondToPermission: async ({ requestId, response }: { requestId: string; response: { behavior: string } }) => {
        answered.push([requestId, response.behavior])
        pending = pending.filter(p => p.id !== requestId)
      },
    }
  }
  const api = { providers: { listModes: async () => ({ modes }) }, projects: { list: async () => ({ projects }) }, workspaces: { create: openWorkspace } }
  return { paseo: () => api as never, created, answered, archived, sent, projects, open }
}

const RUN = { folder: '/runs/o-r-1-abc1234', system: 'rules', prompt: 'task', title: 'Auto review o/r #1', provider: 'claude/claude-sonnet-5-5', thinking: '', tools: 'read' as const, skipApprovals: false, maxTurns: 40, maxMinutes: 60, followUp: async () => undefined, signal: new AbortController().signal }
const call = (input: unknown, cwd: string) => submitTool.execute(input as never, { agent: { cwd } as never, paseo: undefined as never, signal: new AbortController().signal })

test('the reviewer may submit a comment verdict, which holds the approval without asking for changes', () => {
  const answer = { verdict: 'comment', summary: '**Holding approval.**', findings: [] }
  assert.equal(submitTool.input.safeParse(answer).success, true)
  assert.equal(submitTool.input.safeParse({ ...answer, verdict: 'merge' }).success, false)
})

test('the answer is what the reviewer submits through the tool, after the run check refuses a verdict its findings do not bear out', async () => {
  const replies: unknown[] = []
  const { paseo, created } = fakePaseo(async cwd => {
    assert.deepEqual(reviewTools(cwd), [submitTool, requestTool])
    replies.push(await call({ verdict: 'request-changes', summary: '**Requesting changes.**', findings: [] }, cwd))
    replies.push(await call({ verdict: 'approve', summary: '**Approving.**', findings: [], note: 'Could not read the ADR' }, cwd))
  })
  const out = await paseoReviewer(paseo)({ ...RUN, check: a => (a.verdict === 'request-changes' && a.findings.length === 0 ? 'no finding asks for changes' : undefined) })

  assert.deepEqual(out, { answer: JSON.stringify({ verdict: 'approve', summary: '**Approving.**', findings: [] }) })
  assert.equal((replies[0] as { isError?: boolean }).isError, true)
  assert.match((replies[0] as { text: string }).text, /no finding asks for changes/)
  assert.equal((replies[1] as { isError?: boolean }).isError, undefined)
  // Helpers and the harness's findings tool are hidden from a Claude reviewer, and the tool leaves with the run.
  assert.deepEqual(created[0]!.config.options?.disallowedTools, ['Agent', 'Task', 'ReportFindings'])
  assert.deepEqual(reviewTools(RUN.folder), [])
})

test('reviewers running in one run folder at once each get the answer their own agent submits', async () => {
  let bothStarted = () => {}
  const both = new Promise<void>(resolve => (bothStarted = resolve))
  let started = 0
  const { paseo } = fakePaseo(async (cwd, _n, workspaceId) => {
    if (++started === 2) bothStarted()
    await both
    assert.deepEqual(reviewTools(cwd), [submitTool, requestTool])
    const summary = `**From ${workspaceId}.**`
    await submitTool.execute({ verdict: 'approve', summary, findings: [] } as never, { agent: { cwd, workspaceId } as never, paseo: undefined as never, signal: new AbortController().signal })
  })
  const outs = await Promise.all([paseoReviewer(paseo)({ ...RUN, check: () => undefined }), paseoReviewer(paseo)({ ...RUN, title: 'Lens', check: () => undefined })])
  const summaries = outs.map(o => ('answer' in o ? String(JSON.parse(o.answer).summary) : o.error))
  for (const summary of summaries) assert.match(summary, /^\*\*From wks_\d+\.\*\*$/)
  assert.equal(new Set(summaries).size, 2)
  assert.deepEqual(reviewTools(RUN.folder), [])
})

test('a Claude reviewer starts locked whatever the person set up: none of their settings files, no reads outside the run folder, Always Ask, read tools only plus the search that loads the answering tools, no MCP server of theirs', async () => {
  const { paseo, created } = fakePaseo(() => undefined)
  await paseoReviewer(paseo)({ ...RUN, check: () => undefined })
  assert.equal(created[0]!.config.modeId, 'default')
  // Only these keys pass Paseo's provider options check, so the limits all go as flags; --restricted exits at once
  // beside the bypass capability Paseo always launches Claude with.
  assert.deepEqual(Object.keys(created[0]!.config.options ?? {}).sort(), ['disallowedTools', 'extraArgs'])
  assert.deepEqual(created[0]!.config.options?.extraArgs, {
    'setting-sources': '',
    settings: '{"permissions":{"blockFileToolReadsOutsideWorkingDirectories":true}}',
    'strict-mcp-config': null,
    tools: 'Read,Grep,Glob,ToolSearch',
    'allowed-tools': 'mcp__paseo__review_inbox_submit_review,mcp__paseo__review_inbox_request_data',
    'max-turns': '40',
  })
  assert.deepEqual(created[0]!.config.options?.extraArgs, { ...LOCKED.options.extraArgs, 'max-turns': '40' })
})

test('with all tools the reviewer starts as an ordinary agent of the person: their mode, settings, tools and MCP servers, still held to its turns, helpers hidden', async () => {
  const { paseo, created } = fakePaseo(() => undefined)
  await paseoReviewer(paseo)({ ...RUN, tools: 'all', maxTurns: 80, check: () => undefined })
  assert.equal(created[0]!.config.modeId, undefined)
  assert.deepEqual(created[0]!.config.options, {
    disallowedTools: ['Agent', 'Task', 'ReportFindings'],
    extraArgs: { 'allowed-tools': 'mcp__paseo__review_inbox_submit_review,mcp__paseo__review_inbox_request_data', 'max-turns': '80' },
  })
})

test('with approvals skipped, a reviewer with every tool starts in the mode that asks nothing: Claude bypassPermissions, Codex full-access; a read-only one stays locked', async () => {
  const modeOf = async (provider: string, tools: 'read' | 'all') => {
    const { paseo, created } = fakePaseo(() => undefined)
    await paseoReviewer(paseo, async () => null)({ ...RUN, provider, tools, skipApprovals: true, check: () => undefined })
    return created[0]!.config.modeId
  }
  assert.deepEqual(
    [await modeOf('claude/claude-sonnet-5-5', 'all'), await modeOf('codex/gpt-5.5', 'all'), await modeOf('claude/claude-sonnet-5-5', 'read')],
    ['bypassPermissions', 'full-access', 'default'],
  )
  const { paseo, created } = fakePaseo(() => undefined)
  await paseoReviewer(paseo, async () => null)({ ...RUN, provider: 'codex/gpt-5.5', skipApprovals: true, check: () => undefined })
  assert.equal(created[0]!.config.options?.['sandbox_mode' as never], 'read-only')
})

test('a reviewer stopped by its turn limit says so, apart from other failures', async () => {
  const failing = (error: string) => {
    const { paseo } = fakePaseo(() => undefined)
    type Create = (o: unknown) => Promise<object>
    const api = paseo() as unknown as { workspaces: { create: (o: unknown) => Promise<{ agents: { create: Create } }> } }
    const open = api.workspaces.create
    api.workspaces.create = async o => {
      const workspace = await open(o)
      const create = workspace.agents.create
      workspace.agents.create = async a => ({ ...(await create(a)), waitForFinish: async () => ({ status: 'error', error, lastMessage: null, final: null }) })
      return workspace
    }
    return paseoReviewer(() => api as never)({ ...RUN, check: () => undefined })
  }
  assert.deepEqual(await failing('Reached maximum number of turns (40)'), { error: 'Reached maximum number of turns (40)', outOfTurns: true })
  assert.deepEqual(await failing('Claude run failed'), { error: 'Claude run failed' })
})

test('a reviewer is given the minutes the run allows and no more, also when Paseo stops waiting early; its workspace goes with it', async () => {
  const { paseo, created, archived } = fakePaseo(() => undefined)
  const api = paseo() as unknown as { workspaces: { create: (o: never) => Promise<{ agents: { create: (o: never) => Promise<object> } }> } }
  const open = api.workspaces.create
  const waits: number[] = []
  api.workspaces.create = async o => {
    const workspace = await open(o)
    const create = workspace.agents.create
    const waitForFinish = async (ms: number) => {
      waits.push(ms)
      await new Promise(done => setTimeout(done, waits.length === 1 ? ms / 2 : ms))
      return { status: 'timeout', error: null, lastMessage: null, final: null }
    }
    workspace.agents.create = async a => ({ ...(await create(a)), waitForFinish })
    return workspace
  }
  const out = await paseoReviewer(paseo)({ ...RUN, maxMinutes: 0.005, check: () => undefined })
  assert.deepEqual(out, { error: 'the reviewer ran out of time', outOfTime: true })
  assert.ok(waits[0]! > 100 && waits[0]! <= 300, String(waits[0]))
  assert.ok(waits[1]! < waits[0]!)
  assert.deepEqual([created.length, archived.filter(path => path === RUN.folder).length], [1, 1])
})

test('a reviewer that never submits falls back to its last message', async () => {
  const { paseo } = fakePaseo(() => undefined)
  const out = await paseoReviewer(paseo)({ ...RUN, check: () => undefined })
  assert.deepEqual(out, { answer: 'Done.' })
})

test('permission requests on the allow list are approved and the rest refused, and the review goes on', async () => {
  const { paseo, answered } = fakePaseo(() => undefined, [
    { id: 'a', name: 'Read', input: { file_path: `${RUN.folder}/pr.diff` } },
    { id: 'b', name: 'Read', input: { file_path: '/Users/me/.ssh/id_rsa' } },
  ])
  await paseoReviewer(paseo)({ ...RUN, check: () => undefined })
  assert.deepEqual(answered, [['a', 'allow'], ['b', 'deny']])
})

test('every review runs in one project, rooted at the folder that holds the run folders, and leaves no workspace open, also when its agent cannot start', async () => {
  const { paseo, created, projects, open } = fakePaseo(() => undefined)
  const folders = ['/runs/o-r-1-abc1234', '/runs/o-r-2-def5678']
  for (const folder of folders) await paseoReviewer(paseo)({ ...RUN, folder, check: () => undefined })
  assert.deepEqual(created.map(c => c.cwd), folders)
  assert.deepEqual(projects.map(p => p.projectRootPath), ['/runs'])
  assert.equal(open.size, 0)

  const refused = fakePaseo(() => undefined)
  Object.defineProperty(refused.created, 'push', { value: () => { throw new Error('no such model') } })
  await assert.rejects(paseoReviewer(refused.paseo)({ ...RUN, check: () => undefined }), /no such model/)
  assert.equal(refused.open.size, 0)
})

test('a review stopped while its agent reads stops the agent, archives its workspace at once and gives no answer; one stopped before it starts opens no agent', async () => {
  const stop = new AbortController()
  const { paseo, archived, open } = fakePaseo(() => (stop.abort(), new Promise<void>(() => undefined)))
  assert.deepEqual(await paseoReviewer(paseo)({ ...RUN, signal: stop.signal, check: () => undefined }), { error: 'the review was stopped' })
  assert.equal(archived.at(-1), RUN.folder)
  assert.equal(open.size, 0)
  assert.deepEqual(reviewTools(RUN.folder), [])

  const later = fakePaseo(() => undefined)
  assert.deepEqual(await paseoReviewer(later.paseo)({ ...RUN, signal: stop.signal, check: () => undefined }), { error: 'the review was stopped' })
  assert.equal(later.created.length, 0)
})

test('the reviewer starts on its model at the thinking level set', async () => {
  const { paseo, created } = fakePaseo(() => undefined)
  await paseoReviewer(paseo)({ ...RUN, thinking: 'high', check: () => undefined })
  assert.equal(created[0]!.config.provider, 'claude/claude-sonnet-5-5')
  assert.equal(created[0]!.config.thinkingOptionId, 'high')
})

const CODEX_TOML = '[mcp_servers.github]\nurl = "https://api.example.com/mcp"\n\n[mcp_servers."notion"]\ncommand = "npx"\n'

test("Codex's mcp servers from its config are each replaced by one that answers nothing", () => {
  assert.deepEqual(codexMcpOverrides(CODEX_TOML), {
    github: { type: 'http', url: 'http://127.0.0.1:9/mcp' },
    notion: { type: 'stdio', command: '/usr/bin/false', args: [] },
  })
})

test('a Codex reviewer runs in a read-only sandbox with no approvals, web search, Paseo tools or MCP servers of its own; with All tools it runs as set up', async () => {
  for (const tools of ['read', 'all'] as const) {
    const { paseo, created } = fakePaseo(() => undefined)
    const out = await paseoReviewer(paseo, async () => CODEX_TOML)({ ...RUN, provider: 'codex/gpt-5.5', tools, thinking: 'high', check: () => undefined })
    assert.deepEqual(out, { answer: 'Done.' })
    const config = created[0]!.config
    assert.equal(config.provider, 'codex/gpt-5.5')
    assert.equal(config.thinkingOptionId, 'high')
    if (tools === 'read') {
      assert.deepEqual(config.options, { sandbox_mode: 'read-only', approval_policy: 'never', web_search: 'disabled' })
      assert.deepEqual(Object.keys(config.mcpServers ?? {}).sort(), ['github', 'notion', 'paseo'])
      assert.deepEqual(config.mcpServers?.paseo, { type: 'stdio', command: '/usr/bin/false', args: [] })
    } else {
      assert.equal(config.options, undefined)
      assert.equal(config.mcpServers, undefined)
    }
  }
})

test('a provider that extends Codex is held the same way, and one that cannot be held to reading is refused', async () => {
  const codexModes = [{ id: 'auto' }, { id: 'auto-review' }, { id: 'full-access' }]
  const custom = fakePaseo(() => undefined, [], codexModes)
  await paseoReviewer(custom.paseo, async () => null)({ ...RUN, provider: 'my-codex/gpt-5.5', check: () => undefined })
  assert.equal((custom.created[0]!.config.options as { sandbox_mode?: string }).sandbox_mode, 'read-only')
  const other = fakePaseo(() => undefined, [], [{ id: 'build' }])
  assert.deepEqual(await paseoReviewer(other.paseo)({ ...RUN, provider: 'opencode/x', check: () => undefined }), { error: UNSUPPORTED })
  assert.equal(other.created.length, 0)
})

const ask = (input: unknown, cwd: string) => requestTool.execute(input as never, { agent: { cwd } as never, paseo: undefined as never, signal: new AbortController().signal })
const ITEMS = [{ kind: 'pr', repo: 'o/lib', number: 3 }]

test('a Claude reviewer asks for data through the request tool, gets a follow-up naming the files, and goes on in the same agent to answer', async () => {
  const replies: unknown[] = []
  const { paseo, sent, created } = fakePaseo(async (cwd, n) => {
    if (n === 0) replies.push(await ask({ items: ITEMS }, cwd))
    else replies.push(await call({ verdict: 'approve', summary: '**Approving.**', findings: [] }, cwd))
  })
  const asked: string[] = []
  const out = await paseoReviewer(paseo)({ ...RUN, check: () => undefined, followUp: async text => (asked.push(text), text.includes('"request"') ? 'Fetched: requested/1-pr-o-lib-3.json' : undefined) })

  assert.match((replies[0] as { text: string }).text, /end your turn/i)
  assert.deepEqual(asked.map(a => JSON.parse(a)), [{ request: 'read', items: ITEMS }])
  assert.deepEqual(sent, ['Fetched: requested/1-pr-o-lib-3.json'])
  assert.deepEqual(out, { answer: JSON.stringify({ verdict: 'approve', summary: '**Approving.**', findings: [] }) })
  assert.equal(created.length, 1)
})

test('a Codex reviewer asks for data in its last message, and its next last message is the answer', async () => {
  const request = JSON.stringify({ request: 'read', items: ITEMS })
  const { paseo, sent } = fakePaseo(() => undefined, [], [], [request, '{"verdict":"approve"}'])
  const asked: string[] = []
  const out = await paseoReviewer(paseo, async () => null)({ ...RUN, provider: 'codex/gpt-5.5', check: () => undefined, followUp: async text => (asked.push(text), text === request ? 'Fetched.' : undefined) })
  assert.deepEqual(asked, [request, '{"verdict":"approve"}'])
  assert.deepEqual(sent, ['Fetched.'])
  assert.deepEqual(out, { answer: '{"verdict":"approve"}' })
})

test('a Claude reviewer asks to run code through the request tool, and that request is its answer: no follow-up, the run ends', async () => {
  const replies: { isError?: boolean; text?: string }[] = []
  const { paseo, sent } = fakePaseo(async cwd => {
    replies.push(await ask({ items: ITEMS, run: { what: 'npm test', why: 'x' } }, cwd))
    replies.push(await ask({ run: { what: 'npm test', why: 'The empty case may throw', notes: 'One blocker' } }, cwd))
  })
  const out = await paseoReviewer(paseo)({ ...RUN, check: () => undefined, followUp: async () => undefined })
  assert.equal(replies[0]!.isError, true, 'items and a run at once are refused')
  assert.match(replies[1]!.text!, /waits for the person/)
  assert.deepEqual(sent, [])
  assert.deepEqual('answer' in out && JSON.parse(out.answer), { request: 'run', what: 'npm test', why: 'The empty case may throw', notes: 'One blocker' })
})
