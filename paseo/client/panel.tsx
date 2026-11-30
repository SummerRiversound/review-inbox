import type { PluginTheme } from '@getpaseo/plugin'
import { openExternalUrl, type PluginScreenProps, type PluginWorkspacePanelProps, useComposers, useTabState } from '@getpaseo/plugin/client'
import { Icon, Loading, useToast } from '@getpaseo/plugin/client/ui'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { z } from 'zod'
import type { Messages } from '../shared/i18n'
import { severityCounts } from '../shared/autoreview'
import { GH_MISSING } from '../shared/fetch'
import { ageColor, itemKey, reviewPrompt, waitingDays } from '../shared/inbox'
import { atLeast, issueHide, prHide, REFERENCE_DAYS, reviewers, stateColor, taskOf, taskPrompts, workWhere } from '../shared/tabs'
import type { AutoState, InboxItem, IssueItem, MyPr, MyPrState } from '../shared/types'
import { cardKey, reviewGroups, workGroups } from '../shared/view'
import { useHide, useInbox, useRefresh } from './inbox'
import { useMessages } from './messages'

const TABS = ['review', 'work'] as const
// My PRs on the desk, one section a state, in the order of what needs me first.
const PR_STATES: MyPrState[] = ['changes', 'ci-failing', 'conflict', 'approved', 'queued', 'waiting', 'draft']
const tabState = z.object({ tab: z.enum(TABS), open: z.array(z.string()), folded: z.array(z.string()).default([]) })
type TabState = z.infer<typeof tabState>
const START: TabState = { tab: 'review', open: [], folded: [] }

type Tone = 'error' | 'warning' | 'success' | 'suggestion' | 'subtle' | 'inactive'
const toneColor = (c: PluginTheme['colors'], tone: Tone) =>
  tone === 'error' ? c.statusDanger : tone === 'warning' ? c.statusWarning : tone === 'success' ? c.statusSuccess : tone === 'suggestion' ? c.accent : c.foregroundMuted

const styles = (c: PluginTheme['colors'], compact: boolean) => {
  const pad = compact ? 12 : 16
  return {
    screen: { flex: 1, backgroundColor: c.surface0 },
    head: { paddingHorizontal: pad, paddingTop: 12, paddingBottom: 8 },
    headRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
    status: { flex: 1, color: c.foregroundMuted, fontSize: 12 },
    error: { color: c.statusDanger, fontSize: 12, marginTop: 4 },
    seg: { flexDirection: 'row' as const, gap: 6, paddingHorizontal: pad, paddingBottom: 10 },
    segItem: (on: boolean) => ({ flex: 1, minHeight: compact ? 44 : 32, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.surface2 : 'transparent' }),
    segText: (on: boolean) => ({ color: on ? c.foreground : c.foregroundMuted, fontSize: 13, fontWeight: on ? ('600' as const) : ('400' as const) }),
    group: { marginHorizontal: pad, marginBottom: 10, borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: c.surface1, overflow: 'hidden' as const },
    groupHead: { flex: 1, color: c.foreground, fontSize: 13, fontWeight: '600' as const },
    groupHeadRow: { flexDirection: 'row' as const, alignItems: 'center' as const, minHeight: compact ? 44 : 28, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 2 },
    // The open or picked row: a darker surface and an accent edge, so the eye finds it in a long list.
    row: (open: boolean, first: boolean) => ({ paddingLeft: 7, paddingRight: 10, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: c.border, borderLeftWidth: 3, borderLeftColor: open ? c.accent : 'transparent', backgroundColor: open ? c.surface2 : 'transparent' }),
    top: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, gap: 8, alignItems: 'center' as const },
    whereRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, flexShrink: 1 },
    where: { flexShrink: 1, color: c.foregroundMuted, fontSize: 12 },
    flag: { color: c.foreground, fontSize: 11, paddingHorizontal: 5, borderRadius: 4, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2, overflow: 'hidden' as const },
    right: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 2 },
    tag: (color: string, strong: boolean) => ({ color, fontSize: 12, fontWeight: strong ? ('600' as const) : ('400' as const) }),
    name: { color: c.foreground, fontSize: 13, fontWeight: '600' as const, marginTop: 2 },
    line: { color: c.foreground, fontSize: 13, marginTop: 2 },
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
    buttonText: (main: boolean) => ({ color: main ? c.accentForeground : c.foreground, fontSize: 12, fontWeight: main ? ('600' as const) : ('400' as const) }),
    empty: { color: c.foregroundMuted, fontSize: 13, paddingHorizontal: pad, paddingVertical: 12 },
    more: { color: c.foregroundMuted, fontSize: 12, paddingHorizontal: pad, paddingVertical: 8, minHeight: compact ? 44 : 0 },
    desk: { flex: 1, flexDirection: 'row' as const, borderTopWidth: 1, borderTopColor: c.border },
    sections: { width: 220, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border, paddingVertical: 6 },
    sectionGap: { height: 10 },
    deskHead: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, minHeight: compact ? 44 : 32, paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface1 },
    deskHeadText: { color: c.foreground, fontSize: 13, fontWeight: '600' as const },
    section: (on: boolean) => ({ flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, gap: 8, minHeight: 32, paddingVertical: 4, paddingHorizontal: 12, marginHorizontal: 6, borderRadius: 6, backgroundColor: on ? c.surface2 : 'transparent' }),
    sectionText: (on: boolean) => ({ flexShrink: 1, color: on ? c.foreground : c.foregroundMuted, fontSize: 13, fontWeight: on ? ('600' as const) : ('400' as const) }),
    count: (color: string) => ({ color, fontSize: 12, fontVariant: ['tabular-nums' as const] }),
    list: { width: 360, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border },
    detail: { flex: 1, minWidth: 0 },
    detailBody: { padding: 16, maxWidth: 720 },
    detailWhere: { color: c.foregroundMuted, fontSize: 12 },
    detailName: { color: c.foreground, fontSize: 17, fontWeight: '600' as const, marginTop: 4 },
    detailLead: { color: c.foreground, fontSize: 14, marginTop: 6 },
    search: { flex: 1, minHeight: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.foreground, fontSize: 13, backgroundColor: c.surface1 },
  }
}
type Styles = ReturnType<typeof styles>

