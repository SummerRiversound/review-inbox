// The parts of a card each person can turn off: Simple hides them all, Full shows them all.
export const DISPLAY_PARTS = ['summary', 'why', 'details', 'checks', 'author'] as const
export type DisplayPart = (typeof DISPLAY_PARTS)[number]

// Anything but a known part is dropped, so a list a later release wrote still reads.
export const parseHidden = (value: unknown): DisplayPart[] => (Array.isArray(value) ? DISPLAY_PARTS.filter(p => value.includes(p)) : [])

export const toggled = (hidden: readonly DisplayPart[], part: DisplayPart): DisplayPart[] =>
  hidden.includes(part) ? hidden.filter(p => p !== part) : DISPLAY_PARTS.filter(p => p === part || hidden.includes(p))
