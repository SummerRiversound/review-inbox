import { type PluginComposer, useComposers } from '@getpaseo/plugin/client'
import { useToast } from '@getpaseo/plugin/client/ui'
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

// Fills the agent on screen and says so, or asks for an agent first.
export function useFill() {
  const { m, t } = useMessages()
  const toast = useToast()
  const [composer] = useComposers({ focused: true })
  return (add: (draft: string) => string) => toast.show(fillComposer(composer, add) ? m.command.filled : t('noAgent'))
}
