import type { PluginTheme } from '@getpaseo/plugin'
import { openExternalUrl, type PluginScreenProps, type PluginWorkspacePanelProps, useAgents, useSettings, useTabState, useWorkspace, useWorkspaces } from '@getpaseo/plugin/client'
import { copyText, Icon, Loading, Modal, useToast } from '@getpaseo/plugin/client/ui'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { type GestureResponderEvent, Pressable, ScrollView, Switch, Text, TextInput, View, type ViewStyle } from 'react-native'
import { z } from 'zod'
import type { Messages } from '../shared/i18n'
import { buttonPrompts, cardButtons, crowdedScopes, errorText, fillTemplate, issueVars, prVars, reviewVars, type Vars } from '../shared/actions'
import { parseSeverityNames, type SeverityNames } from '../shared/autoreview'
import { autoLine, focusLine } from '../shared/autoline'
import { SETTING_TOOLS } from '../shared/setup'
import { type AskedAction, autoOffer, canMerge, CONFIRM_GUARD_MS, CONFIRM_MS, directOffer, isAutoAction, mergePrompt, needsConfirm, postIsMain, writeButtons } from '../shared/direct'
import { UNDO_MS } from '../shared/activity'
import { GH_LOGIN, GH_MISSING, isSignedOut } from '../shared/fetch'
import { ageColor, detailsText, hasRequest, isUnchangedRerequest, itemKey, mutedLast, parseReviewSkills, type PendingReview, reviewPrompt, reviewPrompts, waitingDays } from '../shared/inbox'
import { type AgentAt, agentIn, byFolder, canCheckOut, isRepoAt, placeFor, shortPath, spaceOf, type Workspace, workspacesOn } from '../shared/link'
import type { Place } from '../shared/sessions'
import type { InboxView } from '../shared/rpc'
import { parseSchedule, scheduleText } from '../shared/schedule'
import { inboxSettings } from '../shared/settings'
import { DISPLAY_PARTS, labelled, parseHidden, plainLine, toggled, type DisplayPart } from '../shared/display'
import { atLeast, byTurn, checkLine, issueHide, issueHideKey, nextTask, nextText, nextTone, prChips, prHide, prHideKey, REFERENCE_DAYS, reviewerLines, ruleLines, SORTS, sortCards, sortOf, type Task, taskOf, taskPrompts, type Tone as FactTone, type Turn, workWhere } from '../shared/tabs'
import { snoozeUntil } from '../shared/notes'
import { groupState, pickedText, pickGroup, rangeOf, roomBelow, toggleKey, type Ref } from '../shared/select'
import { resultOf, searchGroups, searchUrl } from '../shared/searches'
import type { Actions, ButtonScope, CardDetails, DirectAction, GroupHit, InboxItem, IssueItem, MyPr, Note, PermissionRequest, PostedReview, SearchGroup, Sort, Thread } from '../shared/types'
import { awayTests, band, cardKey, focusTab, isUnread, needsNothing, notifications, search, thisRepoFirst } from '../shared/view'
import { type FillTo, type GoesTo, onNewLine, OpenerContext, useFill, useFillTo, useOpenAgent, useOpener, useStartEach } from './fill'
import { useAuto, useAutoCheck, useAutoSetup, useButtons, useDirect, useHide, useInbox, useNote, usePermission, usePlaces, useRefresh, useSeen, useThread } from './inbox'
import { useSetupChecks } from './setting-pickers'
import { useMessages } from './messages'
import { Appear, BASE, Chevron, Collapse, Flash, Press, Pulse } from './motion'
import { Menu, type MenuItem } from './menu'
import { type Models, useModelChoices } from './models'
import { AUTO, isAuto, isClaude, pickAuto } from '../shared/models'

const TABS = ['review', 'work', 'browse'] as const
// `here`: This repo is chosen over All, while the tabs mix repositories. `sort`: the drawer's ⇅ order, kept as long as the drawer keeps it,
// for the tab or the screen.
const tabState = z.object({ tab: z.enum(TABS), open: z.array(z.string()), folded: z.array(z.string()).default([]), here: z.boolean().default(false), sort: z.enum(['default', 'updated', 'size', 'repo']).default('default') })
type TabState = z.infer<typeof tabState>
const START: TabState = { tab: 'review', open: [], folded: [], here: false, sort: 'default' }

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
    segItem: (on: boolean, hovered = false) => ({ flex: 1, flexDirection: 'row' as const, gap: 4, minHeight: compact ? 44 : 32, paddingHorizontal: 6, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.surface2 : hovered ? c.surface1 : 'transparent' }),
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
    // The name column gives way in a narrow Explorer panel, and a long value wraps rather than being cut.
    kvKey: { width: compact ? 130 : 200, maxWidth: '45%' as const, color: c.foregroundMuted, fontSize: 12 },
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
    // The folder a next step or a review is worked in, on a line under the card's buttons.
    placeLine: { color: c.foregroundMuted, fontSize: 12, marginTop: 6 },
    // The list's place before its first fetch: centred, a title and two lines, as Paseo's own empty states.
    start: { alignItems: 'center' as const, gap: 6, paddingHorizontal: pad + 8, paddingVertical: 28 },
    startTitle: { color: c.foreground, fontSize: 14, fontWeight: '600' as const, textAlign: 'center' as const, marginTop: 6 },
    startLead: { maxWidth: 420, color: c.foregroundMuted, fontSize: 13, lineHeight: 19, textAlign: 'center' as const },
    command: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, marginTop: 10, paddingLeft: 12, paddingRight: 4, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface1 },
    commandText: { color: c.foreground, fontSize: 13, fontWeight: '600' as const },
    noteInput: { minHeight: compact ? 44 : 32, marginTop: 10, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.foreground, fontSize: 13, backgroundColor: c.surface0 },
  }
}
type Styles = ReturnType<typeof styles>

// `chevron`: the button opens a menu, marked as the toolbar's menus are.
function Button({ s, label, main = false, icon, onPress, color, expanded, chevron = false }: { s: Styles; label: string; main?: boolean; icon?: string; onPress: () => void; color?: string; expanded?: boolean; chevron?: boolean }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded} onPress={onPress} scale={0.95} style={({ hovered }) => [s.button(main), chevron && { flexDirection: 'row', gap: 4 }, hovered && { opacity: 0.88 }]}>
      {icon ? <Icon name={icon} size={14} color={color} /> : <Text style={s.buttonText(main)}>{label}</Text>}
      {chevron ? <Icon name="ChevronDown" size={12} color={s.buttonText(main).color} /> : null}
    </Press>
  )
}

function FillButton({ s, label, main = false, to = { focused: true }, add, has }: { s: Styles; label: string; main?: boolean; to?: FillTo; add: (draft: string) => string; has: (draft: string) => boolean }) {
  const { m } = useMessages()
  const target = useFillTo(to)
  const isAdded = target.isAdded(has)
  return <Button s={s} main={main && !isAdded} label={isAdded ? m.card.added : label} onPress={() => (isAdded ? undefined : target.fill(add))} />
}

