import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSettingsBridge, type SettingsWant } from '../server/setter'
import { runRequestTools, settingTools, toolsFor } from '../server/tools'
import { DEFAULT_CONFIG, type InboxConfig } from '../shared/settings'

const context = { agent: {} as never, paseo: undefined as never, signal: new AbortController().signal }
const none = async () => ({ models: undefined, skills: undefined, inbox: undefined })

// A bridge whose timers run only when `fire` is called.
function bridge() {
  const timers: (() => void)[] = []
  let n = 0
  const b = createSettingsBridge({ id: () => `w${++n}`, after: (_, run) => (timers.push(run), () => timers.splice(timers.indexOf(run), 1)) })
  return { ...b, fire: () => timers.splice(0).forEach(run => run()), timers }
}

test('a save waits for a connected app to make it, and one app saving it is enough', async () => {
  const b = bridge()
  const asked: SettingsWant[][] = [[], []]
  const apps = [new AbortController(), new AbortController()]
  apps.forEach((app, i) => b.listen(async want => void asked[i]!.push(want), app.signal))
  const saving = b.save({ ...DEFAULT_CONFIG, verify: true }, 'r1')
  await Promise.resolve()
  assert.deepEqual(asked.map(a => a.map(w => [w.id, w.revision, w.values.verify])), [[['w1', 'r1', true]], [['w1', 'r1', true]]])
  // The other app's save of the same revision is refused as a conflict, whichever answers first.
  b.answer('w1', 'conflict')
  b.answer('w1', undefined)
  assert.equal(await saving, undefined)
  assert.equal(b.timers.length, 0)
})

test('a save says why when no app is connected, when none answers in time, or when Paseo refuses it', async () => {
  const b = bridge()
  assert.match((await b.save(DEFAULT_CONFIG, 'r1'))!, /no Paseo app is connected/)

  const app = new AbortController()
  b.listen(async () => undefined, app.signal)
  const late = b.save(DEFAULT_CONFIG, 'r1')
  b.fire()
  assert.match((await late)!, /no Paseo app answered within 15 seconds; check the auto review settings/)

  const refused = b.save(DEFAULT_CONFIG, 'r1')
  b.answer('w2', 'the settings changed meanwhile')
  assert.equal(await refused, 'the settings changed meanwhile')

  app.abort()
  assert.match((await b.save(DEFAULT_CONFIG, 'r1'))!, /no Paseo app is connected/)
})

test("the agent's settings tools read the settings and save one change with the screen's checks", async () => {
  let values: InboxConfig = { ...DEFAULT_CONFIG, instructions: 'Check the SQL first.' }
  const saves: [InboxConfig, string][] = []
  const [list, set] = settingTools(
    async () => ({ status: 'ready', revision: 'r7', values }),
    async (next, revision) => (saves.push([next, revision]), (values = next), undefined),
    none,
  )

  const listed = await list!.execute({}, context)
  assert.match(listed.text!, /^On and off is the Auto review switch's alone, so it is not listed\.\n- post:/)
  assert.match(listed.text!, /now Check the SQL first\.$/m)

  assert.deepEqual(await set!.execute({ setting: 'maxTurns', value: '120' }, context), { text: 'maxTurns is now 120; it applies at once.' })
  assert.deepEqual(saves.map(([v, r]) => [v.maxTurns, v.instructions, r]), [[120, 'Check the SQL first.', 'r7']])
  assert.deepEqual(await set!.execute({ setting: 'daily', value: 'unlimited' }, context), { text: 'daily is now unlimited; it applies at once.' })

  assert.deepEqual(await set!.execute({ setting: 'verify', value: 'maybe' }, context), { isError: true, text: 'verify takes on | off' })
  assert.equal(saves.length, 2)
})

test("the set tool says the change was not saved when no app could save it, and both say when the settings cannot be read", async () => {
  const [, set] = settingTools(async () => ({ status: 'ready', revision: 'r1', values: DEFAULT_CONFIG }), async () => 'no Paseo app is connected to save it', none)
  assert.deepEqual(await set!.execute({ setting: 'verify', value: 'on' }, context), { isError: true, text: 'verify was not saved: no Paseo app is connected to save it' })

  const broken = settingTools(async () => ({ status: 'invalid', error: 'bad json' }), async () => undefined, none)
  for (const tool of broken) assert.match((await tool.execute({ setting: 'verify', value: 'on' }, context)).text!, /cannot be read: bad json/)
})

test("my own agents get the settings tools, and a background helper such as the auto reviewer does not", () => {
  const setup = [...settingTools(async () => ({ status: 'invalid', error: '' }), async () => undefined, none), ...runRequestTools(async () => [], async () => ({ decided: 0 }))]
  assert.deepEqual(toolsFor({ cwd: '/work', background: false }, setup).map(t => t.name), ['auto_review_settings', 'set_auto_review_setting', 'auto_review_run_requests', 'decide_auto_review_run'])
  assert.deepEqual(toolsFor({ cwd: '/work', background: true }, setup), [])
})
