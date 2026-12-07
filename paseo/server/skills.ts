import { readFile, stat } from 'node:fs/promises'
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
