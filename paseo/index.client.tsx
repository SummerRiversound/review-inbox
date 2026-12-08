import type { PluginClientContext, PluginScreenProps, PluginSurfaceProps, PluginWorkspacePanelProps } from '@getpaseo/plugin/client'
import { fillComposer, onNewLine, readComposers } from './client/fill'
import { messages } from './client/messages'
import { InboxPanel, InboxScreen } from './client/panel'
import { InboxSettings } from './client/settings'
import { InboxSidebarItem } from './client/sidebar'
import { reviewBadgeItem } from './client/workspace'
import { VARIABLES } from './shared/actions'
import { MESSAGES, pickLanguage } from './shared/i18n'
import { settingsRpc } from '@getpaseo/plugin'
import { buttonsRpc, settingsAnswerRpc, settingsWantSub } from './shared/rpc'
import { inboxSettings } from './shared/settings'
import { SETTING_TOOLS } from './shared/setup'

export default function contribute(client: PluginClientContext) {
  const title = messages.message('settings.title')
  // The inbox's own settings tab, opened from the panel and the screen.
  const openSettings = () => client.openSettings('inbox')
  // An agent the inbox opens for a request has its prompt filled after the panel that opened it may be gone.
  readComposers(client.composers)
  const removers = [
    client.addWorkspacePanel({ id: 'inbox', title, icon: 'Inbox', locations: ['explorer'], Component: (props: PluginWorkspacePanelProps) => <InboxPanel {...props} openSettings={openSettings} /> }),
    client.addScreen({ id: 'inbox', title, Component: (props: PluginScreenProps) => <InboxScreen {...props} openSettings={openSettings} /> }),
    client.addSidebarHeaderItem({ id: 'inbox', title, Component: InboxSidebarItem }),
    client.addCommandCenterItem({
      id: 'open-inbox',
      title,
      icon: 'Inbox',
      // The English name finds it in any language, as the other three items' keywords do.
      keywords: ['review inbox'],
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
    // The drawer's /review-inbox auto-review-config: a request in the focused agent's prompt to go through the auto review settings with me.
    client.addCommandCenterItem({
      id: 'auto-review-config',
      title: messages.message('auto.command'),
      icon: 'Settings',
      keywords: ['review inbox', 'auto review', 'settings'],
      context: 'agent',
      onSelect({ agent, composers }) {
        const m = MESSAGES[pickLanguage(undefined, undefined, client.i18n.locale)]
        fillComposer(composers({ agentId: agent.id })[0], d => onNewLine(d, m.prompt.autoSetup(SETTING_TOOLS.list, SETTING_TOOLS.set)))
      },
    }),
    client.addSettingsScreen({
      id: 'inbox',
      title,
      icon: 'Inbox',
      Component: (props: PluginSurfaceProps) => <InboxSettings {...props} relay={ask => client.openScreen({ screenId: 'inbox', params: { ask, at: String(Date.now()) } })} />,
    }),
    client.addWorkspaceRowBadgeItem({ id: 'reviews', title: messages.message('link.badge'), icon: 'MessageSquare', Component: reviewBadgeItem(client) }),
  ]
  // The settings a person's agent changes with set_auto_review_setting: the server cannot save them, so this app saves them as the
  // settings screen does and says how it went.
  const write = settingsRpc(inboxSettings.id).write
  const wants = client.subscribe(settingsWantSub, {}, want =>
    void client
      .rpc(write, { revision: want.revision, values: want.values })
      .then(out => (out.status === 'saved' ? {} : { error: out.error }), (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }))
      .then(answer => client.rpc(settingsAnswerRpc, { id: want.id, ...answer }))
      .catch(() => undefined),
  )
  return () => {
    removers.forEach(remove => remove())
    wants()
  }
}
