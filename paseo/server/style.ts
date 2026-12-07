import { type Gh, searchAll } from '../shared/fetch'
import type { Language } from '../shared/i18n'
import type { Pages } from '../shared/pages'
import type { InboxConfig } from '../shared/settings'
import { type GqlReviewed, parseStyle, shouldBuildStyle, STYLE_JQ, STYLE_PRS, STYLE_QUERY, STYLE_RETRY_MS, STYLE_RULES, type StyleFile, stylePrompt, styleQuery, styleRules, styleSamples } from '../shared/style'
import type { Ask } from './ask'

export type StyleDeps = {
  gh: Gh
  ask: Ask
  load: (config: InboxConfig) => Promise<StyleFile | undefined>
  save: (config: InboxConfig, file: StyleFile) => Promise<void>
  now: () => number
  // The language setting as read on this machine, which the description is written in.
  language: (config: InboxConfig) => Language
}

// The drawer's refreshStyle, run after a fetch that read the lists whole: once a week it reads my own comments on the PRs I recently
// reviewed and asks the model to describe how I write, for the auto reviewer's tone. A failure keeps the last description and tries
// again a day later.
export const createStyle = (deps: StyleDeps) => async (config: InboxConfig, env: Record<string, string>) => {
  // Only auto review reads the style, so nothing is learned, and no comment of mine is sent, while it is off.
  if (!config.autoReview) return
  const file = (await deps.load(config)) ?? {}
  if (!shouldBuildStyle(file, deps.now())) return
  try {
    const reviewed: Pages<GqlReviewed> = await searchAll(deps.gh, STYLE_QUERY, { q: styleQuery(config.scope) }, env, STYLE_PRS, STYLE_JQ)
    const samples = styleSamples(reviewed.nodes, reviewed.login ?? '')
    const prompt = stylePrompt(samples)
    if (prompt === undefined) return await deps.save(config, { rules: STYLE_RULES, checkedAt: deps.now(), samples: samples.length })
    const reply = await deps.ask(styleRules(deps.language(config)), prompt)
    const profile = reply === null ? undefined : parseStyle(reply)
    if (profile === undefined) throw new Error(reply === null ? 'no answer' : 'empty reply')
    await deps.save(config, { profile, rules: STYLE_RULES, checkedAt: deps.now(), samples: samples.length })
  } catch (error) {
    console.error('[review-inbox] learning the review style failed:', error instanceof Error ? error.message : String(error))
    await deps.save(config, { ...file, retryAt: deps.now() + STYLE_RETRY_MS }).catch(() => undefined)
  }
}