// The auto-review line of a review card, as the mod words it; nothing for a card auto review leaves alone.
function autoLine(state: AutoState | undefined, m: Messages, now: number): { text: string; tone: Tone } | undefined {
  if (state === undefined) return undefined
  switch (state.kind) {
    case 'running':
      return { text: m.auto.running(Math.max(0, Math.floor((now - state.since) / 60_000))), tone: 'warning' }
    case 'done':
      if (!state.result) return { text: m.auto.pending, tone: 'subtle' }
      // The mod's line: the verdict it suggests, the findings by severity, and the tokens it took.
      const counts = severityCounts(state.result.findings).map(c => `${c.count} ${m.auto.severities[c.severity]}`)
      const head = [m.auto.suggests(m.auto.verdicts[state.result.verdict]), counts.length > 0 ? counts.join(', ') : m.auto.noFindings, state.tokens ? m.auto.tokens(Math.round(state.tokens / 1000)) : '']
      return { text: head.filter(Boolean).join(' · '), tone: state.result.verdict === 'request-changes' ? 'error' : state.result.verdict === 'approve' ? 'success' : 'suggestion' }
    case 'stale':
      return { text: m.auto.pending, tone: 'subtle' }
    case 'failed':
      return { text: m.auto.failed(state.error), tone: 'error' }
    case 'capped':
      return { text: m.auto.capped, tone: 'subtle' }
    case 'queued':
      return { text: m.auto.queued(state.ahead), tone: 'subtle' }
    case 'settling':
      return { text: m.auto.settling(Math.max(1, Math.ceil((state.startsAt - now) / 60_000))), tone: 'subtle' }
    case 'manual':
      return { text: state.why === 'before' ? m.auto.before : m.auto.tooBig, tone: 'subtle' }
  }
}

function Button({ s, label, main = false, icon, onPress, color }: { s: Styles; label: string; main?: boolean; icon?: string; onPress: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.button(main)}>
      {icon ? <Icon name={icon} size={14} color={color} /> : <Text style={s.buttonText(main)}>{label}</Text>}
    </Pressable>
  )
}

// Where a card is from, after a dot in its tag's colour when it needs me soon, and the re-requested flag.
function Where({ s, where, flag, dot }: { s: Styles; where: string; flag?: string; dot?: string }) {
  return (
    <View style={s.whereRow}>
      {dot ? <View style={s.dot(dot)} /> : null}
      <Text style={s.where} numberOfLines={1}>{where}</Text>
      {flag ? <Text style={s.flag}>{flag}</Text> : null}
    </View>
  )
}

