import { type AgentToolDefinition, defineAgentTool } from '@getpaseo/plugin/server'
import { z } from 'zod'
import { applySetting, SETTING_TOOLS, type SetupContext, SETUP_FIELDS, setupList, shownValue, type SetupField } from '../shared/setup'
import type { InboxConfig } from '../shared/settings'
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

// What an agent opening gets: an auto reviewer in its run folder the tool it answers with; my own agents, not background helpers such as the
// reviewer, the settings tools.
export const toolsFor = (request: { cwd: string; background: boolean }, setup: AgentToolDefinition[]): AgentToolDefinition[] => [...reviewTools(request.cwd), ...(request.background ? [] : setup)]
