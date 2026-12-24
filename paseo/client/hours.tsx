import type { PluginTheme } from '@getpaseo/plugin'
import { Icon, SettingsAction, SettingsSelect, TextInput } from '@getpaseo/plugin/client/ui'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { isOpen, momentText, parseSchedule, parseTime, timeText, upcoming, windowText } from '../shared/schedule'
import { useMessages } from './messages'
import { field, TextAreaRow } from './setting-pickers'

type Mode = 'always' | 'windows' | 'cron'
type Row = { days: number[]; start: string; end: string }

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const WEEK = [1, 2, 3, 4, 5, 6, 0]
const WEEKDAYS: Row = { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }

// A row as the setting stores it; one that is not finished is text the schedule refuses.
const rowText = ({ days, start, end }: Row) => {
  const [from, to] = [parseTime(start), parseTime(end)]
  return days.length === 0 || from === undefined || to === undefined ? '?' : windowText({ days, from, to })
}

// When reviews start by themselves: any time, windows of days and times, or cron lines. Any time applies at once; the others wait for Save, which shows
// only while they differ from what is saved, under the moments they would start reviews at. Keyed by the saved text, so a change
// an agent saves shows here. A schedule holding a cron line opens as cron lines, which take windows too, so none is lost.
export function HoursRows({ c, compact, value, onSave, isSaving, error }: {
  c: PluginTheme['colors']
  compact: boolean
  value: string
  onSave: (text: string) => void
  isSaving: boolean
  error?: string | null
}) {
  const { t } = useMessages()
  const saved = parseSchedule(value) ?? []
  // As this editor writes it, so a value an earlier release stored as 9-18 does not read as a change.
  const savedLines = saved.map(e => (e.kind === 'cron' ? e.text : windowText(e)))
  const [mode, setMode] = useState<Mode>(saved.length === 0 ? 'always' : saved.some(e => e.kind === 'cron') ? 'cron' : 'windows')
  const [rows, setRows] = useState<Row[]>(() => {
    const kept = saved.flatMap(e => (e.kind === 'window' ? [{ days: e.days, start: timeText(e.from), end: timeText(e.to) }] : []))
    return kept.length > 0 ? kept : [WEEKDAYS]
  })
  const [cron, setCron] = useState(() => (saved.length > 0 ? savedLines.join('\n') : '0 9,14 * * 1-5'))
  const names = t('hours.days').split(' ')
  const text = mode === 'always' ? 'always' : mode === 'windows' ? rows.map(rowText).join('; ') : cron.split('\n').map(line => line.trim()).filter(Boolean).join('; ')
  const entries = parseSchedule(text)
  const now = Date.now()
  const change = (i: number, next: Partial<Row>) => setRows(rows.map((row, j) => (j === i ? { ...row, ...next } : row)))
  const pick = (next: Mode) => {
    setMode(next)
    if (next === 'always' && value !== 'always') onSave('always')
  }
  const chip = (row: Row, i: number, day: number) => {
    const isOn = row.days.includes(day)
    return (
      <Pressable key={day} accessibilityRole="checkbox" aria-checked={isOn} accessibilityLabel={names[day]!}
        onPress={() => change(i, { days: isOn ? row.days.filter(d => d !== day) : [...row.days, day].sort((a, b) => a - b) })}
        style={{ minWidth: compact ? 40 : 34, minHeight: compact ? 44 : 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRadius: 8, borderWidth: 1, borderColor: isOn ? c.accent : c.border, backgroundColor: isOn ? c.accent : 'transparent' }}>
        <Text style={{ color: isOn ? c.accentForeground : c.foregroundMuted, fontSize: 12, fontWeight: isOn ? '600' : '400' }}>{names[day]}</Text>
      </Pressable>
    )
  }
  // Typed freely, as 930 or 9:30, and written out as 09:30 on leaving the field.
  const time = (row: Row, i: number, key: 'start' | 'end') => {
    const at = parseTime(row[key])
    return (
      <TextInput value={row[key]} onChangeText={next => change(i, { [key]: next })} onBlur={() => at !== undefined && change(i, { [key]: timeText(at) })}
        accessibilityLabel={t(key === 'start' ? 'settings.hoursFrom' : 'settings.hoursTo')} placeholder="09:30" placeholderTextColor={c.foregroundMuted} keyboardType="numbers-and-punctuation" maxLength={5}
        style={{ ...field(c), width: 72, minHeight: compact ? 44 : 36, textAlign: 'center', ...(at === undefined ? { borderColor: c.statusDanger } : {}) }} />
    )
  }
  const small = (label: string, icon: string, onPress: () => void, showsLabel = true) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: compact ? 44 : 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: showsLabel ? 1 : 0, borderColor: c.border }}>
      <Icon name={icon} size={14} color={c.foregroundMuted} />
      {showsLabel ? <Text style={{ color: c.foreground, fontSize: 12 }}>{label}</Text> : null}
    </Pressable>
  )
  return (
    <>
      <SettingsSelect label={t('settings.hours')} hint={t('settings.hoursHint')} value={mode} onValueChange={next => pick(next as Mode)}
        options={[{ value: 'always', label: t('settings.hoursAlways') }, { value: 'windows', label: t('hours.windows') }, { value: 'cron', label: t('hours.cron') }]} />
      {mode === 'windows' ? (
        <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10 }}>
          {rows.map((row, i) => (
            <View key={i} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>{WEEK.map(day => chip(row, i, day))}</View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {time(row, i, 'start')}
                <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>–</Text>
                {time(row, i, 'end')}
                {rows.length > 1 ? small(t('hours.remove'), 'Trash2', () => setRows(rows.filter((_, j) => j !== i)), false) : null}
              </View>
            </View>
          ))}
          {small(t('hours.add'), 'Plus', () => setRows([...rows, { ...(rows.at(-1) ?? WEEKDAYS), days: EVERY_DAY }]))}
        </View>
      ) : null}
      {mode === 'cron' ? <TextAreaRow c={c} label={t('hours.cronLabel')} hint={t('hours.cronHint')} initialValue={cron} placeholder={'0 9,14 * * 1-5\n* 9-17 * * 1-5'} onChangeText={setCron} /> : null}
      {mode !== 'always' ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          <Text accessibilityLiveRegion="polite" style={{ color: entries === undefined ? c.statusDanger : c.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
            {entries === undefined
              ? t(mode === 'cron' ? 'hours.badCron' : 'hours.badWindow')
              : [isOpen(entries, now) ? t('hours.openNow') : '', t('hours.next', { times: upcoming(entries, now, 3).map(at => momentText(at, now)).join(', ') })].filter(Boolean).join(' · ')}
          </Text>
        </View>
      ) : null}
      {mode !== 'always' && text !== savedLines.join('; ') ? (
        <SettingsAction label={t('settings.unsaved')} hint={t('settings.saveHint')} actionLabel={t('settings.save')} error={error ?? null} disabled={isSaving || entries === undefined} onPress={() => onSave(text)} />
      ) : null}
    </>
  )
}
