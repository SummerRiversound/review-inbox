// The parts of a card each person can turn off: Simple hides them all, Full shows them all.
export const DISPLAY_PARTS = ['summary', 'why', 'details', 'checks', 'author'] as const
export type DisplayPart = (typeof DISPLAY_PARTS)[number]

// Anything but a known part is dropped, so a list a later release wrote still reads.
export const parseHidden = (value: unknown): DisplayPart[] => (Array.isArray(value) ? DISPLAY_PARTS.filter(p => value.includes(p)) : [])

export const toggled = (hidden: readonly DisplayPart[], part: DisplayPart): DisplayPart[] =>
  hidden.includes(part) ? hidden.filter(p => p !== part) : DISPLAY_PARTS.filter(p => p === part || hidden.includes(p))

// A label and its text on one line: Chinese and Japanese take the full-width colon after their own words, other languages ': '.
export const labelled = (label: string, text: string): string => `${label}${/[\u3040-\u30ff\u3400-\u9fff]$/.test(label) ? '：' : ': '}${text}`

// A review's first line as a row shows it: plain text, since rows draw no markdown and carry no full URLs. A link shows its words; a bare
// GitHub link its owner/repo#n or short commit, any other its host; a table row its cells; heading, list, quote, bold and code marks go.
export function plainLine(text: string): string {
  const short = (url: string) => {
    const ref = /^https?:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/(?:pull|issues)\/(\d+)/.exec(url)
    if (ref) return `${ref[1]}#${ref[2]}`
    const commit = /^https?:\/\/github\.com\/[^/\s]+\/[^/\s]+\/commit\/([0-9a-f]{7})/.exec(url)
    if (commit) return commit[1]!
    return /^https?:\/\/([^/\s?#]+)/.exec(url)?.[1] ?? url
  }
  const line = text
    .trim()
    .replace(/!?\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g, '$1')
    .replace(/<?(https?:\/\/[^\s<>()]+?)([.,;:!?]*)>?(?=[\s)]|$)/g, (_, url: string, tail: string) => `${short(url)}${tail}`)
    .replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, '')
    .replace(/\*\*|__|~~|`/g, '')
  if (!line.startsWith('|')) return line.trim()
  // A table: its cells with a dot between, nothing for the line under its header.
  const cells = line.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim()).filter(Boolean)
  return cells.every(cell => /^:?-+:?$/.test(cell)) ? '' : cells.join(' · ')
}
