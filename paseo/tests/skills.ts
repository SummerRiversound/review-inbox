import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { findSkill, listSkills } from '../server/skills'

// A Claude config folder with one user skill and one plugin installed twice, for a project and for the user.
function config() {
  const dir = mkdtempSync(join(tmpdir(), 'review-inbox-config-'))
  const skill = (root: string, name: string) => (mkdirSync(join(root, name), { recursive: true }), writeFileSync(join(root, name, 'SKILL.md'), name))
  skill(join(dir, 'skills'), 'review-playbook')
  skill(join(dir, 'cache', 'user', 'skills'), 'design-check')
  skill(join(dir, 'cache', 'local', 'skills'), 'design-check')
  mkdirSync(join(dir, 'plugins'))
  const installs = [{ scope: 'local', installPath: join(dir, 'cache', 'local') }, { scope: 'user', installPath: join(dir, 'cache', 'user') }]
  writeFileSync(join(dir, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'harness-skills@market': installs } }))
  return dir
}

test('a skill name is found in the user skills, and plugin:skill in the user install of that plugin', async () => {
  const dir = config()
  assert.equal(await findSkill('review-playbook', dir), join(dir, 'skills', 'review-playbook'))
  assert.equal(await findSkill('harness-skills:design-check', dir), join(dir, 'cache', 'user', 'skills', 'design-check'))
})

test('a skill that is not installed, or a name that would leave its folder, is not found', async () => {
  const dir = config()
  assert.equal(await findSkill('missing', dir), undefined)
  assert.equal(await findSkill('other:design-check', dir), undefined)
  assert.equal(await findSkill('../skills/review-playbook', dir), undefined)
  assert.equal(await findSkill('harness-skills:../../skills', dir), undefined)
})

test('the installed skills are listed as the setting names them, each plugin skill once, with the first line of its description', async () => {
  const dir = config()
  writeFileSync(join(dir, 'skills', 'review-playbook', 'SKILL.md'), '---\nname: review-playbook\ndescription: How the team writes review comments\n  and more lines\n---\nbody')
  mkdirSync(join(dir, 'skills', 'notes'))
  assert.deepEqual(await listSkills(dir), [
    { name: 'harness-skills:design-check', description: '' },
    { name: 'review-playbook', description: 'How the team writes review comments' },
  ])
})

test('a Claude config folder with no skills lists none', async () => {
  assert.deepEqual(await listSkills(mkdtempSync(join(tmpdir(), 'review-inbox-empty-'))), [])
})

test('a folded description in the front matter is read from its first indented line', async () => {
  const dir = config()
  writeFileSync(join(dir, 'skills', 'review-playbook', 'SKILL.md'), '---\nname: review-playbook\ndescription: >-\n  Folded first line\n  second line\n---\nbody')
  assert.equal((await listSkills(dir)).find(s => s.name === 'review-playbook')?.description, 'Folded first line')
})
