import { openExternalUrl, type PluginButtonContentProps, type PluginButtonRegistration, type PluginClientContext, type PluginWorkspaceRowBadgeItemProps, useAgents, useWorkspace } from '@getpaseo/plugin/client'
import { WorkspaceRowBadge, type WorkspaceRowBadgeTone } from '@getpaseo/plugin/client/ui'
import { useEffect } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { plainLine } from '../shared/display'
import type { Messages } from '../shared/i18n'
import { hasRequest, waitingDays } from '../shared/inbox'
import { prOfWorkspace, type ReviewSignal, reviewSignal } from '../shared/link'
import { nextText, turnOf } from '../shared/tabs'
import type { MyPr } from '../shared/types'
import { workGroups } from '../shared/view'
import { useInbox } from './inbox'
import { useMessages } from './messages'

const TONES: Record<ReviewSignal['kind'], WorkspaceRowBadgeTone> = { me: 'danger', merge: 'success', new: 'info' }
const ICONS: Record<ReviewSignal['kind'], string> = { me: 'MessageSquareWarning', merge: 'CircleCheck', new: 'MessageSquare' }

// "Fix CI · jun", "Merge", "2 new reviews · jun, bot".
const signalText = (s: ReviewSignal, pr: MyPr | undefined, m: Messages, newReviews: string) => {
  const head = s.kind === 'new' || pr === undefined ? newReviews : nextText(pr, m)
  return s.who ? `${head} · ${s.who}` : head
}

// My PR this workspace has checked out, from the inbox's own list; nothing for a workspace on no PR of mine.
const useLinkedPr = (workspaceId: string): MyPr | undefined => {
  const where = useWorkspace(workspaceId, w => `${w.branch ?? ''}\n${w.projectRootPath}`)
  const q = useInbox()
  if (where === null || q.data === undefined) return undefined
  const [branch, root] = where.split('\n') as [string, string]
  return prOfWorkspace(workGroups(q.data).prs, branch || null, root)
}

// The reviews on the linked PR above an agent's composer, with the button that asks the agent to address them.
function ReviewPopover(props: PluginButtonContentProps & { client: PluginClientContext }) {
  const { workspaceId, close, theme, client } = props
  const agentId = props.context === 'agent' ? props.agentId : undefined
  const { m, t } = useMessages()
  const pr = useLinkedPr(workspaceId)
  const c = theme.colors
  if (pr === undefined) return <Text style={{ color: c.foregroundMuted, fontSize: 12, padding: 12 }}>{t('link.none')}</Text>
  const now = Date.now()
  const verdicts = { approved: t('link.approved'), changes: t('link.changes'), commented: t('link.commented') }
  const fill = () => {
    for (const composer of agentId ? client.composers({ agentId }) : []) {
      // The ask alone: this workspace already has the PR's branch checked out, so it says nothing about where to work.
      if (!hasRequest(composer.prompt, pr.url)) composer.setPrompt(`${composer.prompt}${composer.prompt === '' || composer.prompt.endsWith('\n') ? '' : '\n'}${m.prompt.task.changes(pr.url)}\n`)
      void composer.focus().catch(() => undefined)
    }
    close()
  }
  const button = (main: boolean) => ({ minHeight: 32, paddingHorizontal: 10, justifyContent: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: main ? c.accent : c.border, backgroundColor: main ? c.accent : c.surface0 })
  return (
    <View style={{ padding: 12, gap: 8, maxWidth: 360 }}>
      <Text style={{ color: c.foregroundMuted, fontSize: 12 }} numberOfLines={1}>{`${pr.repo} #${pr.number} · ${nextText(pr, m)}`}</Text>
      <ScrollView style={{ maxHeight: 240 }}>
        {pr.newReviews.map(r => (
          <View key={`${r.by}@${r.at}`} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.border }}>
            <Text style={{ color: c.foreground, fontSize: 12, fontWeight: '600' }}>
              {[r.by, m.card.ago(waitingDays(r.at, now)), r.verdict ? verdicts[r.verdict] : ''].filter(Boolean).join(' · ')}
            </Text>
            {r.body && plainLine(r.body) ? <Text style={{ color: c.foreground, fontSize: 12, marginTop: 2 }}>{plainLine(r.body)}</Text> : null}
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {turnOf(pr) !== 'merge' ? (
          <Pressable accessibilityRole="button" onPress={fill} style={button(true)}>
            <Text style={{ color: c.accentForeground, fontSize: 12, fontWeight: '600' }}>{t('link.address')}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" onPress={() => void openExternalUrl(pr.url)} style={button(false)}>
          <Text style={{ color: c.foreground, fontSize: 12 }}>{t('github')}</Text>
        </Pressable>
      </View>
    </View>
  )
}

// One pill per agent, kept across renders of the row; the row decides what it says or hides it.
const pills = new Map<string, PluginButtonRegistration>()

// The workspace row badge, and the pill above the composer of each agent in that workspace.
// shortcut: the pills follow the sidebar rows, so on a phone they appear once the sidebar was opened; move them to an agent subscription if that shows.
export function reviewBadgeItem(client: PluginClientContext) {
  function Popover(props: PluginButtonContentProps) {
    return <ReviewPopover {...props} client={client} />
  }
  return function ReviewBadge({ workspaceId }: PluginWorkspaceRowBadgeItemProps) {
    const { m, t } = useMessages()
    const linked = useLinkedPr(workspaceId)
    const signal = reviewSignal(linked)
    const agents = useAgents({ where: a => a.workspaceId === workspaceId && a.status !== 'closed' })
    const label = signal ? signalText(signal, linked, m, t('link.newReviews', { count: signal.count })) : undefined
    // The composer track cuts a pill at a dozen characters: a short word and the count of new reviews.
    const short = signal ? [t(`link.pill.${signal.kind}`), signal.count > 0 ? String(signal.count) : ''].filter(Boolean).join(' · ') : undefined
    // The row's meta line is as narrow: the short word and who, with the whole sentence for screen readers.
    const badge = signal ? [t(`link.pill.${signal.kind}`), signal.who].filter(Boolean).join(' · ') : undefined
    const ids = agents.map(a => a.id).join(',')
    useEffect(() => {
      for (const agentId of ids ? ids.split(',') : []) {
        const pill = pills.get(agentId)
        // Paseo refuses a pill without a label, so one is added only once there is something to say, and hidden after.
        if (short === undefined) {
          pill?.update({ visible: false })
          continue
        }
        const button = { title: label ?? t('link.pillTitle'), icon: signal ? ICONS[signal.kind] : 'MessageSquare', label: short, visible: true, behavior: { kind: 'popover' as const, Content: Popover } }
        if (pill) pill.update(button)
        else pills.set(agentId, client.addComposerPill({ id: `reviews-${agentId}`, workspaceId, agentId, button }))
      }
    }, [ids, label, short, signal?.kind])
    return signal && badge ? <WorkspaceRowBadge icon={ICONS[signal.kind]} label={badge} accessibilityLabel={label} tone={TONES[signal.kind]} /> : null
  }
}
