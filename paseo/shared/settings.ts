import { defineSettings } from '@getpaseo/plugin'
import { z } from 'zod'

// The mod's options under the same meaning: the search qualifiers every list adds, the gh account to
// read GitHub as (empty: gh's active account), and auto review's switch, reviewer, daily limit, wait, skills,
// what a finished review becomes, the second reviewer, my own words to the reviewer and the severity names.
export const inboxSettings = defineSettings({
  id: 'inbox',
  scope: 'host',
  version: 1,
  schema: z.object({
    scope: z.string().default(''),
    // The mod's reviewScope: more qualifiers for the review requests alone.
    reviewScope: z.string().default(''),
    // The mod's defaultSearch: the text the desk's search box starts with each time the inbox's screen opens.
    defaultSearch: z.string().default(''),
    githubUser: z.string().default(''),
    autoReview: z.boolean().default(false),
    // Paseo's provider/model, e.g. claude/claude-opus-5-5; auto review runs on Claude only.
    reviewer: z.string().default('claude/claude-sonnet-5-5'),
    // Reviews started a day; null has no limit.
    daily: z.number().int().min(0).nullable().default(5),
    settleMinutes: z.number().int().min(0).default(30),
    skills: z.string().default(''),
    // The mod's autoReviewPost: my pending review, posted as a comment, or posted with the verdict it suggests.
    post: z.enum(['pending', 'comment', 'verdict']).default('pending'),
    // The mod's autoReviewVerify: a second reviewer checks a draft's findings against the code before it is stored.
    verify: z.boolean().default(false),
    instructions: z.string().default(''),
    // The mod's autoReviewLarge and autoReviewBacklog: PRs past the size limits, and requests from before auto review was on, start by themselves.
    large: z.boolean().default(true),
    backlog: z.boolean().default(true),
    // The mod's autoReviewMaxTurns: the turns the reviewer may take before it must answer.
    maxTurns: z.number().int().min(1).default(40),
    // The mod's autoReviewTools: read holds the reviewer to the run folder's files; all starts it with the person's own setup.
    tools: z.enum(['read', 'all']).default('read'),
    // Four names, blocker to nit, comma-separated; empty keeps the language's own.
    severityNames: z.string().default(''),
    // The mod's unchangedRerequests: a request again on the very commit I reviewed.
    unchangedRerequests: z.enum(['show', 'quiet', 'hide']).default('show'),
    // The mod's directActions: cards get buttons that write to GitHub themselves, as the gh account above.
    directActions: z.boolean().default(false),
    // The mod's reviewSkill: a skill Review with Claude asks Claude to review with; read through parseReviewSkill, so a leading slash is fine.
    reviewSkill: z.string().default(''),
    // The mod's mergeApprover and mergeDoorLabel: the merge rule in docs/merge-rule.md.
    approver: z.string().default(''),
    doorLabel: z.string().default(''),
    // The mod's refreshMinutes: minutes between fetches from GitHub, one of 5, 10, 15, 30 or 60.
    refreshMinutes: z.number().int().min(5).default(10),
    // The mod's repoPaths: where work on each repository happens, `owner/repo=path` or `owner/*=path/*`, comma-separated; read through parseRepoPaths.
    repoPaths: z.string().default(''),
    // The mod's motion: off stops the panel's animations; auto stops them while the system's Reduce Motion is on.
    motion: z.enum(['auto', 'off']).default('auto'),
    // The card parts I turned off with the panel's display button; read through parseHidden, so a later release's part never fails the settings.
    hidden: z.array(z.string()).default([]),
  }),
})

export type InboxConfig = z.output<typeof inboxSettings.schema>
export const DEFAULT_CONFIG: InboxConfig = inboxSettings.schema.parse({})
