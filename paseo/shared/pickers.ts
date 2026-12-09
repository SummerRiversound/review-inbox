export type Skill = { name: string; description: string }
export type SkillGroup = { source: string; skills: Skill[]; picked: number }

// The skills picker's groups: a picked skill no longer installed apart under `missing`, then my own skills (`''`), then each plugin's by
// the plugin's name, each with how many of its skills are picked.
export function skillGroups(installed: readonly Skill[], picked: readonly string[]): SkillGroup[] {
  const sourceOf = (name: string) => (name.includes(':') ? name.slice(0, name.indexOf(':')) : '')
  const missing = picked.filter(name => !installed.some(s => s.name === name)).map(name => ({ name, description: '' }))
  const sources = [...new Set(installed.map(s => sourceOf(s.name)))].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
  const groups = [
    ...(missing.length > 0 ? [{ source: 'missing', skills: missing }] : []),
    ...sources.map(source => ({ source, skills: installed.filter(s => sourceOf(s.name) === source).sort((a, b) => a.name.localeCompare(b.name)) })),
  ]
  return groups.map(g => ({ ...g, picked: g.skills.filter(s => picked.includes(s.name)).length }))
}

export type FolderKind = 'picked' | 'gone' | 'auto' | 'reading' | 'missing'

// A repository's folder as the settings show it: `set` is what the repoPaths setting names (null when that folder is not there, undefined
// when it names none), `auto` the Paseo project Auto would use, and `reading` whether the projects' remotes are still being read.
export function folderKind(set: string | null | undefined, auto: string | undefined, reading: boolean): FolderKind {
  if (set === null) return 'gone'
  if (set !== undefined) return 'picked'
  if (auto !== undefined) return 'auto'
  return reading ? 'reading' : 'missing'
}

// The accounts gh is signed in to on github.com, from `gh auth status --json hosts`, the active one marked; one whose login failed is left
// out, as gh cannot read as it. Unreadable output lists none.
export function ghLogins(json: string): { login: string; active: boolean }[] {
  try {
    const hosts = (JSON.parse(json) as { hosts?: Record<string, { login?: string; active?: boolean; state?: string }[]> }).hosts ?? {}
    return (hosts['github.com'] ?? []).filter(a => a.login && a.state === 'success').map(a => ({ login: a.login!, active: a.active === true }))
  } catch {
    return []
  }
}

// The severity names setting as its four fields, blocker to nit; anything but four names reads as four empty fields, as the reviewer
// then uses the language's own.
export function splitSeverityNames(text: string): string[] {
  const names = text.split(',').map(s => s.trim())
  return names.length === 4 && names.every(Boolean) ? names : ['', '', '', '']
}

// The four fields saved as the setting: empty when all are, else each empty one takes its default, so a name left out keeps the language's.
// A comma inside a name would split it, so it is dropped.
export function joinSeverityNames(fields: readonly string[], fallback: readonly string[]): string {
  const names = fields.map(f => f.replaceAll(',', '').replace(/\s+/g, ' ').trim())
  return names.every(n => n === '') ? '' : names.map((n, i) => n || fallback[i]!).join(', ')
}

// The repository folder rules, one a line on screen and comma-separated in the setting.
export const rulesAsLines = (text: string) => text.split(',').map(s => s.trim()).filter(Boolean).join('\n')
export const linesAsRules = (text: string) => text.split(/[\n,]/).map(s => s.trim()).filter(Boolean).join(', ')
