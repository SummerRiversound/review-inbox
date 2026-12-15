import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rangeOf, roomBelow, toggleKey } from '../shared/select'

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
