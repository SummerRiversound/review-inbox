// A search scope (GitHub search qualifiers) as the conditions the settings screen builds it from: each is a kind of qualifier, whether it
// is excluded, and its values. Kinds the screen does not know stay as typed, in one `other` condition, so nothing typed is lost.
export const CONDITION_KEYS = ['label', 'org', 'repo', 'author', 'draft', 'other'] as const
export type ConditionKey = (typeof CONDITION_KEYS)[number]
export type Condition = { key: ConditionKey; not: boolean; values: string[] }

const KNOWN = /^(-)?(label|org|repo|author|draft):(.+)$/i

// Whitespace-separated, a quoted part keeping its spaces.
export const tokens = (text: string) => text.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []
const unquote = (value: string) => value.replace(/^"(.*)"$/, '$1')
// A label list splits at commas outside quotes.
const listed = (value: string) => (value.match(/(?:[^,"]+|"[^"]*")+/g) ?? []).map(unquote).filter(Boolean)
const quote = (value: string) => (/[\s,]/.test(value) ? `"${value.replaceAll('"', '')}"` : value)

// Whether one condition holds several values. An included label takes any of its list; organizations and repositories repeated are any
// of them; anything excluded is none of them. An included author is one a condition, as repeated authors do not read as any of.
export const takesMany = (c: Pick<Condition, 'key' | 'not'>) => c.key === 'other' || c.not || ['label', 'org', 'repo'].includes(c.key)

export function parseConditions(text: string): Condition[] {
  const out: Condition[] = []
  const join = (key: ConditionKey, not: boolean, values: string[]) => {
    // An included label token is its own condition: two of them both apply, which one list of any of would not say.
    const into = key === 'label' && !not ? undefined : out.find(c => c.key === key && c.not === not && takesMany(c))
    if (into) into.values.push(...values)
    else out.push({ key, not, values })
  }
  for (const token of tokens(text)) {
    const known = KNOWN.exec(token)
    if (!known) {
      join('other', false, [token])
      continue
    }
    const key = known[2]!.toLowerCase() as ConditionKey
    const not = known[1] === '-'
    if (key === 'draft') out.push({ key, not: false, values: [not ? String(known[3] !== 'true') : known[3]!.toLowerCase()] })
    else join(key, not, key === 'label' && !not ? listed(known[3]!) : [unquote(known[3]!)])
  }
  return out
}

export function formatConditions(conditions: readonly Condition[]): string {
  return conditions
    .filter(c => c.values.length > 0)
    .map(c => {
      if (c.key === 'other') return c.values.join(' ')
      if (c.key === 'draft') return `draft:${c.values[0]}`
      if (c.key === 'label' && !c.not) return `label:${c.values.map(quote).join(',')}`
      return c.values.map(v => `${c.not ? '-' : ''}${c.key}:${quote(v)}`).join(' ')
    })
    .join(' ')
}

type Card = { repo: string; author?: string; labels?: string[] }

// The values a condition's field suggests: what the cards on the lists carry, the most seen first, then by name; for organizations, the
// cards' owners and the organizations my account belongs to.
export function suggestions(key: ConditionKey, cards: readonly Card[], orgs: readonly string[]): string[] {
  const seen = (values: string[]) => {
    const counts = new Map<string, number>()
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
    return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b))
  }
  if (key === 'label') return seen(cards.flatMap(c => c.labels ?? []))
  if (key === 'repo') return seen(cards.map(c => c.repo))
  if (key === 'author') return seen(cards.flatMap(c => (c.author ? [c.author] : [])))
  if (key === 'org') return seen([...cards.map(c => c.repo.split('/')[0]!), ...orgs])
  return []
}
