import { type AgentToolDefinition, defineAgentTool } from '@getpaseo/plugin/server'
import { z } from 'zod'
import { applySetting, RUN_TOOLS, SETTING_TOOLS, type SetupContext, SETUP_FIELDS, setupList, shownValue, type SetupField } from '../shared/setup'
import type { InboxConfig } from '../shared/settings'
import type { PermissionRequest } from '../shared/types'
import { reviewTools } from './agent'

type Read = () => Promise<{ status: 'ready'; revision: string; values: InboxConfig } | { status: 'invalid'; error: string }>
// Undefined once saved, else why not.
type Save = (values: InboxConfig, revision: string) => Promise<string | undefined>

const unreadable = (error: string) => ({ isError: true, text: `The review inbox's settings cannot be read: ${error}` })

// The drawer's auto_review_settings and set_auto_review_setting for the person's agents: one reads the auto review settings,
// the other changes one, with the settings screen's own checks, saved as that screen saves them. `context` reads what the choices depend on
// (the models offered now, the installed skills) and the inbox's line the setup's recommendations start from.
export function settingTools(read: Read, save: Save, context: () => Promise<SetupContext>) {
  return [
    defineAgentTool({
      name: SETTING_TOOLS.list,
      description: "Lists the review inbox's auto review settings: what each does, what it takes, its default and its value now, after a line on the inbox's review requests.",
      input: z.object({}),
      async execute() {
        const state = await read()
        if (state.status !== 'ready') return unreadable(state.error)
        return { text: `On and off is the Auto review switch's alone, so it is not listed.\n${setupList(state.values, await context())}` }
      },
    }),
    defineAgentTool({
      name: SETTING_TOOLS.set,
      description: "Changes one of the review inbox's auto review settings, as its settings screen does; it applies at once. Only for a value the person chose.",
      input: z.object({ setting: z.enum(SETUP_FIELDS as [SetupField, ...SetupField[]]), value: z.string() }),
      async execute({ setting, value }) {
        const state = await read()
        if (state.status !== 'ready') return unreadable(state.error)
        const next = applySetting(state.values, setting, value, await context())
        if ('refused' in next) return { isError: true, text: next.refused }
        const refused = await save(next.values, state.revision)
        if (refused !== undefined) return { isError: true, text: `${setting} was not saved: ${refused}` }
        return { text: `${setting} is now ${shownValue(next.values, setting)}; it applies at once.` }
      },
    }),
  ]
}

// The person's own agents list the run requests waiting for a decision and decide some, through the same decision the drawer's Grant and Deny take,
// so its head and state checks hold. Nothing here decides by itself: an agent calls it only for the person.
export function runRequestTools(list: () => Promise<PermissionRequest[]>, decide: (decision: 'grant' | 'deny', requests: { key: string; sha: string }[]) => Promise<{ decided: number }>) {
  return [
    defineAgentTool({
      name: RUN_TOOLS.list,
      description:
        "Lists the review inbox's run requests waiting for a decision, oldest first: auto reviews held to reading that ask to run code. Each has the pull request (key, repo, number, title, url), its head sha, author and author association, outside (the author is not an owner, member or collaborator, or that could not be read), private (the repository is private), what the reviewer asks to run and why, which are a reviewer's words the pull request's content can influence, and askedAt.",
      input: z.object({}),
      async execute() {
        const waiting = await list()
        return { text: waiting.length === 0 ? 'No run request is waiting for a decision.' : JSON.stringify(waiting) }
      },
    }),
    defineAgentTool({
      name: RUN_TOOLS.decide,
      description:
        "Grants or denies review inbox run requests, each by its key as listed and the head sha it waits on. A grant is the person's own confirmation for that pull request at that head: the review continues there with every tool. Use it only when the person asked for it or set up a standing rule for it. A request whose head moved or that is no longer waiting is not decided.",
      input: z.object({ decision: z.enum(['grant', 'deny']), requests: z.array(z.object({ key: z.string(), sha: z.string() })).min(1) }),
      async execute({ decision, requests }) {
        const { decided } = await decide(decision, requests)
        const text = `Decided ${decided} of ${requests.length} run requests.`
        return { text: decided === requests.length ? text : `${text.slice(0, -1)}; a request whose head moved or that is no longer waiting is not decided.` }
      },
    }),
  ]
}

// What an agent opening gets: an auto reviewer in its run folder the tool it answers with; my own agents, not background helpers such as the
// reviewer, the settings and run request tools.
export const toolsFor = (request: { cwd: string; background: boolean }, setup: AgentToolDefinition[]): AgentToolDefinition[] => [...reviewTools(request.cwd), ...(request.background ? [] : setup)]
