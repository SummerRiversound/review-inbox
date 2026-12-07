import { type PluginSidebarItemProps } from '@getpaseo/plugin/client'
import { SidebarRow, useToast } from '@getpaseo/plugin/client/ui'
import { useEffect, useRef } from 'react'
import { Text, View } from 'react-native'
import { ageColor, waitingDays } from '../shared/inbox'
import { backFromSnooze, counted, news, type Shown } from '../shared/view'
import { useInbox } from './inbox'
import { useMessages } from './messages'

// "Review inbox 3" in the sidebar, coloured by the longest wait, as the mod's band; pressing it opens the inbox screen.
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

  const waiting = view === undefined ? [] : counted(view, Date.now())
  const oldest = Math.max(-1, ...waiting.map(i => waitingDays(i.requestedAt, Date.now())))
  const tone = oldest < 0 ? 'subtle' : ageColor(oldest)
  const c = theme.colors
  const background = tone === 'error' ? c.statusDanger : tone === 'warning' ? c.statusWarning : c.surface2
  return (
    <SidebarRow
      icon="Inbox"
      active={currentScreen?.screenId === 'inbox'}
      onPress={() => openScreen({ screenId: 'inbox' })}
      trailing={
        waiting.length > 0 ? (
          <View style={{ minWidth: 20, paddingHorizontal: 6, borderRadius: 6, alignItems: 'center', backgroundColor: background }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: tone === 'subtle' ? c.foreground : c.accentForeground }}>{waiting.length}</Text>
          </View>
        ) : undefined
      }
    />
  )
}
