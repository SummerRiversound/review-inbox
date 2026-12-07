import type { PluginTheme } from '@getpaseo/plugin'
import { openExternalUrl, type PluginScreenProps, type PluginWorkspacePanelProps, useSettings, useTabState, useWorkspace, useWorkspaces } from '@getpaseo/plugin/client'
import { Icon, Loading, useToast } from '@getpaseo/plugin/client/ui'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { z } from 'zod'
import type { Messages } from '../shared/i18n'
import { buttonPrompts, cardButtons, crowdedScopes, errorText, issueVars, prVars, reviewVars, type Vars } from '../shared/actions'
import { parseSeverityNames, type SeverityNames } from '../shared/autoreview'
import { autoLine, focusLine } from '../shared/autoline'
import { SETTING_TOOLS } from '../shared/setup'
import { type AskedAction, autoOffer, canMerge, CONFIRM_GUARD_MS, CONFIRM_MS, directOffer, isAutoAction, mergePrompt, needsConfirm } from '../shared/direct'
import { UNDO_MS } from '../shared/activity'
import { GH_MISSING } from '../shared/fetch'
import { ageColor, detailsText, isUnchangedRerequest, itemKey, parseReviewSkill, type PendingReview, reviewPrompt, reviewPrompts, waitingDays } from '../shared/inbox'
import { isRepoAt, type Workspace, workspacesOn } from '../shared/link'
import { placeIn } from '../shared/sessions'
import type { InboxView } from '../shared/rpc'
import { inboxSettings } from '../shared/settings'
import { DISPLAY_PARTS, parseHidden, toggled, type DisplayPart } from '../shared/display'
import { atLeast, byTurn, checkLine, issueHide, issueHideKey, nextTask, nextText, nextTone, prChips, prHide, prHideKey, REFERENCE_DAYS, reviewerLines, ruleLines, taskOf, taskPrompts, type Tone as FactTone, type Turn, workWhere } from '../shared/tabs'
import { snoozeUntil } from '../shared/notes'
import { resultOf, searchGroups, searchUrl } from '../shared/searches'
import type { Actions, ButtonScope, CardDetails, DirectAction, GroupHit, InboxItem, IssueItem, MyPr, Note, PostedReview, SearchGroup, Thread } from '../shared/types'
import { awayTests, cardKey, focusTab, isUnread, notifications, search, thisRepoFirst } from '../shared/view'
import { onNewLine, useFill } from './fill'
import { useAuto, useAutoCheck, useAutoSetup, useButtons, useDirect, useHide, useInbox, useNote, useRefresh, useSeen, useThread } from './inbox'
import { useMessages } from './messages'
import { Appear, BASE, Chevron, Collapse, Flash, MotionOff, Press, Pulse } from './motion'

const TABS = ['review', 'work', 'browse'] as const
// `here`: This repo is chosen over All, while the tabs mix repositories.
const tabState = z.object({ tab: z.enum(TABS), open: z.array(z.string()), folded: z.array(z.string()).default([]), here: z.boolean().default(false) })
type TabState = z.infer<typeof tabState>
const START: TabState = { tab: 'review', open: [], folded: [], here: false }

type Tone = 'error' | 'warning' | 'success' | 'suggestion' | 'subtle' | 'inactive'
const toneColor = (c: PluginTheme['colors'], tone: Tone) =>
  tone === 'error' ? c.statusDanger : tone === 'warning' ? c.statusWarning : tone === 'success' ? c.statusSuccess : tone === 'suggestion' ? c.accent : c.foregroundMuted
// A fact about my PR: colour only where something blocks, plain text where it is mine to do, muted otherwise.
const factColor = (c: PluginTheme['colors'], tone: FactTone) => (tone === 'text' ? c.foreground : toneColor(c, tone))

const styles = (c: PluginTheme['colors'], compact: boolean) => {
  const pad = compact ? 12 : 16
  return {
    screen: { flex: 1, backgroundColor: c.surface0 },
    head: { paddingHorizontal: pad, paddingTop: 12, paddingBottom: 8 },
    headRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
    status: { flex: 1, color: c.foregroundMuted, fontSize: 12 },
    error: { color: c.statusDanger, fontSize: 12, marginTop: 4 },
    seg: { flexDirection: 'row' as const, gap: 6, paddingHorizontal: pad, paddingBottom: 10 },
    segItem: (on: boolean, hovered = false) => ({ flex: 1, minHeight: compact ? 44 : 32, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.surface2 : hovered ? c.surface1 : 'transparent' }),
    segText: (on: boolean) => ({ color: on ? c.foreground : c.foregroundMuted, fontSize: 13, fontWeight: on ? ('600' as const) : ('400' as const) }),
    group: { marginHorizontal: pad, marginBottom: 10, borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: c.surface1, overflow: 'hidden' as const },
    groupHead: { flex: 1, color: c.foreground, fontSize: 13, fontWeight: '600' as const },
    groupHeadRow: { flexDirection: 'row' as const, alignItems: 'center' as const, minHeight: compact ? 44 : 28, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 2 },
    // The open or picked row: a darker surface and an accent edge, so the eye finds it in a long list.
    row: (open: boolean, first: boolean, hovered = false) => ({ paddingLeft: 7, paddingRight: 10, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: c.border, borderLeftWidth: 3, borderLeftColor: open ? c.accent : 'transparent', backgroundColor: open || hovered ? c.surface2 : 'transparent' }),
    top: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, gap: 8, alignItems: 'center' as const },
    whereRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, flexShrink: 1 },
    where: { flexShrink: 1, color: c.foregroundMuted, fontSize: 12 },
    flag: { color: c.foreground, fontSize: 11, paddingHorizontal: 5, borderRadius: 4, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2, overflow: 'hidden' as const },
    right: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 2 },
    tag: (color: string, strong: boolean) => ({ color, fontSize: 12, fontWeight: strong ? ('600' as const) : ('400' as const) }),
    name: { color: c.foreground, fontSize: 13, fontWeight: '600' as const, marginTop: 2 },
    line: { color: c.foreground, fontSize: 13, marginTop: 2 },
    lead: (color: string) => ({ color, fontSize: 12, fontWeight: '600' as const, marginTop: 4 }),
    chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: 4, marginTop: 6 },
    chip: (color: string, border: string) => ({ color, fontSize: 11, lineHeight: 18, paddingHorizontal: 6, borderRadius: 4, borderWidth: 1, borderColor: border, backgroundColor: c.surface0, overflow: 'hidden' as const, fontVariant: ['tabular-nums' as const] }),
    fact: { flexDirection: 'row' as const, gap: 6, marginTop: 2 },
    factMark: (color: string) => ({ width: 16, color, fontSize: 12, fontWeight: '600' as const }),
    factText: { flex: 1, color: c.foreground, fontSize: 12 },
    label: { color: c.foreground, fontSize: 12, fontWeight: '600' as const, marginTop: 12 },
    warn: { color: c.statusWarning, fontSize: 13 },
    metaRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, marginTop: 8 },
    meta: { flex: 1, color: c.foregroundMuted, fontSize: 12 },
    auto: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, marginTop: 6 },
    dot: (color: string) => ({ width: 8, height: 8, borderRadius: 4, backgroundColor: color }),
    autoText: (color: string) => ({ flex: 1, color, fontSize: 12 }),
    buttons: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: 6, marginTop: 10 },
    buttonGroup: { flex: 1, flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
    button: (main: boolean) => ({ minHeight: compact ? 44 : 32, minWidth: compact ? 44 : 32, paddingHorizontal: 10, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: main ? c.accent : c.border, backgroundColor: main ? c.accent : c.surface0 }),
    note: (color: string) => ({ color, fontSize: 12, marginTop: 6 }),
    buttonText: (main: boolean) => ({ color: main ? c.accentForeground : c.foreground, fontSize: 12, fontWeight: main ? ('600' as const) : ('400' as const) }),
    empty: { color: c.foregroundMuted, fontSize: 13, paddingHorizontal: pad, paddingVertical: 12 },
    more: { color: c.foregroundMuted, fontSize: 12, paddingHorizontal: pad, paddingVertical: 8, minHeight: compact ? 44 : 0 },
    desk: { flex: 1, flexDirection: 'row' as const, borderTopWidth: 1, borderTopColor: c.border },
    sections: { width: 220, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border, paddingVertical: 6 },
    sectionGap: { height: 10 },
    deskHead: (hovered: boolean) => ({ flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, minHeight: compact ? 44 : 32, paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: hovered ? c.surface2 : c.surface1 }),
    deskHeadText: { color: c.foreground, fontSize: 13, fontWeight: '600' as const },
    section: (on: boolean, hovered = false) => ({ flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, gap: 8, minHeight: 32, paddingVertical: 4, paddingHorizontal: 12, marginHorizontal: 6, borderRadius: 6, backgroundColor: on || hovered ? c.surface2 : 'transparent' }),
    sectionText: (on: boolean) => ({ flexShrink: 1, color: on ? c.foreground : c.foregroundMuted, fontSize: 13, fontWeight: on ? ('600' as const) : ('400' as const) }),
    count: (color: string) => ({ color, fontSize: 12, fontVariant: ['tabular-nums' as const] }),
    list: { width: 360, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border },
    detail: { flex: 1, minWidth: 0 },
    detailBody: { padding: 16, maxWidth: 720 },
    detailWhere: { color: c.foregroundMuted, fontSize: 12 },
    detailName: { color: c.foreground, fontSize: 17, fontWeight: '600' as const, marginTop: 4 },
    detailLead: { color: c.foreground, fontSize: 14, marginTop: 6 },
    autoBar: { marginHorizontal: pad, marginBottom: 10, borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: c.surface1, overflow: 'hidden' as const },
    autoHead: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, minHeight: compact ? 44 : 32, paddingHorizontal: 10 },
    autoHeadText: { flex: 1, color: c.foreground, fontSize: 12 },
    autoBody: { paddingHorizontal: 10, paddingBottom: 10, gap: 4 },
    kv: { flexDirection: 'row' as const, gap: 12 },
    kvKey: { width: compact ? 130 : 200, color: c.foregroundMuted, fontSize: 12 },
    kvValue: { flex: 1, color: c.foreground, fontSize: 12 },
    search: { flex: 1, minHeight: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.foreground, fontSize: 13, backgroundColor: c.surface1 },
    noteLine: { color: c.accent, fontSize: 12, marginTop: 2 },
    // The open row's first lines: the workspaces working on it, then its labels, comments and unusual base.
    sessionLine: { color: c.accent, fontSize: 12, marginTop: 2 },
    details: { color: c.foregroundMuted, fontSize: 12, marginTop: 2 },
    unread: { color: c.accent, fontSize: 10 },
    // A list's name inside Browse: Saved searches, then Notifications.
    heading: { color: c.foreground, fontSize: 13, fontWeight: '600' as const, paddingHorizontal: pad, paddingTop: 6, paddingBottom: 8 },
    // A saved search's loading, failed or empty line, or its link to the rest on GitHub, inside its group.
    groupNote: (color: string) => ({ color, fontSize: 12, paddingHorizontal: 10, paddingVertical: 8, minHeight: compact ? 44 : 0 }),
    noteInput: { minHeight: compact ? 44 : 32, marginTop: 10, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.foreground, fontSize: 13, backgroundColor: c.surface0 },
  }
}
type Styles = ReturnType<typeof styles>