// One card: its top line, name and first line always; the rest only while it is open.
function Row({ s, c, first, open, onToggle, where, flag, dot, tag, tagColor, strong, name, line, children, label }: {
  s: Styles; c: PluginTheme['colors']; first: boolean; open: boolean; onToggle: () => void; where: string; flag?: string; dot?: string; tag: string; tagColor: string; strong: boolean; name: string; line?: string; children: ReactNode; label: string
}) {
  return (
    <View style={s.row(open, first)}>
      <Pressable accessibilityRole="button" aria-expanded={open} accessibilityLabel={label} onPress={onToggle}>
        <View style={s.top}>
          <Where s={s} where={where} flag={flag} dot={dot} />
          <View style={s.right}>
            <Text style={s.tag(tagColor, strong)}>{tag}</Text>
            <Icon name={open ? 'ChevronUp' : 'ChevronDown'} size={14} color={c.foregroundMuted} />
          </View>
        </View>
        <Text style={s.name} numberOfLines={open ? undefined : 2}>{name}</Text>
        {line ? <Text style={s.line} numberOfLines={open ? undefined : 1}>{line}</Text> : null}
      </Pressable>
      {open ? children : null}
    </View>
  )
}

// A card as both views draw it: the folding list opens `detail` under its head, the desk shows it on the right.
type Card = { key: string; where: string; flag?: string; tag: string; tagColor: string; strong: boolean; name: string; line?: string; label: string; detail: ReactNode; text: string }

// A group of cards under a header that folds it away; the header keeps its count while folded.
function Group({ s, c, title, folded, onFold, children }: { s: Styles; c: PluginTheme['colors']; title: string; folded: boolean; onFold: () => void; children: ReactNode[] }) {
  if (children.length === 0) return null
  return (
    <View style={s.group}>
      <Pressable accessibilityRole="button" aria-expanded={!folded} accessibilityLabel={title} onPress={onFold} style={s.groupHeadRow}>
        <Text style={s.groupHead} accessibilityRole="header">{title}</Text>
        <Icon name={folded ? 'ChevronRight' : 'ChevronDown'} size={14} color={c.foregroundMuted} />
      </Pressable>
      {folded ? null : children}
    </View>
  )
}

