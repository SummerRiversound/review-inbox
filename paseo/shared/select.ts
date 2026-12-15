// Picking several cards on the desk's list: Cmd or Ctrl and a press, Shift and a press, a drag across rows, or a section on the left.

// Cmd or Ctrl and a press: the card in or out of what is picked. With nothing picked yet, the open card counts as picked, as a file
// manager keeps the one it shows.
export const toggleKey = (picked: readonly string[], key: string, open?: string): string[] => {
  const base = picked.length === 0 && open !== undefined && open !== key ? [open] : picked
  return base.includes(key) ? base.filter(k => k !== key) : [...base, key]
}

// A drag from one row to another, or Shift and a press: every card between them, both ends included, in the list's order.
export const rangeOf = (keys: readonly string[], from: string, to: string): string[] => {
  const a = keys.indexOf(from)
  const b = keys.indexOf(to)
  return a < 0 || b < 0 ? [] : keys.slice(Math.min(a, b), Math.max(a, b) + 1)
}

// Room under the list's end so a section near it can still be scrolled to the top: what the viewport shows past the rest of the list.
export const roomBelow = (viewport: number, body: number, sectionTop: number): number => Math.max(0, viewport - (body - sectionTop))
