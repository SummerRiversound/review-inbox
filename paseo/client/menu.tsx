import type { PluginTheme } from '@getpaseo/plugin'
import { Icon, Modal } from '@getpaseo/plugin/client/ui'
import type { ReactNode } from 'react'
import { Platform, Pressable, type PressableStateCallbackType, Text, View, type ViewStyle } from 'react-native'

// `separated` draws a line above the item, between kinds of item; `checked` marks the one picked, or each part that is on.
export type MenuItem = { key: string; label: string; checked?: boolean; separated?: boolean; onPress: () => void }

// A small menu opened from a toolbar button, as Paseo's own popovers open: anchored under the button in a wide window,
// a bottom sheet on a phone or a narrow one. It floats over the list instead of pushing it down. A press closes it,
// except on an item that keeps it open (`stays`), such as one of several parts turned on and off. `select` says whether its checks
// pick one (an order) or many (parts), which is how a screen reader names them. `up` opens it above the button, for one at the screen's foot.
export function Menu({ c, compact, title, open, onClose, align = 'left', up = false, trigger, items, stays = false, select = 'many' }: {
  c: PluginTheme['colors']
  compact: boolean
  title: string
  open: boolean
  onClose: () => void
  align?: 'left' | 'right'
  up?: boolean
  trigger: ReactNode
  items: MenuItem[]
  stays?: boolean
  select?: 'one' | 'many'
}) {
  const rows = items.map(item => (
    <Pressable
      key={item.key}
      accessibilityRole={item.checked === undefined ? 'menuitem' : select === 'one' ? 'radio' : 'checkbox'}
      accessibilityState={item.checked === undefined ? undefined : { checked: item.checked }}
      onPress={() => (item.onPress(), stays ? undefined : onClose())}
      style={(state: PressableStateCallbackType) => ({ minHeight: compact ? 44 : 30, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 6, backgroundColor: (state as { hovered?: boolean }).hovered ? c.surface1 : 'transparent', ...(item.separated ? { marginTop: 5, borderTopWidth: 1, borderTopColor: c.border, borderTopLeftRadius: 0, borderTopRightRadius: 0 } : {}) })}
    >
      {/* The check column is kept on every row of a menu that has one, so the labels line up. */}
      {items.some(i => i.checked !== undefined) ? <View style={{ width: 14 }}>{item.checked ? <Icon name="Check" size={14} color={c.accent} /> : null}</View> : null}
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
          {/* Hidden from screen readers: the menu's own items and the trigger are what they announce. */}
          <Pressable accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden onPress={onClose} style={backdrop} />
          <View
            accessibilityRole="menu"
            style={{
              position: 'absolute', ...(up ? { bottom: '100%', marginBottom: 4 } : { top: '100%', marginTop: 4 }), [align]: 0, minWidth: 180, maxWidth: 320, padding: 4, gap: 2,
              // No shadow, as DESIGN.md holds depth to tone and a hairline border.
              borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2,
            }}
          >
            {rows}
          </View>
        </>
      ) : null}
    </View>
  )
}
