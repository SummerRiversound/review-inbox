import type { PluginClientContext, PluginScreenProps, PluginWorkspacePanelProps } from '@getpaseo/plugin/client'
import { fillComposer, onNewLine } from './client/fill'
import { messages } from './client/messages'
import { InboxPanel, InboxScreen } from './client/panel'
import { InboxSettings } from './client/settings'
import { InboxSidebarItem } from './client/sidebar'
import { reviewBadgeItem } from './client/workspace'
import { VARIABLES } from './shared/actions'
import { MESSAGES, pickLanguage } from './shared/i18n'
import { buttonsRpc } from './shared/rpc'

export default function contribute(client: PluginClientContext) {
  const title = messages.message('settings.title')
  // The inbox's own settings tab, opened from the panel and the screen.
  const openSettings = () => client.openSettings('inbox')
  const removers = [
    client.addWorkspacePanel({ id: 'inbox', title, icon: 'Inbox', locations: ['explorer'], Component: (props: PluginWorkspacePanelProps) => <InboxPanel {...props} openSettings={openSettings} /> }),
    client.addScreen({ id: 'inbox', title, Component: (props: PluginScreenProps) => <InboxScreen {...props} openSettings={openSettings} /> }),
    client.addSidebarHeaderItem({ id: 'inbox', title, Component: InboxSidebarItem }),
    client.addCommandCenterItem({
      id: 'open-inbox',
      title,
      icon: 'Inbox',
      context: 'workspace',
      onSelect({ openPanel }) {
        openPanel('inbox', { location: 'explorer' })
      },
    }),
    // The drawer's /review-inbox add-button: a request in the focused agent's prompt to write a card button into actions.json with me.
    client.addCommandCenterItem({
      id: 'add-button',
      title: messages.message('buttons.command'),
      icon: 'ListPlus',
      keywords: ['review inbox', 'actions.json'],
      context: 'agent',
      async onSelect({ agent, composers, rpc }) {
        const { path } = await rpc(buttonsRpc, {})
        const m = MESSAGES[pickLanguage(undefined, undefined, client.i18n.locale)]
        fillComposer(composers({ agentId: agent.id })[0], d => onNewLine(d, m.prompt.addButton(path, VARIABLES.join(', '))))
      },
    }),
    // The drawer's /review-inbox add-search: the same request for a saved search on Browse.
    client.addCommandCenterItem({
      id: 'add-search',
      title: messages.message('buttons.searchCommand'),
      icon: 'Search',
      keywords: ['review inbox', 'saved search', 'actions.json'],
      context: 'agent',
      async onSelect({ agent, composers, rpc }) {
        const { path } = await rpc(buttonsRpc, {})
        const m = MESSAGES[pickLanguage(undefined, undefined, client.i18n.locale)]
        fillComposer(composers({ agentId: agent.id })[0], d => onNewLine(d, m.prompt.addGroup(path)))
      },
    }),
    client.addSettingsScreen({ id: 'inbox', title, icon: 'Inbox', Component: InboxSettings }),
    client.addWorkspaceRowBadgeItem({ id: 'reviews', title: messages.message('link.badge'), icon: 'MessageSquare', Component: reviewBadgeItem(client) }),
  ]
  return () => removers.forEach(remove => remove())
}
