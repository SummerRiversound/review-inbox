import { defineSettings } from '@getpaseo/plugin'
import { z } from 'zod'
import { LANGUAGES } from './i18n'
import { AUTO } from './models'

// The drawer's fixed choices. A stored value that is not one of them reads as the default, as the drawer's /config only offers these.
export const REFRESH_CHOICES = [5, 10, 15, 30, 60] as const
export const TURN_CHOICES = [40, 60, 80, 120] as const
export const TIME_CHOICES = [30, 60, 90, 120] as const
// null has no limit, the drawer's `unlimited`.
export const DAILY_CHOICES = [3, 5, 10, 20, null] as const
export const SETTLE_CHOICES = [0, 10, 30, 60, 120] as const
export const HOUR_CHOICES = Array.from({ length: 24 }, (_, hour) => hour)
export const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`
// The hours setting, `9-18` or `22-7` over midnight, as whole hours; undefined for always and for anything that is not two different hours.
export function parseHours(text: string): { from: number; to: number } | undefined {
  const [, from, to] = (/^(\d{1,2})-(\d{1,2})$/.exec(text) ?? []).map(Number)
  return from === undefined || to === undefined || from > 23 || to > 23 || from === to ? undefined : { from, to }
}
export const isHours = (text: string) => text === 'always' || parseHours(text) !== undefined
// The drawer's autoReviewModel choices, as the Paseo provider/model each runs on.
export const REVIEWERS = { sonnet: 'claude/sonnet', opus: 'claude/opus' } as const
export const LANGUAGE_CHOICES = ['auto', ...LANGUAGES] as const
const oneOf = <T extends string | number | null>(choices: readonly T[], fallback: T) =>
  z.custom<T>(value => (choices as readonly unknown[]).includes(value)).catch(fallback)

// The skills setting as names: comma-separated, a leading slash dropped, each once.
export const skillNames = (text: string) => [...new Set(text.split(',').map(s => s.trim().replace(/^\/+/, '')).filter(Boolean))]

// The mod's options under the same meaning: the search qualifiers every list adds, the gh account to
// read GitHub as (empty: gh's active account), and auto review's switch, reviewer, daily limit, wait, skills,
// what a finished review becomes, the second reviewer, my own words to the reviewer and the severity names.
export const inboxSettings = defineSettings({
  id: 'inbox',
  scope: 'host',
  version: 2,
  // Version 1 stored reviewSkill under the name it has again, so its values read as they are.
  migrate: values => values,
  schema: z.object({
    scope: z.string().default(''),
    // The mod's reviewScope: more qualifiers for the review requests alone.
    reviewScope: z.string().default(''),
    // The mod's defaultSearch: the text the desk's search box starts with each time the inbox's screen opens.
    defaultSearch: z.string().default(''),
    githubUser: z.string().default(''),
    // The mod's language: what summaries, the review style and auto reviews are written in; auto follows Claude Code's language, then the locale.
    language: oneOf(LANGUAGE_CHOICES, 'auto'),
    autoReview: z.boolean().default(false),
    // The reviewer of a review that starts by itself, as Paseo's provider/model, a Claude model, or auto: a Claude default with usage left.
    // A model it does not offer is refused by name when a review starts.
    reviewer: z.string().regex(/^(auto|[^/]+\/.+)$/).catch(AUTO),
    // Its thinking level, one its model offers; empty keeps the model's own, and auto always does.
    reviewerThinking: z.string().default(''),
    // The reviewer of a review I started from the card for its head: any model that can be held to reading, Codex too, or auto.
    manualReviewer: z.string().regex(/^(auto|[^/]+\/.+)$/).catch(AUTO),
    manualReviewerThinking: z.string().default(''),
    // The agent opened for a request no open agent can take, as provider/model; auto (or empty) starts it as my latest agent runs.
    agentModel: z.string().default(AUTO),
    agentThinking: z.string().default(''),
    // Reviews started a day; null has no limit.
    daily: oneOf<number | null>(DAILY_CHOICES, 5),
    settleMinutes: oneOf<number>(SETTLE_CHOICES, 30),
    // The plugin's own: the hours, on the daemon machine's clock, in which reviews start by themselves; always has none.
    hours: z.string().refine(isHours).catch('always'),
    // Auto review skills, comma-separated: auto reviews copy them into the run folder.
    skills: z.string().default(''),
    // The mod's reviewSkill: skills Review with Claude names in its request, comma-separated; empty asks for a plain review.
    reviewSkill: z.string().default(''),
    // The mod's autoReviewPost: my pending review, posted as a comment, or posted with the verdict it suggests.
    post: z.enum(['pending', 'comment', 'verdict']).default('pending'),
    // The mod's autoReviewVerify: a second reviewer checks a draft's findings against the code before it is stored.
    verify: z.boolean().default(false),
    // The plugin's own: a pull request over the large threshold also gets three lens reviewers beside the draft, each looking for one kind
    // of mistake, whose findings join the draft's before the second check.
    lenses: z.boolean().default(false),
    instructions: z.string().default(''),
    // The mod's autoReviewLarge and autoReviewBacklog: PRs past the size limits, and requests from before auto review was on, start by themselves.
    large: z.boolean().default(true),
    backlog: z.boolean().default(true),
    // The mod's autoReviewMaxTurns: the turns the reviewer may take before it must answer.
    maxTurns: oneOf<number>(TURN_CHOICES, 40),
    // Minutes a reviewer may take before its review is given up on; a second reviewer that checks the draft gets as many again.
    maxMinutes: oneOf<number>(TIME_CHOICES, 60),
    // The mod's autoReviewTools: read holds the reviewer to the run folder's files; all starts it with the person's own setup for a review
    // started from the card for its head. A review that starts by itself always reads only. A stored always, every tool for every review,
    // which earlier releases offered, reads as all: the nearest choice left, never one that quietly takes away what I chose.
    tools: z.preprocess(value => (value === 'always' ? 'all' : value), z.enum(['read', 'all']).default('read')),
    // A run with every tool starts in the mode that asks nothing (Claude bypassPermissions, Codex full-access), set only once I agree;
    // off, it asks, and with nobody to answer, only what my own settings already allow runs.
    skipApprovals: z.boolean().default(false),
    // Four names, blocker to nit, comma-separated; empty keeps the language's own.
    severityNames: z.string().default(''),
    // Rule files on this machine, comma-separated (~ is my home), copied into each auto review's run folder for the reviewer to hold the change to.
    ruleFiles: z.string().default(''),
    // The mod's unchangedRerequests: a request again on the very commit I reviewed.
    unchangedRerequests: z.enum(['show', 'quiet', 'hide']).default('show'),
    // The mod's directActions: cards get buttons that write to GitHub themselves, as the gh account above.
    directActions: z.boolean().default(false),
    // The mod's refreshMinutes: minutes between fetches from GitHub, one of 5, 10, 15, 30 or 60.
    refreshMinutes: oneOf<number>(REFRESH_CHOICES, 10),
    // The mod's repoPaths: where work on each repository happens, `owner/repo=path` or `owner/*=path/*`, comma-separated; read through parseRepoPaths.
    repoPaths: z.string().default(''),
    // The card parts I turned off with the panel's display button; read through parseHidden, so a later release's part never fails the settings.
    hidden: z.array(z.string()).default([]),
    // The Check suggestions I dismissed, each keyed by the situation it was made in (see shared/checks), so a changed one comes back.
    dismissedChecks: z.array(z.string()).default([]),
  }),
})

export type InboxConfig = z.output<typeof inboxSettings.schema>
export const DEFAULT_CONFIG: InboxConfig = inboxSettings.schema.parse({})
