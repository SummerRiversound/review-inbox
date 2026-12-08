import { AUTO_SETTINGS, type AutoSettingKey } from './autoreview'
import { AUTO } from './models'
import { type InboxConfig, inboxSettings, REVIEWERS } from './settings'

// The drawer's two settings tools, as the person's agents get them in Paseo, and as the setup request names them.
export const SETTING_TOOLS = { list: 'auto_review_settings', set: 'set_auto_review_setting' } as const

// The auto review settings the setup request walks through, by their field in the plugin's settings, all but the on and off
// the switch keeps. Each says what it does and takes in the drawer's words.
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
// What each takes, in the drawer's words and choices: the settings screen offers the same.
// The reviewer also takes auto, the plugin's own: a Claude default with usage left.
const takesOf = (field: SetupField) => (field === 'reviewer' ? `${AUTO} | ${drawer(field).takes}` : drawer(field).takes)
const choicesOf = (field: SetupField) => (takesOf(field).includes(' | ') ? takesOf(field).split(' | ') : undefined)

// A setting's value as the tools say it and take it back; the reviewer by the drawer's name for it.
function shown(field: SetupField, values: InboxConfig): string {
  const value = values[field]
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  if (value === null) return 'unlimited'
  if (field === 'reviewer') return Object.entries(REVIEWERS).find(([, v]) => v === value)?.[0] ?? String(value)
  return String(value)
}

// One line a setting, as the drawer's list reads, with this plugin's defaults.
export function setupList(values: InboxConfig): string {
  const defaults = inboxSettings.schema.parse({})
  const empty = (text: string) => text || 'empty'
  return SETUP_FIELDS.map(field => {
    const now = shown(field, values)
    const fallback = shown(field, defaults)
    return `- ${field}: ${drawer(field).does}. Takes ${takesOf(field)}; default ${empty(fallback)}; now ${empty(now)}${now === fallback ? ' (default)' : ''}`
  }).join('\n')
}

const NUMBERS: SetupField[] = ['daily', 'settleMinutes', 'maxTurns']

// The settings with one changed, as the settings screen would save it; a setting or value the list does not take is refused with why.
export function applySetting(values: InboxConfig, setting: string, raw: string): { values: InboxConfig } | { refused: string } {
  if (!(SETUP_FIELDS as string[]).includes(setting)) return { refused: `no auto review setting is called ${setting}; the settings are ${SETUP_FIELDS.join(', ')}` }
  const field = setting as SetupField
  const text = raw.trim()
  const choices = choicesOf(field)
  if (choices && !choices.includes(text)) return { refused: `${field} takes ${takesOf(field)}` }
  const value = ((): unknown => {
    if (field === 'reviewer') return text === AUTO ? AUTO : REVIEWERS[text as keyof typeof REVIEWERS]
    if (text === 'unlimited') return null
    if (NUMBERS.includes(field)) return Number(text)
    if (choices?.length === 2 && choices[0] === 'on') return text === 'on'
    return text
  })()
  return { values: inboxSettings.schema.parse({ ...values, [field]: value }) }
}

export const shownValue = (values: InboxConfig, field: SetupField) => shown(field, values) || 'empty'
