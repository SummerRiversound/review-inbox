import type { PluginTheme } from '@getpaseo/plugin'
import { Icon, Modal, TextInput } from '@getpaseo/plugin/client/ui'
import { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { type Condition, type ConditionKey, formatConditions, parseConditions, suggestions, takesMany, tokens } from '../shared/conditions'
import { useInbox, useOrgs } from './inbox'
import { useMessages } from './messages'
import { PickerBody, PickerButtons } from './model-picker'
import { field, OpenRow } from './setting-pickers'

type Colors = PluginTheme['colors']
const KINDS: ConditionKey[] = ['label', 'org', 'repo', 'author', 'draft', 'other']

// A condition that holds one value at a time splits into one a value, so switching an author from excluded to included keeps them all.
const normalized = (conditions: Condition[]) =>
  conditions.flatMap(c => (takesMany(c) || c.values.length <= 1 ? [c] : c.values.map(v => ({ ...c, values: [v] }))))

// A small chip: on, or a choice to press.
function Chip({ c, compact, label, on = false, icon, onPress, a11y }: { c: Colors; compact: boolean; label: string; on?: boolean; icon?: string; onPress: () => void; a11y?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={{ selected: on }} onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: compact ? 36 : 26, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.surface2 : 'transparent' }}>
      {icon ? <Icon name={icon} size={12} color={c.foregroundMuted} /> : null}
      <Text style={{ color: c.foreground, fontSize: 12 }}>{label}</Text>
    </Pressable>
  )
}

// One condition: its kind, is or is not, and its values as chips with a field that adds one, suggesting what the cards carry.
function ConditionEditor({ c, compact, condition, suggest, onChange, onRemove }: {
  c: Colors
  compact: boolean
  condition: Condition
  suggest: string[]
  onChange: (next: Condition) => void
  onRemove: () => void
}) {
  const { t } = useMessages()
  const [typed, setTyped] = useState('')
  const { key, not, values } = condition
  const add = (value: string) => {
    const v = value.trim()
    if (v && !values.includes(v)) onChange({ ...condition, values: takesMany(condition) ? [...values, v] : [v] })
    setTyped('')
  }
  const q = typed.trim().toLowerCase()
  const offered = suggest.filter(s => !values.includes(s) && (q === '' || s.toLowerCase().includes(q))).slice(0, 8)
  const mayAdd = takesMany(condition) || values.length === 0
  return (
    <View style={{ gap: 8, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <Text style={{ color: c.foreground, fontSize: 13, fontWeight: '600' }}>{t(`cond.${key}`)}</Text>
        {key === 'draft' || key === 'other' ? null : (
          <>
            <Chip c={c} compact={compact} label={t('cond.is')} on={!not} onPress={() => onChange({ ...condition, not: false })} />
            <Chip c={c} compact={compact} label={t('cond.isNot')} on={not} onPress={() => onChange({ ...condition, not: true })} />
            <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{not ? t('cond.noneOf') : takesMany(condition) ? t('cond.anyOf') : t('cond.one')}</Text>
          </>
        )}
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel={t('cond.remove')} onPress={onRemove} style={{ minHeight: compact ? 44 : 26, minWidth: compact ? 44 : 26, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="Trash2" size={14} color={c.foregroundMuted} />
        </Pressable>
      </View>
      {key === 'draft' ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Chip c={c} compact={compact} label={t('cond.draftOnly')} on={values[0] === 'true'} onPress={() => onChange({ ...condition, values: ['true'] })} />
          <Chip c={c} compact={compact} label={t('cond.draftNo')} on={values[0] !== 'true'} onPress={() => onChange({ ...condition, values: ['false'] })} />
        </View>
      ) : key === 'other' ? (
        <>
          <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{t('cond.otherHint')}</Text>
          <TextInput defaultValue={values.join(' ')} onChangeText={text => onChange({ ...condition, values: tokens(text) })} autoCapitalize="none" placeholder="is:public"
            placeholderTextColor={c.foregroundMuted} accessibilityLabel={t('cond.other')} style={field(c)} />
        </>
      ) : (
        <>
          {values.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {values.map(v => (
                <Chip key={v} c={c} compact={compact} label={v} on icon="X" a11y={`${t('pick.remove', { name: v })}`} onPress={() => onChange({ ...condition, values: values.filter(x => x !== v) })} />
              ))}
            </View>
          ) : null}
          {mayAdd ? (
            <>
              <TextInput value={typed} onChangeText={setTyped} onSubmitEditing={() => add(typed)} autoCapitalize="none" placeholder={t('cond.addValue')}
                placeholderTextColor={c.foregroundMuted} accessibilityLabel={t('cond.addValue')} style={field(c)} />
              {offered.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {offered.map(s => <Chip key={s} c={c} compact={compact} label={s} icon="Plus" onPress={() => add(s)} />)}
                </View>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </View>
  )
}

// A search scope setting as a row naming its qualifiers; its modal builds them as conditions (a kind, is or is not, values), suggesting
// values from the cards on the lists and my account's organizations, and shows the GitHub search it makes. Apply saves at once.
export function ConditionsRow({ c, compact, label, hint, value, onSave }: { c: Colors; compact: boolean; label: string; hint: string; value: string; onSave: (text: string) => void }) {
  const { m, t } = useMessages()
  const [open, setOpen] = useState(false)
  const [conditions, setConditions] = useState<Condition[]>([])
  const [adding, setAdding] = useState(false)
  const inbox = useInbox()
  const orgs = useOrgs(open)
  useEffect(() => {
    if (!open) return
    setConditions(parseConditions(value))
    setAdding(false)
  }, [open, value])
  const view = inbox.data
  const cards = view ? [...view.items, ...view.mine, ...view.issues] : []
  const query = formatConditions(conditions)
  const set = (next: Condition[]) => setConditions(normalized(next))
  return (
    <>
      <OpenRow c={c} label={label} hint={hint} now={value || t('cond.none')} onPress={() => setOpen(true)} />
      <Modal title={label} open={open} onOpenChange={next => (next ? undefined : setOpen(false))}>
        <PickerBody c={c} footer={
          <>
            <Text style={{ color: c.foregroundMuted, fontSize: 12 }} numberOfLines={2}>{t('cond.preview', { query: query || t('cond.none') })}</Text>
            <PickerButtons c={c} compact={compact} cancel={m.direct.cancel} apply={t('picker.apply')} onCancel={() => setOpen(false)} onApply={() => (onSave(query), setOpen(false))} />
          </>
        }>
          <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{hint}</Text>
          {conditions.length === 0 ? <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{t('cond.empty')}</Text> : null}
          {conditions.map((condition, i) => (
            <ConditionEditor key={`${i}-${condition.key}`} c={c} compact={compact} condition={condition} suggest={suggestions(condition.key, cards, orgs.data ?? [])}
              onChange={next => set(conditions.map((x, j) => (j === i ? next : x)))} onRemove={() => set(conditions.filter((_, j) => j !== i))} />
          ))}
          {adding ? (
            <View style={{ gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: 12, fontWeight: '600' }}>{t('cond.pickKind')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {KINDS.map(key => (
                  <Chip key={key} c={c} compact={compact} label={t(`cond.${key}`)} onPress={() => (set([...conditions, { key, not: false, values: key === 'draft' ? ['false'] : [] }]), setAdding(false))} />
                ))}
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <Chip c={c} compact={compact} label={t('cond.add')} icon="Plus" onPress={() => setAdding(true)} />
            </View>
          )}
        </PickerBody>
      </Modal>
    </>
  )
}
