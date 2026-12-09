import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

type Installed = { plugins?: Record<string, { scope?: string; installPath?: string }[]> }

// The folder of a skill the auto review settings name: `name` from the user's skills, `plugin:skill` from an installed plugin.
// The reviewer runs with no settings, plugins or skills of its own, so the plugin copies this folder into the run folder.
export async function findSkill(name: string, configDir = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')): Promise<string | undefined> {
  const [plugin, skill] = name.includes(':') ? name.split(':', 2) : [undefined, name]
  if (!skill || !/^[\w.-]+$/.test(skill) || (plugin !== undefined && !/^[\w.-]+$/.test(plugin))) return undefined
  const roots = plugin === undefined ? [join(configDir, 'skills')] : await pluginRoots(configDir, plugin)
  for (const root of roots) {
    const dir = join(root, skill)
    if (await stat(join(dir, 'SKILL.md')).then(s => s.isFile(), () => false)) return dir
  }
  return undefined
}

async function pluginRoots(configDir: string, plugin: string): Promise<string[]> {
  const file = await readFile(join(configDir, 'plugins', 'installed_plugins.json'), 'utf8').then(t => JSON.parse(t) as Installed, () => ({}) as Installed)
  return Object.entries(file.plugins ?? {})
    .filter(([key]) => key.split('@')[0] === plugin)
    .flatMap(([, installs]) => [...installs].sort((a, b) => Number(b.scope === 'user') - Number(a.scope === 'user')))
    .flatMap(i => (i.installPath ? [join(i.installPath, 'skills')] : []))
}

export type SkillEntry = { name: string; description: string }

// Every skill findSkill can find, named as the setting names it: the user's own as `name`, a plugin's as `plugin:skill` from the install
// findSkill picks, each with the first line of its description, for the settings screen's skill picker.
export async function listSkills(configDir = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')): Promise<SkillEntry[]> {
  const file = await readFile(join(configDir, 'plugins', 'installed_plugins.json'), 'utf8').then(t => JSON.parse(t) as Installed, () => ({}) as Installed)
  const plugins = [...new Set(Object.keys(file.plugins ?? {}).map(key => key.split('@')[0]!))]
  // The install findSkill reads first: the user one when the plugin is installed more than once.
  const pluginSources = await Promise.all(plugins.map(async p => (await pluginRoots(configDir, p)).slice(0, 1).map(root => [p, root] as const)))
  const sources: (readonly [string | undefined, string])[] = [[undefined, join(configDir, 'skills')], ...pluginSources.flat()]
  const found = await Promise.all(
    sources.map(async ([plugin, root]) => {
      const dirs = await readdir(root, { withFileTypes: true }).catch(() => [])
      const skills = await Promise.all(
        dirs.filter(d => d.isDirectory() || d.isSymbolicLink()).map(async d => {
          const text = await readFile(join(root, d.name, 'SKILL.md'), 'utf8').catch(() => undefined)
          return text === undefined ? [] : [{ name: plugin === undefined ? d.name : `${plugin}:${d.name}`, description: descriptionOf(text) }]
        }),
      )
      return skills.flat()
    }),
  )
  return found.flat().sort((a, b) => a.name.localeCompare(b.name))
}

// The first line of a SKILL.md front matter's description, without quotes; a folded or literal block (`>`, `|`) is read from its first
// indented line. Empty when it has none.
const descriptionOf = (text: string) => {
  const found = /^---\n[\s\S]*?^description:[ \t]*(.*)\n(?:[ \t]+(.*))?/m.exec(text)
  const first = /^[>|][+-]?$/.test(found?.[1]?.trim() ?? '') ? found?.[2] : found?.[1]
  return first?.trim().replace(/^(['"])(.*)\1$/, '$2') ?? ''
}
