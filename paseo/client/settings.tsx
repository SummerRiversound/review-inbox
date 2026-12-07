import { type PluginSurfaceProps, useSettings } from '@getpaseo/plugin/client'
import { Loading, SettingsAction, SettingsCard, SettingsInput, SettingsSection, SettingsSelect, SettingsSwitch } from '@getpaseo/plugin/client/ui'
import { useState } from 'react'
import { Text } from 'react-native'
import { type InboxConfig, inboxSettings } from '../shared/settings'
import { useMessages } from './messages'

// A whole number of 0 or more; empty is `empty`, anything else undefined.
const wholeOr = <T,>(text: string, empty: T): number | T | undefined => {
  if (text.trim() === '') return empty
  const n = Number(text)
  return Number.isInteger(n) && n >= 0 ? n : undefined
}

// The mod's autoReviewMaxTurns choices.
const TURNS = ['40', '60', '80', '120']

export function InboxSettings({ theme }: PluginSurfaceProps) {
  const { m, t } = useMessages()
  const state = useSettings(inboxSettings)
  const [draft, setDraft] = useState<Partial<Record<keyof InboxConfig, string | boolean>>>({})
  if (state.status === 'loading') return <Loading />
  if (state.status !== 'ready') return <Text style={{ color: theme.colors.statusDanger }}>{state.error}</Text>
  const v = state.values
  const text = (key: 'scope' | 'reviewScope' | 'githubUser' | 'reviewer' | 'skills' | 'instructions' | 'severityNames' | 'approver' | 'doorLabel') => String(draft[key] ?? v[key]).trim()
  const daily = wholeOr(String(draft.daily ?? v.daily ?? ''), null)
  const settle = wholeOr(String(draft.settleMinutes ?? v.settleMinutes), 0)
  const flag = (key: 'autoReview' | 'verify' | 'large' | 'backlog' | 'directActions') => (draft[key] === undefined ? v[key] : draft[key] === true)
  const post = (draft.post ?? v.post) as InboxConfig['post']
  const unchanged = (draft.unchangedRerequests ?? v.unchangedRerequests) as InboxConfig['unchangedRerequests']
  const turns = String(draft.maxTurns ?? v.maxTurns)
  const tools = (draft.tools ?? v.tools) as InboxConfig['tools']
  const next: InboxConfig | undefined =
    daily === undefined || settle === undefined
      ? undefined
      : {
          scope: text('scope'),
          reviewScope: text('reviewScope'),
          githubUser: text('githubUser'),
          autoReview: flag('autoReview'),
          reviewer: text('reviewer') || v.reviewer,
          daily,
          settleMinutes: settle,
          skills: text('skills'),
          post,
          verify: flag('verify'),
          instructions: text('instructions'),
          severityNames: text('severityNames'),
          large: flag('large'),
          backlog: flag('backlog'),
          maxTurns: Number(turns),
          tools,
          unchangedRerequests: unchanged,
          approver: text('approver'),
          doorLabel: text('doorLabel'),
          directActions: flag('directActions'),
          hidden: v.hidden,
        }
  const set = (key: keyof InboxConfig) => (value: string | boolean) => setDraft(d => ({ ...d, [key]: value }))
  return (
    <>
      <SettingsSection title={t('settings.title')}>
        <SettingsCard>
          <SettingsInput label={t('settings.scope')} hint={t('settings.scopeHint')} initialValue={v.scope} placeholder="org:my-org" onChangeText={set('scope')} />
          <SettingsInput label={t('settings.reviewScope')} hint={t('settings.reviewScopeHint')} initialValue={v.reviewScope} placeholder="-label:wip" onChangeText={set('reviewScope')} />
          <SettingsInput label={t('settings.account')} hint={t('settings.accountHint')} initialValue={v.githubUser} onChangeText={set('githubUser')} />
          <SettingsSelect
            label={t('settings.unchanged')}
            hint={t('settings.unchangedHint')}
            value={unchanged}
            options={[
              { value: 'show', label: t('settings.unchangedShow') },
              { value: 'quiet', label: t('settings.unchangedQuiet') },
              { value: 'hide', label: t('settings.unchangedHide') },
            ]}
            onValueChange={set('unchangedRerequests')}
          />
          <SettingsInput label={t('settings.approver')} hint={t('settings.approverHint')} initialValue={v.approver} onChangeText={set('approver')} />
          <SettingsInput label={t('settings.doorLabel')} hint={t('settings.doorLabelHint')} initialValue={v.doorLabel} placeholder="Door:" onChangeText={set('doorLabel')} />
          <SettingsSwitch label={t('settings.directActions')} hint={t('settings.directActionsHint')} value={flag('directActions')} onValueChange={set('directActions')} />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t('settings.auto')}>
        <SettingsCard>
          <SettingsSwitch label={t('settings.autoOn')} hint={t('settings.autoHint')} value={flag('autoReview')} onValueChange={set('autoReview')} />
          <SettingsInput label={t('settings.reviewer')} hint={t('settings.reviewerHint')} initialValue={v.reviewer} onChangeText={set('reviewer')} />
          <SettingsInput label={t('settings.daily')} hint={t('settings.dailyHint')} error={daily === undefined ? t('settings.invalidNumber') : null} initialValue={v.daily === null ? '' : String(v.daily)} onChangeText={set('daily')} />
          <SettingsInput label={t('settings.settle')} hint={t('settings.settleHint')} error={settle === undefined ? t('settings.invalidNumber') : null} initialValue={String(v.settleMinutes)} onChangeText={set('settleMinutes')} />
          <SettingsInput label={t('settings.skills')} hint={t('settings.skillsHint')} initialValue={v.skills} onChangeText={set('skills')} />
          <SettingsSelect
            label={t('settings.post')}
            hint={t('settings.postHint')}
            value={post}
            options={[
              { value: 'pending', label: t('settings.postPending') },
              { value: 'comment', label: t('settings.postComment') },
              { value: 'verdict', label: t('settings.postVerdict') },
            ]}
            onValueChange={set('post')}
          />
          <SettingsSwitch label={t('settings.verify')} hint={t('settings.verifyHint')} value={flag('verify')} onValueChange={set('verify')} />
          <SettingsInput label={t('settings.instructions')} hint={t('settings.instructionsHint')} initialValue={v.instructions} onChangeText={set('instructions')} />
          <SettingsInput label={t('settings.severityNames')} hint={t('settings.severityNamesHint')} initialValue={v.severityNames} onChangeText={set('severityNames')} />
          <SettingsSwitch label={m.auto.settingNames.autoReviewLarge} hint={m.auto.settingHelp.autoReviewLarge} value={flag('large')} onValueChange={set('large')} />
          <SettingsSwitch label={m.auto.settingNames.autoReviewBacklog} hint={m.auto.settingHelp.autoReviewBacklog} value={flag('backlog')} onValueChange={set('backlog')} />
          <SettingsSelect
            label={m.auto.settingNames.autoReviewMaxTurns}
            hint={m.auto.settingHelp.autoReviewMaxTurns}
            value={turns}
            options={[...new Set([...TURNS, String(v.maxTurns)])].map(value => ({ value, label: value }))}
            onValueChange={set('maxTurns')}
          />
          <SettingsSelect
            label={m.auto.settingNames.autoReviewTools}
            hint={t('settings.toolsHint')}
            value={tools}
            options={[
              { value: 'read', label: t('settings.toolsRead') },
              { value: 'all', label: t('settings.toolsAll') },
            ]}
            onValueChange={set('tools')}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsAction
        label=""
        actionLabel={t('settings.save')}
        error={state.saveError}
        disabled={state.saving || next === undefined || JSON.stringify(next) === JSON.stringify(v)}
        onPress={() => next && void state.save(next, state.revision).then(ok => ok && setDraft({}))}
      />
    </>
  )
}
