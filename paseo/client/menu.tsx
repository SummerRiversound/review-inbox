import type { PluginTheme } from '@getpaseo/plugin'
import { Modal } from '@getpaseo/plugin/client/ui'
import type { ReactNode } from 'react'
import { Platform, Pressable, type PressableStateCallbackType, Text, View, type ViewStyle } from 'react-native'

export type MenuItem = { key: string; label: string; checked?: boolean; onPress: () => void }

// A small menu opened from a toolbar button, as Paseo's own popovers open: anchored under the button in a wide window,
// a bottom sheet on a phone or a narrow one. It floats over the list instead of pushing it down. A press closes it,
// except on an item that keeps it open (`stays`), such as one of several parts turned on and off.
export function Menu({ c, compact, title, open, onClose, align = 'left', trigger, items, stays = false }: {
  c: PluginTheme['colors']
  compact: boolean
  title: string
  open: boolean
  onClose: () => void
  align?: 'left' | 'right'
  trigger: ReactNode
  items: MenuItem[]
  stays?: boolean
}) {
  const rows = items.map(item => (
    <Pressable
      key={item.key}
      accessibilityRole={item.checked === undefined ? 'menuitem' : 'checkbox'}
      accessibilityState={item.checked === undefined ? undefined : { checked: item.checked }}
      onPress={() => (item.onPress(), stays ? undefined : onClose())}
      style={(state: PressableStateCallbackType) => ({ minHeight: compact ? 44 : 30, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 6, backgroundColor: (state as { hovered?: boolean }).hovered ? c.surface1 : 'transparent' })}
    >
      {/* The check column is kept on every row of a menu that has one, so the labels line up. */}
      {items.some(i => i.checked !== undefined) ? <Text style={{ width: 12, color: c.accent, fontSize: 12 }}>{item.checked ? '✓' : ''}</Text> : null}
      <Text style={{ color: c.foreground, fontSize: 13 }} numberOfLines={1}>{item.label}</Text>
    </Pressable>
  ))
  // Native has no anchored layer above the list, so a wide iPad gets the sheet too.
  if (compact || Platform.OS !== 'web') {
    return (
      <>
        {trigger}
        <Modal title={title} open={open} onOpenChange={next => (next ? undefined : onClose())}>
          <Modal.Content contentContainerStyle={{ padding: 8, gap: 2 }}>{rows}</Modal.Content>
        </Modal>
      </>
    )
  }
  // shortcut: `fixed` is react-native-web's, typed as absolute; the backdrop catches a press anywhere outside the menu.
  const backdrop = { position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 } as unknown as ViewStyle
  return (
    <View style={{ position: 'relative', zIndex: open ? 20 : 0 }}>
      {trigger}
      {open ? (
        <>
          <Pressable accessibilityLabel={title} onPress={onClose} style={backdrop} />
          <View
            accessibilityRole="menu"
            style={{
              position: 'absolute', top: '100%', [align]: 0, marginTop: 4, minWidth: 180, maxWidth: 320, padding: 4, gap: 2,
              borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2,
              shadowColor: c.surface0, shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 4 },
            }}
          >
            {rows}
          </View>
        </>
      ) : null}
    </View>
  )
}