function Button({ s, label, main = false, icon, onPress, color, expanded }: { s: Styles; label: string; main?: boolean; icon?: string; onPress: () => void; color?: string; expanded?: boolean }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded} onPress={onPress} scale={0.95} style={({ hovered }) => [s.button(main), hovered && { opacity: 0.88 }]}>
      {icon ? <Icon name={icon} size={14} color={color} /> : <Text style={s.buttonText(main)}>{label}</Text>}
    </Press>
  )
}

// A card's writes to GitHub, as the drawer's card row offers them: an auto review's posts, Discard, Review again and its run, and with Direct
// GitHub actions on, Approve, Ready for review, Update branch, Rerun failed CI and Assign me. A write others see asks on the card first, naming
// the account it goes out as; the ask goes back by itself after 10 s, and a confirm right after the press is that press repeated, not a decision.
// Rerun and Assign me go at once, and Assign me keeps an Undo for 10 s. The press and how it went stay on the card; the server refuses one the
// PR or the job has moved past.
type Writes = { actions: DirectAction[]; suggested?: DirectAction; run?: 'retry' | 'start' }
type CardTarget = { key: string; repo: string; number: number; title: string; sha?: string }
type Out = { ok: boolean; message: string }
function WriteRow({ s, c, card, offer, login }: { s: Styles; c: PluginTheme['colors']; card: CardTarget; offer: Writes; login?: string }) {
  const { m, t } = useMessages()
  const auto = useAuto()
  const direct = useDirect()
  const toast = useToast()
  const [asking, setAsking] = useState<{ action: AskedAction; at: number }>()
  const [result, setResult] = useState<{ action: DirectAction | 'run'; phase: 'sending' | 'done' | 'failed'; message: string; undo?: boolean }>()
  useEffect(() => {
    if (asking === undefined) return
    const timer = setTimeout(() => setAsking(a => (a === asking ? undefined : a)), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [asking])
  useEffect(() => {
    if (!result?.undo) return
    const timer = setTimeout(() => setResult(r => (r === result ? { ...r, undo: false } : r)), UNDO_MS)
    return () => clearTimeout(timer)
  }, [result])
  const failed = (action: DirectAction | 'run', error: unknown) => setResult({ action, phase: 'failed', message: m.direct.failed(error instanceof Error ? error.message : String(error)) })
  const send = (action: DirectAction | 'run') => {
    setResult({ action, phase: 'sending', message: '' })
    const after = {
      onSuccess: (out: Out) => {
        // A run asked for shows on the auto review line; a write keeps its outcome here.
        setResult(out.ok ? (action === 'run' ? undefined : { action, phase: 'done', message: out.message, undo: action === 'assign' }) : out.message ? { action, phase: 'failed', message: out.message } : undefined)
        if (out.ok && out.message) toast.show(out.message)
      },
      onError: (error: unknown) => failed(action, error),
    }
    if (action === 'run' || isAutoAction(action)) auto.mutate({ key: card.key, action, sha: card.sha ?? '' }, after)
    else direct.mutate({ key: card.key, action, sha: card.sha }, after)
  }
  const undo = () =>
    direct.mutate({ key: card.key, action: 'assign', undo: true }, { onSuccess: (out: Out) => setResult(out.ok ? undefined : { action: 'assign', phase: 'failed', message: out.message }), onError: error => failed('assign', error) })
  if (asking !== undefined) {
    const { action, at } = asking
    return (
      <View style={{ marginTop: 10 }}>
        <Text style={s.warn} accessibilityLiveRegion="polite">{m.direct.ask[action](`${card.repo}#${card.number} "${card.title}"`, login || '…')}</Text>
        <View style={s.buttons}>
          <Button s={s} label={m.direct.cancel} onPress={() => setAsking(undefined)} />
          <Button s={s} main label={m.direct.confirm[action]} onPress={() => {
            if (Date.now() - at < CONFIRM_GUARD_MS) return
            setAsking(undefined)
            send(action)
          }} />
        </View>
      </View>
    )
  }
  // A write already sent or done leaves its button off the row; a failed one can be pressed again.
  const shown = offer.actions.filter(a => !(result?.action === a && result.phase !== 'failed'))
  if (result === undefined && shown.length === 0 && offer.run === undefined) return null
  const run = offer.run === 'retry' ? m.auto.retry : offer.run === 'start' ? t('autoStart') : undefined
  const press = (a: DirectAction) => (needsConfirm(a) ? (setResult(undefined), setAsking({ action: a, at: Date.now() })) : send(a))
  return (
    <>
      {shown.length > 0 || run || result?.undo ? (
        <View style={s.buttons}><View style={s.buttonGroup}>
          {result?.undo ? <Button s={s} label={m.activity.undo} onPress={undo} /> : null}
          {shown.map(a => <Button key={a} s={s} main={a === offer.suggested} label={m.direct.label[a]} onPress={() => press(a)} />)}
          {run && result?.phase !== 'sending' ? <Button s={s} label={run} onPress={() => send('run')} /> : null}
        </View></View>
      ) : null}
      {result?.phase === 'sending' ? <Text style={s.note(c.foregroundMuted)}>{m.direct.sending}</Text> : null}
      {result?.phase === 'done' && result.action !== 'run' ? <Text style={s.note(c.statusSuccess)}>✓ {m.direct.done[result.action]}</Text> : null}
      {result?.phase === 'failed' ? <Text style={s.note(c.statusWarning)}>{result.message}</Text> : null}
    </>
  )
}

// My note on a card, as the drawer writes it above the title: its text and the day its snooze ends.
function noteText(note: Note | undefined, m: Messages): string | undefined {
  const until = note?.until === undefined ? undefined : new Date(note.until)
  const parts = [note?.text ? m.note.shown(note.text) : '', until ? m.note.until(until.getMonth() + 1, until.getDate()) : ''].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

// The drawer's note editor under a card's buttons: Save keeps the card in view, a snooze puts it away until 9 a.m. tomorrow or next Monday,
// or sooner on its news. A note that does not save keeps the editor open with its text.
function NoteEditor({ s, c, noteKey, text, onDone }: { s: Styles; c: PluginTheme['colors']; noteKey: string; text: string; onDone: () => void }) {
  const { m } = useMessages()
  const note = useNote()
  const toast = useToast()
  const [draft, setDraft] = useState(text)
  const save = (until?: number) => {
    if (note.isPending) return
    note.mutate({ key: noteKey, text: draft, ...(until === undefined ? {} : { until }) }, { onSuccess: out => (out.ok ? onDone() : toast.show(m.toast.retry)), onError: () => toast.show(m.toast.retry) })
  }
  return (
    <View>
      <TextInput style={s.noteInput} value={draft} onChangeText={setDraft} onSubmitEditing={() => save()} placeholder={m.note.placeholder} placeholderTextColor={c.foregroundMuted} accessibilityLabel={m.note.label} autoFocus returnKeyType="done" />
      <View style={s.buttons}><View style={s.buttonGroup}>
        <Button s={s} main label={m.note.save} onPress={() => save()} />
        <Button s={s} label={m.note.tomorrow} onPress={() => save(snoozeUntil('tomorrow', new Date()))} />
        <Button s={s} label={m.note.nextWeek} onPress={() => save(snoozeUntil('nextWeek', new Date()))} />
        <Button s={s} label={m.note.cancel} onPress={onDone} />
      </View></View>
    </View>
  )
}

// Where a card is from, after a dot in its tag's colour when it needs me soon and the drawer's ● when it changed since the inbox was last
// closed, and the re-requested flag.
function Where({ s, where, flag, dot, unread }: { s: Styles; where: string; flag?: string; dot?: string; unread?: boolean }) {
  return (
    <View style={s.whereRow}>
      {dot ? <View style={s.dot(dot)} /> : null}
      {unread ? <Text style={s.unread}>●</Text> : null}
      <Text style={s.where} numberOfLines={1}>{where}</Text>
      {flag ? <Text style={s.flag}>{flag}</Text> : null}
    </View>
  )
}

// One card: its top line, name and first line always; the rest only while it is open.
function Row({ s, c, first, open, onToggle, where, flag, dot, unread, tag, tagColor, strong, name, line, lead, chips, note, children, label, flash }: {
  s: Styles; c: PluginTheme['colors']; first: boolean; open: boolean; onToggle: () => void; flash: string; where: string; flag?: string; dot?: string; unread?: boolean; tag: string; tagColor: string; strong: boolean; name: string; line?: string; lead?: Card['lead']; chips?: Card['chips']; note?: string; children: ReactNode; label: string
}) {
  const [hovered, setHovered] = useState(false)
  return (
    <View style={s.row(open, first, hovered)}>
      <Flash trigger={flash} color={c.accent} />
      <Press accessibilityRole="button" aria-expanded={open} accessibilityLabel={label} onPress={onToggle} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} scale={0.99}>
        <View style={s.top}>
          <Where s={s} where={where} flag={flag} dot={dot} unread={unread} />
          <View style={s.right}>
            <Text style={s.tag(tagColor, strong)}>{tag}</Text>
            <Chevron open={open} color={c.foregroundMuted} />
          </View>
        </View>
        {lead ? <Text style={s.lead(lead.color)} numberOfLines={1}>{lead.text}</Text> : null}
        {note ? <Text style={s.noteLine} numberOfLines={open ? undefined : 1}>{note}</Text> : null}
        <Text style={s.name} numberOfLines={open ? undefined : 2}>{name}</Text>
        {line ? <Text style={s.line} numberOfLines={open ? undefined : 1}>{line}</Text> : null}
        <Chips s={s} chips={chips} />
      </Press>
      <Collapse open={open}>{children}</Collapse>
    </View>
  )
}

// My PR's facts as small bordered chips; the border takes the colour only where something blocks.
function Chips({ s, chips }: { s: Styles; chips?: Card['chips'] }) {
  if (!chips || chips.length === 0) return null
  return <View style={s.chips}>{chips.map(chip => <Text key={chip.text} style={s.chip(chip.color, chip.border)}>{chip.text}</Text>)}</View>
}

// A card as both views draw it: the folding list opens `detail` under its head, the desk shows it on the right.
// My PRs lead with the next step and carry their facts as chips; `dot` marks a PR that is my turn.
type Card = {
  key: string; where: string; flag?: string; tag: string; tagColor: string; strong: boolean; name: string; line?: string; label: string; detail: ReactNode
  lead?: { text: string; color: string }; chips?: { text: string; color: string; border: string }[]; dot?: string
  // My note and its snooze day, above the name; `away` marks a search result I hid or snoozed; `unread` changed since the inbox was last closed.
  note?: string; away?: boolean; unread?: boolean
}

// A group of cards under a header that folds it away; the header keeps its count while folded.
function Group({ s, c, title, folded, onFold, children }: { s: Styles; c: PluginTheme['colors']; title: string; folded: boolean; onFold: () => void; children: ReactNode[] }) {
  if (children.length === 0) return null
  return (
    <View style={s.group}>
      <Press accessibilityRole="button" aria-expanded={!folded} accessibilityLabel={title} onPress={onFold} scale={0.99} style={({ hovered }) => [s.groupHeadRow, hovered && { backgroundColor: c.surface2 }]}>
        <Text style={s.groupHead} accessibilityRole="header">{title}</Text>
        <Chevron open={!folded} color={c.foregroundMuted} />
      </Press>
      <Collapse open={!folded}>{children}</Collapse>
    </View>
  )
}

// Whether auto review is on, with which reviewer and how many it started today, and the drawer's Auto review switch beside it; under them the
// drawer band's line: the review running, how long it has run and how many more wait, else the next one to start. It folds open to every
// option it runs with, the settings and Set up with Claude. Turning it on asks first, as it spends tokens and shows on others' pull
// requests; the first time ever, the settings open after.
function AutoBar({ s, c, view, names, openSettings }: { s: Styles; c: PluginTheme['colors']; view: InboxView; names: SeverityNames; openSettings?: () => void }) {
  const { m, t } = useMessages()
  const settings = useSettings(inboxSettings)
  const toast = useToast()
  const fill = useFill()
  const setup = useAutoSetup()
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState<number>()
  useEffect(() => {
    if (asking === undefined) return
    const timer = setTimeout(() => setAsking(a => (a === asking ? undefined : a)), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [asking])
  if (settings.status !== 'ready') return null
  const v = settings.values
  const today = view.autoToday ?? 0
  const focus = v.autoReview ? focusLine(view.auto, view.items, m, Date.now(), names) : undefined
  const summary = v.autoReview
    ? [t('status.on'), v.reviewer.split('/').pop() ?? v.reviewer, v.daily === null ? t('status.todayAll', { count: today }) : t('status.today', { count: today, limit: v.daily })]
    : [t('status.off')]
  const turn = (isOn: boolean) =>
    void settings.save({ ...v, autoReview: isOn }, settings.revision).then(async saved => {
      if (!saved) return toast.show(m.toast.retry)
      toast.show(isOn ? m.auto.turnedOn : m.auto.turnedOff)
      if (isOn && openSettings && (await setup().catch(() => ({ first: false }))).first) openSettings()
    })
  const setupWithClaude = () => fill(d => onNewLine(d, m.prompt.autoSetup(SETTING_TOOLS.list, SETTING_TOOLS.set)))
  const post = { pending: t('settings.postPending'), comment: t('settings.postComment'), verdict: t('settings.postVerdict') }[v.post]
  const rows: [string, string][] = [
    [t('settings.reviewer'), v.reviewer],
    [t('settings.daily'), v.daily === null ? t('status.noLimit') : String(v.daily)],
    [t('settings.settle'), String(v.settleMinutes)],
    [t('settings.post'), post],
    [t('settings.verify'), v.verify ? t('status.yes') : t('status.no')],
    [t('settings.skills'), v.skills || t('status.none')],
    [m.auto.settingNames.autoReviewLarge, v.large ? t('status.yes') : t('status.no')],
    [m.auto.settingNames.autoReviewBacklog, v.backlog ? t('status.yes') : t('status.no')],
    [m.auto.settingNames.autoReviewMaxTurns, String(v.maxTurns)],
    [m.auto.settingNames.autoReviewTools, v.tools === 'all' ? t('settings.toolsAll') : t('settings.toolsRead')],
  ]
  if (asking !== undefined)
    return (
      <View style={[s.autoBar, s.autoBody, { paddingTop: 10 }]}>
        <Text style={s.warn} accessibilityLiveRegion="polite">{t('auto.ask')}</Text>
        <Text style={s.details}>{t('auto.askSettings')}</Text>
        <View style={s.buttons}><View style={s.buttonGroup}>
          <Button s={s} label={m.direct.cancel} onPress={() => setAsking(undefined)} />
          <Button s={s} main label={m.auto.turnOn} onPress={() => {
            if (Date.now() - asking < CONFIRM_GUARD_MS) return
            setAsking(undefined)
            turn(true)
          }} />
        </View></View>
      </View>
    )
  return (
    <View style={s.autoBar}>
      <View style={s.autoHead}>
        <Press accessibilityRole="button" aria-expanded={open} accessibilityLabel={t('status.details')} onPress={() => setOpen(!open)} scale={0.99} containerStyle={{ flex: 1 }} style={({ hovered }) => [s.autoHead, { paddingHorizontal: 0 }, hovered && { opacity: 0.88 }]}>
          <Pulse active={focus?.isRunning === true} color={!v.autoReview ? c.foregroundMuted : focus?.isRunning ? c.statusWarning : c.statusSuccess} />
          <Text style={s.autoHeadText} numberOfLines={1}>{summary.join(' · ')}</Text>
          <Chevron open={open} color={c.foregroundMuted} />
        </Press>
        <Button s={s} main={v.autoReview} label={v.autoReview ? m.auto.switchOn : m.auto.switchOff} onPress={() => (v.autoReview ? turn(false) : setAsking(Date.now()))} />
      </View>
      {focus ? <Text style={[s.details, { paddingHorizontal: 10, paddingBottom: 8, marginTop: 0, color: focus.isRunning ? c.statusWarning : c.foregroundMuted }]} numberOfLines={2}>{focus.text}</Text> : null}
      <Collapse open={open}>
        <View style={s.autoBody}>
          {v.autoReview ? rows.map(([key, value]) => (
            <View key={key} style={s.kv}>
              <Text style={s.kvKey}>{key}</Text>
              <Text style={s.kvValue} numberOfLines={1}>{value}</Text>
            </View>
          )) : null}
          <View style={s.buttons}><View style={s.buttonGroup}>
            {openSettings ? <Button s={s} label={t('status.openSettings')} onPress={openSettings} /> : null}
            <Button s={s} label={m.auto.setupWithClaude} onPress={setupWithClaude} />
          </View></View>
        </View>
      </Collapse>
    </View>
  )
}

// The inbox as one surface: the Explorer panel keeps what is open in its tab, the full screen for as long as it is shown.
// `hostId` is the daemon whose workspaces may be working on a card; `workspace` the Explorer panel's own, whose repository is This repo.
function Inbox({ theme, layout, state, setState, desk, openSettings, flash = '', hostId, workspace }: { theme: PluginTheme; layout: { compact: boolean }; state: TabState; setState: (next: TabState) => void; desk?: DeskProps; openSettings?: () => void; flash?: string; hostId: string; workspace?: { root: string; directory: string } }) {
  const { m, t } = useMessages()
  const q = useInbox()
  const refresh = useRefresh()
  const hide = useHide()
  const note = useNote()
  const thread = useThread()
  const toast = useToast()
  const fill = useFill()
  const buttons = useButtons()
  const settings = useSettings(inboxSettings)
  const markSeen = useSeen()
  const checkAuto = useAutoCheck()
  // When the inbox was last closed, as it read on opening: a card stays marked until the inbox closes again.
  const seenAt = useRef<number | undefined>(undefined)
  useEffect(() => markSeen, [])
  // The daemon's workspaces with a branch checked out, each a group keyed by what the inbox reads of it.
  const workspaceGroups = useWorkspaces({
    hosts: [hostId],
    where: w => !w.background && w.archivingAt === null && w.branch !== null,
    groupBy: w => JSON.stringify([w.title ?? w.name, w.branch, w.projectRootPath]),
  })
  const [displayOpen, setDisplayOpen] = useState(false)
  // The card whose note is being written, one at a time as in the drawer.
  const [editing, setEditing] = useState('')
  // The card whose Actions row is open, one at a time as in the drawer, and whether All actions is.
  const [more, setMore] = useState('')
  const [allOpen, setAllOpen] = useState(false)
  const c = theme.colors
  const s = useMemo(() => styles(c, layout.compact), [c, layout.compact])
  // Where each section starts in the desk's list, so a section on the left can move the list to it.
  const listRef = useRef<ScrollView>(null)
  const offsets = useRef<Record<string, number>>({})
  // Where each row and section header sits in the desk's list, so a notice's card can be scrolled to.
  const rowAt = useRef<Record<string, { section: string; y: number }>>({})
  const headHeight = useRef<Record<string, number>>({})
  useEffect(() => {
    if (!flash) return
    const key = flash.slice(0, flash.lastIndexOf('@'))
    // After the section has had time to unfold.
    const timer = setTimeout(() => {
      const row = rowAt.current[key]
      if (row) listRef.current?.scrollTo({ y: Math.max(0, (offsets.current[row.section] ?? 0) + (headHeight.current[row.section] ?? 0) + row.y - 48), animated: true })
    }, BASE + 80)
    return () => clearTimeout(timer)
  }, [flash])

  if (q.isPending) return <Loading />
  const view = q.data
  if (view === undefined) return <Text style={s.empty}>{m.status.error(q.error instanceof Error ? q.error.message : String(q.error))}</Text>

  const now = Date.now()
  seenAt.current ??= view.seenAt
  const workspaces = workspaceGroups.map(g => JSON.parse(g.key) as [string, string, string]).map(([name, branch, root]): Workspace => ({ name, branch, root }))
  const hiddenParts = settings.status === 'ready' ? parseHidden(settings.values.hidden) : []
  const shows = (part: DisplayPart) => !hiddenParts.includes(part)
  // Direct GitHub actions are off until the settings say otherwise; an auto review's writes show either way.
  const directOn = settings.status === 'ready' && settings.values.directActions
  // What the four severities are called, wherever a review's findings show: my names when I set all four, else the language's.
  const names = parseSeverityNames(settings.status === 'ready' ? settings.values.severityNames : '', m.auto.severities)
  const setDisplay = (next: DisplayPart[]) => {
    if (settings.status === 'ready') void settings.save({ ...settings.values, hidden: next }, settings.revision)
  }
  const isOpen = (key: string) => state.open.includes(key)
  const toggle = (key: string) => setState({ ...state, open: isOpen(key) ? state.open.filter(k => k !== key) : [...state.open, key] })
  const foldGroup = (id: string) => setState({ ...state, folded: state.folded.includes(id) ? state.folded.filter(k => k !== id) : [...state.folded, id] })
  // This repo: the panel's workspace's repository, which none of the screen's cards is.
  const isHere = (repo: string) => workspace !== undefined && isRepoAt(repo, workspace.root, view.folders)
  // Where a card's work happens: the folder repoPaths names, else the agent's own.
  const placeOf = (repo: string) => placeIn(repo, view.folders)
  // A button's {{.RepoPath}}: that folder, or this workspace's when the card is from its repository.
  const pathOf = (repo: string) => {
    const place = placeOf(repo)
    return place.kind === 'folder' ? place.path : place.kind === 'here' && workspace && isHere(repo) ? workspace.directory : ''
  }
  // The workspaces working on each review request and PR of mine, by card key: In progress in a session.
  const working = workspacesOn([...view.items.map(i => ({ key: cardKey(i), repo: i.repo, branch: i.headRef })), ...view.mine.map(pr => ({ key: cardKey(pr), repo: pr.repo, branch: pr.branch }))], workspaces)
  const busy = (card: InboxItem | MyPr) => working[cardKey(card)] !== undefined
  const scoped = thisRepoFirst(view, isHere, state.here, now, { review: busy, pr: busy })
  // The reviewSkill setting, which every Review with Claude names.
  const skill = settings.status === 'ready' ? parseReviewSkill(settings.values.reviewSkill) : ''
  // My buttons from actions.json; until they are read, and when they cannot be, the built-in ones.
  const own: Actions = buttons.data?.actions ?? { buttons: [], groups: [], errors: [] }
  // My pending review on a request, which Review with Claude then refines rather than starting another.
  const pendingOf = (item: InboxItem): PendingReview | undefined => {
    const job = view.auto[cardKey(item)]
    const id = job?.kind === 'done' || job?.kind === 'stale' ? job.reviewId : undefined
    return id === undefined ? undefined : { id, where: workWhere(placeOf(item.repo), item.repo, true, m) }
  }
  // A card's Actions: the buttons of its kind, each filling its request for this card. None of its kind, no Actions.
  const actionsButton = (key: string, scope: ButtonScope) =>
    cardButtons(m, own, scope).length > 0 ? <Button s={s} label={m.buttons.more} expanded={more === key} onPress={() => setMore(more === key ? '' : key)} /> : null
  const actionsRow = (key: string, scope: ButtonScope, vars: Vars) =>
    more === key ? (
      <View style={s.buttons}><View style={s.buttonGroup}>
        {cardButtons(m, own, scope).map(b => <Button key={b.id} s={s} label={b.name} onPress={() => fill(d => buttonPrompts(d, [{ prompt: b.prompt, vars }]))} />)}
      </View></View>
    ) : null
  // All actions: Review with Claude and each review button for every ready request at once, in the order shown; drafts and cards put away are
  // left out by the caller.
  const allActions = (cards: InboxItem[], title: string) =>
    cards.length === 0 ? null : (
      <Group s={s} c={c} title={title} folded={!allOpen} onFold={() => setAllOpen(!allOpen)}>
        {[
          <View key="all" style={{ paddingHorizontal: 10, paddingBottom: 10 }}><View style={s.buttonGroup}>
            <Button s={s} main label={m.card.review} onPress={() => fill(d => reviewPrompts(d, cards, m, Object.fromEntries(cards.flatMap(i => { const p = pendingOf(i); return p ? [[itemKey(i), p]] : [] })), skill))} />
            {cardButtons(m, own, 'review').map(b => <Button key={b.id} s={s} label={b.name} onPress={() => fill(d => buttonPrompts(d, cards.map(i => ({ prompt: b.prompt, vars: { ...reviewVars(i), RepoPath: pathOf(i.repo) } }))))} />)}
          </View></View>,
        ]}
      </Group>
    )
  // An actions.json entry left out, a kind of card with too many buttons, or buttons that could not be read, so only the built-in ones show:
  // said under the lists, as the drawer says it.
  const crowded = crowdedScopes([...cardButtons(m, own, 'review'), ...cardButtons(m, own, 'pr'), ...cardButtons(m, own, 'issue')])
  const buttonWarnings =
    own.errors.length + crowded.length > 0 || buttons.isError ? (
      <View style={{ paddingHorizontal: layout.compact ? 12 : 16, paddingVertical: 8 }}>
        {buttons.isError ? <Text style={s.note(c.statusWarning)}>{t('buttons.failed', { message: buttons.error instanceof Error ? buttons.error.message : String(buttons.error) })}</Text> : null}
        {own.errors.map(error => <Text key={error.at} style={s.note(c.statusWarning)}>{errorText(error, m)}</Text>)}
        {crowded.map(([scope, n]) => <Text key={scope} style={s.note(c.statusWarning)}>{m.buttons.tooMany(n, m.buttons.scopes[scope])}</Text>)}
        <Text style={s.note(c.foregroundMuted)}>{t('buttons.hint')}</Text>
      </View>
    ) : null

  const { review, work } = scoped
  // The workspaces working on the card, then its labels, comments and unusual base, as the drawer opens a card.
  const topLines = (key: string, card: CardDetails) => {
    const names = working[key]
    const details = shows('details') ? detailsText(card, m) : ''
    return (
      <>
        {names ? <Text style={s.sessionLine}>{m.session.at(names.join(', '))}</Text> : null}
        {details ? <Text style={s.details}>{details}</Text> : null}
      </>
    )
  }
  // `· this repo` after where a card is from, only while the tabs mix repositories.
  const hereTag = (repo: string) => (scoped.isMixed && isHere(repo) ? ` · ${m.card.thisRepo}` : '')
  // Review with Claude and the review buttons over every ready request, in progress ones first, as the drawer lists them.
  const readyRequests = [...review.session.filter(i => !i.isDraft), ...review.direct, ...review.team]
  // Note and, once there is a note, Clear, beside Hide; the editor opens under the card's buttons.
  const noteButtons = (key: string) => [
    <Button key="note" s={s} label={m.note.edit} onPress={() => setEditing(editing === key ? '' : key)} />,
    ...(view.notes[key] ? [<Button key="clear" s={s} label={m.note.clear} onPress={() => note.mutate({ key, clear: true }, { onSuccess: out => out.ok || toast.show(m.toast.retry), onError: () => toast.show(m.toast.retry) })} />] : []),
  ]
  const noteEditor = (key: string) => (editing === key ? <NoteEditor s={s} c={c} noteKey={key} text={view.notes[key]?.text ?? ''} onDone={() => setEditing('')} /> : null)
  const reviewCount = readyRequests.length
  const workCount = work.prs.length + work.issues.length + work.references.length
  // My PRs by whose turn it is, without those in progress in a session, which have their own group above.
  const turns = byTurn(work.prs.filter(pr => !busy(pr)))
  const running = Object.values(view.auto).filter(a => a.kind === 'running').length
  const updated = view.fetchedAt === null ? (view.status === 'error' ? '' : m.status.firstFetch) : view.status === 'loading' ? m.status.loading : m.status.updated(Math.floor((now - view.fetchedAt) / 60_000))

  const reviewCard = (item: InboxItem): Card => {
    const key = cardKey(item)
    const days = waitingDays(item.requestedAt, now)
    const auto = autoLine(view.auto[key], m, now, names)
    const done = view.auto[key]
    const offer = autoOffer(done)
    const since = item.sinceLastReview ? `${m.card.sinceMyReview}: ${item.sinceLastReview}` : undefined
    const where = [`${item.repo} #${item.number}${hereTag(item.repo)}`, item.team ?? ''].filter(Boolean).join(' · ')
    const flag = isUnchangedRerequest(item) ? m.card.rerequestUnchanged(item.headSha.slice(0, 7)) : item.isRerequest ? m.card.rerequest : undefined
    const replies = item.isRerequest && item.repliesSince ? m.card.repliesSince(item.repliesSince) : undefined
    const noteKey = itemKey(item)
    return {
      key, where, flag, unread: isUnread(item.updatedAt, seenAt.current ?? 0), note: noteText(view.notes[noteKey], m), tag: m.card.waiting(days), tagColor: item.isDraft || days < 3 ? c.foregroundMuted : toneColor(c, ageColor(days)), strong: days >= 3,
      name: item.title, line: shows('summary') ? since ?? (item.summary !== item.title ? item.summary : undefined) : undefined, label: [item.title, where, flag, m.card.waiting(days)].filter(Boolean).join(', '),
      detail: (
        <>
          {topLines(key, item)}
          {replies ? <Text style={s.line}>{replies}</Text> : null}
          {shows('summary') && since ? <><Text style={s.label}>{m.card.summary}</Text><Text style={s.line}>{item.summary}</Text></> : null}
          {shows('why') && item.why ? <><Text style={s.label}>{m.card.why}</Text><Text style={s.line}>{item.why}</Text></> : null}
          {shows('why') && item.impact.length > 0 ? <Text style={s.label}>{m.card.impact}</Text> : null}
          {(shows('why') ? item.impact : []).map(i => <Text key={i.text} style={i.warn ? s.warn : s.line}>{i.warn ? '⚠ ' : '· '}{i.text}</Text>)}
          <View style={s.metaRow}>
            <Text style={s.meta}>{shows('author') ? `${item.author} · ${m.card.size(item.files, `${item.additions}`, `${item.deletions}`)}` : ''}</Text>
            <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(item.url)} />
          </View>
          {auto ? <View style={s.auto}><View style={s.dot(toneColor(c, auto.tone))} /><Text style={s.autoText(auto.tone === 'subtle' ? c.foregroundMuted : toneColor(c, auto.tone))}>{auto.text}</Text></View> : null}
          {auto?.note ? <Text style={s.details}>{auto.note}</Text> : null}
          {auto?.findings?.map((f, n) => <Text key={n} style={s.details} numberOfLines={1}>{f}</Text>)}
          <View style={s.buttons}><View style={s.buttonGroup}>
            {/* With my pending review on the PR, the request works on that review rather than starting one. */}
            <Button s={s} main label={offer.refine ? m.auto.refine : m.card.review} onPress={() => fill(d => reviewPrompt(d, item, m, pendingOf(item), skill))} />
            {pendingOf(item) !== undefined ? <Button s={s} label={m.auto.open} onPress={() => void openExternalUrl(`${item.url}/files`)} /> : null}
            {noteButtons(noteKey)}
            <Button s={s} label={m.card.hide} onPress={() => hide.mutate({ key: itemKey(item), value: item.headSha })} />
            {actionsButton(key, 'review')}
          </View></View>
          {actionsRow(key, 'review', { ...reviewVars(item), RepoPath: pathOf(item.repo) })}
          {noteEditor(noteKey)}
          <WriteRow s={s} c={c} card={{ key, repo: item.repo, number: item.number, title: item.title, sha: item.headSha }} offer={{ ...offer, actions: [...offer.actions, ...(directOn ? directOffer(item, done) : [])] }} login={view.login} />
        </>
      ),
    }
  }

  const prCard = (pr: MyPr): Card => {
    const task = nextTask(pr)
    const days = m.card.waiting(waitingDays(pr.createdAt, now))
    const next = nextText(pr, m)
    const tone = nextTone(pr)
    const color = factColor(c, tone)
    const a = pr.axes
    const fact = (mark: string, markColor: string, text: string) => (
      <View key={`${mark}${text}`} style={s.fact}><Text style={s.factMark(markColor)}>{mark}</Text><Text style={s.factText}>{text}</Text></View>
    )
    return {
      key: cardKey(pr), where: `${pr.repo} #${pr.number}${hereTag(pr.repo)}`, unread: isUnread(pr.updatedAt, seenAt.current ?? 0), note: noteText(view.notes[prHideKey(pr)], m), tag: days, tagColor: c.foregroundMuted, strong: false,
      lead: { text: next, color }, dot: a?.turn === 'me' ? (tone === 'text' ? c.accent : color) : undefined,
      chips: prChips(pr, m, hiddenParts).map(chip => ({ text: chip.text, color: factColor(c, chip.tone), border: chip.tone === 'error' ? c.statusDanger : c.border })),
      name: pr.title, label: `${pr.title}, ${pr.repo} #${pr.number}, ${next}, ${days}`,
      detail: (
        <>
        {topLines(cardKey(pr), pr)}
        {a && a.reviewers.length > 0 ? <><Text style={s.label}>{m.myPr.detail.reviewers}</Text>{reviewerLines(a, m).map(r => fact(r.mark, factColor(c, r.tone), `${r.login} · ${r.text}`))}</> : null}
        {a ? <><Text style={s.label}>{m.myPr.detail.rule}</Text>{ruleLines(a, m).map(r => fact(r.ok ? '✓' : '✗', r.ok ? c.statusSuccess : c.foregroundMuted, r.text))}</> : null}
        {a ? <><Text style={s.label}>{m.myPr.detail.checks}</Text>{fact(a.ci === 'fail' || a.merge === 'conflict' ? '✗' : '✓', a.ci === 'fail' || a.merge === 'conflict' ? c.statusDanger : c.statusSuccess, checkLine(a, m))}</> : null}
        {pr.newReviews.map(r => (
          <View key={`${r.by}@${r.at}`} style={s.metaRow}>
            <Text style={s.line}>
              <Text style={{ fontWeight: '600' }}>{[r.by, m.card.ago(waitingDays(r.at, now)), r.verdict ? t(`link.${r.verdict}`) : ''].filter(Boolean).join(' · ')}</Text>
              {r.body ? ` — ${r.body}` : ''}
            </Text>
          </View>
        ))}
        <View style={s.buttons}>
          <View style={s.buttonGroup}>
            {task ? <Button s={s} main label={m.card.task[task]} onPress={() => fill(d => taskPrompts(d, [{ task: { kind: task, repo: pr.repo, url: pr.url, ...(pr.base ? { base: pr.base } : {}) }, place: placeOf(pr.repo) }], m))} /> : null}
            {/* Nothing merges directly: Merge asks the agent to check the merge methods and run gh pr merge, which the person sends. */}
            {canMerge(pr) ? <Button s={s} main label={m.direct.merge} onPress={() => fill(d => mergePrompt(d, pr, m))} /> : null}
            {noteButtons(prHideKey(pr))}
            <Button s={s} label={m.card.hide} onPress={() => { const [k, v] = prHide(pr, now); hide.mutate({ key: k, value: v }) }} />
            {actionsButton(cardKey(pr), 'pr')}
          </View>
          <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(pr.url)} />
        </View>
        {actionsRow(cardKey(pr), 'pr', { ...prVars(pr), RepoPath: pathOf(pr.repo) })}
        {noteEditor(prHideKey(pr))}
        <WriteRow s={s} c={c} card={{ key: cardKey(pr), repo: pr.repo, number: pr.number, title: pr.title, ...(pr.headSha ? { sha: pr.headSha } : {}) }} offer={{ actions: directOn ? directOffer(pr) : [] }} login={view.login} />
        </>
      ),
    }
  }

  const issueCard = (issue: IssueItem): Card => {
    const task = taskOf(issue)
    const tag = `${m.issueKind[issue.kind]} · ${m.card.ago(waitingDays(issue.at, now))}`
    return {
      key: cardKey(issue), where: `${issue.repo} #${issue.number}${hereTag(issue.repo)}`, unread: isUnread(issue.at, seenAt.current ?? 0), note: noteText(view.notes[issueHideKey(issue)], m), tag, tagColor: c.foregroundMuted, strong: false,
      name: issue.title, line: issue.by && issue.target ? m.card.referenced(issue.by, issue.target) : undefined, label: `${issue.title}, ${issue.repo} #${issue.number}, ${tag}`,
      detail: (
        <>
          {topLines(cardKey(issue), issue)}
          <View style={s.buttons}>
            <View style={s.buttonGroup}>
              {task ? <Button s={s} main label={m.card.task[task]} onPress={() => fill(d => taskPrompts(d, [{ task: { kind: task, repo: issue.repo, url: issue.url }, place: placeOf(issue.repo) }], m))} /> : null}
              {noteButtons(issueHideKey(issue))}
              <Button s={s} label={m.card.hide} onPress={() => { const [k, v] = issueHide(issue); hide.mutate({ key: k, value: v }) }} />
              {actionsButton(cardKey(issue), 'issue')}
            </View>
            <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(issue.url)} />
          </View>
          {actionsRow(cardKey(issue), 'issue', { ...issueVars(issue), RepoPath: pathOf(issue.repo) })}
          {noteEditor(issueHideKey(issue))}
          <WriteRow s={s} c={c} card={{ key: cardKey(issue), repo: issue.repo, number: issue.number, title: issue.title }} offer={{ actions: directOn ? directOffer(issue) : [] }} login={view.login} />
        </>
      ),
    }
  }

  // Browse, as the drawer has it: the saved searches, built-in and mine, each with its last results, then the notifications no other tab
  // covers, by reason. A row opens to its link; a notification also to Done and Unsubscribe, which wait out their Undo on the server.
  const { groups: searches, extra: extraSearches } = searchGroups(m, own.groups)
  const notified = notifications(view)
  const reasonText = (reason: string) => (m.activity.reasons as Record<string, string>)[reason] ?? reason.replace(/_/g, ' ')
  const searchHead = (group: SearchGroup) => {
    const result = resultOf(group, view.groups)
    return `${group.name} ${result ? result.count : '…'}`
  }
  const hitsOf = (group: SearchGroup) => {
    const result = resultOf(group, view.groups)
    return result?.error === undefined ? (result?.hits ?? []) : []
  }
  // Each search keeps its group even with no row, so it never seems lost: loading, why it failed, nothing found, or the rest on GitHub.
  const searchNotes = (group: SearchGroup): ReactNode[] => {
    const result = resultOf(group, view.groups)
    const line = (text: string, color = c.foregroundMuted) => <Text key="note" style={s.groupNote(color)}>{text}</Text>
    if (result === undefined) return [line(m.status.loading)]
    if (result.error !== undefined) return [line(m.searches.failed(result.error), c.statusWarning)]
    if (result.hits.length === 0) return [line(m.searches.none)]
    if (result.count <= result.hits.length) return []
    return [
      <Pressable key="more" accessibilityRole="link" onPress={() => void openExternalUrl(searchUrl(group))}>
        <Text style={s.groupNote(c.accent)}>{m.searches.more(result.count - result.hits.length)} ↗</Text>
      </Pressable>,
    ]
  }
  const hitCard = (group: SearchGroup, hit: GroupHit): Card => {
    const tag = `${hit.author} · ${m.card.ago(waitingDays(hit.updatedAt, now))}`
    return {
      key: `hit:${group.id}:${hit.url}`, where: `${hit.repo} #${hit.number}`, tag, tagColor: c.foregroundMuted, strong: false, name: hit.title, label: `${hit.title}, ${hit.repo} #${hit.number}, ${tag}`,
      detail: <View style={s.buttons}><View style={s.buttonGroup}><Button s={s} main label={t('github')} onPress={() => void openExternalUrl(hit.url)} /></View></View>,
    }
  }
  const threadCard = (th: Thread): Card => {
    const pending = view.settling[th.id]
    const failure = view.settleErrors[th.id]
    const tag = m.card.ago(waitingDays(th.updatedAt, now))
    const press = (action: 'done' | 'unsubscribe', undo?: boolean) => thread.mutate({ id: th.id, action, ...(undo ? { undo } : {}) }, { onError: () => toast.show(m.toast.retry) })
    return {
      key: `thread:${th.id}`, where: th.repo, dot: th.unread && !pending ? c.accent : undefined, tag, tagColor: c.foregroundMuted, strong: false, name: th.title,
      line: pending === undefined ? undefined : pending === 'done' ? m.activity.wasDone : m.activity.wasUnsubscribed,
      label: [th.title, th.repo, reasonText(th.reason), th.unread ? t('browse.unread') : '', tag].filter(Boolean).join(', '),
      detail: (
        <>
          <View style={s.buttons}>
            <View style={s.buttonGroup}>
              {pending ? <Button s={s} label={m.activity.undo} onPress={() => press(pending, true)} /> : null}
              {pending ? null : <Button s={s} label={m.activity.done} onPress={() => press('done')} />}
              {pending ? null : <Button s={s} label={m.activity.unsubscribe} onPress={() => press('unsubscribe')} />}
            </View>
            <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(th.url)} />
          </View>
          {failure ? <Text style={s.note(c.statusWarning)}>{m.activity.failed(failure)}</Text> : null}
        </>
      ),
    }
  }
  const warnLine = (key: string, text: string) => <Text key={key} style={[s.empty, { color: c.statusWarning }]}>{text}</Text>
  // Under the saved searches: the ones past the first 15. Under the notifications' name: no access, a failed read, or none to show.
  const tooManySearches = extraSearches > 0 ? warnLine('too-many', m.searches.tooMany(extraSearches)) : null
  const activityNotes = [
    view.activity.noAccess ? warnLine('no-access', m.activity.noAccess) : null,
    view.activity.error !== undefined ? warnLine('activity-error', m.status.error(view.activity.error)) : null,
    view.fetchedAt !== null && !view.activity.noAccess && notified.sections.length === 0 ? <Text key="none" style={s.empty}>{m.empty.activity}</Text> : null,
  ]

  // A card that needs me soon, by its wait or its state, keeps the colour its tag already has.
  const urgent = (card: Card) => card.dot ?? (card.strong && card.tagColor !== c.foregroundMuted ? card.tagColor : undefined)
  const labelOf = (card: Card) => (card.unread ? `${card.label}, ${t('browse.unread')}` : card.label)
  // The flash names a card key and when it was asked for, so the same card can be flashed again.
  const flashOf = (key: string) => (flash.startsWith(`${key}@`) ? flash : '')
  const row = (card: Card, first: boolean) => (
    <Row key={card.key} s={s} c={c} first={first} flash={flashOf(card.key)} open={isOpen(card.key)} onToggle={() => toggle(card.key)} label={labelOf(card)}
      where={card.where} flag={card.flag} dot={urgent(card)} unread={card.unread} tag={card.tag} tagColor={card.tagColor} strong={card.strong} name={card.name} line={card.line} lead={card.lead} chips={card.chips} note={card.note}>
      {card.detail}
    </Row>
  )

  // Show hidden brings back this tab's cards I hid or snoozed, ending their snoozes; their notes stay.
  const showHidden = (keys: string[]) => (
    <Pressable accessibilityRole="button" onPress={() => hide.mutate({ show: keys })}>
      <Text style={s.more}>{m.sections.hidden(keys.length)}</Text>
    </Pressable>
  )

  const head = (
    <View style={s.head}>
      <View style={s.headRow}>
        {desk ? <TextInput style={s.search} value={desk.query} onChangeText={desk.setQuery} placeholder={m.search.placeholder} placeholderTextColor={c.foregroundMuted} accessibilityLabel={m.search.label} /> : null}
        <Text style={desk ? { color: c.foregroundMuted, fontSize: 12 } : s.status} accessibilityLiveRegion="polite">{running > 0 ? `${updated} · ${t('autoRunning')}` : updated}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('refresh')} disabled={view.status === 'loading'} onPress={() => refresh.mutate()} hitSlop={12}>
          <Icon name="RefreshCw" size={14} color={view.status === 'loading' ? c.foregroundMuted : c.foreground} />
        </Pressable>
        {settings.status === 'ready' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={m.display.button} aria-expanded={displayOpen} onPress={() => setDisplayOpen(!displayOpen)} hitSlop={12}>
            <Icon name="SlidersHorizontal" size={14} color={displayOpen ? c.accent : c.foreground} />
          </Pressable>
        ) : null}
        {openSettings ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('status.openSettings')} onPress={openSettings} hitSlop={12}>
            <Icon name="Settings" size={14} color={c.foreground} />
          </Pressable>
        ) : null}
      </View>
      {displayOpen ? (
        <View style={s.buttons}><View style={s.buttonGroup}>
          <Button s={s} main={hiddenParts.length === DISPLAY_PARTS.length} label={m.display.simple} onPress={() => setDisplay([...DISPLAY_PARTS])} />
          <Button s={s} main={hiddenParts.length === 0} label={m.display.full} onPress={() => setDisplay([])} />
          {DISPLAY_PARTS.map(part => (
            <Button key={part} s={s} label={`${shows(part) ? '✓ ' : ''}${m.display.parts[part]}`} onPress={() => setDisplay(toggled(hiddenParts, part))} />
          ))}
        </View></View>
      ) : null}
      {view.status === 'error' && view.error !== null ? <Text style={s.error}>{view.error === GH_MISSING ? t('ghMissing') : m.status.error(view.error)}</Text> : null}
    </View>
  )
  const autoBar = <AutoBar s={s} c={c} view={view} names={names} openSettings={openSettings} />
  // The drawer's Auto review done: reviews posted by themselves under my name, with their verdict, kept after their request leaves the
  // list so none is missed, atop To review until Check all; one posted after the press stays.
  const postedCard = (p: PostedReview): Card => ({
    key: `posted:${p.repo}#${p.number}@${p.at}`, where: `${p.repo} #${p.number}`, tag: m.auto.verdicts[p.verdict], tagColor: c.foregroundMuted, strong: false, name: p.title,
    label: `${p.title}, ${p.repo} #${p.number}, ${m.auto.verdicts[p.verdict]}`,
    detail: <View style={s.buttons}><View style={s.buttonGroup}><Button s={s} main label={t('github')} onPress={() => void openExternalUrl(p.url)} /></View></View>,
  })
  const checkAll = (
    <View key="check-all" style={[s.buttons, { marginTop: 0, padding: 10 }]}><View style={s.buttonGroup}>
      <Button s={s} label={m.auto.checkAll} onPress={() => checkAuto.mutate(view.posted.map(p => p.at), { onError: () => toast.show(m.toast.retry) })} />
    </View></View>
  )
  // The drawer's This repo N and All N above the tabs, while the tabs mix this workspace's repository with others; Browse has none.
  const tabCounts = state.tab === 'review' ? scoped.counts.review : scoped.counts.work
  const scopeRow =
    scoped.isMixed && state.tab !== 'browse' ? (
      <View style={[s.buttons, { marginTop: 0, paddingHorizontal: layout.compact ? 12 : 16, paddingBottom: 10 }]}><View style={s.buttonGroup}>
        <Button s={s} main={state.here} label={m.sections.here(tabCounts[0] ?? 0)} onPress={() => setState({ ...state, here: true })} />
        <Button s={s} main={!state.here} label={m.sections.all(tabCounts[1] ?? 0)} onPress={() => setState({ ...state, here: false })} />
      </View></View>
    ) : null

  // The panel's two tabs, on the desk as well: each tab's sections are all in its list at once.
  const known = view.fetchedAt !== null
  const tabBar = (
    <View style={s.seg} accessibilityRole="tablist">
      {TABS.map(tab => {
        const on = state.tab === tab
        // Before a first fetch the counts are unknown, so the tabs show none.
        // My work counts my PRs only: issues stay open for weeks and would keep the number from meaning "needs me".
        // Browse counts the unread notifications, as the drawer's does.
        const label = (
          tab === 'review' ? m.tabs.review(known ? atLeast(reviewCount, view.capped.review === true) : '')
          : tab === 'work' ? m.tabs.work(known ? atLeast(work.prs.length, view.capped.mine === true) : '')
          : m.tabs.browse(known ? `${notified.unread}` : '')
        ).trim()
        return (
          <Press key={tab} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setState({ ...state, tab })} containerStyle={{ flex: 1 }} style={({ hovered }) => s.segItem(on, hovered)}>
            <Text style={s.segText(on)}>{label}</Text>
          </Press>
        )
      })}
    </View>
  )

  if (desk) {
    // `title` names the section on the left; `head` is the panel's own group header, count included. A saved search counts GitHub's total, not
    // its rows, and keeps its loading, failed, empty or more line in `notes`.
    type Section = { id: string; title: string; head: string; cards: Card[]; tone?: string; count?: string; notes?: ReactNode[] }
    // A section's count takes the colour of its most urgent card.
    const worst = (cards: Card[]) => [c.statusDanger, c.statusWarning].find(color => cards.some(card => urgent(card) === color))
    const reviewSection = (id: 'session' | 'direct' | 'team' | 'drafts', items: InboxItem[]): Section => {
      const cards = items.map(reviewCard)
      return { id, title: t(`desk.${id}`), head: m.sections[id](items.length), cards, tone: worst(cards) }
    }
    // Each tab's sections in blocks, a gap between them on the left; a block with a heading names it there, as Browse names its two lists.
    const tabs: Record<(typeof TABS)[number], { heading?: string; sections: Section[] }[]> = {
      review: [{ sections: [
        { id: 'auto', title: t('auto.done'), head: m.sections.autoDone(view.posted.length), cards: view.posted.map(postedCard), ...(view.posted.length > 0 ? { notes: [checkAll] } : {}) },
        reviewSection('session', review.session),
        reviewSection('direct', review.direct),
        reviewSection('team', review.team),
        reviewSection('drafts', review.drafts),
      ] }],
      work: [
        { sections: [
          (cards => ({ id: 'pr:session', title: t('desk.session'), head: m.sections.session(cards.length), cards, tone: worst(cards) }))(work.session.map(prCard)),
          ...turns.map(({ turn, prs }) => {
            const cards = prs.map(prCard)
            return { id: `pr:${turn}`, title: m.myPr.turn[turn], head: `${m.myPr.turn[turn]} ${cards.length}`, cards, tone: worst(cards) }
          }),
        ] },
        { sections: [
          { id: 'issues', title: t('desk.issues'), head: m.tabs.issues(`${work.issues.length}`), cards: work.issues.map(issueCard) },
          { id: 'references', title: t('desk.references'), head: m.sections.references(REFERENCE_DAYS, work.references.length), cards: work.references.map(issueCard) },
        ] },
      ],
      browse: [
        { heading: m.tabs.searches, sections: searches.map(g => {
          const result = resultOf(g, view.groups)
          return { id: `searches:${g.id}`, title: g.name, head: searchHead(g), count: result ? `${result.count}` : '…', cards: hitsOf(g).map(h => hitCard(g, h)), notes: searchNotes(g) }
        }) },
        { heading: m.tabs.activity(`${notified.unread}`), sections: notified.sections.map(([reason, list]) => ({ id: `activity:${reason}`, title: reasonText(reason), head: `${reasonText(reason)} ${list.length}`, cards: list.map(threadCard) })) },
      ],
    }
    const groups = tabs[state.tab]
    const query = desk.query.trim()
    // A search looks through both tabs as the drawer's does, hidden and snoozed cards too, marked so; without one the list holds every
    // section of the tab, in order.
    const away = awayTests(view, now)
    const hits = query ? search(view, query) : undefined
    // All actions over the results: the matching ready requests, without drafts or cards put away; on the review tab, its ready requests.
    const ready = hits ? hits.review.filter(i => !i.isDraft && !away.review(i)) : state.tab === 'review' ? readyRequests : []
    const found = hits && [
      ...hits.review.map(i => ({ ...reviewCard(i), away: away.review(i) })),
      ...hits.mine.map(pr => ({ ...prCard(pr), away: away.pr(pr) })),
      ...hits.issues.map(i => ({ ...issueCard(i), away: away.issue(i) })),
    ]
    const hiddenKeys = state.tab === 'review' ? review.hidden : state.tab === 'work' ? work.hidden : []
    const isEmpty = (x: Section) => x.cards.length === 0 && !x.notes?.length
    const shown = groups.flatMap(g => g.sections).filter(x => !isEmpty(x))
    const cards = found ?? shown.flatMap(x => (desk.folded.includes(x.id) ? [] : x.cards))
    // Too narrow for three columns, the detail takes the list's place until Back.
    const wide = desk.width === 0 || desk.width >= DESK_WIDE
    const open = cards.find(card => card.key === desk.open) ?? (wide ? cards[0] : undefined)
    const rowOf = (card: Card, first: boolean, section?: string) => (
      <Press key={card.key} onLayout={section ? e => { rowAt.current[card.key] = { section, y: e.nativeEvent.layout.y } } : undefined} accessibilityRole="button" accessibilityState={{ selected: card.key === open?.key }} accessibilityLabel={labelOf(card)} onPress={() => desk.show(card.key)} scale={0.99} style={({ hovered }) => s.row(card.key === open?.key, first, hovered)}>
        <Flash trigger={flashOf(card.key)} color={c.accent} />
        {card.away ? <Text style={s.where}>{m.search.hidden}</Text> : null}
        <View style={s.top}>
          <Where s={s} where={card.where} flag={card.flag} dot={urgent(card)} unread={card.unread} />
          <Text style={s.tag(card.tagColor, card.strong)}>{card.tag}</Text>
        </View>
        {card.lead ? <Text style={s.lead(card.lead.color)} numberOfLines={1}>{card.lead.text}</Text> : null}
        {card.note ? <Text style={s.noteLine} numberOfLines={1}>{card.note}</Text> : null}
        <Text style={s.name} numberOfLines={2}>{card.name}</Text>
        {card.line ? <Text style={s.line} numberOfLines={1}>{card.line}</Text> : null}
        <Chips s={s} chips={card.chips} />
      </Press>
    )
    // A section on the left moves the list to it; nothing is filtered away.
    const jump = (id: string) => {
      desk.pick(id)
      if (desk.folded.includes(id)) desk.fold(id)
      listRef.current?.scrollTo({ y: offsets.current[id] ?? 0, animated: true })
    }
    return (
      <View style={s.screen}>
        {head}
        {autoBar}
        {scopeRow}
        {tabBar}
        <View style={s.desk} onLayout={e => desk.measure(e.nativeEvent.layout.width)}>
          <View style={s.sections}><ScrollView>
            {groups.map((group, n) => (
              <View key={n}>
                {n > 0 ? <View style={s.sectionGap} /> : null}
                {group.heading ? <Text style={s.heading} accessibilityRole="header" numberOfLines={1}>{group.heading}</Text> : null}
                {group.sections.map(x => {
                  const on = !query && x.id === desk.section
                  return (
                    <Press key={x.id} accessibilityRole="button" accessibilityState={{ selected: on }} disabled={isEmpty(x)} onPress={() => jump(x.id)} scale={0.98} style={({ hovered }) => s.section(on, hovered && !isEmpty(x))}>
                      <Text style={s.sectionText(on)} numberOfLines={2}>{x.title}</Text>
                      {known ? <Text style={s.count(x.tone && x.cards.length > 0 ? x.tone : c.foregroundMuted)}>{x.count ?? x.cards.length}</Text> : null}
                    </Press>
                  )
                })}
              </View>
            ))}
          </ScrollView></View>
          {wide || !open ? <View style={wide ? s.list : s.detail}><ScrollView ref={listRef}><Appear id={found ? 'search' : state.tab}>
            {ready.length > 0 ? <View style={{ paddingTop: 10 }}>{allActions(ready, hits ? m.buttons.allOf(ready.length) : m.buttons.all)}</View> : null}
            {found
              ? found.map((card, n) => rowOf(card, n === 0))
              : shown.map(x => (
                  <View key={x.id} onLayout={e => { offsets.current[x.id] = e.nativeEvent.layout.y }}>
                    <Press accessibilityRole="button" aria-expanded={!desk.folded.includes(x.id)} accessibilityLabel={x.head} onPress={() => desk.fold(x.id)} onLayout={e => { headHeight.current[x.id] = e.nativeEvent.layout.height }} scale={0.99} style={({ hovered }) => s.deskHead(hovered)}>
                      <Text style={s.deskHeadText}>{x.head}</Text>
                      <Chevron open={!desk.folded.includes(x.id)} color={c.foregroundMuted} />
                    </Press>
                    <Collapse open={!desk.folded.includes(x.id)}>{x.cards.map((card, n) => rowOf(card, n === 0, x.id))}{x.notes}</Collapse>
                  </View>
                ))}
            {!found && state.tab === 'browse' ? <>{tooManySearches}{activityNotes}</> : null}
            {known && found?.length === 0 ? <Text style={s.empty}>{m.search.empty}</Text> : null}
            {known && !found && shown.length === 0 && state.tab !== 'browse' ? <Text style={s.empty}>{t('desk.empty')}</Text> : null}
            {!found && hiddenKeys.length > 0 ? showHidden(hiddenKeys) : null}
            {buttonWarnings}
          </Appear></ScrollView></View> : null}
          {wide || open ? <View style={s.detail}><ScrollView contentContainerStyle={s.detailBody}>
            {open ? (
              <Appear id={open.key}>
                {wide ? null : (
                  <Pressable accessibilityRole="button" accessibilityLabel={t('desk.back')} onPress={() => desk.show('')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, marginBottom: 6 }}>
                    <Icon name="ChevronLeft" size={14} color={c.foregroundMuted} />
                    <Text style={s.detailWhere}>{t('desk.back')}</Text>
                  </Pressable>
                )}
                <Text style={s.detailWhere}>{[open.where, open.flag, open.tag].filter(Boolean).join(' · ')}</Text>
                {open.note ? <Text style={s.noteLine}>{open.note}</Text> : null}
                <Text style={s.detailName}>{open.name}</Text>
                {open.lead ? <Text style={s.lead(open.lead.color)}>{open.lead.text}</Text> : null}
                {open.line ? <Text style={s.detailLead}>{open.line}</Text> : null}
                <Chips s={s} chips={open.chips} />
                {open.detail}
              </Appear>
            ) : known ? <Text style={s.empty}>{t('desk.pick')}</Text> : null}
          </ScrollView></View> : null}
        </View>
      </View>
    )
  }

  const hiddenKeys = state.tab === 'review' ? review.hidden : state.tab === 'work' ? work.hidden : []
  return (
    <View style={s.screen}>
      {head}
      {autoBar}
      {scopeRow}
      {tabBar}
      <ScrollView><Appear id={state.tab}>
        {state.tab === 'review' ? (
          <>
            <Group s={s} c={c} folded={state.folded.includes('auto')} onFold={() => foldGroup('auto')} title={m.sections.autoDone(view.posted.length)}>{view.posted.length > 0 ? [...view.posted.map((p, n) => row(postedCard(p), n === 0)), checkAll] : []}</Group>
            {allActions(readyRequests, m.buttons.all)}
            <Group s={s} c={c} folded={state.folded.includes('session')} onFold={() => foldGroup('session')} title={m.sections.session(review.session.length)}>{review.session.map((i, n) => row(reviewCard(i), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('direct')} onFold={() => foldGroup('direct')} title={m.sections.direct(review.direct.length)}>{review.direct.map((i, n) => row(reviewCard(i), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('team')} onFold={() => foldGroup('team')} title={m.sections.team(review.team.length)}>{review.team.map((i, n) => row(reviewCard(i), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('drafts')} onFold={() => foldGroup('drafts')} title={m.sections.drafts(review.drafts.length)}>{review.drafts.map((i, n) => row(reviewCard(i), n === 0))}</Group>
            {view.fetchedAt !== null && review.session.length + review.direct.length + review.team.length + review.drafts.length === 0 ? <Text style={s.empty}>{m.empty.review}</Text> : null}
          </>
        ) : state.tab === 'browse' ? (
          <>
            <Text style={s.heading} accessibilityRole="header">{m.tabs.searches}</Text>
            {searches.length === 0 ? <Text style={s.empty}>{t('browse.noSearches')}</Text> : null}
            {searches.map(g => (
              <Group key={g.id} s={s} c={c} folded={state.folded.includes(`searches:${g.id}`)} onFold={() => foldGroup(`searches:${g.id}`)} title={searchHead(g)}>
                {[...hitsOf(g).map((h, n) => row(hitCard(g, h), n === 0)), ...searchNotes(g)]}
              </Group>
            ))}
            {tooManySearches}
            <Text style={s.heading} accessibilityRole="header">{m.tabs.activity(`${notified.unread}`)}</Text>
            {activityNotes}
            {notified.sections.map(([reason, list]) => (
              <Group key={reason} s={s} c={c} folded={state.folded.includes(`activity:${reason}`)} onFold={() => foldGroup(`activity:${reason}`)} title={`${reasonText(reason)} ${list.length}`}>
                {list.map((th, n) => row(threadCard(th), n === 0))}
              </Group>
            ))}
          </>
        ) : (
          <>
            <Group s={s} c={c} folded={state.folded.includes('pr:session')} onFold={() => foldGroup('pr:session')} title={m.sections.session(work.session.length)}>{work.session.map((pr, n) => row(prCard(pr), n === 0))}</Group>
            {turns.map(({ turn, prs }: { turn: Turn; prs: MyPr[] }) => (
              <Group key={turn} s={s} c={c} folded={state.folded.includes(`pr:${turn}`)} onFold={() => foldGroup(`pr:${turn}`)} title={`${m.myPr.turn[turn]} ${prs.length}`}>{prs.map((pr, n) => row(prCard(pr), n === 0))}</Group>
            ))}
            <Group s={s} c={c} folded={state.folded.includes('issues')} onFold={() => foldGroup('issues')} title={m.tabs.issues(`${work.issues.length}`)}>{work.issues.map((i, n) => row(issueCard(i), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('references')} onFold={() => foldGroup('references')} title={m.sections.references(REFERENCE_DAYS, work.references.length)}>{work.references.map((i, n) => row(issueCard(i), n === 0))}</Group>
            {view.fetchedAt !== null && workCount === 0 ? <Text style={s.empty}>{m.empty.mine}</Text> : null}
          </>
        )}
        {hiddenKeys.length > 0 ? showHidden(hiddenKeys) : null}
        {buttonWarnings}
      </Appear></ScrollView>
    </View>
  )
}

// The desk on the full screen: which section is picked, which card is shown, and what the search holds.
type DeskProps = { section: string; open: string; query: string; width: number; folded: string[]; pick: (section: string) => void; show: (key: string) => void; setQuery: (query: string) => void; measure: (width: number) => void; fold: (section: string) => void }
// Sections, list and a readable detail side by side need about this much room.
const DESK_WIDE = 960

export function InboxPanel({ theme, layout, tab, openSettings, host, workspaceId }: PluginWorkspacePanelProps & { openSettings?: () => void }) {
  const [state, setState] = useTabState(tab, tabState, START)
  const settings = useSettings(inboxSettings)
  const place = useWorkspace(workspaceId, w => `${w.projectRootPath}\n${w.directory}`)
  const [root = '', directory = ''] = place?.split('\n') ?? []
  return (
    <MotionOff.Provider value={settings.status === 'ready' && settings.values.motion === 'off'}>
      <Inbox theme={theme} layout={layout} state={state} setState={setState} openSettings={openSettings} hostId={host.id} {...(place === null ? {} : { workspace: { root, directory } })} />
    </MotionOff.Provider>
  )
}

// The left menu's full screen: the desk on a wide window, the panel's folding list on a phone or a narrow one.
export function InboxScreen({ theme, layout, params, openSettings, host }: PluginScreenProps & { openSettings?: () => void }) {
  const [state, setState] = useState<TabState>(START)
  const [flash, setFlash] = useState('')
  const settings = useSettings(inboxSettings)
  // A pressed notice opens this screen on its card: the tab it is on, its sections unfolded, the card open and flashed.
  const focus = params.focus ?? ''
  useEffect(() => {
    if (!focus) return
    const { tab, holds } = focusTab(focus)
    setState(s => ({ ...s, tab, open: s.open.includes(focus) ? s.open : [...s.open, focus], folded: s.folded.filter(id => !holds(id)) }))
    setDesk(d => ({ ...d, open: focus, query: '', folded: d.folded.filter(id => !holds(id)) }))
    setFlash(`${focus}@${Date.now()}`)
    const timer = setTimeout(() => setFlash(''), 2500)
    return () => clearTimeout(timer)
  }, [focus])
  const [desk, setDesk] = useState({ section: '', open: '', query: '', width: 0, folded: [] as string[] })
  // The Default search setting fills the search box each time the screen opens, as the drawer's does each time it opens; emptied, the box
  // shows the tabs until the next open. A notice's card opens the screen on that card instead.
  const isFilled = useRef(false)
  useEffect(() => {
    if (settings.status !== 'ready' || isFilled.current) return
    isFilled.current = true
    const text = settings.values.defaultSearch.trim()
    if (text && !focus) setDesk(d => ({ ...d, query: text }))
  }, [settings, focus])
  const props: DeskProps = {
    ...desk,
    pick: section => setDesk(d => ({ ...d, section, query: '' })),
    show: open => setDesk(d => ({ ...d, open })),
    setQuery: query => setDesk(d => ({ ...d, query })),
    measure: width => setDesk(d => (d.width === width ? d : { ...d, width })),
    fold: section => setDesk(d => ({ ...d, folded: d.folded.includes(section) ? d.folded.filter(x => x !== section) : [...d.folded, section] })),
  }
  return (
    <MotionOff.Provider value={settings.status === 'ready' && settings.values.motion === 'off'}>
      <Inbox theme={theme} layout={layout} state={state} setState={setState} openSettings={openSettings} flash={flash} hostId={host.id} {...(layout.compact ? {} : { desk: props })} />
    </MotionOff.Provider>
  )
}
