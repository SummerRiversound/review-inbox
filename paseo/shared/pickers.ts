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