// A card's writes to GitHub, as the drawer's card row offers them: an auto review's posts, Discard, Review again and its run, and with Direct
// GitHub actions on, Approve, Ready for review, Update branch, Rerun failed CI and Assign me. A write others see asks on the card first, naming
// the account it goes out as; the ask goes back by itself after 10 s, and a confirm right after the press is that press repeated, not a decision.
// Rerun and Assign me go at once, and Assign me keeps an Undo for 10 s. The press and how it went stay on the card; the server refuses one the
// PR or the job has moved past.
type Writes = { actions: DirectAction[]; suggested?: DirectAction; run?: 'retry' | 'start' }
type CardTarget = { key: string; repo: string; number: number; title: string; sha?: string }
type Out = { ok: boolean; message: string }
// With All tools set, a run by hand is asked on the card too, naming the commit it lets the reviewer run under my own setup.
function WriteRow({ s, c, compact, card, offer, login, allTools = false }: { s: Styles; c: PluginTheme['colors']; compact: boolean; card: CardTarget; offer: Writes; login?: string; allTools?: boolean }) {
  const { m, t } = useMessages()
  const [posting, setPosting] = useState(false)
  const auto = useAuto()
  const direct = useDirect()
  const toast = useToast()
  const [asking, setAsking] = useState<{ action: AskedAction | 'run'; at: number }>()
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
    const target = `${card.repo}#${card.number} "${card.title}"`
    const runs = m.direct.allTools(target, (card.sha ?? '').slice(0, 7))
    const text = action === 'run' ? runs : action === 'review-again' && allTools ? `${m.direct.ask[action](target, login || '…')} · ${runs}` : m.direct.ask[action](target, login || '…')
    return (
      <View style={{ marginTop: 10 }}>
        <Text style={s.warn} accessibilityLiveRegion="polite">{text}</Text>
        <View style={s.buttons}>
          <Button s={s} label={m.direct.cancel} onPress={() => setAsking(undefined)} />
          <Button s={s} main label={action === 'run' ? m.direct.confirmRun : m.direct.confirm[action]} onPress={() => {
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
  const { posts, buttons } = writeButtons(shown, offer.suggested)
  return (
    <>
      {shown.length > 0 || run || result?.undo ? (
        <View style={s.buttons}><View style={s.buttonGroup}>
          {result?.undo ? <Button s={s} label={m.activity.undo} onPress={undo} /> : null}
          {posts.length > 0 ? (
            <Menu c={c} compact={compact} title={t('postMenu')} open={posting} onClose={() => setPosting(false)}
              trigger={<Button s={s} main={offer.suggested !== undefined && posts.includes(offer.suggested)} label={t('postMenu')} chevron expanded={posting} onPress={() => setPosting(!posting)} />}
              items={posts.map((a, n) => ({ key: a, label: m.direct.label[a], separated: a === 'discard' && n > 0, onPress: () => press(a) }))} />
          ) : null}
          {buttons.map(a => <Button key={a} s={s} main={a === offer.suggested} label={m.direct.label[a]} onPress={() => press(a)} />)}
          {run && result?.phase !== 'sending' ? <Button s={s} label={run} onPress={() => (allTools ? setAsking({ action: 'run', at: Date.now() }) : send('run'))} /> : null}
        </View></View>
      ) : null}
      {result?.phase === 'sending' ? <Text style={s.note(c.foregroundMuted)}>{m.direct.sending}</Text> : null}
      {result?.phase === 'done' && result.action !== 'run' ? <Text style={s.note(c.statusSuccess)}>✓ {m.direct.done[result.action]}</Text> : null}
      {result?.phase === 'failed' ? <Text style={s.note(c.statusWarning)}>{result.message}</Text> : null}
    </>
  )
}

// An All actions press, asked before it fills: what goes in, for which pull requests, and where it goes. `addFor` builds the request for
// the pull requests still on the list; `dir` is the folder that has the pull request checked out, when one was made for it.
type BulkAsk = { title: string; cards: InboxItem[]; notes: string[]; addFor: (cards: InboxItem[], dir?: string) => (draft: string) => string }
// On the inbox's screen the requests go by repository: each to a new agent in the folder it is worked in (`placeOf`), which a group can
// change to another Paseo project (`projects`) for this press only, and a pull request can be left out.
// Or each pull request goes to an agent of its own, started at once in a new worktree made from that folder, which then has to hold its
// repository (`holds`). While the workspaces' remotes are read (`reading`), no group is called a missing clone and nothing is sent yet.
type ByRepo = { placeOf: (repo: string) => Place; projects: string[]; home: string; reading: boolean; holds: (repo: string, path: string) => boolean }
type Sent = { path: string; cards: InboxItem[] }[]
function BulkConfirm({ s, c, compact, ask, goesTo, model, folders, desk, onClose, onFill, onSend, onEach, onCopy }: { s: Styles; c: PluginTheme['colors']; compact: boolean; ask: BulkAsk | undefined; goesTo: GoesTo; model: string; folders?: ByRepo; desk: boolean; onClose: () => void; onFill: (add: (draft: string) => string) => void; onSend: (groups: Sent, ask: BulkAsk) => void; onEach: (groups: Sent, ask: BulkAsk) => void; onCopy: (text: string, count: number) => void }) {
  const { m, t } = useMessages()
  const [dropped, setDropped] = useState<string[]>([])
  const [moved, setMoved] = useState<Record<string, string>>({})
  // The group whose folder list is open, by its folder ('' for the one with none).
  const [changing, setChanging] = useState<string>()
  // One agent per pull request rather than one per repository, or in a workspace's panel one for all; each press starts from the latter.
  const [each, setEach] = useState(false)
  const byRepo = desk || each ? folders : undefined
  useEffect(() => (setDropped([]), setMoved({}), setChanging(undefined), setEach(false)), [ask])
  const cards = (ask?.cards ?? []).filter(card => !dropped.includes(itemKey(card)))
  const count = cards.length
  const fits = (repo: string, path: string) => !each || byRepo?.holds(repo, path) === true
  const groups = byRepo ? byFolder(cards, repo => (moved[repo] !== undefined && fits(repo, moved[repo]!) ? { kind: 'folder', path: moved[repo]! } : byRepo.placeOf(repo))) : [{ path: undefined, cards }]
  const sent: Sent = groups.flatMap(g => (g.path === undefined ? [] : [{ path: g.path, cards: g.cards }]))
  const sentCount = sent.reduce((n, g) => n + g.cards.length, 0)
  const where = byRepo && each ? { icon: 'GitBranch', text: `${t('bulk.toEach')} · ${model}` }
    : byRepo ? { icon: 'SquarePlus', text: `${t('bulk.toFolders', { count: sent.length })} · ${model}` }
    : goesTo.kind === 'agent' ? { icon: 'MessageSquare', text: t('bulk.toAgent') } : goesTo.kind === 'new' ? { icon: 'SquarePlus', text: `${t('bulk.toNew', { path: goesTo.path })} · ${model}` } : { icon: 'CircleAlert', text: t('noAgent') }
  const line = (icon: string, text: string, key: string) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={icon} size={14} color={c.foregroundMuted} />
      <Text style={{ flex: 1, color: c.foregroundMuted, fontSize: 12 }}>{text}</Text>
    </View>
  )
  const moveTo = (from: InboxItem[], path: string) => (setMoved(was => ({ ...was, ...Object.fromEntries(from.map(card => [card.repo, path])) })), setChanging(undefined))
  return (
    <Modal title={ask?.title ?? ''} open={ask !== undefined} onOpenChange={open => (open ? undefined : onClose())}>
      <Modal.Content>
        <Text style={{ color: c.foreground, fontSize: 13, lineHeight: 19 }}>{t(each ? 'bulk.eachLead' : 'bulk.lead', { count: each ? sentCount : count })}</Text>
        {folders && (ask?.cards.length ?? 0) > 1 ? (
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 6 }}>
            {[false, true].map(on => (
              <Press key={`${on}`} accessibilityRole="radio" accessibilityState={{ checked: each === on }} onPress={() => (setEach(on), setChanging(undefined))} containerStyle={{ flex: 1 }} style={({ hovered }) => s.segItem(each === on, hovered)}>
                <Text style={s.segText(each === on)} numberOfLines={1}>{t(on ? 'bulk.perPr' : desk ? 'bulk.perRepo' : 'bulk.oneAgent')}</Text>
              </Press>
            ))}
          </View>
        ) : null}
        <View style={{ gap: 6 }}>{[line(where.icon, where.text, 'to'), ...(ask?.notes ?? []).map((note, n) => line('Info', note, `note${n}`))]}</View>
        {/* One hairline-bordered list: on the screen a muted caption per folder with its change link, then one line per pull request. Small
            text links and ✕ keep a 44-point target on a phone. */}
        <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 8, backgroundColor: c.surface1, paddingVertical: 4 }}>
          {groups.filter(g => g.cards.length > 0).map((g, n) => {
            const key = g.path ?? ''
            const warn = byRepo !== undefined && g.path === undefined && !byRepo.reading
            // Under a folder holding one repository the number says enough; elsewhere the repository goes with it.
            const projects = (byRepo?.projects ?? []).filter(path => g.cards.every(card => fits(card.repo, path)))
            const oneRepo = byRepo !== undefined && g.path !== undefined && new Set(g.cards.map(card => card.repo)).size === 1
            return (
              <View key={key} style={{ borderTopWidth: n === 0 ? 0 : 1, borderTopColor: c.border, marginTop: n === 0 ? 0 : 4, paddingTop: n === 0 ? 0 : 4 }}>
                {byRepo ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: compact ? 44 : 22 }}>
                    {warn ? <Icon name="CircleAlert" size={12} color={c.statusWarning} /> : null}
                    <Text style={{ flex: 1, color: warn ? c.statusWarning : c.foregroundMuted, fontSize: 11, fontWeight: '600' }} numberOfLines={1}>{g.path !== undefined ? shortPath(g.path, byRepo.home) : byRepo.reading ? '…' : t(projects.length > 0 ? 'bulk.noFolder' : 'bulk.noClone')}</Text>
                    {projects.length > 0 ? (
                      <Press accessibilityRole="button" aria-expanded={changing === key} hitSlop={8} onPress={() => setChanging(changing === key ? undefined : key)} scale={0.97}
                        style={({ hovered }) => ({ minHeight: compact ? 44 : 22, justifyContent: 'center', opacity: hovered ? 0.8 : 1 })}>
                        <Text style={{ color: c.foregroundMuted, fontSize: 11, textDecorationLine: 'underline' }}>{g.path === undefined ? t('bulk.pick') : t('bulk.change')}</Text>
                      </Press>
                    ) : null}
                  </View>
                ) : null}
                {byRepo && changing === key ? projects.map(path => (
                  <Press key={path} accessibilityRole="radio" accessibilityState={{ checked: path === g.path }} onPress={() => moveTo(g.cards, path)} scale={0.99}
                    style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: compact ? 44 : 24, backgroundColor: hovered ? c.surface2 : 'transparent' })}>
                    <View style={{ width: 12 }}>{path === g.path ? <Icon name="Check" size={12} color={c.accent} /> : null}</View>
                    <Text style={{ flex: 1, color: c.foreground, fontSize: 12 }} numberOfLines={1}>{shortPath(path, byRepo.home)}</Text>
                  </Press>
                )) : null}
                {g.cards.map(card => (
                  <View key={itemKey(card)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: compact ? 44 : 24 }}>
                    <Text style={{ color: c.foregroundMuted, fontSize: 12, flexShrink: 0 }} numberOfLines={1}>{oneRepo ? `#${card.number}` : `${card.repo} #${card.number}`}</Text>
                    <Text style={{ flex: 1, color: c.foreground, fontSize: 12 }} numberOfLines={1}>{card.title}</Text>
                    {byRepo ? (
                      <Press accessibilityRole="button" accessibilityLabel={t('bulk.drop')} hitSlop={8} onPress={() => setDropped(was => [...was, itemKey(card)])} scale={0.9}
                        style={({ hovered }) => ({ minWidth: compact ? 44 : 20, minHeight: compact ? 44 : 20, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: hovered ? c.surface2 : 'transparent' })}>
                        <Icon name="X" size={12} color={c.foregroundMuted} />
                      </Press>
                    ) : null}
                  </View>
                ))}
              </View>
            )
          })}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
          <Button s={s} label={m.direct.cancel} onPress={onClose} />
          {ask && count > 0 ? <Button s={s} label={t('bulk.copy')} onPress={() => onCopy(ask.addFor(cards)(''), count)} /> : null}
          {ask && !byRepo ? <Button s={s} main label={t('bulk.confirm', { count })} onPress={() => onFill(ask.addFor(cards))} /> : null}
          {ask && byRepo && !byRepo.reading && sentCount > 0 ? <Button s={s} main label={each ? t('bulk.start', { count: sentCount }) : t('bulk.send', { places: sent.length, count: sentCount })} onPress={() => (each ? onEach : onSend)(sent, ask)} /> : null}
        </View>
      </Modal.Content>
    </Modal>
  )
}

