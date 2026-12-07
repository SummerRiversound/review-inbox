import { Icon } from '@getpaseo/plugin/client/ui'
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Pressable, type PressableProps, type StyleProp, View, type ViewStyle } from 'react-native'

// Short and decelerating, so a change reads as a response to the press rather than a show.
export const FAST = 160
export const BASE = 220
const OUT = Easing.out(Easing.cubic)

// The motion setting at off, which the inbox's panel and screen provide: every change lands at once, as under Reduce Motion.
export const MotionOff = createContext(false)

// The system's Reduce Motion setting, or the motion setting at off: either way every change lands at once.
export function useReducedMotion(): boolean {
  const isOff = useContext(MotionOff)
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced, () => undefined)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced)
    return () => sub.remove()
  }, [])
  return isOff || reduced
}

// 0 when closed, 1 when open, moving between them, and whether it is still on its way. The first render starts
// where it is, with no animation; a change of mind halfway turns back from where it got to.
function useProgress(open: boolean, duration: number): [Animated.Value, boolean] {
  const reduced = useReducedMotion()
  const value = useRef(new Animated.Value(open ? 1 : 0)).current
  const [settled, setSettled] = useState(open)
  const [running, setRunning] = useState(false)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setRunning(true)
    const run = Animated.timing(value, { toValue: open ? 1 : 0, duration: reduced ? 0 : duration, easing: OUT, useNativeDriver: false })
    run.start(({ finished }) => {
      if (!finished) return
      setSettled(open)
      setRunning(false)
    })
    return () => run.stop()
  }, [open])
  return [value, running || open !== settled]
}

// Content that grows open and shrinks shut, fading as it goes; it is unmounted once shut.
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [p, moving] = useProgress(open, BASE)
  const [height, setHeight] = useState(0)
  // Kept while it shrinks shut, so the close is seen; dropped once shut.
  if (!open && !moving) return null
  // Natural height once settled, so content that changes size later is never cut.
  const style = moving ? { height: p.interpolate({ inputRange: [0, 1], outputRange: [0, height] }), opacity: p, overflow: 'hidden' as const } : undefined
  return (
    <Animated.View style={style}>
      <View onLayout={e => setHeight(e.nativeEvent.layout.height)}>{children}</View>
    </Animated.View>
  )
}

// One chevron that turns from pointing right (folded) to pointing down (open).
export function Chevron({ open, color, size = 14 }: { open: boolean; color: string; size?: number }) {
  const [p] = useProgress(open, FAST)
  const rotate = p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] })
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name="ChevronRight" size={size} color={color} />
    </Animated.View>
  )
}

// Fades and lifts its content in each time `id` changes: a newly picked row, a newly chosen tab.
export function Appear({ id, children, style }: { id: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion()
  const p = useRef(new Animated.Value(1)).current
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    p.setValue(0)
    const run = Animated.timing(p, { toValue: 1, duration: reduced ? 0 : BASE, easing: OUT, useNativeDriver: false })
    run.start()
    return () => run.stop()
  }, [id])
  const translateY = p.interpolate({ inputRange: [0, 1], outputRange: [6, 0] })
  return <Animated.View style={[{ opacity: p, transform: [{ translateY }] }, style]}>{children}</Animated.View>
}

type Feel = { hovered: boolean; pressed: boolean }
// A Pressable that answers the pointer: a tint while hovered or pressed, and a small spring as it is pressed and let go.
export function Press({ style, containerStyle, children, scale = 0.97, ...rest }: Omit<PressableProps, 'style' | 'children'> & { style?: (feel: Feel) => StyleProp<ViewStyle>; containerStyle?: StyleProp<ViewStyle>; children: ReactNode; scale?: number }) {
  const reduced = useReducedMotion()
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  const s = useRef(new Animated.Value(1)).current
  const to = (toValue: number) => (reduced ? s.setValue(toValue) : Animated.spring(s, { toValue, speed: 40, bounciness: toValue === 1 ? 8 : 0, useNativeDriver: false }).start())
  return (
    <Pressable
      {...rest}
      style={containerStyle}
      onHoverIn={e => { setHovered(true); rest.onHoverIn?.(e) }}
      onHoverOut={e => { setHovered(false); rest.onHoverOut?.(e) }}
      onPressIn={e => { setPressed(true); to(scale); rest.onPressIn?.(e) }}
      onPressOut={e => { setPressed(false); to(1); rest.onPressOut?.(e) }}
    >
      <Animated.View style={[style?.({ hovered, pressed }), { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  )
}

// A status dot that breathes while something runs, and sits still otherwise or under Reduce Motion.
export function Pulse({ active, color, size = 8 }: { active: boolean; color: string; size?: number }) {
  const reduced = useReducedMotion()
  const p = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (!active || reduced) return p.setValue(1)
    const breathe = (toValue: number) => Animated.timing(p, { toValue, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: false })
    const loop = Animated.loop(Animated.sequence([breathe(0.3), breathe(1)]))
    loop.start()
    return () => loop.stop()
  }, [active, reduced])
  return <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: p }} />
}

// Draws the eye to what a press arrived at: a tint that rises and fades twice. An empty `trigger` draws nothing;
// under Reduce Motion the tint simply shows for a moment.
export function Flash({ trigger, color }: { trigger: string; color: string }) {
  const reduced = useReducedMotion()
  const p = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!trigger) return
    const to = (toValue: number, duration: number) => Animated.timing(p, { toValue, duration: reduced ? 0 : duration, easing: OUT, useNativeDriver: false })
    const run = Animated.sequence(reduced ? [to(0.22, 0), Animated.delay(1200), to(0, 0)] : [to(0.3, 180), to(0.08, 380), to(0.24, 260), to(0, 900)])
    run.start()
    return () => run.stop()
  }, [trigger])
  return <Animated.View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: color, opacity: p, pointerEvents: 'none' }} />
}
