import type { PluginTheme } from '@getpaseo/plugin'
import { type PluginSidebarItemProps, useSettings } from '@getpaseo/plugin/client'
import { SidebarRow, useToast } from '@getpaseo/plugin/client/ui'
import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { ageColor, waitingDays } from '../shared/inbox'
import { searchGroups } from '../shared/searches'
import { inboxSettings } from '../shared/settings'
import { type BandCounts, droppedCounts } from '../shared/tabs'
import { backFromSnooze, band, counted, news, type Shown, sidebarBadge } from '../shared/view'
import { useButtons, useInbox } from './inbox'
import { useMessages } from './messages'
import { Flash, MotionOff, useReducedMotion } from './motion'

// "Review inbox 7" in the sidebar: what the mod's band counts (review requests, my PRs that are my turn, saved searches counted in the band)
// in one number, coloured by the longest wait, its words read out with auto-reviewed N after them; pressing it opens the inbox screen.
// Without device notifications (Paseo before 0.18) what the server would announce shows as a toast while the app is open: a new review
// request, news on my PRs and issues, and a card back from its snooze with its note, as in the drawer.
export function InboxSidebarItem({ theme, currentScreen, openScreen }: PluginSidebarItemProps) {
  const { m } = useMessages()
  const q = useInbox()
  const toast = useToast()
  const seen = useRef<Shown | undefined>(undefined)
  const snoozed = useRef<string[] | undefined>(undefined)
  const view = q.data
  useEffect(() => {
    if (view === undefined || view.fetchedAt === null) return
    const out = news(seen.current, view, view.unchanged, m, false, view.fetchedAt)
    if (view.notifies !== true) for (const n of out.news) toast.show([n.title, n.body].filter(Boolean).join(' · '))
    seen.current = out.shown
  }, [view?.items, view?.mine, view?.issues, view?.fetchedAt, view?.notifies, view?.unchanged, toast, m])
  useEffect(() => {
    if (view === undefined || view.fetchedAt === null) return
    const { away, back } = backFromSnooze(snoozed.current, view, Date.now())
    if (view.notifies !== true) for (const card of back) toast.show([m.toast.back, card.name, card.text].filter(Boolean).join(' · '))
    snoozed.current = away
  }, [view?.items, view?.mine, view?.issues, view?.notes, view?.fetchedAt, view?.notifies, toast, m])

  const settings = useSettings(inboxSettings)
  // My saved searches, which the count waits for, so one counted in the band never shows up as a rise once the file is read.
  const buttons = useButtons()
  const own = buttons.data?.actions.groups ?? []
  const now = Date.now()
  const waiting = view === undefined ? [] : counted(view, now)
  const counts = view === undefined || view.fetchedAt === null || buttons.isPending ? undefined : band(view, searchGroups(m, own).groups, now)
  const badge = counts && view ? sidebarBadge(counts, view.posted.length, view.capped, m) : undefined
  const oldest = Math.max(-1, ...waiting.map(i => waitingDays(i.requestedAt, now)))
  const tone = oldest < 0 ? 'subtle' : ageColor(oldest)
  return (
    <SidebarRow
      icon="Inbox"
      active={currentScreen?.screenId === 'inbox'}
      onPress={() => openScreen({ screenId: 'inbox' })}
      trailing={
        badge ? (
          <MotionOff.Provider value={settings.status === 'ready' && settings.values.motion === 'off'}>
            <Badge theme={theme} tone={tone} counts={counts!} text={badge.count} label={badge.label} />
          </MotionOff.Provider>
        ) : undefined
      }
    />
  )
}

// The count, flashed green for a moment when one of the band's counts goes down but not to zero, as the band's number does; with Reduce
// Motion or the motion setting off it does not flash, as the band does not.
function Badge({ theme, tone, counts, text, label }: { theme: PluginTheme; tone: string; counts: BandCounts; text: string; label: string }) {
  const c = theme.colors
  const isStill = useReducedMotion()
  const last = useRef<BandCounts | undefined>(undefined)
  const [flash, setFlash] = useState('')
  useEffect(() => {
    const drops = droppedCounts(last.current, counts)
    last.current = counts
    if (drops.length > 0 && !isStill) setFlash(`${drops.join(',')}@${Date.now()}`)
  }, [counts.reviews, counts.prTodo, counts.searches])
  const background = tone === 'error' ? c.statusDanger : tone === 'warning' ? c.statusWarning : c.surface2
  return (
    <View accessible accessibilityLabel={label} style={{ minWidth: 20, paddingHorizontal: 6, borderRadius: 6, alignItems: 'center', backgroundColor: background, overflow: 'hidden' }}>
      <Flash trigger={flash} color={c.statusSuccess} />
      <Text style={{ fontSize: 12, fontWeight: '600', color: tone === 'subtle' ? c.foreground : c.accentForeground }}>{text}</Text>
    </View>
  )
}
