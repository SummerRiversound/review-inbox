import { AUTO_SETTINGS, type AutoSettingKey } from './autoreview'
import { type InboxConfig, inboxSettings } from './settings'

// The drawer's two settings tools, as the person's agents get them in Paseo, and as the setup request names them.
export const SETTING_TOOLS = { list: 'auto_review_settings', set: 'set_auto_review_setting' } as const

// The auto review settings the setup request walks through, by their field in the plugin's settings, all but the on and off
// the switch keeps. Each says what it does in the drawer's words, except the reviewer, which is Paseo's provider and model.
const DRAWER_KEY = {
  post: 'autoReviewPost',
  reviewer: 'autoReviewModel',
  verify: 'autoReviewVerify',
  daily: 'autoReviewDaily',
  settleMinutes: 'autoReviewSettleMinutes',
  skills: 'autoReviewSkills',
  instructions: 'autoReviewInstructions',
  severityNames: 'autoReviewSeverityNames',
  large: 'autoReviewLarge',
  maxTurns: 'autoReviewMaxTurns',
  tools: 'autoReviewTools',
  backlog: 'autoReviewBacklog',
} as const satisfies Record<string, AutoSettingKey>
export type SetupField = keyof typeof DRAWER_KEY
export const SETUP_FIELDS = Object.keys(DRAWER_KEY) as SetupField[]

const drawer = (field: SetupField) => AUTO_SETTINGS.find(s => s.key === DRAWER_KEY[field])!
// What each takes as the settings screen accepts it: the screen's choices, or what its field reads.
const TAKES: Partial<Record<SetupField, string>> = {
  reviewer: 'a Paseo provider/model on Claude, such as claude/claude-sonnet-5-5 or claude/claude-opus-5-5',
  daily: 'a whole number from 0, or unlimited',
  settleMinutes: 'a whole number of minutes from 0',
}
const DOES: Partial<Record<SetupField, string>> = {
  reviewer: 'the Paseo provider and model the reviewer runs on; auto review runs only on Claude models, and opus reviews deeper and costs more',
}
const doesOf = (field: SetupField) => DOES[field] ?? drawer(field).does
const takesOf = (field: SetupField) => TAKES[field] ?? drawer(field).takes
const choicesOf = (field: SetupField) => (field in TAKES || !takesOf(field).includes(' | ') ? undefined : takesOf(field).split(' | '))

// A setting's value as the tools say it and take it back.
function shown(field: SetupField, values: InboxConfig): string {
  const value = values[field]
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  if (value === null) return 'unlimited'
  return String(value)
}

// One line a setting, as the drawer's list reads, with this plugin's defaults.
export function setupList(values: InboxConfig): string {
  const defaults = inboxSettings.schema.parse({})
  const empty = (text: string) => text || 'empty'
  return SETUP_FIELDS.map(field => {
    const now = shown(field, values)
    const fallback = shown(field, defaults)
    return `- ${field}: ${doesOf(field)}. Takes ${takesOf(field)}; default ${empty(fallback)}; now ${empty(now)}${now === fallback ? ' (default)' : ''}`
  }).join('\n')
}

const whole = (text: string) => (/^\d+$/.test(text) ? Number(text) : undefined)

// The settings with one changed, as the settings screen would save it; a setting or value the list does not take is refused with why.
export function applySetting(values: InboxConfig, setting: string, raw: string): { values: InboxConfig } | { refused: string } {
  if (!(SETUP_FIELDS as string[]).includes(setting)) return { refused: `no auto review setting is called ${setting}; the settings are ${SETUP_FIELDS.join(', ')}` }
  const field = setting as SetupField
  const text = raw.trim()
  const choices = choicesOf(field)
  if (choices && !choices.includes(text)) return { refused: `${field} takes ${takesOf(field)}` }
  const value = ((): unknown => {
    if (choices) return choices.length === 2 && choices[0] === 'on' ? text === 'on' : field === 'maxTurns' ? Number(text) : text
    // The screen reads an empty limit as none and an empty wait as 0, and keeps the reviewer when its field is emptied.
    if (field === 'daily') return text === '' || text === 'unlimited' ? null : whole(text)
    if (field === 'settleMinutes') return text === '' ? 0 : whole(text)
    if (field === 'reviewer') return text || undefined
    return text
  })()
  if (value === undefined) return { refused: `${field} takes ${takesOf(field)}` }
  const next = inboxSettings.schema.safeParse({ ...values, [field]: value })
  return next.success ? { values: next.data } : { refused: `${field} takes ${takesOf(field)}` }
}

export const shownValue = (values: InboxConfig, field: SetupField) => shown(field, values) || 'empty'