// The inbox as one surface: the Explorer panel keeps what is open in its tab, the full screen for as long as it is shown.
function Inbox({ theme, layout, state, setState, desk }: { theme: PluginTheme; layout: { compact: boolean }; state: TabState; setState: (next: TabState) => void; desk?: DeskProps }) {
  const { m, t } = useMessages()
  const q = useInbox()
  const refresh = useRefresh()
  const hide = useHide()
  const toast = useToast()
  const [composer] = useComposers({ focused: true })
  const c = theme.colors
  const s = useMemo(() => styles(c, layout.compact), [c, layout.compact])
  // Where each section starts in the desk's list, so a section on the left can move the list to it.
  const listRef = useRef<ScrollView>(null)
  const offsets = useRef<Record<string, number>>({})

  if (q.isPending) return <Loading />
  const view = q.data
  if (view === undefined) return <Text style={s.empty}>{m.status.error(q.error instanceof Error ? q.error.message : String(q.error))}</Text>

  const now = Date.now()
  const isOpen = (key: string) => state.open.includes(key)
  const toggle = (key: string) => setState({ ...state, open: isOpen(key) ? state.open.filter(k => k !== key) : [...state.open, key] })
  const foldGroup = (id: string) => setState({ ...state, folded: state.folded.includes(id) ? state.folded.filter(k => k !== id) : [...state.folded, id] })
  // Into the prompt of the agent on screen, as the mod fills the prompt; the person sends it.
  const fill = (add: (draft: string) => string) => {
    if (composer === undefined) return toast.show(t('noAgent'))
    composer.setPrompt(composer.prompt + add(composer.prompt))
    void composer.focus().catch(() => undefined)
    toast.show(m.command.filled)
  }
  const here = { kind: 'here' as const }

  const review = reviewGroups(view)
  const work = workGroups(view)
  const reviewCount = review.direct.length + review.team.length
  const workCount = work.prs.length + work.issues.length + work.references.length
  const running = Object.values(view.auto).filter(a => a.kind === 'running').length
  const updated = view.fetchedAt === null ? (view.status === 'error' ? '' : m.status.firstFetch) : view.status === 'loading' ? m.status.loading : m.status.updated(Math.floor((now - view.fetchedAt) / 60_000))

  const reviewCard = (item: InboxItem): Card => {
    const key = cardKey(item)
    const days = waitingDays(item.requestedAt, now)
    const auto = autoLine(view.auto[key], m, now)
    const done = view.auto[key]
    const reviewId = done?.kind === 'done' || done?.kind === 'stale' ? done.reviewId : undefined
    const since = item.sinceLastReview ? `${m.card.sinceMyReview}: ${item.sinceLastReview}` : undefined
    const where = [`${item.repo} #${item.number}`, item.team ?? ''].filter(Boolean).join(' · ')
    const flag = item.isRerequest ? m.card.rerequest : undefined
    return {
      key, where, flag, tag: m.card.waiting(days), tagColor: item.isDraft || days < 3 ? c.foregroundMuted : toneColor(c, ageColor(days)), strong: days >= 3,
      name: item.title, line: since ?? (item.summary !== item.title ? item.summary : undefined), label: [item.title, where, flag, m.card.waiting(days)].filter(Boolean).join(', '),
      text: `${item.repo} #${item.number} ${item.title} ${item.author}`,
      detail: (
        <>
          {since ? <><Text style={s.label}>{m.card.summary}</Text><Text style={s.line}>{item.summary}</Text></> : null}
          {item.why ? <><Text style={s.label}>{m.card.why}</Text><Text style={s.line}>{item.why}</Text></> : null}
          {item.impact.length > 0 ? <Text style={s.label}>{m.card.impact}</Text> : null}
          {item.impact.map(i => <Text key={i.text} style={i.warn ? s.warn : s.line}>{i.warn ? '⚠ ' : '· '}{i.text}</Text>)}
          <View style={s.metaRow}>
            <Text style={s.meta}>{`${item.author} · ${m.card.size(item.files, `${item.additions}`, `${item.deletions}`)}`}</Text>
            <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(item.url)} />
          </View>
          {auto ? <View style={s.auto}><View style={s.dot(toneColor(c, auto.tone))} /><Text style={s.autoText(auto.tone === 'subtle' ? c.foregroundMuted : toneColor(c, auto.tone))}>{auto.text}</Text></View> : null}
          <View style={s.buttons}><View style={s.buttonGroup}>
            <Button s={s} main label={m.card.review} onPress={() => fill(d => reviewPrompt(d, item, m, reviewId === undefined ? undefined : { id: reviewId, where: workWhere(here, item.repo, true, m) }))} />
            {reviewId !== undefined ? <Button s={s} label={t('pending')} onPress={() => void openExternalUrl(`${item.url}/files`)} /> : null}
            <Button s={s} label={m.card.hide} onPress={() => hide.mutate({ key: itemKey(item), value: item.headSha })} />
          </View></View>
        </>
      ),
    }
  }

  const prCard = (pr: MyPr): Card => {
    const task = taskOf(pr)
    const who = reviewers(pr)
    const tag = `${m.state[pr.state]} · ${m.card.waiting(waitingDays(pr.createdAt, now))}`
    return {
      key: cardKey(pr), where: `${pr.repo} #${pr.number}`, tag, tagColor: toneColor(c, stateColor(pr.state)), strong: pr.state !== 'waiting',
      name: pr.title, line: who ? m.card.newReview(who) : pr.ciPending ? m.card.ciRunning.replace(/^ · /, '') : undefined, label: `${pr.title}, ${pr.repo} #${pr.number}, ${tag}`,
      text: `${pr.repo} #${pr.number} ${pr.title} ${pr.branch ?? ''}`,
      detail: (
        <>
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
            {task ? <Button s={s} main label={m.card.task[task]} onPress={() => fill(d => taskPrompts(d, [{ task: { kind: task, repo: pr.repo, url: pr.url, ...(pr.base ? { base: pr.base } : {}) }, place: here }], m))} /> : null}
            <Button s={s} label={m.card.hide} onPress={() => { const [k, v] = prHide(pr, now); hide.mutate({ key: k, value: v }) }} />
          </View>
          <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(pr.url)} />
        </View>
        </>
      ),
    }
  }

  const issueCard = (issue: IssueItem): Card => {
    const task = taskOf(issue)
    const tag = `${m.issueKind[issue.kind]} · ${m.card.ago(waitingDays(issue.at, now))}`
    return {
      key: cardKey(issue), where: `${issue.repo} #${issue.number}`, tag, tagColor: c.foregroundMuted, strong: false,
      name: issue.title, line: issue.by && issue.target ? m.card.referenced(issue.by, issue.target) : undefined, label: `${issue.title}, ${issue.repo} #${issue.number}, ${tag}`,
      text: `${issue.repo} #${issue.number} ${issue.title} ${issue.by ?? ''}`,
      detail: (
        <View style={s.buttons}>
          <View style={s.buttonGroup}>
            {task ? <Button s={s} main label={m.card.task[task]} onPress={() => fill(d => taskPrompts(d, [{ task: { kind: task, repo: issue.repo, url: issue.url }, place: here }], m))} /> : null}
            <Button s={s} label={m.card.hide} onPress={() => { const [k, v] = issueHide(issue); hide.mutate({ key: k, value: v }) }} />
          </View>
          <Button s={s} label={t('github')} icon="ExternalLink" color={c.foreground} onPress={() => void openExternalUrl(issue.url)} />
        </View>
      ),
    }
  }

  // A card that needs me soon, by its wait or its state, keeps the colour its tag already has.
  const urgent = (card: Card) => (card.strong && card.tagColor !== c.foregroundMuted ? card.tagColor : undefined)
  const row = (card: Card, first: boolean) => (
    <Row key={card.key} s={s} c={c} first={first} open={isOpen(card.key)} onToggle={() => toggle(card.key)} label={card.label}
      where={card.where} flag={card.flag} dot={urgent(card)} tag={card.tag} tagColor={card.tagColor} strong={card.strong} name={card.name} line={card.line}>
      {card.detail}
    </Row>
  )

  const head = (
    <View style={s.head}>
      <View style={s.headRow}>
        {desk ? <TextInput style={s.search} value={desk.query} onChangeText={desk.setQuery} placeholder={t('desk.search')} placeholderTextColor={c.foregroundMuted} accessibilityLabel={t('desk.search')} /> : null}
        <Text style={desk ? { color: c.foregroundMuted, fontSize: 12 } : s.status} accessibilityLiveRegion="polite">{running > 0 ? `${updated} · ${t('autoRunning')}` : updated}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('refresh')} disabled={view.status === 'loading'} onPress={() => refresh.mutate()} hitSlop={12}>
          <Icon name="RefreshCw" size={14} color={view.status === 'loading' ? c.foregroundMuted : c.foreground} />
        </Pressable>
      </View>
      {view.status === 'error' && view.error !== null ? <Text style={s.error}>{view.error === GH_MISSING ? t('ghMissing') : m.status.error(view.error)}</Text> : null}
    </View>
  )

  // The panel's two tabs, on the desk as well: each tab's sections are all in its list at once.
  const known = view.fetchedAt !== null
  const tabBar = (
    <View style={s.seg} accessibilityRole="tablist">
      {TABS.map(tab => {
        const on = state.tab === tab
        // Before a first fetch the counts are unknown, so the tabs show none.
        const label = (tab === 'review' ? m.tabs.review(known ? atLeast(reviewCount, view.capped.review === true) : '') : m.tabs.work(known ? atLeast(workCount, view.capped.mine === true || view.capped.issues === true) : '')).trim()
        return (
          <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setState({ ...state, tab })} style={s.segItem(on)}>
            <Text style={s.segText(on)}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )

  if (desk) {
    // `title` names the section on the left; `head` is the panel's own group header, count included.
    type Section = { id: string; title: string; head: string; cards: Card[]; tone?: string }
    // A section's count takes the colour of its most urgent card.
    const worst = (cards: Card[]) => [c.statusDanger, c.statusWarning].find(color => cards.some(card => urgent(card) === color))
    const reviewSection = (id: 'direct' | 'team' | 'drafts', items: InboxItem[]): Section => {
      const cards = items.map(reviewCard)
      return { id, title: t(`desk.${id}`), head: m.sections[id](items.length), cards, tone: worst(cards) }
    }
    const tabs: Record<(typeof TABS)[number], Section[][]> = {
      review: [[
        reviewSection('direct', review.direct),
        reviewSection('team', review.team),
        reviewSection('drafts', review.drafts),
      ]],
      work: [
        PR_STATES.map(state => {
          const cards = work.prs.filter(pr => pr.state === state).map(prCard)
          return { id: `pr:${state}`, title: m.state[state], head: `${m.state[state]} ${cards.length}`, cards, tone: toneColor(c, stateColor(state)) }
        }).filter(x => x.cards.length > 0),
        [
          { id: 'issues', title: t('desk.issues'), head: m.tabs.issues(`${work.issues.length}`), cards: work.issues.map(issueCard) },
          { id: 'references', title: t('desk.references'), head: m.sections.references(REFERENCE_DAYS, work.references.length), cards: work.references.map(issueCard) },
        ],
      ],
    }
    const groups = tabs[state.tab]
    const query = desk.query.trim().toLowerCase()
    // A search looks through both tabs; without one the list holds every section of the tab, in order.
    const found = query ? Object.values(tabs).flat(2).flatMap(x => x.cards).filter(card => card.text.toLowerCase().includes(query)) : undefined
    const shown = groups.flat().filter(x => x.cards.length > 0)
    const cards = found ?? shown.flatMap(x => (desk.folded.includes(x.id) ? [] : x.cards))
    // Too narrow for three columns, the detail takes the list's place until Back.
    const wide = desk.width === 0 || desk.width >= DESK_WIDE
    const open = cards.find(card => card.key === desk.open) ?? (wide ? cards[0] : undefined)
    const rowOf = (card: Card, first: boolean) => (
      <Pressable key={card.key} accessibilityRole="button" accessibilityState={{ selected: card.key === open?.key }} accessibilityLabel={card.label} onPress={() => desk.show(card.key)} style={s.row(card.key === open?.key, first)}>
        <View style={s.top}>
          <Where s={s} where={card.where} flag={card.flag} dot={urgent(card)} />
          <Text style={s.tag(card.tagColor, card.strong)}>{card.tag}</Text>
        </View>
        <Text style={s.name} numberOfLines={2}>{card.name}</Text>
        {card.line ? <Text style={s.line} numberOfLines={1}>{card.line}</Text> : null}
      </Pressable>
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
        {tabBar}
        <View style={s.desk} onLayout={e => desk.measure(e.nativeEvent.layout.width)}>
          <View style={s.sections}><ScrollView>
            {groups.map((group, n) => (
              <View key={n}>
                {n > 0 ? <View style={s.sectionGap} /> : null}
                {group.map(x => {
                  const on = !query && x.id === desk.section
                  return (
                    <Pressable key={x.id} accessibilityRole="button" accessibilityState={{ selected: on }} disabled={x.cards.length === 0} onPress={() => jump(x.id)} style={s.section(on)}>
                      <Text style={s.sectionText(on)} numberOfLines={2}>{x.title}</Text>
                      {known ? <Text style={s.count(x.tone && x.cards.length > 0 ? x.tone : c.foregroundMuted)}>{x.cards.length}</Text> : null}
                    </Pressable>
                  )
                })}
              </View>
            ))}
          </ScrollView></View>
          {wide || !open ? <View style={wide ? s.list : s.detail}><ScrollView ref={listRef}>
            {found
              ? found.map((card, n) => rowOf(card, n === 0))
              : shown.map(x => (
                  <View key={x.id} onLayout={e => { offsets.current[x.id] = e.nativeEvent.layout.y }}>
                    <Pressable accessibilityRole="button" aria-expanded={!desk.folded.includes(x.id)} accessibilityLabel={x.head} onPress={() => desk.fold(x.id)} style={s.deskHead}>
                      <Text style={s.deskHeadText}>{x.head}</Text>
                      <Icon name={desk.folded.includes(x.id) ? 'ChevronRight' : 'ChevronDown'} size={14} color={c.foregroundMuted} />
                    </Pressable>
                    {desk.folded.includes(x.id) ? null : x.cards.map((card, n) => rowOf(card, n === 0))}
                  </View>
                ))}
            {known && (found ? found.length === 0 : shown.length === 0) ? <Text style={s.empty}>{t('desk.empty')}</Text> : null}
          </ScrollView></View> : null}
          {wide || open ? <View style={s.detail}><ScrollView contentContainerStyle={s.detailBody}>
            {open ? (
              <>
                {wide ? null : (
                  <Pressable accessibilityRole="button" accessibilityLabel={t('desk.back')} onPress={() => desk.show('')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, marginBottom: 6 }}>
                    <Icon name="ChevronLeft" size={14} color={c.foregroundMuted} />
                    <Text style={s.detailWhere}>{t('desk.back')}</Text>
                  </Pressable>
                )}
                <Text style={s.detailWhere}>{[open.where, open.flag, open.tag].filter(Boolean).join(' · ')}</Text>
                <Text style={s.detailName}>{open.name}</Text>
                {open.line ? <Text style={s.detailLead}>{open.line}</Text> : null}
                {open.detail}
              </>
            ) : known ? <Text style={s.empty}>{t('desk.pick')}</Text> : null}
          </ScrollView></View> : null}
        </View>
      </View>
    )
  }

  const hiddenCount = state.tab === 'review' ? review.hidden : work.hidden
  return (
    <View style={s.screen}>
      {head}
      {tabBar}
      <ScrollView>
        {state.tab === 'review' ? (
          <>
            <Group s={s} c={c} folded={state.folded.includes('direct')} onFold={() => foldGroup('direct')} title={m.sections.direct(review.direct.length)}>{review.direct.map((i, n) => row(reviewCard(i), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('team')} onFold={() => foldGroup('team')} title={m.sections.team(review.team.length)}>{review.team.map((i, n) => row(reviewCard(i), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('drafts')} onFold={() => foldGroup('drafts')} title={m.sections.drafts(review.drafts.length)}>{review.drafts.map((i, n) => row(reviewCard(i), n === 0))}</Group>
            {view.fetchedAt !== null && review.direct.length + review.team.length + review.drafts.length === 0 ? <Text style={s.empty}>{m.empty.review}</Text> : null}
          </>
        ) : (
          <>
            <Group s={s} c={c} folded={state.folded.includes('prs')} onFold={() => foldGroup('prs')} title={m.tabs.mine(`${work.prs.length}`)}>{work.prs.map((pr, n) => row(prCard(pr), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('issues')} onFold={() => foldGroup('issues')} title={m.tabs.issues(`${work.issues.length}`)}>{work.issues.map((i, n) => row(issueCard(i), n === 0))}</Group>
            <Group s={s} c={c} folded={state.folded.includes('references')} onFold={() => foldGroup('references')} title={m.sections.references(REFERENCE_DAYS, work.references.length)}>{work.references.map((i, n) => row(issueCard(i), n === 0))}</Group>
            {view.fetchedAt !== null && workCount === 0 ? <Text style={s.empty}>{m.empty.mine}</Text> : null}
          </>
        )}
        {hiddenCount > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => hide.mutate({})}>
            <Text style={s.more}>{m.sections.hidden(hiddenCount)}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  )
}

// The desk on the full screen: which section is picked, which card is shown, and what the search holds.
type DeskProps = { section: string; open: string; query: string; width: number; folded: string[]; pick: (section: string) => void; show: (key: string) => void; setQuery: (query: string) => void; measure: (width: number) => void; fold: (section: string) => void }
// Sections, list and a readable detail side by side need about this much room.
const DESK_WIDE = 960

export function InboxPanel({ theme, layout, tab }: PluginWorkspacePanelProps) {
  const [state, setState] = useTabState(tab, tabState, START)
  return <Inbox theme={theme} layout={layout} state={state} setState={setState} />
}

// The left menu's full screen: the desk on a wide window, the panel's folding list on a phone or a narrow one.
export function InboxScreen({ theme, layout }: PluginScreenProps) {
  const [state, setState] = useState<TabState>(START)
  const [desk, setDesk] = useState({ section: '', open: '', query: '', width: 0, folded: [] as string[] })
  const props: DeskProps = {
    ...desk,
    pick: section => setDesk(d => ({ ...d, section, query: '' })),
    show: open => setDesk(d => ({ ...d, open })),
    setQuery: query => setDesk(d => ({ ...d, query })),
    measure: width => setDesk(d => (d.width === width ? d : { ...d, width })),
    fold: section => setDesk(d => ({ ...d, folded: d.folded.includes(section) ? d.folded.filter(x => x !== section) : [...d.folded, section] })),
  }
  return <Inbox theme={theme} layout={layout} state={state} setState={setState} {...(layout.compact ? {} : { desk: props })} />
}
