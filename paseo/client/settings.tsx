import { type PluginSurfaceProps, useSettings } from '@getpaseo/plugin/client'
import { Loading, SettingsAction, SettingsCard, SettingsInput, SettingsRow, SettingsSection, SettingsSelect, SettingsSwitch } from '@getpaseo/plugin/client/ui'
import { useState } from 'react'
import { Text } from 'react-native'
import { builtInButtons, crowdedScopes, errorText, mergeById, VARIABLES } from '../shared/actions'
import type { Language } from '../shared/i18n'
import { isClaude, type ModelChoice, resolveThinking } from '../shared/models'
import { DAILY_CHOICES, DEFAULT_CONFIG, type InboxConfig, inboxSettings, LANGUAGE_CHOICES, REFRESH_CHOICES, SETTLE_CHOICES, TURN_CHOICES } from '../shared/settings'
import { SETTING_TOOLS } from '../shared/setup'
import { onNewLine, useFill } from './fill'
import { useButtons } from './inbox'
import { useMessages } from './messages'
import { useModelChoices } from './models'

// The languages by their own names, as the panel's language list reads.
const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', ko: '한국어', ja: '日本語', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', es: 'Español', 'pt-BR': 'Português (Brasil)', de: 'Deutsch', fr: 'Français' }
type TextKey = 'scope' | 'reviewScope' | 'defaultSearch' | 'githubUser' | 'skills' | 'instructions' | 'severityNames' | 'approver' | 'doorLabel' | 'reviewSkill' | 'repoPaths'

