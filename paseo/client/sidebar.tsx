import { type PluginSidebarItemProps } from '@getpaseo/plugin/client'
import { SidebarRow, useToast } from '@getpaseo/plugin/client/ui'
import { useEffect, useRef } from 'react'
import { Text, View } from 'react-native'
import { ageColor, newArrivals, shownReady, waitingDays } from '../shared/inbox'
import { backFromSnooze, counted } from '../shared/view'
import { useInbox } from './inbox'
import { useMessages } from './messages'

// "Review inbox 3" in the sidebar, coloured by the longest wait, as the mod's band; pressing it opens the inbox screen.
// Without device notifications (Paseo before 0.18) a new review request shows as a toast while the app is open.
// A card back from its snooze, by its day or its news, shows as a toast with its note, as in the drawer.
export function InboxSidebarItem({ theme, currentScreen, openScreen }: PluginSidebarItemProps) {
  const { m } = useMessages()
  const q = useInbox()
  const toast = useToast()
  const seen = useRef<string[] | undefined>(undefined)
  const snoozed = useRef<string[] | undefined>(undefined)
  const view = q.data
  const items = view?.items
  useEffect(() => {
    if (items === undefined || view?.fetchedAt == null) return
    if (view.notifies !== true) for (const item of newArrivals(seen.current, items, view.unchanged)) toast.show(`${m.toast.newRequest} · ${item.repo} #${item.number}`)
    seen.current = shownReady(items, view.unchanged)
  }, [items, view?.fetchedAt, view?.notifies, view?.unchanged, toast, m])
  useEffect(() => {
    if (view === undefined || view.fetchedAt === null) return
    const { away, back } = backFromSnooze(snoozed.current, view, Date.now())
    for (const card of back) toast.show([m.toast.back, card.name, card.text].filter(Boolean).join(' · '))
    snoozed.current = away
  }, [view?.items, view?.mine, view?.issues, view?.notes, view?.fetchedAt, toast, m])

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