// Grant all, asked first: every pull request whose code it lets run, with its head and author, an author outside the team marked.
function GrantAllConfirm({ s, c, list, onClose, onConfirm }: { s: Styles; c: PluginTheme['colors']; list: PermissionRequest[] | undefined; onClose: () => void; onConfirm: () => void }) {
  const { m, t } = useMessages()
  return (
    <Modal title={t('perm.grantAll')} open={list !== undefined} onOpenChange={open => (open ? undefined : onClose())}>
      <Modal.Content>
        <Text style={{ color: c.foreground, fontSize: 13, lineHeight: 19 }}>{t('perm.confirmLead')}</Text>
        <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 8, backgroundColor: c.surface1 }}>
          {(list ?? []).map((p, n) => (
            <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: n === 0 ? 0 : 1, borderTopColor: c.border }}>
              <Text style={{ flex: 1, color: c.foreground, fontSize: 12 }} numberOfLines={1}>{`${p.repo} #${p.number} · ${p.head.slice(0, 7)} · ${p.author}`}</Text>
              {p.outside ? <Text style={{ color: c.statusWarning, fontSize: 12, fontWeight: '600' }}>{t('perm.outside')}</Text> : null}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
          <Button s={s} label={m.direct.cancel} onPress={onClose} />
          <Button s={s} main label={t('perm.confirm', { count: list?.length ?? 0 })} onPress={onConfirm} />
        </View>
      </Modal.Content>
    </Modal>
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
// `away`: a search result I hid or snoozed, marked so above where it is from.
function Row({ s, c, first, open, picked, picking, onPress, onLongPress, where, flag, dot, unread, tag, tagColor, strong, name, line, lead, chips, note, away, children, label, flash }: {
  s: Styles; c: PluginTheme['colors']; first: boolean; open: boolean; picked: boolean; picking: boolean; onPress: (e: GestureResponderEvent) => void; onLongPress: () => void; flash: string; where: string; flag?: string; dot?: string; unread?: boolean; tag: string; tagColor: string; strong: boolean; name: string; line?: string; lead?: Card['lead']; chips?: Card['chips']; note?: string; away?: string; children: ReactNode; label: string
}) {
  const [hovered, setHovered] = useState(false)
  return (
    <View style={s.row(open || picked, first, hovered)}>
      <Flash trigger={flash} color={c.accent} />
      <Press accessibilityRole="button" aria-expanded={open} accessibilityState={{ selected: picked }} accessibilityLabel={label} onPress={onPress} onLongPress={onLongPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} scale={0.99}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
        {picking ? <Tick c={c} state={picked ? 'all' : 'none'} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
        {away ? <Text style={s.where}>{away}</Text> : null}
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
        </View>
        </View>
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
  // The review request a card stands for, which the picked cards' actions work on as All actions does.
  item?: InboxItem
  // The pull request, issue or notification behind the row, which Copy on the picked rows' bar writes out.
  ref: Ref
}

// A picked row's or a group's mark while rows are picked: empty, ticked, or a dash for a group with some of its rows picked.
type GroupPick = { state: 'all' | 'some' | 'none'; onPress: () => void }
function Tick({ c, state }: { c: PluginTheme['colors']; state: GroupPick['state'] }) {
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', borderColor: state === 'none' ? c.foregroundMuted : c.accent, backgroundColor: state === 'all' ? c.accent : 'transparent' }}>
      {state === 'all' ? <Icon name="Check" size={13} color={c.accentForeground} /> : state === 'some' ? <Icon name="Minus" size={13} color={c.accent} /> : null}
    </View>
  )
}

// A group of cards under a header that folds it away; the header keeps its count while folded.
function Group({ s, c, title, folded, onFold, pick, children }: { s: Styles; c: PluginTheme['colors']; title: string; folded: boolean; onFold: () => void; pick?: GroupPick; children: ReactNode[] }) {
  if (children.length === 0) return null
  return (
    <View style={s.group}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {pick ? (
          <Press accessibilityRole="checkbox" accessibilityState={{ checked: pick.state === 'all' ? true : pick.state === 'some' ? 'mixed' : false }} accessibilityLabel={title} onPress={pick.onPress} hitSlop={6} scale={0.9}
            style={() => ({ minHeight: s.groupHeadRow.minHeight, justifyContent: 'center', paddingLeft: 10 })}>
            <Tick c={c} state={pick.state} />
          </Press>
        ) : null}
        <Press accessibilityRole="button" aria-expanded={!folded} accessibilityLabel={title} onPress={onFold} scale={0.99} containerStyle={{ flex: 1 }} style={({ hovered }) => [s.groupHeadRow, hovered && { backgroundColor: c.surface2 }]}>
          <Text style={s.groupHead} accessibilityRole="header">{title}</Text>
          <Chevron open={!folded} color={c.foregroundMuted} />
        </Press>
      </View>
      <Collapse open={!folded}>{children}</Collapse>
    </View>
  )
}

// What the list shows before its first fetch: what the inbox is for while GitHub is read, or, when that read failed, why and what to do.
// gh missing or signed out stays so until someone fixes it, so it says how rather than that it will try again; the sign-in command can be
// copied. A failure the next fetch may clear keeps the drawer's line, which says it retries.
function Start({ s, c, view, onRefresh }: { s: Styles; c: PluginTheme['colors']; view: InboxView; onRefresh: () => void }) {
  const { m, t } = useMessages()
  const toast = useToast()
  const error = view.status === 'error' ? view.error : null
  const kind = error === null ? 'first' : error === GH_MISSING ? 'missing' : isSignedOut(error) ? 'signed-out' : 'failed'
  const title = { first: t('settings.title'), missing: t('start.missingTitle'), 'signed-out': t('start.signedOutTitle'), failed: t('start.failedTitle') }[kind]
  const lead = { first: t('start.lead'), missing: t('ghMissing'), 'signed-out': t('start.signedOutLead'), failed: m.status.error(error ?? '') }[kind]
  const copy = () => void copyText(GH_LOGIN).then(() => toast.show(t('start.copied', { command: GH_LOGIN })), () => toast.show(m.toast.retry))
  return (
    <View style={s.start} accessibilityLiveRegion="polite">
      {kind === 'first' ? <Loading /> : <Icon name={kind === 'missing' ? 'Download' : kind === 'signed-out' ? 'LogIn' : 'CloudOff'} size={20} color={c.statusWarning} />}
      <Text style={s.startTitle} accessibilityRole="header">{title}</Text>
      <Text style={s.startLead}>{lead}</Text>
      {kind === 'signed-out' ? (
        <View style={s.command}>
          <Text style={s.commandText} selectable>{GH_LOGIN}</Text>
          <Button s={s} label={t('start.copy')} onPress={copy} />
        </View>
      ) : null}
      {kind === 'first' ? null : <View style={{ marginTop: 12 }}><Button s={s} main label={t('refresh')} onPress={onRefresh} /></View>}
    </View>
  )
}

// Whether auto review is on, with which reviewer and how many it started today, and the drawer's Auto review switch beside it; under them the
// drawer band's line: the review running, how long it has run and how many more wait, else the next one to start. It folds open to every
// option it runs with, the settings and Set up with Claude. Turning it on asks first, as it spends tokens and shows on others' pull
// requests; the first time ever, the settings open after.
// A model by the name its provider gives it, else by its id.
// A model setting by the name its provider gives the model; auto as what it picks now, for a review that starts by itself, on Claude.
const nameOf = (models: Models | undefined, value: string, autoName: (name: string) => string) => {
  if (!isAuto(value)) return models?.choices.find(c => c.value === value)?.label ?? value.split('/').pop() ?? value
  const picked = models && pickAuto(models.choices, models.usage, c => isClaude(c.provider), ['claude']).choice
  return autoName(picked?.label ?? '…')
}

function AutoBar({ s, c, view, names, openSettings }: { s: Styles; c: PluginTheme['colors']; view: InboxView; names: SeverityNames; openSettings?: () => void }) {
  const { m, t } = useMessages()
  const settings = useSettings(inboxSettings)
  const toast = useToast()
  const fill = useFill()
  const setup = useAutoSetup()
  const models = useModelChoices()
  const modelName = (value: string) => nameOf(models.data, value, name => t('picker.autoName', { name }))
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
    ? [t('status.on'), modelName(v.reviewer), v.daily === null ? t('status.todayAll', { count: today }) : t('status.today', { count: today, limit: v.daily })]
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
    [t('settings.reviewer'), modelName(v.reviewer)],
    [t('settings.daily'), v.daily === null ? t('status.noLimit') : String(v.daily)],
    [t('settings.hours'), scheduleText(parseSchedule(v.hours) ?? [], t('hours.days').split(' ')) || t('settings.hoursAlways')],
    [t('settings.settle'), String(v.settleMinutes)],
    [t('settings.post'), post],
    [t('settings.verify'), v.verify ? t('status.yes') : t('status.no')],
    [t('settings.lenses'), v.lenses ? t('status.yes') : t('status.no')],
    [t('settings.skills'), v.skills || t('status.none')],
    [m.auto.settingNames.autoReviewLarge, v.large ? t('status.yes') : t('status.no')],
    [m.auto.settingNames.autoReviewBacklog, v.backlog ? t('status.yes') : t('status.no')],
    [m.auto.settingNames.autoReviewMaxTurns, String(v.maxTurns)],
    [t('settings.maxMinutes'), String(v.maxMinutes)],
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
          <Text style={s.autoHeadText} numberOfLines={2}>{summary.join(' · ')}</Text>
          <Chevron open={open} color={c.foregroundMuted} />
        </Press>
        {/* A switch, as Paseo's settings draw one: its position is the state, so the line beside it keeps the room. Off goes at once; on
            asks first. */}
        <Switch accessibilityLabel={t('settings.auto')} value={v.autoReview} onValueChange={on => (on ? setAsking(Date.now()) : turn(false))}
          trackColor={{ true: c.accent, false: c.border }} thumbColor={c.accentForeground} {...({ activeThumbColor: c.accentForeground } as object)} />
      </View>
      {focus ? <Text style={[s.details, { paddingHorizontal: 10, paddingBottom: 8, marginTop: 0, color: focus.isRunning ? c.statusWarning : c.foregroundMuted }]} numberOfLines={2}>{focus.text}</Text> : null}
      <Collapse open={open}>
        <View style={s.autoBody}>
          {v.autoReview ? rows.map(([key, value]) => (
            <View key={key} style={s.kv}>
              <Text style={s.kvKey}>{key}</Text>
              <Text style={s.kvValue}>{value}</Text>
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
// `search` is the drawer's search field, on the panel, the desk and the narrow screen alike.
function Inbox({ theme, layout, state, setState, desk, search: field, openSettings, flash = '', hostId, workspace }: { theme: PluginTheme; layout: { compact: boolean }; state: TabState; setState: (next: TabState) => void; desk?: DeskProps; search: { query: string; setQuery: (query: string) => void }; openSettings?: () => void; flash?: string; hostId: string; workspace?: { directory: string } }) {
  const { m, t } = useMessages()
  const q = useInbox()
  const refresh = useRefresh()
  const hide = useHide()
  const note = useNote()
  const thread = useThread()
  const toast = useToast()
  const buttons = useButtons()
  const settings = useSettings(inboxSettings)
  const checks = useSetupChecks(hostId)
  const markSeen = useSeen()
  const checkAuto = useAutoCheck()
  const decide = usePermission()
  // When the inbox was last closed, as it read on opening: a card stays marked until the inbox closes again.
  const seenAt = useRef<number | undefined>(undefined)
  useEffect(() => markSeen, [])
  // The daemon's workspaces, each a group keyed by what the inbox reads of it: those with a branch out work on cards, and their project
  // folders are where a card's next step can be worked on, as the drawer remembers each repository's checkout.
  const workspaceGroups = useWorkspaces({
    hosts: [hostId],
    where: w => !w.background && w.archivingAt === null,
    groupBy: w => JSON.stringify([w.id, w.title ?? w.name, w.branch, w.projectRootPath, w.directory]),
  })
  // Each workspace folder's repositories by its git remotes, read on the daemon, as the drawer reads a session's.
  const placesQ = usePlaces([...workspaceGroups.flatMap(g => spaceOf(JSON.parse(g.key))?.directory ?? []), ...(workspace ? [workspace.directory] : [])])
  // The agents open on the daemon, by their workspace, which a next step's request goes to.
  const agentGroups = useAgents({ hosts: [hostId], where: a => !a.background && a.status !== 'closed', groupBy: a => JSON.stringify([a.id, a.workspaceId]) })
  // The one toolbar or card menu open: all, sort, display, or a card's Actions as `more:<card key>`.
  const [menu, setMenu] = useState('')
  // The toolbar's width, which decides whether its buttons keep their words.
  const [toolbarWidth, setToolbarWidth] = useState(0)
  const closeMenu = () => setMenu('')
  const [ask, setAsk] = useState<BulkAsk>()
  // The folding list's picked rows, apart from its open ones; the desk keeps its own. Another tab lets go of them.
  const [listPicked, setListPicked] = useState<string[]>([])
  // Select, or a long press on a row, turns picking on until Done, so a press picks even with nothing picked yet.
  const [listMode, setListMode] = useState(false)
  useEffect(() => (setListPicked(was => (was.length === 0 ? was : [])), setListMode(false)), [state.tab])
  // Grant all asks first, over the requests listed when it was pressed.
  const [granting, setGranting] = useState<PermissionRequest[]>()
  const focused = useFillTo()
  const openAgent = useOpenAgent()
  const startEach = useStartEach()
  const models = useModelChoices()
  // The card whose note is being written, one at a time as in the drawer.
  const [editing, setEditing] = useState('')
  const c = theme.colors
  const s = useMemo(() => styles(c, layout.compact), [c, layout.compact])
  // Where each section starts in the desk's list, so a section on the left can move the list to it.
  const listRef = useRef<ScrollView>(null)
  const offsets = useRef<Record<string, number>>({})
  // Where each row and section header sits in the desk's list, so a notice's card can be scrolled to.
  const rowAt = useRef<Record<string, { section: string; y: number }>>({})
  const headHeight = useRef<Record<string, number>>({})
  // The list's visible height and its cards' height, so a section near the end gets room under it to scroll to the top.
  const [listBox, setListBox] = useState({ view: 0, body: 0 })
  // A drag across rows that picks them: the row it started on, and whether it reached another, so its release opens nothing.
  const drag = useRef<{ from: string; moved: boolean }>(undefined)
  // The row a Shift press picks from: the last one pressed without Shift, or the first of the last section picked.
  const anchor = useRef('')
  // After the render that gave a picked section its room, so the list can reach it.
  useEffect(() => {
    if (desk?.jumped) listRef.current?.scrollTo({ y: offsets.current[desk.section] ?? 0, animated: true })
  }, [desk?.jumped])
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
  // Before a first fetch nothing is known: no counts, and the list's place says what the inbox is for or why the read failed.
  const known = view.fetchedAt !== null
  const spaces = workspaceGroups.flatMap(g => spaceOf(JSON.parse(g.key)) ?? [])
  const workspaces: Workspace[] = spaces.map(({ name, branch, root }) => ({ name, branch, root }))
  const dirs = [...new Set(spaces.map(w => w.directory))]
  const places = placesQ.data ?? {}
  const agents = agentGroups.flatMap((g): AgentAt[] => {
    const [id, workspaceId] = JSON.parse(g.key) as [string, string]
    const w = spaces.find(x => x.id === workspaceId)
    return w ? [{ id, root: w.root, directory: w.directory, branch: w.branch }] : []
  })
  const hiddenParts = settings.status === 'ready' ? parseHidden(settings.values.hidden) : []
  const shows = (part: DisplayPart) => !hiddenParts.includes(part)
  // Direct GitHub actions are off until the settings say otherwise; an auto review's writes show either way.
  const directOn = settings.status === 'ready' && settings.values.directActions
  const allTools = settings.status === 'ready' && settings.values.tools !== 'read'
  // What the four severities are called, wherever a review's findings show: my names when I set all four, else the language's.
  const names = parseSeverityNames(settings.status === 'ready' ? settings.values.severityNames : '', m.auto.severities)
  const setDisplay = (next: DisplayPart[]) => {
    if (settings.status === 'ready') void settings.save({ ...settings.values, hidden: next }, settings.revision)
  }
  const isOpen = (key: string) => state.open.includes(key)
  const toggle = (key: string) => setState({ ...state, open: isOpen(key) ? state.open.filter(k => k !== key) : [...state.open, key] })
  const foldGroup = (id: string) => setState({ ...state, folded: state.folded.includes(id) ? state.folded.filter(k => k !== id) : [...state.folded, id] })
  // This repo: the panel's workspace's repository by its git remotes, which none of the screen's cards is.
  const isHere = (repo: string) => workspace !== undefined && isRepoAt(repo, workspace.directory, view.folders, places)
  // Where a card's next step is worked on: this workspace, the folder repoPaths names, or the main checkout of a Paseo workspace that holds
  // the repository.
  const placeOf = (repo: string) => placeFor(repo, view.folders, workspace?.directory, dirs, places)
  // On the inbox's screen, with no workspace of its own, Review with Claude goes to each repository's folder rather than to the agent on
  // screen; a request with no known folder still goes there. In a workspace's panel it goes to the agent on screen or this workspace.
  const byRepo = workspace === undefined && openAgent !== undefined
  const reviewTo = (repo: string): FillTo => {
    const place = placeOf(repo)
    return byRepo && place.kind === 'folder' ? { folder: place.path } : { focused: true }
  }
  // A button's {{.RepoPath}}: that folder, or this workspace's when the card is from its repository.
  const pathOf = (repo: string) => {
    const place = placeOf(repo)
    return place.kind === 'folder' ? place.path : place.kind === 'here' && workspace && isHere(repo) ? workspace.directory : ''
  }
  // The workspaces working on each review request and PR of mine, by card key: In progress in a session.
  const working = workspacesOn([...view.items.map(i => ({ key: cardKey(i), repo: i.repo, branch: i.headRef })), ...view.mine.map(pr => ({ key: cardKey(pr), repo: pr.repo, branch: pr.branch }))], workspaces)
  const busy = (card: InboxItem | MyPr) => working[cardKey(card)] !== undefined
  const scoped = thisRepoFirst(view, isHere, state.here, now, { review: busy, pr: busy })
  // The drawer's ⇅: the chosen order within each group, a muted request still last; Auto review done keeps its own, newest first.
  const order = sortOf(state.sort, state.tab)
  const sorted = <T extends object>(cards: T[]) => mutedLast(sortCards(cards, order), view.unchanged)
  // The review skills, which every Review with Claude names.
  const skill = settings.status === 'ready' ? parseReviewSkills(settings.values.reviewSkill) : ''
  // My buttons from actions.json; until they are read, and when they cannot be, the built-in ones.
  const own: Actions = buttons.data?.actions ?? { buttons: [], groups: [], errors: [] }
  // My pending review on a request, which Review with Claude then refines rather than starting another.
  const pendingOf = (item: InboxItem): PendingReview | undefined => {
    const job = view.auto[cardKey(item)]
    const id = job?.kind === 'done' || job?.kind === 'stale' ? job.reviewId : undefined
    return id === undefined ? undefined : { id, where: workWhere(placeOf(item.repo), item.repo, true, m) }
  }
  // A request's menu row: pressing it fills the agent on screen; one the draft already holds reads Added and does nothing.
  const fillItem = (key: string, label: string, add: (draft: string) => string, has: (draft: string) => boolean) => {
    const isAdded = focused.isAdded(has)
    return { key, label: isAdded ? `${label} · ${m.card.added}` : label, onPress: () => (isAdded ? undefined : focused.fill(add)) }
  }
  // A card's Actions: a menu of the buttons of its kind, each filling its request for this card, then under a line the card's own Note,
  // Clear once it has a note, and Hide, so the row keeps one main button and a short row of others.
  const actionsButton = (key: string, scope: ButtonScope, vars: Vars, extra: MenuItem[]) => {
    const buttons = cardButtons(m, own, scope)
    const id = `more:${key}`
    return (
      <Menu c={c} compact={layout.compact} title={m.buttons.more} open={menu === id} onClose={closeMenu}
        trigger={<Button s={s} label={m.buttons.more} chevron expanded={menu === id} onPress={() => setMenu(menu === id ? '' : id)} />}
        items={[
          ...buttons.map(b => fillItem(b.id, b.name, d => buttonPrompts(d, [{ prompt: b.prompt, vars }]), d => d.includes(fillTemplate(b.prompt, vars)))),
          ...extra.map((item, n) => ({ ...item, separated: n === 0 && buttons.length > 0 })),
        ]} />
    )
  }
  // All actions: Review with Claude and each review button for every ready request at once, in the order shown; drafts and cards put away are
  // left out by the caller.
  // Each one asks first, naming the pull requests and where the requests go; one the draft already holds reads Added and does nothing.
  const askItem = (key: string, label: string, ask: BulkAsk, has: (draft: string) => boolean) => {
    const isAdded = focused.isAdded(has)
    return { key, label: isAdded ? `${label} · ${m.card.added}` : label, onPress: () => (isAdded ? undefined : setAsk(ask)) }
  }
  const allItems = (cards: InboxItem[]) => {
    const pending = Object.fromEntries(cards.flatMap(i => { const p = pendingOf(i); return p ? [[itemKey(i), p]] : [] }))
    // In a worktree made for the pull request, its pending review is worked on right there.
    const checkedOut = Object.fromEntries(Object.entries(pending).map(([key, p]) => [key, { ...p, where: t('bulk.checkedOut') }]))
    const reviewNotes = [...(skill ? [t('bulk.skill', { skill })] : []), ...(Object.keys(pending).length > 0 ? [t('bulk.refine', { count: Object.keys(pending).length })] : [])]
    return [
      askItem('review', m.card.review, { title: m.card.review, cards, notes: reviewNotes, addFor: (some, dir) => d => reviewPrompts(d, some, m, dir === undefined ? pending : checkedOut, skill) }, d => cards.every(i => hasRequest(d, i.url))),
      ...cardButtons(m, own, 'review').map(b => {
        const press = (i: InboxItem, dir = pathOf(i.repo)) => ({ prompt: b.prompt, vars: { ...reviewVars(i), RepoPath: dir } })
        const presses = cards.map(i => press(i))
        return askItem(b.id, b.name, { title: b.name, cards, notes: [], addFor: (some, dir) => d => buttonPrompts(d, some.map(i => press(i, dir))) }, d => presses.every(p => d.includes(fillTemplate(p.prompt, p.vars))))
      }),
    ]
  }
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
  const readyRequests = [review.session.filter(i => !i.isDraft), review.direct, review.team].flatMap(sorted)
  // Note and, once there is a note, Clear, then Hide, in the card's Actions menu; the editor opens under the card's buttons.
  const cardItems = (key: string, onHide: () => void): MenuItem[] => [
    { key: 'note', label: m.note.edit, onPress: () => setEditing(editing === key ? '' : key) },
    ...(view.notes[key] ? [{ key: 'clear', label: m.note.clear, onPress: () => note.mutate({ key, clear: true }, { onSuccess: out => out.ok || toast.show(m.toast.retry), onError: () => toast.show(m.toast.retry) }) }] : []),
    { key: 'hide', label: m.card.hide, onPress: onHide },
  ]
  const noteEditor = (key: string) => (editing === key ? <NoteEditor s={s} c={c} noteKey={key} text={view.notes[key]?.text ?? ''} onDone={() => setEditing('')} /> : null)
  const reviewCount = readyRequests.length
  // My PRs by whose turn it is, without those in progress in a session, which have their own group above.
  const turns = byTurn(work.prs.filter(pr => !busy(pr))).map(({ turn, prs }) => ({ turn, prs: sorted(prs) }))
  // My issues as the drawer groups them: assigned, mentions, then references to my work elsewhere.
  const issueGroups = (['assigned', 'mention'] as const).map(kind => ({ kind, issues: sorted(work.issues.filter(i => i.kind === kind)) }))
  const running = Object.values(view.auto).filter(a => a.kind === 'running').length
  const updated = view.fetchedAt === null ? (view.status === 'error' ? '' : m.status.firstFetch) : view.status === 'loading' ? m.status.loading : m.status.updated(Math.floor((now - view.fetchedAt) / 60_000))

  // A next step's button, and beside it the folder it is worked in as the drawer names it. The request goes to an agent in that folder, the
  // one on the PR's branch first, never to one in another repository's folder; with no agent there, one is opened there for it. This
  // workspace's own goes to the agent on screen, and so does no local clone, whose request asks where the clone is.
  const placeText = (repo: string) => {
    const place = placeOf(repo)
    return place.kind === 'here' ? m.card.here : place.kind === 'folder' ? m.card.at(shortPath(place.path, view.home)) : placesQ.isLoading ? '…' : m.card.noClone
  }
  const taskButton = (card: MyPr | IssueItem, task: Task, branch?: string) => {
    const place = placeOf(card.repo)
    const agent = place.kind === 'folder' ? agentIn(place.path, agents, branch, places) : undefined
    const to: FillTo = place.kind !== 'folder' ? { focused: true } : agent ? { agentId: agent } : { folder: place.path }
    return <FillButton s={s} main label={m.card.task[task.kind]} to={to} add={d => taskPrompts(d, [{ task, place }], m)} has={d => hasRequest(d, task.url)} />
  }
  // The folder a next step is worked in, on its own line under the card's buttons. Until the workspaces' remotes are read, no folder is
  // named rather than a no local clone that may be wrong.
  const placeLine = (repo: string) => <Text style={s.placeLine} numberOfLines={1}>{placeText(repo)}</Text>

  const reviewCard = (item: InboxItem): Card => {
    const key = cardKey(item)
    const days = waitingDays(item.requestedAt, now)
    const auto = autoLine(view.auto[key], m, now, names)
    const done = view.auto[key]
    const offer = autoOffer(done)
    const since = item.sinceLastReview ? labelled(m.card.sinceMyReview, item.sinceLastReview) : undefined
    const where = [`${item.repo} #${item.number}${hereTag(item.repo)}`, item.team ?? ''].filter(Boolean).join(' · ')
    const flag = isUnchangedRerequest(item) ? m.card.rerequestUnchanged(item.headSha.slice(0, 7)) : item.isRerequest ? m.card.rerequest : undefined
    const replies = item.isRerequest && item.repliesSince ? m.card.repliesSince(item.repliesSince) : undefined
    const noteKey = itemKey(item)
    return {
      item, ref: item, key, where, flag, unread: isUnread(item.updatedAt, seenAt.current ?? 0), note: noteText(view.notes[noteKey], m), tag: m.card.waiting(days), tagColor: item.isDraft || days < 3 ? c.foregroundMuted : toneColor(c, ageColor(days)), strong: days >= 3,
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
          {/* Each finding whole: it is what the review found, so it wraps rather than being cut. */}
          {auto?.findings?.map((f, n) => <Text key={n} style={s.details}>{f}</Text>)}
          <View style={s.buttons}><View style={s.buttonGroup}>
            {/* With my pending review on the PR, the request works on that review rather than starting one. The post a finished review
                suggests is the card's one main button when there is one, so this one steps back. */}
            <FillButton s={s} main={!postIsMain(offer)} label={offer.refine ? m.auto.refine : m.card.review} to={reviewTo(item.repo)} add={d => reviewPrompt(d, item, m, pendingOf(item), skill)} has={d => hasRequest(d, item.url)} />
            {pendingOf(item) !== undefined ? <Button s={s} label={m.auto.open} onPress={() => void openExternalUrl(`${item.url}/files`)} /> : null}
            {actionsButton(key, 'review', { ...reviewVars(item), RepoPath: pathOf(item.repo) }, cardItems(noteKey, () => hide.mutate({ key: itemKey(item), value: item.headSha })))}
          </View></View>
          {/* Where Review with Claude goes, on a line of its own under the buttons rather than among them. */}
          {byRepo ? <Text style={s.placeLine} numberOfLines={1}>{placeText(item.repo)}</Text> : null}
          {noteEditor(noteKey)}
          <WriteRow s={s} c={c} compact={layout.compact} card={{ key, repo: item.repo, number: item.number, title: item.title, sha: item.headSha }} offer={{ ...offer, actions: [...offer.actions, ...(directOn ? directOffer(item, done) : [])] }} login={view.login} allTools={allTools} />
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
      key: cardKey(pr), ref: pr, where: `${pr.repo} #${pr.number}${hereTag(pr.repo)}`, unread: isUnread(pr.updatedAt, seenAt.current ?? 0), note: noteText(view.notes[prHideKey(pr)], m), tag: days, tagColor: c.foregroundMuted, strong: false,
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
            {/* Shrinks to the row's width and wraps, as a line in a row does not by itself; minWidth 0 lets it go below
                its longest word (a file path), which then breaks. */}
            <Text style={[s.line, { flexShrink: 1, minWidth: 0 }]}>
              <Text style={{ fontWeight: '600' }}>{[r.by, m.card.ago(waitingDays(r.at, now)), r.verdict ? t(`link.${r.verdict}`) : ''].filter(Boolean).join(' · ')}</Text>
              {r.body && plainLine(r.body) ? ` — ${plainLine(r.body)}` : ''}
            </Text>
          </View>
        ))}
        <View style={s.buttons}>
          <View style={s.buttonGroup}>
            {task ? taskButton(pr, { kind: task, repo: pr.repo, url: pr.url, ...(pr.base ? { base: pr.base } : {}) }, pr.branch) : null}
            {/* Nothing merges directly: Merge asks the agent to check the merge methods and run gh pr merge, which the person sends. */}
            {canMerge(pr) ? <FillButton s={s} main label={m.direct.merge} add={d => mergePrompt(d, pr, m)} has={d => hasRequest(d, pr.url)} /> : null}
            {actionsButton(cardKey(pr), 'pr', { ...prVars(pr), RepoPath: pathOf(pr.repo) }, cardItems(prHideKey(pr), () => { const [k, v] = prHide(pr, now); hide.mutate({ key: k, value: v }) }))}
          </View>
          <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(pr.url)} />
        </View>
        {task ? placeLine(pr.repo) : null}
        {noteEditor(prHideKey(pr))}
        <WriteRow s={s} c={c} compact={layout.compact} card={{ key: cardKey(pr), repo: pr.repo, number: pr.number, title: pr.title, ...(pr.headSha ? { sha: pr.headSha } : {}) }} offer={{ actions: directOn ? directOffer(pr) : [] }} login={view.login} />
        </>
      ),
    }
  }

  const issueCard = (issue: IssueItem): Card => {
    const task = taskOf(issue)
    const tag = `${m.issueKind[issue.kind]} · ${m.card.ago(waitingDays(issue.at, now))}`
    return {
      key: cardKey(issue), ref: issue, where: `${issue.repo} #${issue.number}${hereTag(issue.repo)}`, unread: isUnread(issue.at, seenAt.current ?? 0), note: noteText(view.notes[issueHideKey(issue)], m), tag, tagColor: c.foregroundMuted, strong: false,
      name: issue.title, line: issue.by && issue.target ? m.card.referenced(issue.by, issue.target) : undefined, label: `${issue.title}, ${issue.repo} #${issue.number}, ${tag}`,
      detail: (
        <>
          {topLines(cardKey(issue), issue)}
          <View style={s.buttons}>
            <View style={s.buttonGroup}>
              {task ? taskButton(issue, { kind: task, repo: issue.repo, url: issue.url }) : null}
              {actionsButton(cardKey(issue), 'issue', { ...issueVars(issue), RepoPath: pathOf(issue.repo) }, cardItems(issueHideKey(issue), () => { const [k, v] = issueHide(issue); hide.mutate({ key: k, value: v }) }))}
            </View>
            <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(issue.url)} />
          </View>
          {task ? placeLine(issue.repo) : null}
          {noteEditor(issueHideKey(issue))}
          <WriteRow s={s} c={c} compact={layout.compact} card={{ key: cardKey(issue), repo: issue.repo, number: issue.number, title: issue.title }} offer={{ actions: directOn ? directOffer(issue) : [] }} login={view.login} />
        </>
      ),
    }
  }

  // Browse, as the drawer has it: the saved searches, built-in and mine, each with its last results, then the notifications no other tab
  // covers, by reason. A row opens to its link; a notification also to Done and Unsubscribe, which wait out their Undo on the server.
  const { groups: searches, extra: extraSearches } = searchGroups(m, own.groups)
  const listed = notifications(view)
  const notified = { ...listed, sections: listed.sections.map(([reason, list]) => [reason, sorted(list)] as const) }
  const reasonText = (reason: string) => (m.activity.reasons as Record<string, string>)[reason] ?? reason.replace(/_/g, ' ')
  const searchHead = (group: SearchGroup) => {
    const result = resultOf(group, view.groups)
    return `${group.name} ${result ? result.count : '…'}`
  }
  const hitsOf = (group: SearchGroup) => {
    const result = resultOf(group, view.groups)
    return result?.error === undefined ? sorted(result?.hits ?? []) : []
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
      key: `hit:${group.id}:${hit.url}`, ref: hit, where: `${hit.repo} #${hit.number}`, tag, tagColor: c.foregroundMuted, strong: false, name: hit.title, label: `${hit.title}, ${hit.repo} #${hit.number}, ${tag}`,
      detail: <View style={s.buttons}><View style={s.buttonGroup}><Button s={s} main label={t('github')} onPress={() => void openExternalUrl(hit.url)} /></View></View>,
    }
  }
  const threadCard = (th: Thread): Card => {
    const pending = view.settling[th.id]
    const failure = view.settleErrors[th.id]
    const tag = m.card.ago(waitingDays(th.updatedAt, now))
    const press = (action: 'done' | 'unsubscribe', undo?: boolean) => thread.mutate({ id: th.id, action, ...(undo ? { undo } : {}) }, { onError: () => toast.show(m.toast.retry) })
    return {
      key: `thread:${th.id}`, ref: th, where: th.repo, dot: th.unread && !pending ? c.accent : undefined, tag, tagColor: c.foregroundMuted, strong: false, name: th.title,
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
  // The folding list's cards in the order drawn, those in folded groups left out, for Shift's range and the picked rows' bar.
  const listCards: Card[] = []
  const picking = listMode || listPicked.length > 0
  // Picking folds every open row on the list: it is for acting on several at once, not for reading them.
  const startPicking = () => {
    const keys = listCards.map(card => card.key)
    if (state.open.some(k => keys.includes(k))) setState({ ...state, open: state.open.filter(k => !keys.includes(k)) })
  }
  const pickRows = (keys: string[]) => {
    if (!picking) startPicking()
    setListPicked(keys)
  }
  const donePicking = () => (setListPicked([]), setListMode(false))
  // While picking, a press picks a row or lets it go; so does Cmd or Ctrl and a press at any time. Shift and a press picks every row from the
  // last one pressed to it. Otherwise a press opens the row.
  const pressRow = (key: string, e: GestureResponderEvent) => {
    const keyboard = e.nativeEvent as unknown as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean }
    const keys = listCards.map(card => card.key)
    if (keyboard.shiftKey) return pickRows(rangeOf(keys, keys.includes(anchor.current) ? anchor.current : key, key))
    anchor.current = key
    if (picking || keyboard.metaKey || keyboard.ctrlKey) return pickRows(toggleKey(listPicked, key))
    toggle(key)
  }
  const longPressRow = (key: string) => {
    anchor.current = key
    setListMode(true)
    pickRows(toggleKey(listPicked, key))
  }
  // A group's tick while picking: all its rows picked or let go at once, unfolding it so they show.
  const groupPick = (id: string, cards: Card[]): GroupPick | undefined => {
    if (!picking || cards.length === 0) return undefined
    const keys = cards.map(card => card.key)
    return {
      state: groupState(listPicked, keys),
      onPress: () => {
        setListPicked(pickGroup(listPicked, keys))
        if (state.folded.includes(id)) foldGroup(id)
      },
    }
  }
  const row = (card: Card, first: boolean, group: string) => {
    if (!state.folded.includes(group)) listCards.push(card)
    const picked = listPicked.includes(card.key)
    return (
    <Row key={card.key} s={s} c={c} first={first} flash={flashOf(card.key)} open={isOpen(card.key) && !picked} picked={picked} picking={picking} onPress={e => pressRow(card.key, e)} onLongPress={() => longPressRow(card.key)} label={labelOf(card)}
      where={card.where} flag={card.flag} dot={urgent(card)} unread={card.unread} tag={card.tag} tagColor={card.tagColor} strong={card.strong} name={card.name} line={card.line} lead={card.lead} chips={card.chips} note={card.note} away={card.away ? m.search.hidden : undefined}>
      {card.detail}
    </Row>
    )
  }

  // Show hidden brings back this tab's cards I hid or snoozed, ending their snoozes; their notes stay.
  const showHidden = (keys: string[]) => (
    <Pressable accessibilityRole="button" onPress={() => hide.mutate({ show: keys })}>
      <Text style={s.more}>{m.sections.hidden(keys.length)}</Text>
    </Pressable>
  )

  // The drawer's search field: beside the status on the desk, on its own line in the narrow panel.
  const searchField = <TextInput style={s.search} value={field.query} onChangeText={field.setQuery} placeholder={m.search.placeholder} placeholderTextColor={c.foregroundMuted} accessibilityLabel={m.search.label} />
  const head = (
    <View style={s.head}>
      <View style={s.headRow}>
        {desk ? searchField : null}
        <Text style={desk ? { color: c.foregroundMuted, fontSize: 12 } : s.status} accessibilityLiveRegion="polite">{running > 0 ? `${updated} · ${t('autoRunning')}` : updated}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('refresh')} disabled={view.status === 'loading'} onPress={() => refresh.mutate()} hitSlop={12}>
          <Icon name="RefreshCw" size={14} color={view.status === 'loading' ? c.foregroundMuted : c.foreground} />
        </Pressable>
        {openSettings ? (
          <Pressable accessibilityRole="button" accessibilityLabel={checks.length > 0 ? `${t('status.openSettings')} · ${t('check.title')} ${checks.length}` : t('status.openSettings')} onPress={openSettings} hitSlop={12}>
            <View>
              <Icon name="Settings" size={14} color={c.foreground} />
              {/* A suggestion open in the settings' Check section, marked as a setting moved off its default is on the toolbar. */}
              {checks.length > 0 ? <View style={{ position: 'absolute', top: -2, right: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} /> : null}
            </View>
          </Pressable>
        ) : null}
      </View>
      {desk ? null : <View style={[s.headRow, { marginTop: 8 }]}>{searchField}</View>}
      {/* Before the first fetch the list's own block says why; after it, the lists stay and this line says why they are not fresh. */}
      {view.status === 'error' && view.error !== null && view.fetchedAt !== null ? <Text style={s.error}>{view.error === GH_MISSING ? t('ghMissing') : isSignedOut(view.error) ? labelled(t('start.signedOutTitle'), GH_LOGIN) : m.status.error(view.error)}</Text> : null}
    </View>
  )
  const autoBar = <AutoBar s={s} c={c} view={view} names={names} openSettings={openSettings} />
  const start = known ? null : <Start s={s} c={c} view={view} onRefresh={() => refresh.mutate()} />
  // The drawer's Auto review done: reviews posted by themselves under my name, with their verdict, kept after their request leaves the
  // list so none is missed, atop To review until Check all; one posted after the press stays.
  const postedCard = (p: PostedReview): Card => ({
    key: `posted:${p.repo}#${p.number}@${p.at}`, ref: p, where: `${p.repo} #${p.number}`, tag: m.auto.verdicts[p.verdict], tagColor: c.foregroundMuted, strong: false, name: p.title,
    label: `${p.title}, ${p.repo} #${p.number}, ${m.auto.verdicts[p.verdict]}`,
    detail: <View style={s.buttons}><View style={s.buttonGroup}><Button s={s} main label={t('github')} onPress={() => void openExternalUrl(p.url)} /></View></View>,
  })
  const checkAll = (
    <View key="check-all" style={[s.buttons, { marginTop: 0, padding: 10 }]}><View style={s.buttonGroup}>
      <Button s={s} label={m.auto.checkAll} onPress={() => checkAuto.mutate(view.posted.map(p => p.at), { onError: () => toast.show(m.toast.retry) })} />
    </View></View>
  )
  // Run requests: a reviewer held to reading asked to run code, and its review waits for me. A row shows what the plugin read itself, then
  // the reviewer's words, marked as its own; Grant and Deny decide it, and Grant all and Deny all under the rows decide them all, Grant all after a confirm.
  const decideOn = (decision: 'grant' | 'deny', list: PermissionRequest[]) =>
    decide.mutate({ decision, requests: list.map(p => ({ key: p.key, sha: p.head })) }, { onError: () => toast.show(m.toast.retry) })
  const permissionCard = (p: PermissionRequest): Card => ({
    key: `permission:${p.key}`, ref: p, where: `${p.repo} #${p.number}`, tag: p.outside ? t('perm.outside') : '', tagColor: c.statusWarning, strong: p.outside, name: p.title,
    label: `${p.title}, ${p.repo} #${p.number}${p.outside ? `, ${t('perm.outside')}` : ''}`,
    detail: (
      <View style={{ gap: 4 }}>
        <Text style={s.note(c.foregroundMuted)}>{t('perm.facts', { sha: p.head.slice(0, 7), author: p.author })}</Text>
        <Text style={s.note(c.foregroundMuted)}>{t('perm.words')}</Text>
        <Text style={s.note(c.foreground)}>{t('perm.what', { what: p.what })}</Text>
        <Text style={s.note(c.foreground)}>{t('perm.why', { why: p.why })}</Text>
        <View style={s.buttons}><View style={s.buttonGroup}>
          <Button s={s} main label={t('perm.grant')} onPress={() => decideOn('grant', [p])} />
          <Button s={s} label={t('perm.deny')} onPress={() => decideOn('deny', [p])} />
          <Button s={s} label={t('github')} onPress={() => void openExternalUrl(p.url)} />
        </View></View>
      </View>
    ),
  })
  const permissionsHead = `${t('perm.group')} ${view.permissions.length}`
  // Two fixed actions, so they sit under the rows as buttons rather than behind a menu.
  const permissionMenu = (
    <View key="permission-menu" style={[s.buttons, { marginTop: 0, padding: 10 }]}><View style={s.buttonGroup}>
      <Button s={s} main label={t('perm.grantAll')} onPress={() => setGranting(view.permissions)} />
      <Button s={s} label={t('perm.denyAll')} onPress={() => decideOn('deny', view.permissions)} />
    </View></View>
  )
  const grantAll = <GrantAllConfirm s={s} c={c} list={granting} onClose={() => setGranting(undefined)} onConfirm={() => (granting ? decideOn('grant', granting) : undefined, setGranting(undefined))} />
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
  const tabBar = (
    <View style={s.seg} accessibilityRole="tablist">
      {TABS.map(tab => {
        const on = state.tab === tab
        // Before a first fetch the counts are unknown, so the tabs show none.
        // My work counts my PRs only: issues stay open for weeks and would keep the number from meaning "needs me".
        // Browse counts the unread notifications, as the drawer's does, and shows no number while none is unread, since its saved
        // searches may still hold rows.
        const count = !known ? '' : tab === 'review' ? atLeast(reviewCount, view.capped.review === true) : tab === 'work' ? atLeast(work.prs.length, view.capped.mine === true) : notified.unread > 0 ? `${notified.unread}` : ''
        const name = m.tabs[tab]('').trim()
        // In a narrow pane the name gives way first, so the count always shows.
        return (
          <Press key={tab} accessibilityRole="tab" accessibilityLabel={`${name} ${count}`.trim()} accessibilityState={{ selected: on }} onPress={() => setState({ ...state, tab })} containerStyle={{ flex: 1 }} style={({ hovered }) => s.segItem(on, hovered)}>
            <Text style={[s.segText(on), { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
            {count ? <Text style={[s.segText(on), { flexShrink: 0 }]}>{count}</Text> : null}
          </Press>
        )
      })}
    </View>
  )

  // A search looks through both tabs as the drawer's does, hidden and snoozed cards too, marked so, each list in the chosen order.
  const query = field.query.trim()
  const away = awayTests(view, now)
  const hits = query ? (found => ({ review: sorted(found.review), mine: sorted(found.mine), issues: sorted(found.issues) }))(search(view, query)) : undefined
  // All actions over the results: the matching ready requests, without drafts or cards put away.
  const foundReady = hits ? hits.review.filter(i => !i.isDraft && !away.review(i)) : []
  // Right above the list, held in place while the list scrolls (on the desk, atop its middle column): All actions over the ready requests shown
  // on the left, the ⇅ order and the card parts shown on the right, each a small menu over the list rather than a row that pushes it down.
  const allCards = hits ? foundReady : state.tab === 'review' ? readyRequests : []
  const target = layout.compact ? 44 : 32
  // A toolbar too narrow for its words (a narrow Explorer panel, a phone, a long language) keeps every button and drops words instead:
  // All actions shows its count, Select its icon, the order only its icon. The words are measured roughly, CJK as wide.
  const selectLabel = picking ? t('desk.done') : t('desk.select')
  const sortValue = order === 'default' ? '' : m.sort[order]
  const wordsWidth = (text: string) => [...text].reduce((w, ch) => w + (ch.charCodeAt(0) >= 0x2e80 ? 12 : 7), 0)
  const fullToolbar = (allCards.length > 0 ? 58 + wordsWidth(m.buttons.allOf(allCards.length)) : 0) + (desk ? 0 : 40 + wordsWidth(selectLabel)) + (sortValue ? 16 + wordsWidth(sortValue) : 0) + 2 * target + 12 + (desk ? 20 : 2 * (layout.compact ? 12 : 16))
  const narrow = toolbarWidth > 0 && fullToolbar > toolbarWidth
  // A toolbar button: tinted while hovered, filled while its menu is open. A setting moved off its default shows as a dot on the icon,
  // and the order names itself beside it, so the state reads without colour alone.
  const iconTrigger = (id: string, label: string, icon: string, changed: boolean, value?: string) => (
    <Press accessibilityRole="button" accessibilityLabel={label} aria-expanded={menu === id} onPress={() => setMenu(menu === id ? '' : id)} scale={0.95}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 0, minHeight: target, minWidth: target, paddingHorizontal: value && !narrow ? 8 : 0, borderRadius: 8, backgroundColor: menu === id ? c.surface2 : hovered ? c.surface1 : 'transparent' })}>
      <View>
        <Icon name={icon} size={14} color={c.foreground} />
        {changed ? <View style={{ position: 'absolute', top: -2, right: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} /> : null}
      </View>
      {value && !narrow ? <Text style={{ color: c.foregroundMuted, fontSize: 12 }} numberOfLines={1}>{value}</Text> : null}
    </Press>
  )
  // The model a new agent would start on, as the settings name it.
  const agentModel = settings.status === 'ready' ? settings.values.agentModel : AUTO
  const agentModelName = isAuto(agentModel) ? t('settings.agentLatest') : (models.data?.choices.find(choice => choice.value === agentModel)?.label ?? agentModel)
  // Each group into a new agent in its folder, one after another so each is shown as it opens.
  const sendByFolder = (sent: Sent, ask: BulkAsk) => void sent.reduce<Promise<void>>((last, g) => last.then(() => openAgent?.(g.path, ask.addFor(g.cards))), Promise.resolve())
  // Each pull request to an agent of its own, all started.
  const sendEach = (sent: Sent, ask: BulkAsk) => void startEach(sent.flatMap(g => g.cards.map(card => ({ repo: card.repo, number: card.number, title: card.title, folder: g.path, request: (dir: string) => ask.addFor([card], dir)('').trim() }))))
  const copy = (text: string, copied: string) => void copyText(text).then(() => toast.show(copied), error => toast.show(t('bulk.copyFailed', { message: error instanceof Error ? error.message : String(error) })))
  const projects = [...new Set(Object.values(places).map(p => p.main))].sort((a, b) => a.localeCompare(b))
  // Where a pull request's worktree is made from: this workspace's main checkout when it holds the repository.
  const clonePlace = (repo: string): Place => {
    const place = placeOf(repo)
    return place.kind === 'here' && workspace ? { kind: 'folder', path: places[workspace.directory]?.main ?? workspace.directory } : place
  }
  const bulkConfirm = <BulkConfirm s={s} c={c} compact={layout.compact} ask={ask} goesTo={focused.goesTo} model={agentModelName} desk={byRepo} {...(openAgent ? { folders: { placeOf: clonePlace, projects, home: view.home, reading: placesQ.isLoading, holds: (repo: string, path: string) => canCheckOut(repo, path, view.folders, places) } } : {})} onClose={() => setAsk(undefined)}
    onFill={add => (focused.fill(add), setAsk(undefined))} onSend={(sent, ask) => (sendByFolder(sent, ask), setAsk(undefined))} onEach={(sent, ask) => (sendEach(sent, ask), setAsk(undefined))} onCopy={(text, count) => (copy(text, t('bulk.copied', { count })), setAsk(undefined))} />
  const toolbar = (
    <View onLayout={e => { const width = e.nativeEvent.layout.width; setToolbarWidth(w => (w === width ? w : width)) }}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, zIndex: 10 }, desk ? { paddingHorizontal: 10, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: c.border } : { paddingHorizontal: layout.compact ? 12 : 16, paddingBottom: 6 }]}>
      {allCards.length > 0 ? (
        <Menu c={c} compact={layout.compact} title={m.buttons.all} open={menu === 'all'} onClose={closeMenu} items={allItems(allCards)}
          trigger={
            <Press accessibilityRole="button" accessibilityLabel={m.buttons.allOf(allCards.length)} aria-expanded={menu === 'all'} onPress={() => setMenu(menu === 'all' ? '' : 'all')} scale={0.97}
              style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: target, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: menu === 'all' ? c.surface2 : hovered ? c.surface1 : 'transparent' })}>
              <Icon name="ListChecks" size={14} color={c.foreground} />
              <Text style={{ color: c.foreground, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{narrow ? `${allCards.length}` : m.buttons.allOf(allCards.length)}</Text>
              <Icon name="ChevronDown" size={12} color={c.foregroundMuted} />
            </Press>
          } />
      ) : null}
      {desk ? null : (
        <Press accessibilityRole="button" accessibilityLabel={selectLabel} onPress={() => (picking ? donePicking() : (startPicking(), setListMode(true)))} scale={0.97}
          style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: target, minWidth: target, paddingHorizontal: narrow && !picking ? 0 : 10, borderRadius: 8, borderWidth: 1, borderColor: picking ? c.accent : c.border, backgroundColor: picking ? c.accent : hovered ? c.surface1 : 'transparent' })}>
          {picking ? null : <Icon name="SquareCheck" size={14} color={c.foreground} />}
          {narrow && !picking ? null : <Text style={{ color: picking ? c.accentForeground : c.foreground, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{selectLabel}</Text>}
        </Press>
      )}
      <View style={{ flex: 1 }} />
      <Menu c={c} compact={layout.compact} title={m.sort[order]} align="right" open={menu === 'sort'} onClose={closeMenu} select="one" trigger={iconTrigger('sort', m.sort[order], 'ArrowUpDown', order !== 'default', order === 'default' ? undefined : m.sort[order])}
        items={SORTS.filter(sort => sort !== 'size' || state.tab === 'review').map((sort: Sort) => ({ key: sort, label: m.sort[sort], checked: sort === order, onPress: () => setState({ ...state, sort }) }))} />
      {settings.status === 'ready' ? (
        <Menu c={c} compact={layout.compact} title={m.display.button} align="right" stays open={menu === 'display'} onClose={closeMenu} trigger={iconTrigger('display', m.display.button, 'SlidersHorizontal', hiddenParts.length > 0)}
          items={[
            { key: 'simple', label: m.display.simple, checked: hiddenParts.length === DISPLAY_PARTS.length, onPress: () => setDisplay([...DISPLAY_PARTS]) },
            { key: 'full', label: m.display.full, checked: hiddenParts.length === 0, onPress: () => setDisplay([]) },
            ...DISPLAY_PARTS.map((part, n) => ({ key: part, label: m.display.parts[part], checked: shows(part), separated: n === 0, onPress: () => setDisplay(toggled(hiddenParts, part)) })),
          ]} />
      ) : null}
    </View>
  )
  const results = hits && {
    review: hits.review.map(i => ({ ...reviewCard(i), away: away.review(i) })),
    mine: hits.mine.map(pr => ({ ...prCard(pr), away: away.pr(pr) })),
    issues: hits.issues.map(i => ({ ...issueCard(i), away: away.issue(i) })),
  }
  // My issues' heading counts the assigned and mentioned ones, as the drawer's does.
  const issuesHeading = m.tabs.issues(known ? atLeast(work.issues.length, view.capped.issues === true) : '')
  // What an empty list says, as the drawer says it: no requests on To review; on My work, no PRs and no issues, each on its own.
  const reviewEmpty = review.session.length + review.direct.length + review.team.length + review.drafts.length === 0
  const emptyText = (text: string) => <Text key={text} style={s.empty}>{text}</Text>
  const emptyLines =
    state.tab === 'review' ? (reviewEmpty ? emptyText(m.empty.review) : null)
    : state.tab === 'work' ? <>{work.prs.length === 0 ? emptyText(m.empty.mine) : null}{work.issues.length + work.references.length === 0 ? emptyText(m.empty.issues) : null}</>
    : null
  // The drawer's ✓ Nothing needs you above the tabs, while no search is typed.
  // It waits for my saved searches, as one counted in the band may need me.
  const zero = !results && !buttons.isPending && needsNothing(view, band(view, searches, now)) ? <Text style={[s.empty, { color: c.statusSuccess, paddingTop: 0 }]} accessibilityLiveRegion="polite">{m.empty.zero}</Text> : null
  // Two or more cards picked: a bar over the list's foot with how many, All actions' menu over the review requests among them, Copy, and Clear.
  // On the folding list (`done`) it shows while picking, from none picked, and ends picking with Done.
  const pickBar = (cards: Card[], items: InboxItem[], clear: () => void, done?: boolean) => (done ? !picking : cards.length < 2) ? null : (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center', pointerEvents: 'box-none' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', padding: 4, paddingLeft: 12, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2 }}>
        <Text style={{ flexShrink: 1, color: c.foreground, fontSize: 12, fontWeight: '600', marginRight: 4 }} numberOfLines={1} accessibilityLiveRegion="polite">{t('desk.selected', { count: cards.length })}</Text>
        {items.length > 0 ? (
          <Menu c={c} compact={layout.compact} up title={m.buttons.more} open={menu === 'picked'} onClose={closeMenu} items={allItems(items)}
            trigger={
              <Press accessibilityRole="button" accessibilityLabel={m.buttons.more} aria-expanded={menu === 'picked'} onPress={() => setMenu(menu === 'picked' ? '' : 'picked')} scale={0.97}
                style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: target, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: menu === 'picked' ? c.surface1 : hovered ? c.surface1 : c.surface2 })}>
                <Icon name="ListChecks" size={14} color={c.foreground} />
                <Text style={{ color: c.foreground, fontSize: 12, fontWeight: '600' }}>{m.buttons.more}</Text>
                <Icon name="ChevronUp" size={12} color={c.foregroundMuted} />
              </Press>
            } />
        ) : null}
        {cards.length > 0 ? (
          <Press accessibilityRole="button" accessibilityLabel={t('desk.copy')} onPress={() => copy(pickedText(cards.map(card => card.ref)), t('desk.copied', { count: cards.length }))} scale={0.97}
            style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: target, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: hovered ? c.surface1 : c.surface2 })}>
            <Icon name="Copy" size={14} color={c.foreground} />
            <Text style={{ color: c.foreground, fontSize: 12, fontWeight: '600' }}>{t('desk.copy')}</Text>
          </Press>
        ) : null}
        <Press accessibilityRole="button" accessibilityLabel={done ? t('desk.done') : t('desk.clear')} onPress={clear} scale={0.95}
          style={({ hovered }) => ({ alignItems: 'center', justifyContent: 'center', minHeight: target, minWidth: target, paddingHorizontal: done ? 10 : 0, borderRadius: 8, backgroundColor: hovered ? c.surface1 : 'transparent' })}>
          {done ? <Text style={{ color: c.foreground, fontSize: 12, fontWeight: '600' }}>{t('desk.done')}</Text> : <Icon name="X" size={14} color={c.foregroundMuted} />}
        </Press>
      </View>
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
        ...(view.permissions.length > 0 ? [{ id: 'permissions', title: t('perm.group'), head: permissionsHead, cards: view.permissions.map(permissionCard), tone: c.statusWarning, notes: [permissionMenu] }] : []),
        { id: 'auto', title: t('auto.done'), head: m.sections.autoDone(view.posted.length), cards: view.posted.map(postedCard), ...(view.posted.length > 0 ? { notes: [checkAll] } : {}) },
        reviewSection('session', sorted(review.session)),
        reviewSection('direct', sorted(review.direct)),
        reviewSection('team', sorted(review.team)),
        reviewSection('drafts', sorted(review.drafts)),
      ] }],
      // My PRs, then my issues, each under its heading as the drawer's My work has them.
      work: [
        { heading: m.tabs.mine(known ? atLeast(work.prs.length, view.capped.mine === true) : ''), sections: [
          (cards => ({ id: 'pr:session', title: t('desk.session'), head: m.sections.session(cards.length), cards, tone: worst(cards) }))(sorted(work.session).map(prCard)),
          ...turns.map(({ turn, prs }) => {
            const cards = prs.map(prCard)
            return { id: `pr:${turn}`, title: m.myPr.turn[turn], head: `${m.myPr.turn[turn]} ${cards.length}`, cards, tone: worst(cards) }
          }),
        ] },
        { heading: issuesHeading, sections: [
          ...issueGroups.map(({ kind, issues }) => ({ id: `issues:${kind}`, title: m.issueKind[kind], head: `${m.issueKind[kind]} ${issues.length}`, cards: issues.map(issueCard) })),
          { id: 'references', title: t('desk.references'), head: m.sections.references(REFERENCE_DAYS, work.references.length), cards: sorted(work.references).map(issueCard) },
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
    const found = results && [...results.review, ...results.mine, ...results.issues]
    const hiddenKeys = state.tab === 'review' ? review.hidden : state.tab === 'work' ? work.hidden : []
    const isEmpty = (x: Section) => x.cards.length === 0 && !x.notes?.length
    const shown = groups.flatMap(g => g.sections).filter(x => !isEmpty(x))
    const cards = found ?? shown.flatMap(x => (desk.folded.includes(x.id) ? [] : x.cards))
    // Too narrow for three columns, the detail takes the list's place until Back.
    const wide = desk.width === 0 || desk.width >= DESK_WIDE
    const open = cards.find(card => card.key === desk.open) ?? (wide ? cards[0] : undefined)
    // What is picked, in the list's order. With none picked, the open card is the one marked.
    const keys = cards.map(card => card.key)
    const picked = cards.filter(card => desk.selected.includes(card.key))
    const marked = (key: string) => (picked.length > 0 ? desk.selected.includes(key) : key === open?.key)
    // A press opens the card and lets go of what is picked; Cmd or Ctrl and a press picks it or lets it go; Shift and a press picks every
    // row from the last one pressed (else the open one) to it; the release of a drag opens nothing.
    const press = (key: string, e: GestureResponderEvent) => {
      if (drag.current?.moved) return
      const keyboard = e.nativeEvent as unknown as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean }
      if (keyboard.shiftKey) return desk.select(rangeOf(keys, keys.includes(anchor.current) ? anchor.current : (open?.key ?? key), key))
      anchor.current = key
      if (keyboard.metaKey || keyboard.ctrlKey) return desk.select(toggleKey(picked.map(card => card.key), key, open?.key))
      desk.select([])
      desk.show(key)
    }
    // A drag picks every row from the one it started on to the one under the pointer, as the pointer passes over them.
    const dragOver = (key: string) => {
      const d = drag.current
      if (!d?.from || (!d.moved && d.from === key)) return
      d.moved = true
      anchor.current = d.from
      desk.select(rangeOf(keys, d.from, key))
    }
    // shortcut: userSelect is typed for Text only; on the web it keeps a drag across rows from picking their text.
    const noTextPick = { userSelect: 'none' } as unknown as ViewStyle
    const rowOf = (card: Card, first: boolean, section?: string) => (
      <Press key={card.key} onLayout={section ? e => { rowAt.current[card.key] = { section, y: e.nativeEvent.layout.y } } : undefined} accessibilityRole="button" accessibilityState={{ selected: marked(card.key) }} accessibilityLabel={labelOf(card)}
        onPressIn={() => { drag.current = { from: card.key, moved: false } }} onHoverIn={() => dragOver(card.key)} onPressOut={() => { if (drag.current) drag.current.from = '' }} onPress={e => press(card.key, e)}
        scale={0.99} style={({ hovered }) => [s.row(marked(card.key), first, hovered), noTextPick]}>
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
    // A section on the left picks its cards and moves the list to it, its header at the top; nothing is filtered away.
    const jump = (x: Section) => {
      desk.pick(x.id, x.cards.map(card => card.key))
      anchor.current = x.cards[0]?.key ?? ''
      if (desk.folded.includes(x.id)) desk.fold(x.id)
    }
    const room = found || !shown.some(x => x.id === desk.section) ? 0 : roomBelow(listBox.view, listBox.body, offsets.current[desk.section] ?? 0)
    const bar = pickBar(picked, picked.flatMap(card => (card.item ? [card.item] : [])), () => desk.select([]))
    return (
      <View style={s.screen}>
        {head}
        {zero}
        {/* While searching, the auto review line, This repo, the tabs and the sections on the left are set aside, as in the folding list. */}
        {found ? null : autoBar}
        {found ? null : scopeRow}
        {found ? null : tabBar}
        {bulkConfirm}
      {grantAll}
        <View style={s.desk} onLayout={e => desk.measure(e.nativeEvent.layout.width)}>
          {/* Only the sections with rows, as the list has them; with none, no column, so an empty inbox is not a column of zeros. */}
          {found || shown.length === 0 ? null : <View style={s.sections}><ScrollView>
            {groups.map(group => ({ ...group, sections: group.sections.filter(x => !isEmpty(x)) })).filter(group => group.sections.length > 0).map((group, n) => (
              <View key={n}>
                {n > 0 ? <View style={s.sectionGap} /> : null}
                {group.heading ? <Text style={s.heading} accessibilityRole="header" numberOfLines={1}>{group.heading}</Text> : null}
                {group.sections.map(x => {
                  const on = !query && x.id === desk.section
                  return (
                    <Press key={x.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => jump(x)} scale={0.98} style={({ hovered }) => s.section(on, hovered)}>
                      <Text style={s.sectionText(on)} numberOfLines={2}>{x.title}</Text>
                      {known ? <Text style={s.count(x.tone && x.cards.length > 0 ? x.tone : c.foregroundMuted)}>{x.count ?? x.cards.length}</Text> : null}
                    </Press>
                  )
                })}
              </View>
            ))}
          </ScrollView></View>}
          {/* Each tab's list starts at its top, as the drawer draws a tab from its first card. */}
          {wide || !open ? <View style={wide ? s.list : s.detail}>{toolbar}<ScrollView key={found ? 'search' : state.tab} ref={listRef} onLayout={e => { const view = e.nativeEvent.layout.height; setListBox(b => (b.view === view ? b : { ...b, view })) }}>
            <View onLayout={e => { const body = e.nativeEvent.layout.height; setListBox(b => (b.body === body ? b : { ...b, body })) }}><Appear id={found ? 'search' : state.tab}>
            {found ? null : start}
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
            {known && !found ? emptyLines : null}
            {!found && hiddenKeys.length > 0 ? showHidden(hiddenKeys) : null}
            {buttonWarnings}
            </Appear></View>
            {/* Room for a picked section to reach the top, and for the last rows to clear the bar over them. */}
            <View style={{ height: Math.max(room, bar ? 56 : 0) }} />
          </ScrollView>{bar}</View> : null}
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
            ) : known && cards.length > 0 ? <Text style={s.empty}>{t('desk.pick')}</Text> : null}
          </ScrollView></View> : null}
        </View>
      </View>
    )
  }

  const hiddenKeys = state.tab === 'review' ? review.hidden : state.tab === 'work' ? work.hidden : []
  const group = (id: string, title: string, cards: Card[]) => (
    <Group key={id} s={s} c={c} folded={state.folded.includes(id)} onFold={() => foldGroup(id)} pick={groupPick(id, cards)} title={title}>{cards.map((card, n) => row(card, n === 0, id))}</Group>
  )
  // The drawer's search results: All actions over the matching ready requests, then the matches of each tab in a group of their own.
  const found = results && (
    <>
      {group('search:review', m.tabs.review(`${results.review.length}`), results.review)}
      {group('search:mine', m.tabs.mine(`${results.mine.length}`), results.mine)}
      {group('search:issues', m.tabs.issues(`${results.issues.length}`), results.issues)}
      {known && results.review.length + results.mine.length + results.issues.length === 0 ? <Text style={s.empty}>{m.search.empty}</Text> : null}
    </>
  )
  const permissionCards = view.permissions.map(permissionCard)
  const postedCards = view.posted.map(postedCard)
  const list = found ?? (state.tab === 'review' ? (
    <>
      {view.permissions.length > 0 ? (
        <Group s={s} c={c} folded={state.folded.includes('permissions')} onFold={() => foldGroup('permissions')} pick={groupPick('permissions', permissionCards)} title={permissionsHead}>{[...permissionCards.map((card, n) => row(card, n === 0, 'permissions')), permissionMenu]}</Group>
      ) : null}
      <Group s={s} c={c} folded={state.folded.includes('auto')} onFold={() => foldGroup('auto')} pick={groupPick('auto', postedCards)} title={m.sections.autoDone(view.posted.length)}>{view.posted.length > 0 ? [...postedCards.map((card, n) => row(card, n === 0, 'auto')), checkAll] : []}</Group>
      {group('session', m.sections.session(review.session.length), sorted(review.session).map(reviewCard))}
      {group('direct', m.sections.direct(review.direct.length), sorted(review.direct).map(reviewCard))}
      {group('team', m.sections.team(review.team.length), sorted(review.team).map(reviewCard))}
      {group('drafts', m.sections.drafts(review.drafts.length), sorted(review.drafts).map(reviewCard))}
      {known ? emptyLines : null}
    </>
  ) : state.tab === 'browse' ? (
    <>
      <Text style={s.heading} accessibilityRole="header">{m.tabs.searches}</Text>
      {searches.length === 0 ? <Text style={s.empty}>{t('browse.noSearches')}</Text> : null}
      {searches.map(g => {
        const id = `searches:${g.id}`
        const cards = hitsOf(g).map(h => hitCard(g, h))
        return (
          <Group key={g.id} s={s} c={c} folded={state.folded.includes(id)} onFold={() => foldGroup(id)} pick={groupPick(id, cards)} title={searchHead(g)}>
            {[...cards.map((card, n) => row(card, n === 0, id)), ...searchNotes(g)]}
          </Group>
        )
      })}
      {tooManySearches}
      <Text style={s.heading} accessibilityRole="header">{m.tabs.activity(`${notified.unread}`)}</Text>
      {activityNotes}
      {notified.sections.map(([reason, list]) => group(`activity:${reason}`, `${reasonText(reason)} ${list.length}`, list.map(threadCard)))}
    </>
  ) : (
    <>
      {/* My PRs, then my issues, each under its heading as the drawer's My work has them. */}
      <Text style={s.heading} accessibilityRole="header">{m.tabs.mine(known ? atLeast(work.prs.length, view.capped.mine === true) : '')}</Text>
      {known && work.prs.length === 0 ? <Text style={s.empty}>{m.empty.mine}</Text> : null}
      {group('pr:session', m.sections.session(work.session.length), sorted(work.session).map(prCard))}
      {turns.map(({ turn, prs }: { turn: Turn; prs: MyPr[] }) => group(`pr:${turn}`, `${m.myPr.turn[turn]} ${prs.length}`, prs.map(prCard)))}
      <Text style={s.heading} accessibilityRole="header">{issuesHeading}</Text>
      {known && work.issues.length + work.references.length === 0 ? <Text style={s.empty}>{m.empty.issues}</Text> : null}
      {issueGroups.map(({ kind, issues }) => group(`issues:${kind}`, `${m.issueKind[kind]} ${issues.length}`, issues.map(issueCard)))}
      {group('references', m.sections.references(REFERENCE_DAYS, work.references.length), sorted(work.references).map(issueCard))}
    </>
  ))
  const picked = listCards.filter(card => listPicked.includes(card.key))
  const bar = pickBar(picked, picked.flatMap(card => (card.item ? [card.item] : [])), donePicking, true)
  return (
    <View style={s.screen}>
      {head}
      {zero}
      {found ? null : autoBar}
      {found ? null : scopeRow}
      {found ? null : tabBar}
      {bulkConfirm}
      {grantAll}
      {toolbar}
      <ScrollView key={found ? 'search' : state.tab}><Appear id={found ? 'search' : state.tab}>
        {found ? null : start}
        {list}
        {!found && hiddenKeys.length > 0 ? showHidden(hiddenKeys) : null}
        {buttonWarnings}
        {/* Room for the last rows to clear the bar over them. */}
        {bar ? <View style={{ height: 56 }} /> : null}
      </Appear></ScrollView>
      {bar}
    </View>
  )
}

