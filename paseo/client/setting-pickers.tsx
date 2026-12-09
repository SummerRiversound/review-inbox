import type { PluginTheme } from '@getpaseo/plugin'
import { useWorkspaces } from '@getpaseo/plugin/client'
import { Icon, Loading, Modal, SettingsRow, TextInput } from '@getpaseo/plugin/client/ui'
import { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { placeFor, shortPath } from '../shared/link'
import { mappedPath, parseRepoPaths, setRepoPath } from '../shared/sessions'
import { skillNames } from '../shared/settings'
import { useInbox, usePlaces, useSkills } from './inbox'
import { useMessages } from './messages'
import { Choice, PickerBody, PickerButtons } from './model-picker'

type Colors = PluginTheme['colors']

// A setting's row naming what it holds now, with a chevron that opens its picker, as a model setting's row does.
function OpenRow({ c, label, hint, now, warn = false, onPress }: { c: Colors; label: string; hint?: string; now: string; warn?: boolean; onPress: () => void }) {
  return (
    <SettingsRow label={label} {...(hint ? { hint } : {})}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${now}`} onPress={onPress}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, maxWidth: 280, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border }}>
        <Text style={{ flexShrink: 1, color: warn ? c.statusWarning : c.foreground, fontSize: 13 }} numberOfLines={1}>{now}</Text>
        <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />
      </Pressable>
    </SettingsRow>
  )
}

const line = (c: Colors, text: string, color = c.foregroundMuted) => <Text style={{ color, fontSize: 12, lineHeight: 17 }}>{text}</Text>
const title = (c: Colors, text: string) => <Text style={{ color: c.foreground, fontSize: 13, fontWeight: '600' }}>{text}</Text>
const caption = (c: Colors, text: string) => <Text style={{ color: c.foregroundMuted, fontSize: 12, fontWeight: '600', paddingHorizontal: 2 }}>{text}</Text>
const field = (c: Colors) => ({ minHeight: 36, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.foreground, fontSize: 13 })

// The review skills as a row naming them, whose picker lists the installed skills to search and tick; a named one no longer installed stays
// ticked with a warning, so it is seen before it is dropped. Apply saves at once, as the other pickers do.
export function SkillsRow({ c, compact, value, onSave }: { c: Colors; compact: boolean; value: string; onSave: (text: string) => void }) {
  const { m, t } = useMessages()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const skills = useSkills(open)
  const names = skillNames(value)
  useEffect(() => {
    if (!open) return
    setPicked(skillNames(value))
    setQuery('')
  }, [open, value])
  const installed = skills.data ?? []
  const missing = picked.filter(name => !installed.some(s => s.name === name))
  const q = query.trim().toLowerCase()
  const shown = installed.filter(s => q === '' || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
  const toggle = (name: string) => setPicked(now => (now.includes(name) ? now.filter(n => n !== name) : [...now, name]))
  return (
    <>
      <OpenRow c={c} label={t('settings.skills')} hint={t('settings.skillsHint')} now={names.length > 0 ? names.join(', ') : t('pick.skillsNone')} onPress={() => setOpen(true)} />
      <Modal title={t('settings.skills')} open={open} onOpenChange={next => (next ? undefined : setOpen(false))}>
        <PickerBody c={c} footer={
          <PickerButtons c={c} compact={compact} cancel={m.direct.cancel} apply={t('picker.apply')} onCancel={() => setOpen(false)}
            onApply={() => (onSave(picked.join(', ')), setOpen(false))} disabled={skills.data === undefined} />
        }>
          <TextInput value={query} onChangeText={setQuery} placeholder={t('pick.skillsSearch')} placeholderTextColor={c.foregroundMuted} autoCapitalize="none"
            accessibilityLabel={t('pick.skillsSearch')} style={field(c)} />
          {skills.isPending ? <Loading /> : skills.error ? line(c, t('pick.skillsFailed', { message: skills.error instanceof Error ? skills.error.message : String(skills.error) }), c.statusDanger) : (
            <View style={{ gap: 4 }}>
              {missing.map(name => (
                <Choice key={name} c={c} compact={compact} on multi onPress={() => toggle(name)}>
                  {title(c, name)}
                  {line(c, t('pick.skillsMissing'), c.statusWarning)}
                </Choice>
              ))}
              {shown.map(skill => (
                <Choice key={skill.name} c={c} compact={compact} on={picked.includes(skill.name)} multi onPress={() => toggle(skill.name)}>
                  {title(c, skill.name)}
                  {skill.description ? line(c, skill.description) : null}
                </Choice>
              ))}
              {installed.length === 0 ? line(c, t('pick.skillsEmpty')) : shown.length === 0 ? line(c, t('pick.skillsNoMatch')) : null}
            </View>
          )}
        </PickerBody>
      </Modal>
    </>
  )
}

// The repositories on the lists, each a row naming where its work happens: the folder the repoPaths setting names, else, as the panel
// finds it, the main checkout of a Paseo project whose git remote names it. Change picks Auto, a Paseo project or a typed folder, and
// writes only that repository's own entry, so typed rules such as `owner/*` stay as they are.
export function FoldersRows({ c, compact, hostId, value, onSave }: { c: Colors; compact: boolean; hostId: string; value: string; onSave: (text: string) => void }) {
  const { m, t } = useMessages()
  const inbox = useInbox()
  const groups = useWorkspaces({ hosts: [hostId], where: w => !w.background && w.archivingAt === null, groupBy: w => w.directory })
  const dirs = [...new Set(groups.map(g => String(g.key)))]
  const placesQ = usePlaces(dirs)
  const places = placesQ.data ?? {}
  const [editing, setEditing] = useState<string>()
  const [picked, setPicked] = useState('')
  const [typed, setTyped] = useState('')
  const view = inbox.data
  if (view === undefined) {
    return inbox.isPending ? <Loading /> : <SettingsRow label={t('settings.repoPaths')} error={inbox.error instanceof Error ? inbox.error.message : String(inbox.error)} />
  }
  // While the projects' remotes are read, Auto has no answer yet: it shows as pending, not as not found.
  const reading = dirs.length > 0 && placesQ.isPending
  const home = view.home
  const repos = [...new Set([...view.items, ...view.mine, ...view.issues].map(card => card.repo))].sort((a, b) => a.localeCompare(b))
  // What a repository's folder is with no entry of its own: the Paseo project the panel would use, ignoring a set folder.
  const auto = (repo: string) => {
    const place = placeFor(repo, {}, undefined, dirs, places)
    return place.kind === 'folder' ? place.path : undefined
  }
  const status = (repo: string): { now: string; warn: boolean } => {
    const set = view.folders[repo]
    if (set === null) return { now: t('pick.foldersGone', { path: mappedPath(repo, parseRepoPaths(value), '~') ?? '' }), warn: true }
    if (set !== undefined) return { now: shortPath(set, home), warn: false }
    const found = auto(repo)
    if (found === undefined && reading) return { now: '…', warn: false }
    return found === undefined ? { now: t('pick.foldersUnknown'), warn: true } : { now: t('pick.foldersAuto', { path: shortPath(found, home) }), warn: false }
  }
  const projects = [...new Set(Object.values(places).map(p => p.main))].sort((a, b) => a.localeCompare(b))
  const holds = (main: string, repo: string) => Object.values(places).some(p => p.main === main && p.repos.some(r => r.toLowerCase() === repo.toLowerCase()))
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
  const forRepo = editing ?? ''
  const found = editing === undefined ? undefined : auto(editing)
  return (
    <>
      <SettingsRow label={t('settings.repoPaths')} hint={repos.length > 0 ? t('pick.foldersHint') : t('pick.foldersNone')} />
      {repos.map(repo => {
        const { now, warn } = status(repo)
        return <OpenRow key={repo} c={c} label={repo} now={now} warn={warn} onPress={() => start(repo)} />
      })}
      <Modal title={forRepo} open={editing !== undefined} onOpenChange={next => (next ? undefined : setEditing(undefined))}>
        <PickerBody c={c} footer={
          <PickerButtons c={c} compact={compact} cancel={m.direct.cancel} apply={t('picker.apply')} onCancel={() => setEditing(undefined)} onApply={apply}
            disabled={picked === 'typed' && typed.trim() === ''} />
        }>
          <Choice c={c} compact={compact} on={picked === 'auto'} onPress={() => setPicked('auto')}>
            {title(c, t('pick.foldersAutoChoice'))}
            {line(c, found !== undefined ? shortPath(found, home) : reading ? '…' : t('pick.foldersUnknown'), found === undefined && !reading ? c.statusWarning : c.foreground)}
            {line(c, t('pick.foldersAutoWhy'))}
          </Choice>
          {projects.length > 0 ? (
            <View style={{ gap: 4 }}>
              {caption(c, t('pick.foldersProjects'))}
              {[...projects.filter(p => holds(p, forRepo)), ...projects.filter(p => !holds(p, forRepo))].map(path => (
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
        </PickerBody>
      </Modal>
    </>
  )
}
