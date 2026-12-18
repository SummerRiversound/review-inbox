import type { PluginTheme } from '@getpaseo/plugin'
import { useSettings, useWorkspaces } from '@getpaseo/plugin/client'
import { Icon, Loading, Modal, ScrollView, SettingsRow, SettingsSelect, TextInput } from '@getpaseo/plugin/client/ui'
import { type ReactNode, useEffect, useState } from 'react'
import { Pressable, type PressableStateCallbackType, Text, View } from 'react-native'
import { placeFor, shortPath } from '../shared/link'
import { SEVERITIES } from '../shared/autoreview'
import { folderKind, type FolderKind, joinSeverityNames, skillGroups, splitSeverityNames } from '../shared/pickers'
import { mappedPath, parseRepoPaths, setRepoPath } from '../shared/sessions'
import { setupChecks } from '../shared/checks'
import { inboxSettings, skillNames } from '../shared/settings'
import { useAccounts, useInbox, usePlaces, useSkills } from './inbox'
import { useMessages } from './messages'
import { Choice, PickerBody, PickerButtons } from './model-picker'

type Colors = PluginTheme['colors']

// The value button of a setting the plugin draws itself, shaped as Paseo's own select beside it in the same card: a filled pill with a
// chevron, so every row's control on the right reads as one kind.
export const selectStyle = (c: Colors) => ({ flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, minHeight: 32, maxWidth: 280, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface0 })