// The desk on the full screen: which section is picked, which card is shown, and how wide it is.
// `selected` holds the cards picked to act on together; `jumped` counts presses on a section, each moving the list to it.
type DeskProps = { section: string; open: string; width: number; folded: string[]; selected: string[]; jumped: number; pick: (section: string, keys: string[]) => void; select: (keys: string[]) => void; show: (key: string) => void; measure: (width: number) => void; fold: (section: string) => void }
// Sections, list and a readable detail side by side need about this much room.
const DESK_WIDE = 960

// The drawer's search field, which the Default search setting fills each time the inbox opens, as the drawer's does each time it opens;
// emptied, it shows the tabs until the next open. A notice's card (`focus`) opens the inbox on that card instead.
function useSearch(focus = '') {
  const settings = useSettings(inboxSettings)
  const [query, setQuery] = useState('')
  const isFilled = useRef(false)
  useEffect(() => {
    if (settings.status !== 'ready' || isFilled.current) return
    isFilled.current = true
    const text = settings.values.defaultSearch.trim()
    if (text && !focus) setQuery(text)
  }, [settings, focus])
  return { query, setQuery }
}


export function InboxPanel({ theme, layout, tab, openSettings, host, workspaceId, navigation }: PluginWorkspacePanelProps & { openSettings?: () => void }) {
  const [state, setState] = useTabState(tab, tabState, START)
  const search = useSearch()
  const directory = useWorkspace(workspaceId, w => w.directory)
  const opener = useOpener(navigation, directory ?? undefined)
  return (
    <OpenerContext.Provider value={opener}>
      <Inbox theme={theme} layout={layout} state={state} setState={setState} search={search} openSettings={openSettings} hostId={host.id} {...(directory === null ? {} : { workspace: { directory } })} />
    </OpenerContext.Provider>
  )
}