// As the drawer's /config: a choice or a switch applies at once. A text field waits for Save, as Paseo's field reports each keystroke and
// a half-typed scope or account would start a fetch of its own.
export function InboxSettings({ theme }: PluginSurfaceProps) {
  const { m, t } = useMessages()
  const state = useSettings(inboxSettings)
  const fill = useFill()
  const models = useModelChoices()
  const [draft, setDraft] = useState<Partial<Record<TextKey, string>>>({})
  if (state.status === 'loading') return <Loading />
  if (state.status !== 'ready') return <Text style={{ color: theme.colors.statusDanger }}>{state.error}</Text>
  const v = state.values
  const text = (key: TextKey) => (draft[key] ?? v[key]).trim()
  const next: InboxConfig = { ...v, ...Object.fromEntries((Object.keys(draft) as TextKey[]).map(key => [key, text(key)])) }
  const set = (key: TextKey) => (value: string) => setDraft(d => ({ ...d, [key]: value }))
  const apply = <K extends keyof InboxConfig>(key: K) => (value: InboxConfig[K]) => void state.save({ ...v, [key]: value }, state.revision)
  // A choice as the drawer's select shows it: the default marked so.
  const options = <T,>(choices: readonly T[], fallback: T, label: (value: T) => string = String) =>
    choices.map(value => ({ value: String(value), label: value === fallback ? m.auto.byDefault(label(value)) : label(value) }))
  const number = (key: 'refreshMinutes' | 'settleMinutes' | 'maxTurns') => (value: string) => apply(key)(Number(value))
  const flag = (key: 'autoReview' | 'verify' | 'large' | 'backlog' | 'directActions') => (value: boolean) => apply(key)(value)
  // A model menu from what the daemon offers now, the default marked; a stored model it no longer offers stays listed as such.
  const listed = models.data ?? []
  const modelOptions = (choices: ModelChoice[], saved: string, fallback: string) => {
    const options = choices.map(c => ({ value: c.value, label: c.value === fallback ? m.auto.byDefault(c.label) : c.label }))
    return !saved || choices.some(c => c.value === saved) ? options : [{ value: saved, label: models.isLoading ? saved : t('settings.notOffered', { name: saved }) }, ...options]
  }
  // A thinking menu for the model picked, shown only when the model has levels; empty keeps the model's own.
  const thinkingRow = (label: string, value: string, model: string, save: (thinking: string) => void) => {
    const choice = listed.find(c => c.value === model)
    if (!choice || choice.thinking.length === 0) return null
    const own = choice.thinking.find(o => o.id === choice.defaultThinking)?.label
    return (
      <SettingsSelect label={label} value={resolveThinking(value, choice)}
        options={[{ value: '', label: own ? `${t('settings.thinkingDefault')} (${own})` : t('settings.thinkingDefault') }, ...choice.thinking.map(o => ({ value: o.id, label: o.label }))]}
        onValueChange={save} />
    )
  }
  // A new model keeps the thinking level only where it offers it.
  const pickModel = (model: 'reviewer' | 'agentModel', thinking: 'reviewerThinking' | 'agentThinking') => (value: string) =>
    void state.save({ ...v, [model]: value, [thinking]: resolveThinking(v[thinking], listed.find(c => c.value === value)) }, state.revision)
  return (
    <>
      <SettingsSection title={t('settings.title')}>
        <SettingsCard>
          <SettingsInput label={t('settings.scope')} hint={t('settings.scopeHint')} initialValue={v.scope} placeholder="org:my-org" onChangeText={set('scope')} />
          <SettingsInput label={t('settings.reviewScope')} hint={t('settings.reviewScopeHint')} initialValue={v.reviewScope} placeholder="-label:wip" onChangeText={set('reviewScope')} />
          <SettingsInput label={t('settings.defaultSearch')} hint={t('settings.defaultSearchHint')} initialValue={v.defaultSearch} placeholder="acme/api" onChangeText={set('defaultSearch')} />
          <SettingsInput label={t('settings.account')} hint={t('settings.accountHint')} initialValue={v.githubUser} onChangeText={set('githubUser')} />
          <SettingsSelect
            label={t('settings.refreshMinutes')}
            hint={t('settings.refreshMinutesHint')}
            value={String(v.refreshMinutes)}
            options={options(REFRESH_CHOICES, DEFAULT_CONFIG.refreshMinutes)}
            onValueChange={number('refreshMinutes')}
          />
          <SettingsInput label={t('settings.repoPaths')} hint={t('settings.repoPathsHint')} initialValue={v.repoPaths} placeholder="my-org/*=~/code/*" onChangeText={set('repoPaths')} />
          <SettingsSelect
            label={t('settings.unchanged')}
            hint={t('settings.unchangedHint')}
            value={v.unchangedRerequests}
            options={[
              { value: 'show', label: t('settings.unchangedShow') },
              { value: 'quiet', label: t('settings.unchangedQuiet') },
              { value: 'hide', label: t('settings.unchangedHide') },
            ]}
            onValueChange={apply('unchangedRerequests')}
          />
          <SettingsInput label={t('settings.approver')} hint={t('settings.approverHint')} initialValue={v.approver} onChangeText={set('approver')} />
          <SettingsInput label={t('settings.doorLabel')} hint={t('settings.doorLabelHint')} initialValue={v.doorLabel} placeholder="Door:" onChangeText={set('doorLabel')} />
          <SettingsInput label={t('settings.reviewSkill')} hint={t('settings.reviewSkillHint')} initialValue={v.reviewSkill} placeholder="my-review" onChangeText={set('reviewSkill')} />
          <SettingsSwitch label={t('settings.directActions')} hint={t('settings.directActionsHint')} value={v.directActions} onValueChange={flag('directActions')} />
          <SettingsSelect
            label={t('settings.language')}
            hint={t('settings.languageHint')}
            value={v.language}
            options={options(LANGUAGE_CHOICES, DEFAULT_CONFIG.language, value => (value === 'auto' ? value : LANGUAGE_NAMES[value]))}
            onValueChange={apply('language')}
          />
          <SettingsSelect
            label={t('settings.motion')}
            hint={t('settings.motionHint')}
            value={v.motion}
            options={[
              { value: 'auto', label: t('settings.motionAuto') },
              { value: 'off', label: t('settings.motionOff') },
            ]}
            onValueChange={apply('motion')}
          />
        </SettingsCard>
      </SettingsSection>
      <ButtonsSection />
      <SettingsSection title={t('settings.agentSection')}>
        <SettingsCard>
          <SettingsSelect label={t('settings.agentModel')} hint={t('settings.agentModelHint')} value={v.agentModel}
            options={[{ value: '', label: m.auto.byDefault(t('settings.agentLatest')) }, ...modelOptions(listed, v.agentModel, '')]} onValueChange={pickModel('agentModel', 'agentThinking')} />
          {v.agentModel ? thinkingRow(t('settings.agentThinking'), v.agentThinking, v.agentModel, apply('agentThinking')) : null}
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t('settings.auto')}>
        <SettingsCard>
          <SettingsSwitch label={t('settings.autoOn')} hint={t('settings.autoHint')} value={v.autoReview} onValueChange={flag('autoReview')} />
          <SettingsSelect label={t('settings.reviewer')} hint={t('settings.reviewerHint')} value={v.reviewer} options={modelOptions(listed.filter(c => isClaude(c.provider)), v.reviewer, DEFAULT_CONFIG.reviewer)} onValueChange={pickModel('reviewer', 'reviewerThinking')} />
          {thinkingRow(t('settings.reviewerThinking'), v.reviewerThinking, v.reviewer, apply('reviewerThinking'))}
          <SettingsSelect
            label={t('settings.daily')}
            hint={m.auto.settingHelp.autoReviewDaily}
            value={String(v.daily)}
            options={options(DAILY_CHOICES, DEFAULT_CONFIG.daily, value => (value === null ? t('status.noLimit') : String(value)))}
            onValueChange={value => apply('daily')(value === 'null' ? null : Number(value))}
          />
          <SettingsSelect label={t('settings.settle')} hint={t('settings.settleHint')} value={String(v.settleMinutes)} options={options(SETTLE_CHOICES, DEFAULT_CONFIG.settleMinutes)} onValueChange={number('settleMinutes')} />
          <SettingsInput label={t('settings.skills')} hint={t('settings.skillsHint')} initialValue={v.skills} onChangeText={set('skills')} />
          <SettingsSelect
            label={t('settings.post')}
            hint={t('settings.postHint')}
            value={v.post}
            options={[
              { value: 'pending', label: t('settings.postPending') },
              { value: 'comment', label: t('settings.postComment') },
              { value: 'verdict', label: t('settings.postVerdict') },
            ]}
            onValueChange={apply('post')}
          />
          <SettingsSwitch label={t('settings.verify')} hint={t('settings.verifyHint')} value={v.verify} onValueChange={flag('verify')} />
          <SettingsInput label={t('settings.instructions')} hint={t('settings.instructionsHint')} initialValue={v.instructions} onChangeText={set('instructions')} />
          <SettingsInput label={t('settings.severityNames')} hint={t('settings.severityNamesHint')} initialValue={v.severityNames} onChangeText={set('severityNames')} />
          <SettingsSwitch label={m.auto.settingNames.autoReviewLarge} hint={m.auto.settingHelp.autoReviewLarge} value={v.large} onValueChange={flag('large')} />
          <SettingsSwitch label={m.auto.settingNames.autoReviewBacklog} hint={m.auto.settingHelp.autoReviewBacklog} value={v.backlog} onValueChange={flag('backlog')} />
          <SettingsSelect
            label={m.auto.settingNames.autoReviewMaxTurns}
            hint={m.auto.settingHelp.autoReviewMaxTurns}
            value={String(v.maxTurns)}
            options={options(TURN_CHOICES, DEFAULT_CONFIG.maxTurns)}
            onValueChange={number('maxTurns')}
          />
          <SettingsSelect
            label={m.auto.settingNames.autoReviewTools}
            hint={t('settings.toolsHint')}
            value={v.tools}
            options={[
              { value: 'read', label: t('settings.toolsRead') },
              { value: 'all', label: t('settings.toolsAll') },
            ]}
            onValueChange={apply('tools')}
          />
          {/* The drawer's Set up with Claude: the agent on screen goes through these settings with me and saves what I choose. */}
          <SettingsAction label={m.auto.setupWithClaude} hint={t('auto.setupHint')} actionLabel={t('auto.setupAction')} onPress={() => fill(d => onNewLine(d, m.prompt.autoSetup(SETTING_TOOLS.list, SETTING_TOOLS.set)))} />
        </SettingsCard>
      </SettingsSection>
      <SettingsAction
        label=""
        hint={t('settings.saveHint')}
        actionLabel={t('settings.save')}
        error={state.saveError}
        disabled={state.saving || JSON.stringify(next) === JSON.stringify(v)}
        onPress={() => void state.save(next, state.revision).then(ok => ok && setDraft({}))}
      />
    </>
  )
}