// A setting's row naming what it holds now, with a chevron that opens its picker, as a model setting's row does.
export function OpenRow({ c, label, hint, now, warn = false, onPress }: { c: Colors; label: string; hint?: string; now: string; warn?: boolean; onPress: () => void }) {
  return (
    <SettingsRow label={label} {...(hint ? { hint } : {})}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${now}`} onPress={onPress} style={selectStyle(c)}>
        <Text style={{ flexShrink: 1, color: warn ? c.statusWarning : c.foreground, fontSize: 13 }} numberOfLines={1}>{now}</Text>
        <Icon name="ChevronDown" size={14} color={c.foregroundMuted} />
      </Pressable>
    </SettingsRow>
  )
}

const line = (c: Colors, text: string, color = c.foregroundMuted) => <Text style={{ color, fontSize: 12, lineHeight: 17 }}>{text}</Text>
const title = (c: Colors, text: string) => <Text style={{ color: c.foreground, fontSize: 13, fontWeight: '600' }}>{text}</Text>
const caption = (c: Colors, text: string) => <Text style={{ color: c.foregroundMuted, fontSize: 12, fontWeight: '600', paddingHorizontal: 2 }}>{text}</Text>
export const field = (c: Colors) => ({ minHeight: 36, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.foreground, fontSize: 13 })
const hovered = (state: PressableStateCallbackType) => Boolean((state as { hovered?: boolean }).hovered)

// A picker's search field over its filter tabs, one of them on.
function SearchAndTabs<Tab extends string>({ c, compact, query, setQuery, placeholder, tabs, tab, setTab }: {
  c: Colors
  compact: boolean
  query: string
  setQuery: (text: string) => void
  placeholder: string
  tabs: [Tab, string][]
  tab: Tab
  setTab: (tab: Tab) => void
}) {
  return (
    <View style={{ gap: 8 }}>
      <TextInput value={query} onChangeText={setQuery} placeholder={placeholder} placeholderTextColor={c.foregroundMuted} autoCapitalize="none" accessibilityLabel={placeholder} style={field(c)} />
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {tabs.map(([id, label]) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)}
            style={{ minHeight: compact ? 44 : 28, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: tab === id ? c.accent : c.border, backgroundColor: tab === id ? c.surface2 : 'transparent' }}>
            <Text style={{ color: c.foreground, fontSize: 12 }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

// A group's header that folds it: its name and how many of its skills are picked.
function GroupHeader({ c, compact, label, count, open, onPress }: { c: Colors; compact: boolean; label: string; count: string; open: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress}
      style={state => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: compact ? 44 : 28, paddingHorizontal: 4, borderRadius: 6, backgroundColor: hovered(state) ? c.surface1 : 'transparent' })}>
      <Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={14} color={c.foregroundMuted} />
      <Text style={{ flex: 1, color: c.foregroundMuted, fontSize: 12, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{count}</Text>
    </Pressable>
  )
}

// A skills setting as a row naming them, under its own label and hint. Its picker searches the installed skills, shows all or only the picked ones, and groups them by
// where they come from (my own, then each plugin), each group folding; a named skill no longer installed stays picked in its own group.
// The picked ones sit as chips in the pinned footer, each removable there, and Apply counts them. Apply saves at once, as the other pickers.
export function SkillsRow({ c, compact, label, hint, value, onSave }: { c: Colors; compact: boolean; label: string; hint: string; value: string; onSave: (text: string) => void }) {
  const { m, t } = useMessages()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'all' | 'picked'>('all')
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({})
  const skills = useSkills(open)
  const names = skillNames(value)
  useEffect(() => {
    if (!open) return
    setPicked(skillNames(value))
    setQuery('')
    setTab('all')
    setUnfolded({})
  }, [open, value])
  const groups = skillGroups(skills.data ?? [], picked)
  const q = query.trim().toLowerCase()
  const shows = (name: string, description: string) => (tab === 'all' || picked.includes(name)) && (q === '' || name.toLowerCase().includes(q) || description.toLowerCase().includes(q))
  // A search or the Picked tab opens every group, so nothing it found is folded away.
  const isFiltered = q !== '' || tab === 'picked'
  const toggle = (name: string) => setPicked(now => (now.includes(name) ? now.filter(n => n !== name) : [...now, name]))
  const groupName = (source: string) => (source === '' ? t('pick.skillsMine') : source === 'missing' ? t('pick.skillsMissing') : source)
  const visible = groups.map(g => ({ ...g, skills: g.skills.filter(s => shows(s.name, s.description)) })).filter(g => g.skills.length > 0)
  const chips = picked.length === 0 ? line(c, t('pick.skillsNoPicked')) : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {picked.map(name => (
        <Pressable key={name} accessibilityRole="button" accessibilityLabel={t('pick.remove', { name })} onPress={() => toggle(name)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: compact ? 36 : 26, paddingLeft: 10, paddingRight: 6, borderRadius: 13, backgroundColor: c.surface2 }}>
          <Text style={{ color: c.foreground, fontSize: 12 }}>{name}</Text>
          <Icon name="X" size={12} color={c.foregroundMuted} />
        </Pressable>
      ))}
    </ScrollView>
  )
  return (
    <>
      <OpenRow c={c} label={label} hint={hint} now={names.length > 0 ? names.join(', ') : t('pick.skillsNone')} onPress={() => setOpen(true)} />
      <Modal title={label} open={open} onOpenChange={next => (next ? undefined : setOpen(false))}>
        <PickerBody c={c} footer={
          <>
            {chips}
            <PickerButtons c={c} compact={compact} cancel={m.direct.cancel} apply={`${t('picker.apply')} (${picked.length})`} onCancel={() => setOpen(false)}
              onApply={() => (onSave(picked.join(', ')), setOpen(false))} disabled={skills.data === undefined} />
          </>
        }>
          <SearchAndTabs c={c} compact={compact} query={query} setQuery={setQuery} placeholder={t('pick.skillsSearch')} tab={tab} setTab={setTab}
            tabs={[['all', t('pick.all', { count: (skills.data ?? []).length })], ['picked', t('pick.picked', { count: picked.length })]]} />
          {skills.isPending ? <Loading /> : skills.error ? line(c, t('pick.skillsFailed', { message: skills.error instanceof Error ? skills.error.message : String(skills.error) }), c.statusDanger) : (
            <View style={{ gap: 8 }}>
              {visible.map(g => {
                // Folded by default unless it is my own, holds a picked skill or is the only group.
                const isOpen = isFiltered || (unfolded[g.source] ?? (g.source === '' || g.source === 'missing' || g.picked > 0 || groups.length === 1))
                const all = groups.find(x => x.source === g.source)!
                return (
                  <View key={g.source} style={{ gap: 4 }}>
                    <GroupHeader c={c} compact={compact} label={groupName(g.source)} count={`${all.picked}/${all.skills.length}`} open={isOpen}
                      onPress={() => setUnfolded(now => ({ ...now, [g.source]: !isOpen }))} />
                    {isOpen ? g.skills.map(skill => (
                      <Choice key={skill.name} c={c} compact={compact} on={picked.includes(skill.name)} multi onPress={() => toggle(skill.name)}>
                        {title(c, skill.name)}
                        {g.source === 'missing' ? line(c, t('pick.skillsMissing'), c.statusWarning) : skill.description ? line(c, skill.description) : null}
                      </Choice>
                    )) : null}
                  </View>
                )
              })}
              {(skills.data ?? []).length === 0 && picked.length === 0 ? line(c, t('pick.skillsEmpty'))
                : visible.length === 0 ? line(c, tab === 'picked' && q === '' ? t('pick.skillsNoPicked') : t('pick.skillsNoMatch')) : null}
            </View>
          )}
        </PickerBody>
      </Modal>
    </>
  )
}

const isMissing = (kind: FolderKind) => kind === 'missing' || kind === 'gone'

// Each repository on the lists with how its folder is placed, for the Repository folders row and the Check section alike.
export function useFolders(hostId: string) {
  const inbox = useInbox()
  const groups = useWorkspaces({ hosts: [hostId], where: w => !w.background && w.archivingAt === null, groupBy: w => w.directory })
  const dirs = [...new Set(groups.map(g => String(g.key)))]
  const placesQ = usePlaces(dirs)
  const places = placesQ.data ?? {}
  const view = inbox.data
  // While the projects' remotes are read, Auto has no answer yet: it shows as pending, not as not found.
  const reading = dirs.length > 0 && placesQ.isPending
  // What a repository's folder is with no entry of its own: the Paseo project the panel would use, ignoring a set folder.
  const auto = (repo: string) => {
    const place = placeFor(repo, {}, undefined, dirs, places)
    return place.kind === 'folder' ? place.path : undefined
  }
  const entries = view === undefined ? [] : [...new Set([...view.items, ...view.mine, ...view.issues].map(card => card.repo))]
    .sort((a, b) => a.localeCompare(b))
    .map(repo => ({ repo, kind: folderKind(view.folders[repo], auto(repo), reading) }))
  return { inbox, view, places, reading, auto, entries, missing: entries.filter(e => isMissing(e.kind)).map(e => e.repo) }
}

// The Check section's suggestions from the settings, the cards' auto-review lines, the folders not found and those too stale to borrow from; none until all are read.
export function useSetupChecks(hostId: string) {
  const settings = useSettings(inboxSettings)
  const { view, missing } = useFolders(hostId)
  return settings.status === 'ready' && view !== undefined ? setupChecks(settings.values, view.auto, missing, view.staleFolders) : []
}

// The repository folders as one row counting how each repository on the lists is placed: Auto (the main checkout of a Paseo project whose
// git remote names it, as the panel finds it), picked in the repoPaths setting, or not found. Its modal lists them to search and filter;
// one opened picks Auto, a Paseo project or a typed folder and writes only that repository's own entry, so typed rules such as `owner/*`
// stay as they are, then returns to the list.
// `open` is held by the settings screen, so the Check section can open the modal too; it opens on Not found when any is.
export function FoldersRow({ c, compact, hostId, value, onSave, open, setOpen }: { c: Colors; compact: boolean; hostId: string; value: string; onSave: (text: string) => void; open: boolean; setOpen: (open: boolean) => void }) {
  const { m, t } = useMessages()
  const { inbox, view, places, reading, auto, entries } = useFolders(hostId)
  const [editing, setEditing] = useState<string>()
  const [picked, setPicked] = useState('')
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'all' | 'missing' | 'picked'>('all')
  const anyMissing = entries.some(e => isMissing(e.kind))
  useEffect(() => {
    if (!open) return
    setQuery('')
    setTab(anyMissing ? 'missing' : 'all')
  }, [open])
  if (view === undefined) {
    return inbox.isPending ? <Loading /> : <SettingsRow label={t('settings.repoPaths')} error={inbox.error instanceof Error ? inbox.error.message : String(inbox.error)} />
  }
  const home = view.home
  const counts = { auto: entries.filter(e => e.kind === 'auto').length, picked: entries.filter(e => e.kind === 'picked').length, missing: entries.filter(e => isMissing(e.kind)).length }
  const statusOf = (repo: string, kind: FolderKind) =>
    kind === 'picked' ? shortPath(view.folders[repo]!, home)
      : kind === 'gone' ? t('pick.foldersGone', { path: mappedPath(repo, parseRepoPaths(value), '~') ?? '' })
        : kind === 'auto' ? t('pick.foldersAuto', { path: shortPath(auto(repo)!, home) })
          : kind === 'reading' ? '…' : t('pick.foldersUnknown')
  const summary = [
    counts.auto > 0 ? t('pick.foldersAutoCount', { count: counts.auto }) : '',
    counts.picked > 0 ? t('pick.foldersPickedCount', { count: counts.picked }) : '',
    counts.missing > 0 ? t('pick.foldersMissingCount', { count: counts.missing }) : '',
  ].filter(Boolean).join(' · ')
  const q = query.trim().toLowerCase()
  const shown = entries.filter(e => (tab === 'all' || (tab === 'missing' ? isMissing(e.kind) : e.kind === 'picked')) && (q === '' || e.repo.toLowerCase().includes(q)))
  const projects = [...new Set(Object.values(places).map(p => p.main))].sort((a, b) => a.localeCompare(b))
  const holds = (main: string, repo: string) => Object.values(places).some(p => p.main === main && p.repos.some(r => r.toLowerCase() === repo.toLowerCase()))
  const close = () => (setOpen(false), setEditing(undefined))
  const start = (repo: string) => {
    const own = parseRepoPaths(value)[repo.toLowerCase()]
    const asProject = projects.find(p => own !== undefined && (shortPath(p, home) === own || p === own))
    setPicked(own === undefined ? 'auto' : asProject ?? 'typed')
    setTyped(own !== undefined && asProject === undefined ? own : '')
    setEditing(repo)
  }
  const apply = () => {
    if (editing === undefined) return
    const path = picked === 'auto' ? undefined : picked === 'typed' ? typed.trim() || undefined : shortPath(picked, home)
    onSave(setRepoPath(value, editing, path))
    setEditing(undefined)
  }
  const found = editing === undefined ? undefined : auto(editing)
  let body: ReactNode
  let footer: ReactNode
  if (editing === undefined) {
    body = (
      <>
        <SearchAndTabs c={c} compact={compact} query={query} setQuery={setQuery} placeholder={t('pick.foldersSearch')} tab={tab} setTab={setTab}
          tabs={[['all', t('pick.all', { count: entries.length })], ['missing', t('pick.notFound', { count: counts.missing })], ['picked', t('pick.picked', { count: counts.picked })]]} />
        <View style={{ gap: 2 }}>
          {shown.map(({ repo, kind }) => (
            <Pressable key={repo} accessibilityRole="button" onPress={() => start(repo)}
              style={state => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: compact ? 44 : 36, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: hovered(state) ? c.surface1 : 'transparent' })}>
              <View style={{ flex: 1, gap: 2 }}>
                {title(c, repo)}
                {line(c, statusOf(repo, kind), isMissing(kind) ? c.statusWarning : c.foregroundMuted)}
              </View>
              <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />
            </Pressable>
          ))}
          {shown.length === 0 ? line(c, t('pick.foldersNoMatch')) : null}
        </View>
      </>
    )
    footer = (
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Pressable accessibilityRole="button" onPress={close} style={{ minHeight: compact ? 44 : 32, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.border }}>
          <Text style={{ color: c.foreground, fontSize: 12 }}>{t('pick.close')}</Text>
        </Pressable>
      </View>
    )
  } else {
    body = (
      <>
        <Choice c={c} compact={compact} on={picked === 'auto'} onPress={() => setPicked('auto')}>
          {title(c, t('pick.foldersAutoChoice'))}
          {line(c, found !== undefined ? shortPath(found, home) : reading ? '…' : t('pick.foldersUnknown'), found === undefined && !reading ? c.statusWarning : c.foreground)}
          {line(c, t('pick.foldersAutoWhy'))}
        </Choice>
        {projects.length > 0 ? (
          <View style={{ gap: 4 }}>
            {caption(c, t('pick.foldersProjects'))}
            {[...projects.filter(p => holds(p, editing)), ...projects.filter(p => !holds(p, editing))].map(path => (
              <Choice key={path} c={c} compact={compact} on={picked === path} onPress={() => setPicked(path)}>
                {title(c, shortPath(path, home))}
                {line(c, [...new Set(Object.values(places).filter(p => p.main === path).flatMap(p => p.repos))].join(', '))}
              </Choice>
            ))}
          </View>
        ) : null}
        <Choice c={c} compact={compact} on={picked === 'typed'} onPress={() => setPicked('typed')}>
          {title(c, t('pick.foldersOther'))}
          <TextInput value={typed} onChangeText={text => (setTyped(text), setPicked('typed'))} placeholder="~/code/repo" placeholderTextColor={c.foregroundMuted}
            autoCapitalize="none" accessibilityLabel={t('pick.foldersOther')} style={field(c)} />
        </Choice>
      </>
    )
    footer = (
      <PickerButtons c={c} compact={compact} cancel={t('pick.back')} apply={t('picker.apply')} onCancel={() => setEditing(undefined)} onApply={apply}
        disabled={picked === 'typed' && typed.trim() === ''} />
    )
  }
  if (entries.length === 0) return <SettingsRow label={t('settings.repoPaths')} hint={t('pick.foldersNone')} />
  return (
    <>
      <OpenRow c={c} label={t('settings.repoPaths')} hint={t('pick.foldersHint')} now={summary || '…'} warn={counts.missing > 0}
        onPress={() => setOpen(true)} />
      <Modal title={editing ?? t('settings.repoPaths')} open={open} onOpenChange={next => (next ? undefined : close())}>
        <PickerBody c={c} footer={footer}>{body}</PickerBody>
      </Modal>
    </>
  )
}

// The GitHub account as a choice of the accounts gh is signed in to, gh's active one first; an account set but no longer signed in stays
// listed, marked. While the list cannot be read, or holds none, `fallback` (the text field) stands in.
export function AccountRow({ value, onSave, fallback }: { value: string; onSave: (login: string) => void; fallback: ReactNode }) {
  const { t } = useMessages()
  const accounts = useAccounts()
  const logins = accounts.data ?? []
  if (accounts.isPending) return <Loading />
  if (logins.length === 0) return <>{fallback}</>
  const active = logins.find(a => a.active)?.login
  const options = [
    { value: '', label: active ? t('pick.accountGhNow', { login: active }) : t('pick.accountGh') },
    ...logins.map(a => ({ value: a.login, label: a.login })),
    ...(value && !logins.some(a => a.login === value) ? [{ value, label: t('pick.accountOff', { login: value }) }] : []),
  ]
  return <SettingsSelect label={t('settings.account')} hint={t('settings.accountHint')} value={value} options={options} onValueChange={onSave} />
}

// A text setting too long for a one-line field: its label and hint over a box several lines tall, the full width of the card.
export function TextAreaRow({ c, label, hint, initialValue, placeholder, onChangeText }: {
  c: Colors
  label: string
  hint: string
  initialValue: string
  placeholder?: string
  onChangeText: (text: string) => void
}) {
  const [text, setText] = useState(initialValue)
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 6 }}>
      <Text style={{ color: c.foreground, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: c.foregroundMuted, fontSize: 12, lineHeight: 17 }}>{hint}</Text>
      <TextInput multiline value={text} onChangeText={next => (setText(next), onChangeText(next))} placeholder={placeholder} placeholderTextColor={c.foregroundMuted}
        accessibilityLabel={label} autoCapitalize="none" textAlignVertical="top"
        style={{ ...field(c), minHeight: 96, paddingVertical: 8, lineHeight: 19 }} />
    </View>
  )
}

// The severity names as four fields, blocker to nit, each showing the language's own name until filled; an empty one keeps that name.
export function SeverityRow({ c, label, hint, initialValue, fallback, onChangeText }: {
  c: Colors
  label: string
  hint: string
  initialValue: string
  fallback: readonly string[]
  onChangeText: (text: string) => void
}) {
  const [fields, setFields] = useState(() => splitSeverityNames(initialValue))
  const change = (i: number, text: string) => {
    const next = fields.map((f, j) => (j === i ? text : f))
    setFields(next)
    onChangeText(joinSeverityNames(next, fallback))
  }
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 6 }}>
      <Text style={{ color: c.foreground, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: c.foregroundMuted, fontSize: 12, lineHeight: 17 }}>{hint}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SEVERITIES.map((severity, i) => (
          <View key={severity} style={{ flexGrow: 1, flexBasis: 120, gap: 4 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>{severity}</Text>
            <TextInput value={fields[i]} onChangeText={text => change(i, text)} placeholder={fallback[i]} placeholderTextColor={c.foregroundMuted}
              accessibilityLabel={`${label}: ${severity}`} style={field(c)} />
          </View>
        ))}
      </View>
    </View>
  )
}
