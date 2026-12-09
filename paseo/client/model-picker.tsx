import type { PluginTheme } from '@getpaseo/plugin'
import { Icon, Loading, Modal, ScrollView } from '@getpaseo/plugin/client/ui'
import { type ReactNode, useEffect, useState } from 'react'
import { Pressable, type PressableStateCallbackType, Text, useWindowDimensions, View } from 'react-native'
import { AUTO, isAuto, type ModelChoice, resolveThinking, type UsageWindow } from '../shared/models'
import { useMessages } from './messages'
import type { Models } from './models'

// The least usage a provider has left over its windows, as a whole percent; undefined when it reports none.
export const leftPct = (windows: readonly UsageWindow[] | undefined) => {
  const known = (windows ?? []).map(w => w.remainingPct).filter((p): p is number => typeof p === 'number')
  return known.length > 0 ? Math.round(Math.min(...known)) : undefined
}

// A model setting's own picker, as the model menus of current tools work: Auto first with what it picks now and why, then each
// provider's models with its usage left, its default marked recommended and each model's one line, a model the setting cannot take
// greyed with why, the providers not ready greyed with how to fix them; the picked model's thinking levels and Apply stay pinned below the
// list, so neither is scrolled to. Apply saves both.
export function ModelPicker({ c, compact, title, open, onClose, models, value, thinking, allowed, blocked, autoWhy, autoPick, skipped, onApply }: {
  c: PluginTheme['colors']
  compact: boolean
  title: string
  open: boolean
  onClose: () => void
  models: Models | undefined
  value: string
  thinking: string
  allowed: (choice: ModelChoice) => boolean
  blocked: string
  autoWhy: string
  autoPick: ModelChoice | undefined
  skipped: string[]
  onApply: (value: string, thinking: string) => void
}) {
  const { m, t } = useMessages()
  const [picked, setPicked] = useState(value)
  const [level, setLevel] = useState(thinking)
  useEffect(() => {
    if (!open) return
    setPicked(isAuto(value) ? AUTO : value)
    setLevel(thinking)
  }, [open, value, thinking])
  const choices = models?.choices ?? []
  const chosen = choices.find(choice => choice.value === picked)
  const row = (key: string, on: boolean, disabled: boolean, onPress: () => void, children: ReactNode) => (
    <Choice key={key} c={c} compact={compact} on={on} disabled={disabled} onPress={onPress}>{children}</Choice>
  )
  const name = (text: string, badge?: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <Text style={{ color: c.foreground, fontSize: 13, fontWeight: '600' }}>{text}</Text>
      {badge ? <Text style={{ color: c.accent, fontSize: 11, borderWidth: 1, borderColor: c.accent, borderRadius: 4, paddingHorizontal: 5 }}>{badge}</Text> : null}
    </View>
  )
  const line = (text: string, color = c.foregroundMuted) => <Text style={{ color, fontSize: 12, lineHeight: 17 }}>{text}</Text>
  const providers = [...new Map(choices.map(choice => [choice.provider, choice.providerLabel])).entries()]
  const levels = chosen && chosen.thinking.length > 0 ? (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.foreground, fontSize: 12, fontWeight: '600' }}>{t('picker.thinking')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {[{ id: '', label: t('settings.thinkingDefault') }, ...chosen.thinking].map(option => {
          const on = resolveThinking(level, chosen) === option.id
          return (
            <Pressable key={option.id || 'default'} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setLevel(option.id)}
              style={{ minHeight: compact ? 44 : 30, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.surface2 : 'transparent' }}>
              <Text style={{ color: c.foreground, fontSize: 12 }}>{option.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  ) : null
  return (
    <Modal title={title} open={open} onOpenChange={next => (next ? undefined : onClose())}>
      <PickerBody c={c} footer={
        <>
          {levels}
          <PickerButtons c={c} compact={compact} cancel={m.direct.cancel} apply={t('picker.apply')} onCancel={onClose}
            onApply={() => (onApply(picked, picked === AUTO ? '' : resolveThinking(level, chosen)), onClose())} disabled={models === undefined} />
        </>
      }>
        {models === undefined ? <Loading /> : (
          <>
            {row('auto', picked === AUTO, false, () => setPicked(AUTO), (
              <>
                {name(t('picker.auto'))}
                {autoPick ? line(t('picker.autoNow', { name: autoPick.label }), c.foreground) : null}
                {line(autoWhy)}
                {skipped.length > 0 ? line(t('picker.skipped', { providers: skipped.join(', ') }), c.statusWarning) : null}
              </>
            ))}
            {providers.map(([provider, label]) => {
              const left = leftPct(models.usage[provider])
              const own = choices.filter(choice => choice.provider === provider)
              const isBlocked = own.every(choice => !allowed(choice))
              return (
                <View key={provider} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 }}>
                    <Text style={{ flex: 1, color: c.foregroundMuted, fontSize: 12, fontWeight: '600' }}>{label}</Text>
                    {left === undefined ? null : <Text style={{ color: left <= 5 ? c.statusDanger : left <= 20 ? c.statusWarning : c.foregroundMuted, fontSize: 12 }}>{t('picker.left', { pct: left })}</Text>}
                  </View>
                  {isBlocked ? <View style={{ paddingHorizontal: 2 }}>{line(blocked)}</View> : null}
                  {own.map(choice =>
                    row(choice.value, picked === choice.value, !allowed(choice), () => setPicked(choice.value), (
                      <>
                        {name(choice.model, choice.isDefault ? t('picker.recommended') : undefined)}
                        {choice.description ? line(choice.description) : null}
                      </>
                    )),
                  )}
                </View>
              )
            })}
            {/* A stored model the daemon no longer offers stays in view, so the person sees what is set before changing it. */}
            {!isAuto(value) && !choices.some(choice => choice.value === value) ? line(t('picker.missing', { name: value }), c.statusWarning) : null}
            {models.notes.length > 0 ? (
              <View style={{ gap: 6, opacity: 0.6 }}>
                {models.notes.map(note => (
                  <View key={note.provider} style={{ paddingHorizontal: 2, gap: 2 }}>
                    <Text style={{ color: c.foregroundMuted, fontSize: 12, fontWeight: '600' }}>{note.label}</Text>
                    {line(note.why === 'off' ? t('picker.off') : t('picker.notReady'))}
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}
      </PickerBody>
    </Modal>
  )
}

// A picker modal's body: its choices scroll, bounded by the window so the dialog never outgrows it, and `footer` stays pinned below them
// on a desktop dialog and a phone sheet alike.
export function PickerBody({ c, footer, children }: { c: PluginTheme['colors']; footer: ReactNode; children: ReactNode }) {
  const { height } = useWindowDimensions()
  return (
    <Modal.Content scrollable={false} contentContainerStyle={{ padding: 0, gap: 0 }}>
      <ScrollView style={{ maxHeight: Math.max(160, height - 300) }} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 12, borderTopWidth: 1, borderTopColor: c.border }}>{footer}</View>
    </Modal.Content>
  )
}

// A picker's Cancel and main-style Apply, at the end of its pinned footer.
export function PickerButtons({ c, compact, cancel, apply, onCancel, onApply, disabled = false }: {
  c: PluginTheme['colors']
  compact: boolean
  cancel: string
  apply: string
  onCancel: () => void
  onApply: () => void
  disabled?: boolean
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
      <Pressable accessibilityRole="button" onPress={onCancel} style={{ minHeight: compact ? 44 : 32, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.border }}>
        <Text style={{ color: c.foreground, fontSize: 12 }}>{cancel}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onApply}
        style={{ minHeight: compact ? 44 : 32, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, backgroundColor: c.accent, opacity: disabled ? 0.5 : 1 }}>
        <Text style={{ color: c.accentForeground, fontSize: 12, fontWeight: '600' }}>{apply}</Text>
      </Pressable>
    </View>
  )
}

// One choice in a picker: a radio, or with `multi` a checkbox, its lines beside it; a choice it cannot take is dimmed.
export function Choice({ c, compact, on, disabled = false, multi = false, onPress, children }: {
  c: PluginTheme['colors']
  compact: boolean
  on: boolean
  disabled?: boolean
  multi?: boolean
  onPress: () => void
  children: ReactNode
}) {
  const icon = multi ? (on ? 'SquareCheck' : 'Square') : on ? 'CircleCheck' : 'Circle'
  return (
    <Pressable accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: on, disabled }} disabled={disabled} onPress={onPress}
      style={(state: PressableStateCallbackType) => ({
        flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: compact ? 44 : 36, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8,
        borderWidth: 1, borderColor: on ? c.accent : 'transparent', backgroundColor: on ? c.surface2 : (state as { hovered?: boolean }).hovered && !disabled ? c.surface1 : 'transparent', opacity: disabled ? 0.5 : 1,
      })}>
      <View style={{ width: 16, paddingTop: 1 }}><Icon name={icon} size={16} color={on ? c.accent : c.foregroundMuted} /></View>
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
    </Pressable>
  )
}
