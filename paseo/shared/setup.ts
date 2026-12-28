import { AUTO_SETTINGS, type AutoSettingKey } from './autoreview'
import { AUTO, type ModelChoice } from './models'
import { parseSchedule } from './schedule'
import { type InboxConfig, inboxSettings, skillNames, TIME_CHOICES } from './settings'

// The drawer's two settings tools, as the person's agents get them in Paseo, and as the setup request names them.
export const SETTING_TOOLS = { list: 'auto_review_settings', set: 'set_auto_review_setting' } as const
// The two run request tools the person's agents get beside them.
export const RUN_TOOLS = { list: 'auto_review_run_requests', decide: 'decide_auto_review_run' } as const

// What the tools know beyond the settings: the models the daemon offers now, the skills installed for Claude and a line on the inbox,
// each undefined when it could not be read.
export type SetupContext = { models: ModelChoice[] | undefined; skills: string[] | undefined; inbox: string | undefined }

type Field = { does: string; takes: (values: InboxConfig, ctx: SetupContext) => string[] | string }

// The settings the drawer has too, in the drawer's words and choices.
const drawer = (key: AutoSettingKey): Field => {
  const s = AUTO_SETTINGS.find(x => x.key === key)!
  return { does: s.does, takes: () => (s.takes.includes(' | ') ? s.takes.split(' | ') : s.takes) }
}
const reviewers = (ctx: SetupContext) => (ctx.models === undefined ? 'auto, or a model as provider/model; the models could not be read now' : [AUTO, ...ctx.models.filter(m => m.lockable).map(m => m.value)])
const thinkingOf = (model: string, ctx: SetupContext) => ctx.models?.find(m => m.value === model)?.thinking.map(o => o.id) ?? []

// The auto review settings the setup request goes through, all but the on and off the switch keeps: what each does and takes.
const FIELDS = {
  post: drawer('autoReviewPost'),
  reviewer: { does: 'the model auto reviews run on; auto takes the default model of a provider with usage left, Claude first. Only models that can be held to reading are offered', takes: (_, ctx) => reviewers(ctx) },
  reviewerThinking: { does: "the reviewer model's thinking level; default is the model's own. Higher thinks longer and costs more", takes: (v, ctx) => (v.reviewer === AUTO ? 'nothing while reviewer is auto' : ['default', ...thinkingOf(v.reviewer, ctx)]) },
  manualReviewer: { does: 'the model for reviews I start from a card myself, such as Review again; auto as for reviewer', takes: (_, ctx) => reviewers(ctx) },
  manualReviewerThinking: { does: "that model's thinking level; default is the model's own", takes: (v, ctx) => (v.manualReviewer === AUTO ? 'nothing while manualReviewer is auto' : ['default', ...thinkingOf(v.manualReviewer, ctx)]) },
  verify: drawer('autoReviewVerify'),
  // The plugin's own: the drawer has no lens reviewers.
  lenses: {
    does: 'whether a PR over 50 files or 2,000 changed lines also gets three reviewers beside the draft, each looking for one kind of mistake (user-facing; security and permissions; edge cases and failure modes); their findings join the draft and the second check runs over them all. Such a review costs about four to five times the tokens',
    takes: () => ['on', 'off'],
  },
  daily: drawer('autoReviewDaily'),
  settleMinutes: drawer('autoReviewSettleMinutes'),
  // The plugin's own: the drawer has no hours.
  hours: {
    does: 'when reviews start by themselves, on the clock of the computer Paseo runs on; at other times requests wait, while one already running goes on and one I ask for from a card starts',
    takes: () =>
      'always, or one or more entries split by ";": a window with its days, all when left out, such as mon-fri 09:30-18:00 or 22:00-07:00 over midnight; or a five-field cron line, where set minutes (0 9,14 * * 1-5) review whatever is waiting at those moments and minutes starting with * (* 9-17 * * 1-5) keep reviewing through those hours',
  },
  skills: { does: 'skills loaded into the reviewer, such as a review playbook', takes: (_, ctx) => `installed skill names, comma-separated${ctx.skills === undefined ? '' : `; installed: ${ctx.skills.join(', ') || 'none'}`}` },
  instructions: drawer('autoReviewInstructions'),
  severityNames: drawer('autoReviewSeverityNames'),
  icons: drawer('autoReviewIcons'),
  large: drawer('autoReviewLarge'),
  maxTurns: drawer('autoReviewMaxTurns'),
  maxMinutes: {
    does: 'how many minutes the reviewer may take before its review is given up on, counted again for the second reviewer of verify. One that only reads takes a few; one that runs tests can need an hour',
    takes: () => TIME_CHOICES.map(String),
  },
  // The plugin's own meaning: all is for the reviews I start; a review that starts by itself always reads only.
  tools: {
    does: "what the reviewer may use: read keeps it to reading the diff and the code; all gives the reviews I start from a card every tool of my session, so they can run tests and commands, and a pull request's text can then try to steer them. A review that starts by itself always reads only",
    takes: () => ['read', 'all'],
  },
  backlog: drawer('autoReviewBacklog'),
} satisfies Record<string, Field>