// The drawer's /review-inbox buttons: where my buttons file is on the daemon machine, what it holds, each entry left out with its reason,
// and Add a button and Add a saved search, which ask the agent on screen to write one with me.
function ButtonsSection() {
  const { m, t } = useMessages()
  const buttons = useButtons()
  const fill = useFill()
  if (buttons.data === undefined) {
    return buttons.isPending ? <Loading /> : <SettingsSection title={t('buttons.title')}><SettingsCard><SettingsRow label={t('buttons.failed', { message: buttons.error instanceof Error ? buttons.error.message : String(buttons.error) })} /></SettingsCard></SettingsSection>
  }
  const { path, actions } = buttons.data
  const isEmpty = actions.buttons.length + actions.groups.length + actions.errors.length === 0
  const problems = [
    ...actions.errors.map(error => errorText(error, m)),
    ...crowdedScopes(mergeById(builtInButtons(m), actions.buttons)).map(([scope, n]) => m.buttons.tooMany(n, m.buttons.scopes[scope])),
  ]
  return (
    <SettingsSection title={t('buttons.title')}>
      <SettingsCard>
        <SettingsRow label={m.buttons.file(path)} hint={isEmpty ? m.buttons.none : m.buttons.counts(actions.buttons.length, actions.groups.length)} error={problems.length > 0 ? problems.join('\n') : null} />
        <SettingsAction label={t('buttons.add')} hint={t('buttons.addHint')} actionLabel={t('buttons.addAction')} onPress={() => fill(d => onNewLine(d, m.prompt.addButton(path, VARIABLES.join(', '))))} />
        <SettingsAction label={t('buttons.addSearch')} hint={t('buttons.addSearchHint')} actionLabel={t('buttons.addAction')} onPress={() => fill(d => onNewLine(d, m.prompt.addGroup(path)))} />
      </SettingsCard>
    </SettingsSection>
  )
}
