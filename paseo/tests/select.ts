import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupState, pickGroup, rangeOf, roomBelow, toggleKey } from '../shared/select'

test('Cmd or Ctrl and a press adds a card to what is picked, and takes it out again', () => {
  assert.deepEqual(toggleKey(['a'], 'b'), ['a', 'b'])
  assert.deepEqual(toggleKey(['a', 'b'], 'a'), ['b'])
})

test('with nothing picked, the open card is picked along with the pressed one', () => {
  assert.deepEqual(toggleKey([], 'b', 'a'), ['a', 'b'])
  assert.deepEqual(toggleKey([], 'a', 'a'), ['a'])
  assert.deepEqual(toggleKey([], 'b'), ['b'])
})

test('a drag picks every card between the two rows, whichever way it goes', () => {
  const keys = ['a', 'b', 'c', 'd']
  assert.deepEqual(rangeOf(keys, 'b', 'd'), ['b', 'c', 'd'])
  assert.deepEqual(rangeOf(keys, 'd', 'b'), ['b', 'c', 'd'])
  assert.deepEqual(rangeOf(keys, 'a', 'gone'), [])
})

test('a section near the end gets room under it to reach the top, and one far from it gets none', () => {
  // A 600-tall list whose last section starts 100 above its end needs 500 more to scroll that section to the top.
  assert.equal(roomBelow(600, 1000, 900), 500)
  assert.equal(roomBelow(600, 1000, 100), 0)
})

test("a group's tick is full with all its rows picked, a dash with some, and empty with none", () => {
  assert.equal(groupState(['a', 'b'], ['a', 'b']), 'all')
  assert.equal(groupState(['a', 'x'], ['a', 'b']), 'some')
  assert.equal(groupState(['x'], ['a', 'b']), 'none')
  assert.equal(groupState([], []), 'none')
})

test("a press on a group's tick picks the rest of its rows, keeping other picks, and a second press lets all of them go", () => {
  assert.deepEqual(pickGroup(['x', 'a'], ['a', 'b']), ['x', 'a', 'b'])
  assert.deepEqual(pickGroup(['x', 'a', 'b'], ['a', 'b']), ['x'])
})