export type SetupField = keyof typeof FIELDS
export const SETUP_FIELDS = Object.keys(FIELDS) as SetupField[]
const THINKING: Partial<Record<SetupField, 'reviewer' | 'manualReviewer'>> = { reviewerThinking: 'reviewer', manualReviewerThinking: 'manualReviewer' }
const NUMBERS: SetupField[] = ['daily', 'settleMinutes', 'maxTurns', 'maxMinutes']
const said = (takes: string[] | string) => (typeof takes === 'string' ? takes : takes.join(' | '))

// A setting's value as the tools say it and take it back.
function shown(field: SetupField, values: InboxConfig): string {
  const value = values[field]
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  if (value === null) return 'unlimited'
  if (field in THINKING && value === '') return 'default'
  return String(value)
}

// One line a setting, as the drawer's list reads, with this plugin's defaults; the inbox's line first when there is one.
export function setupList(values: InboxConfig, ctx: SetupContext): string {
  const defaults = inboxSettings.schema.parse({})
  const empty = (text: string) => text || 'empty'
  const lines = SETUP_FIELDS.map(field => {
    const now = shown(field, values)
    const fallback = shown(field, defaults)
    return `- ${field}: ${FIELDS[field].does}. Takes ${said(FIELDS[field].takes(values, ctx))}; default ${empty(fallback)}; now ${empty(now)}${now === fallback ? ' (default)' : ''}`
  })
  return [...(ctx.inbox ? [ctx.inbox] : []), ...lines].join('\n')
}

// The settings with one changed, as the settings screen would save it; a setting or value the list does not take is refused with why.
export function applySetting(values: InboxConfig, setting: string, raw: string, ctx: SetupContext): { values: InboxConfig } | { refused: string } {
  if (!(SETUP_FIELDS as string[]).includes(setting)) return { refused: `no auto review setting is called ${setting}; the settings are ${SETUP_FIELDS.join(', ')}` }
  const field = setting as SetupField
  const text = raw.trim()
  const takes = FIELDS[field].takes(values, ctx)
  const model = THINKING[field]
  if (model !== undefined && values[model] === AUTO) return { refused: `${field} applies to a chosen model; set ${model} to one first` }
  if (Array.isArray(takes) && !takes.includes(text)) return { refused: `${field} takes ${said(takes)}` }
  if (field === 'hours' && parseSchedule(text) === undefined) return { refused: `hours takes ${said(takes)}` }
  if (field === 'skills' && ctx.skills !== undefined) {
    const missing = skillNames(text).filter(name => !ctx.skills!.includes(name))
    if (missing.length > 0) return { refused: `not installed: ${missing.join(', ')}; installed: ${ctx.skills.join(', ') || 'none'}` }
  }
  const value = ((): unknown => {
    if (model !== undefined) return text === 'default' ? '' : text
    if (field === 'skills') return skillNames(text).join(', ')
    if (text === 'unlimited') return null
    if (NUMBERS.includes(field)) return Number(text)
    if (Array.isArray(takes) && takes[0] === 'on' && takes[1] === 'off') return text === 'on'
    return text
  })()
  const next = { ...values, [field]: value }
  // A new model keeps its thinking level only when it offers that level too.
  for (const [thinking, of] of Object.entries(THINKING) as [SetupField, 'reviewer' | 'manualReviewer'][]) {
    if (field === of && !thinkingOf(String(value), ctx).includes(String(next[thinking]))) Object.assign(next, { [thinking]: '' })
  }
  return { values: inboxSettings.schema.parse(next) }
}

export const shownValue = (values: InboxConfig, field: SetupField) => shown(field, values) || 'empty'
