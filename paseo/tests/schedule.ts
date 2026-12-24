import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isOpen, lastDue, momentText, opensAt, parseSchedule, parseTime, scheduleText, upcoming, windowText } from '../shared/schedule'

// November 2026: the 9th is a Monday, the 14th a Saturday.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime()
const read = (text: string) => {
  const entries = parseSchedule(text)
  assert.ok(entries, `${text} could not be read`)
  return entries
}

test('several windows with their own days and minutes open only inside each', () => {
  const s = read('mon-fri 09:30-12:00; mon-fri 13:00-18:30; sat 10:00-12:00')
  for (const [day, hour, minute, open] of [[9, 9, 29, false], [9, 9, 30, true], [9, 12, 0, false], [9, 13, 0, true], [13, 18, 29, true], [13, 18, 30, false], [14, 10, 0, true], [14, 13, 0, false], [15, 10, 0, false]] as const)
    assert.equal(isOpen(s, at(day, hour, minute)), open, `${day} ${hour}:${minute}`)
  assert.equal(opensAt(at(9, 12, 10), s), at(9, 13))
  assert.equal(opensAt(at(14, 12), s), at(16, 9, 30))
  assert.equal(opensAt(at(9, 10), s), at(9, 10))
})

test('a window that ends before it starts runs over midnight into the day after its own', () => {
  const s = read('fri 22:00-07:00')
  assert.equal(isOpen(s, at(13, 23)), true)
  assert.equal(isOpen(s, at(14, 6, 59)), true)
  assert.equal(isOpen(s, at(14, 7)), false)
  assert.equal(isOpen(s, at(14, 23)), false)
  assert.equal(isOpen(s, at(13, 3)), false)
  assert.equal(isOpen(read('00:00-24:00'), at(9, 23, 59)), true)
  assert.equal(isOpen(read('18:00-24:00'), at(10, 0)), false)
})

test('the whole hours an earlier release stored still read, and always is always open', () => {
  assert.equal(scheduleText(read('9-18'), []), '09:00–18:00')
  assert.equal(isOpen(read('22-7'), at(9, 3)), true)
  assert.equal(isOpen(read('always'), at(9, 3)), true)
  assert.deepEqual(upcoming(read('always'), at(9, 3), 3), [])
})

test('a cron with set minutes comes due at its moments and is never open between them', () => {
  const s = read('0 9,14 * * 1-5')
  assert.deepEqual(upcoming(s, at(13, 9), 3), [at(13, 14), at(16, 9), at(16, 14)])
  assert.equal(isOpen(s, at(13, 9)), false)
  assert.equal(lastDue(s, at(13, 13), at(1, 0)), at(13, 9))
  assert.equal(lastDue(s, at(15, 13), at(1, 0)), at(13, 14))
  assert.equal(lastDue(s, at(13, 13), at(13, 10)), undefined)
  assert.equal(lastDue(read('9-18'), at(13, 13), at(1, 0)), undefined)
})

test('a cron whose minutes start with a star is open through its hours', () => {
  for (const text of ['* 9-17 * * mon-fri', '*/10 9-17 * * 1-5']) {
    const s = read(text)
    assert.equal(isOpen(s, at(13, 17, 59)), true)
    assert.equal(isOpen(s, at(13, 18)), false)
    assert.deepEqual(upcoming(s, at(13, 18), 2), [at(16, 9), at(17, 9)])
    assert.equal(lastDue(s, at(13, 18), at(1, 0)), undefined)
  }
})

test('cron fields take lists, ranges, steps and names; a date and a weekday together mean either', () => {
  assert.deepEqual(upcoming(read('15/20 8 * nov *'), at(9, 0), 3), [at(9, 8, 15), at(9, 8, 35), at(9, 8, 55)])
  assert.deepEqual(upcoming(read('0 9 11 * mon'), at(9, 0), 3), [at(9, 9), at(11, 9), at(16, 9)])
  assert.deepEqual(upcoming(read('0 9 * * 6-7'), at(9, 0), 2), [at(14, 9), at(15, 9)])
  assert.deepEqual(upcoming(read('0 9 * * sat-sun'), at(9, 0), 2), [at(14, 9), at(15, 9)])
  assert.deepEqual(upcoming(read('0 0 29 2 *'), at(9, 0), 1), [new Date(2028, 1, 29).getTime()])
  assert.deepEqual(upcoming(read('mon 9-10\n30 12 * * *'), at(9, 0), 3), [at(9, 9), at(9, 12, 30), at(10, 12, 30)])
})

test('a schedule that cannot be read, or would never start a review, is refused', () => {
  for (const text of ['', ' ; ', '9', '9-9', '24:00-9', '9-25', '9:60-10', '-1-5', 'foo 9-18', 'mon-fri', '9-18; nope', '0 9 * *', '0 9 * * * *', '60 9 * * *', '0 24 * * *', '0 9 0 * *', '0 9 31 2 *', '0 9 * * 8', '5-1 9 * * *', '*/0 9 * * *', '*-5 9 * * *', '@daily'])
    assert.equal(parseSchedule(text), undefined, text)
})

test('times and windows are written as they are read back, days Monday first', () => {
  assert.deepEqual(['9', '9:30', '930', '24:00', '24:01', '9:5', 'x'].map(parseTime), [540, 570, 570, 1440, undefined, undefined, undefined])
  for (const text of ['mon-fri 09:30-18:00', 'sat,sun 10:00-12:00', 'mon,wed,fri 22:00-07:00', '00:00-24:00', 'fri-sun 09:00-10:00']) {
    const [w] = read(text)
    assert.ok(w?.kind === 'window')
    assert.equal(windowText(w), text)
  }
  assert.equal(scheduleText(read('mon-fri 9-18; 0 9 * * 6'), ['일', '월', '화', '수', '목', '금', '토']), '월–금 09:00–18:00 · 0 9 * * 6')
  assert.equal(momentText(at(9, 9), at(9, 3)), '09:00')
  assert.equal(momentText(at(10, 9), at(9, 3)), '11-10 09:00')
})
