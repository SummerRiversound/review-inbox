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

// A group's tick while picking: ticked with all its rows picked, a dash with some, empty with none.
export const groupState = (picked: readonly string[], keys: readonly string[]): 'all' | 'some' | 'none' => {
  const n = keys.filter(k => picked.includes(k)).length
  return n > 0 && n === keys.length ? 'all' : n > 0 ? 'some' : 'none'
}

// A press on a group's tick: lets go of all its rows when all are picked, else picks the rest of them.
export const pickGroup = (picked: readonly string[], keys: readonly string[]): string[] =>
  groupState(picked, keys) === 'all' ? picked.filter(k => !keys.includes(k)) : [...new Set([...picked, ...keys])]

// What a row stands for on GitHub. A notification has no number, and only a review request has a summary.
export type Ref = { repo: string; number?: number; title: string; url: string; author?: string; summary?: string }

// The picked rows as text to paste into a session or a message, a pull request picked in two groups once with what either row knows.
export const pickedText = (refs: readonly Ref[]): string => {
  const byUrl = new Map<string, Ref>()
  for (const r of refs) byUrl.set(r.url, { ...byUrl.get(r.url), ...r })
  return [...byUrl.values()].map(r => [
    // No @ before the author, so pasting this on GitHub notifies nobody.
    `- ${r.repo}${r.number === undefined ? '' : `#${r.number}`} ${r.title}${r.author ? ` (by ${r.author})` : ''}`,
    r.url,
    // The title stands in for a summary that could not be written.
    ...(r.summary && r.summary !== r.title ? [r.summary] : []),
  ].join('\n  ')).join('\n')
}
