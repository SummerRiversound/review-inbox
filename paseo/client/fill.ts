import { type PluginClientContext, type PluginComposer, type PluginSurfaceProps, useComposers, usePaseo, useSettings } from '@getpaseo/plugin/client'
import { useToast } from '@getpaseo/plugin/client/ui'
import { createContext, useContext, useMemo } from 'react'
import { openFolder, shortPath } from '../shared/link'
import { type EachJob, startEach } from '../shared/each'
import { launchFor, pickAuto } from '../shared/models'
import { REVIEWERS } from '../shared/settings'
import { useModelChoices } from './models'
import { DEFAULT_CONFIG, inboxSettings } from '../shared/settings'
import { useInbox } from './inbox'
import { useMessages } from './messages'

// Into the prompt of an agent, as the mod fills the prompt; the person sends it. False when there is no agent to fill.
export function fillComposer(composer: PluginComposer | undefined, add: (draft: string) => string): boolean {
  if (composer === undefined) return false
  composer.setPrompt(composer.prompt + add(composer.prompt))
  void composer.focus().catch(() => undefined)
  return true
}

// Text on its own line after the draft.
export const onNewLine = (draft: string, text: string) => `${draft === '' || draft.endsWith('\n') ? '' : '\n'}${text}\n`

// Every composer by selector, as the client reads it, so a new agent's prompt is filled even after the panel that opened it is gone.
let composersOf: PluginClientContext['composers'] | undefined
export const readComposers = (read: PluginClientContext['composers']) => void (composersOf = read)

// How the panel, the screen and the settings screen show an agent they opened, and the folder used when a request names none: the
// panel's own workspace. Left out, on a host with no navigation, a request with no agent to take it says to open one.
export type Opener = { show: (agentId: string) => void; folder?: string }
export const OpenerContext = createContext<Opener | undefined>(undefined)

// Where a surface with no opener, as the settings screen, sends a request no agent can take: the inbox's screen, which opens one for it.
export const RelayContext = createContext<((text: string) => void) | undefined>(undefined)

// The opener for a surface: the agent opened for a request is shown, and with no folder of its own it opens in `folder`, else home.
export const useOpener = (navigation: PluginSurfaceProps['navigation'], folder?: string) =>
  useMemo(() => (navigation ? { show: (agentId: string) => navigation.openAgent({ agentId }), ...(folder ? { folder } : {}) } : undefined), [navigation, folder])

// A new agent's composer shows up a moment after it is created.
const WAIT_MS = 200
const TRIES = 50

export type GoesTo = { kind: 'agent' } | { kind: 'new'; path: string } | { kind: 'none' }

// Where a request goes: the focused agent, a named one, or a folder with no agent open, where one is opened for it.
export type FillTo = { focused: true } | { agentId: string } | { folder: string }

// What a new agent starts on: the model the settings name, else my latest agent's.
function useLaunch() {
  const paseo = usePaseo()
  const settings = useSettings(inboxSettings)
  const models = useModelChoices()
  return async () => {
    const v = settings.status === 'ready' ? settings.values : DEFAULT_CONFIG
    // Set to follow my latest agent: the one I touched last, the inbox's own background reviewers left out by the list.
    const latest = v.agentModel ? undefined : (await paseo.agents.list({ sort: [{ key: 'updated_at', direction: 'desc' }], page: { limit: 1 } })).entries[0]?.agent
    // With no latest agent to follow, auto's pick: a provider default with usage left, Claude first; Sonnet before the models are read.
    const fallback = (models.data && pickAuto(models.data.choices, models.data.usage, () => true, ['claude']).choice?.value) ?? REVIEWERS.sonnet
    return launchFor({ model: v.agentModel, thinking: v.agentThinking }, latest, fallback)
  }
}

// Opens an agent in `folder` with the model the settings name, shows it, and puts the request into its prompt; the person sends it. Said
// in a toast either way. Undefined on a surface with no opener, as the settings screen.
export function useOpenAgent() {
  const { t } = useMessages()
  const toast = useToast()
  const paseo = usePaseo()
  const opener = useContext(OpenerContext)
  const home = useInbox().data?.home ?? ''
  const launch = useLaunch()
  if (opener === undefined) return undefined
  return async (folder: string, add: (draft: string) => string) => {
    const path = shortPath(folder, home)
    try {
      const agent = await paseo.agents.create({ config: await launch(), cwd: folder })
      opener.show(agent.id)
      for (let n = 0; n < TRIES; n++) {
        if (fillComposer(composersOf?.({ agentId: agent.id })[0], add)) return toast.show(t('agentOpened', { path }))
        await new Promise(resolve => setTimeout(resolve, WAIT_MS))
      }
      toast.show(t('agentNoPrompt', { path }))
    } catch (error) {
      toast.show(t('agentFailed', { path, message: error instanceof Error ? error.message : String(error) }))
    }
  }
}

// Starts an agent for each pull request at once, each in a worktree of its own, and shows the first; how it went is said in a toast.
export function useStartEach() {
  const { t } = useMessages()
  const toast = useToast()
  const paseo = usePaseo()
  const opener = useContext(OpenerContext)
  const launch = useLaunch()
  return async (jobs: EachJob[]) => {
    toast.show(t('bulk.starting', { count: jobs.length }))
    try {
      const failed = await startEach(paseo, await launch(), jobs, id => opener?.show(id))
      const started = failed.length < jobs.length ? [t('bulk.started', { count: jobs.length - failed.length })] : []
      // One toast, as a second would take the first one's place; it stays long enough to read what failed.
      if (failed.length === 0) toast.show(started.join())
      else toast.show([...started, t('bulk.notStarted', { list: failed.map(f => `${f.name} (${f.message})`).join(', ') })].join(' · '), { variant: 'error', durationMs: 12_000 })
    } catch (error) {
      toast.error(t('bulk.notStarted', { list: error instanceof Error ? error.message : String(error) }))
    }
  }
}

// Puts a request into the agent `to` names and says so. With no agent to take it, an agent is opened in its folder, else the panel's
// workspace, else the home folder, and the request goes into that agent's prompt; the person sends it. `isAdded` reads whether the
// composer already holds the request.
export function useFillTo(to: FillTo = { focused: true }) {
  const { m, t } = useMessages()
  const toast = useToast()
  const opener = useContext(OpenerContext)
  const relay = useContext(RelayContext)
  const home = useInbox().data?.home ?? ''
  const openAgent = useOpenAgent()
  const [composer] = useComposers('folder' in to ? { agentId: '' } : to)
  const folder = openFolder('folder' in to ? to.folder : undefined, opener?.folder, home)
  const open = (add: (draft: string) => string) =>
    openAgent === undefined || folder === undefined ? (relay ? relay(add('')) : toast.show(t('noAgent'))) : openAgent(folder, add)
  return {
    // Where a press sends its request now: the agent's prompt, a new agent in a folder, or nowhere yet.
    goesTo: (composer ? { kind: 'agent' } : opener && folder ? { kind: 'new', path: shortPath(folder, home) } : { kind: 'none' }) as GoesTo,
    isAdded: (has: (draft: string) => boolean) => composer !== undefined && has(composer.prompt),
    fill: (add: (draft: string) => string) => (fillComposer(composer, add) ? toast.show(m.command.filled) : void open(add)),
  }
}

// Fills the agent on screen and says so, or opens one for the request.
export const useFill = () => useFillTo().fill