// A request the settings screen relayed, put into the agent on screen or a new one once there is somewhere to put it (the home folder
// is read a moment after the screen opens), and only once: reopening the screen with the same params does not ask again.
const relayed = new Set<string>()
function Relayed({ ask, at }: { ask: string; at: string }) {
  const { goesTo, fill } = useFillTo()
  useEffect(() => {
    if (goesTo.kind === 'none' || relayed.has(at)) return
    relayed.add(at)
    fill(d => onNewLine(d, ask))
  }, [at, goesTo.kind])
  return null
}

// The left menu's full screen: the desk on a wide window, the panel's folding list on a phone or a narrow one.
export function InboxScreen({ theme, layout, params, openSettings, host, navigation }: PluginScreenProps & { openSettings?: () => void }) {
  const [state, setState] = useState<TabState>(START)
  const [flash, setFlash] = useState('')
  // A pressed notice opens this screen on its card: the tab it is on, its sections unfolded, the card open and flashed.
  const focus = params.focus ?? ''
  const search = useSearch(focus)
  useEffect(() => {
    if (!focus) return
    const { tab, holds } = focusTab(focus)
    setState(s => ({ ...s, tab, open: s.open.includes(focus) ? s.open : [...s.open, focus], folded: s.folded.filter(id => !holds(id)) }))
    setDesk(d => ({ ...d, open: focus, folded: d.folded.filter(id => !holds(id)) }))
    search.setQuery('')
    setFlash(`${focus}@${Date.now()}`)
    const timer = setTimeout(() => setFlash(''), 2500)
    return () => clearTimeout(timer)
  }, [focus])
  const [desk, setDesk] = useState({ section: '', open: '', width: 0, folded: [] as string[], selected: [] as string[], jumped: 0 })
  // Another tab lets go of what was picked on this one.
  useEffect(() => setDesk(d => (d.selected.length === 0 ? d : { ...d, selected: [] })), [state.tab])
  const props: DeskProps = {
    ...desk,
    pick: (section, keys) => (setDesk(d => ({ ...d, section, selected: keys, jumped: d.jumped + 1 })), search.setQuery('')),
    select: selected => setDesk(d => ({ ...d, selected })),
    show: open => setDesk(d => ({ ...d, open })),
    measure: width => setDesk(d => (d.width === width ? d : { ...d, width })),
    fold: section => setDesk(d => ({ ...d, folded: d.folded.includes(section) ? d.folded.filter(x => x !== section) : [...d.folded, section] })),
  }
  const opener = useOpener(navigation)
  return (
    <OpenerContext.Provider value={opener}>
      {params.ask && params.at ? <Relayed ask={params.ask} at={params.at} /> : null}
      <Inbox theme={theme} layout={layout} state={state} setState={setState} search={search} openSettings={openSettings} flash={flash} hostId={host.id} {...(layout.compact ? {} : { desk: props })} />
    </OpenerContext.Provider>
  )
}
