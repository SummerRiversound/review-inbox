// When auto reviews start by themselves, on the clock of the machine that reads it: `always`, or entries split by `;` or a new line. An entry is a window,
// `mon-fri 09:30-18:00`, whose days are the ones it starts on, all when left out, and which runs over midnight when it ends before it
// starts; or a cron line of five fields. A cron whose minutes start with `*` is open through the hours it names; one with set minutes is a
// moment, at which whatever is waiting starts.
export type Window = { kind: 'window'; days: number[]; from: number; to: number }
type Cron = { kind: 'cron'; text: string; isOpenHours: boolean; minutes: number[]; hours: number[]; isOn: (day: Date) => boolean }
export type Entry = Window | Cron

const DAY = 24 * 60
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTHS = ['', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_DAYS = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

// `9`, `9:30` or `930` as minutes of the day, up to 24:00; undefined for anything else.
export function parseTime(text: string): number | undefined {
  const [, hour, minute = '0'] = /^(\d{1,2})(?::?(\d{2}))?$/.exec(text.trim()) ?? []
  const at = Number(hour) * 60 + Number(minute)
  return hour === undefined || Number(minute) > 59 || at > DAY ? undefined : at
}
export const timeText = (at: number) => `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`

// One cron field as the values it names, sorted; undefined when it cannot be read. `sat-sun` counts Sunday as the week's end.
function parseField(text: string, min: number, max: number, names: string[] = []): number[] | undefined {
  const isDay = names === DAYS
  const read = (value: string) => (/^\d+$/.test(value) ? Number(value) : names.indexOf(value.toLowerCase()))
  const values = new Set<number>()
  for (const part of text.split(',')) {
    const [, start, end, step = '1'] = /^(\*|\w+)(?:-(\w+))?(?:\/(\d+))?$/.exec(part) ?? []
    if (start === undefined || (start === '*' && end !== undefined) || Number(step) < 1) return undefined
    const from = start === '*' ? min : read(start)
    const last = end !== undefined ? read(end) : start === '*' || part.includes('/') ? max : from
    const to = isDay && last === 0 && from > 0 ? 7 : last
    if (from < min || to > (isDay ? 7 : max) || from > to) return undefined
    for (let value = from; value <= to; value += Number(step)) values.add(isDay ? value % 7 : value)
  }
  return [...values].sort((a, b) => a - b)
}

function parseCron(text: string): Cron | undefined {
  const fields = text.split(/\s+/)
  const [minute = '', hour = '', date = '', month = '', day = ''] = fields
  const minutes = parseField(minute, 0, 59)
  const hours = parseField(hour, 0, 23)
  const dates = parseField(date, 1, 31)
  const months = parseField(month, 1, 12, MONTHS)
  const days = parseField(day, 0, 6, DAYS)
  if (fields.length !== 5 || !minutes || !hours || !dates || !months || !days) return undefined
  // As cron itself does: with both a date and a weekday set, either is enough.
  const isEither = !date.startsWith('*') && !day.startsWith('*')
  // A date no month named has, such as 31 February, would wait for ever.
  if (!isEither && !months.some(m => dates[0]! <= MONTH_DAYS[m]!)) return undefined
  const isOn = (at: Date) => {
    const onDate = dates.includes(at.getDate())
    const onDay = days.includes(at.getDay())
    return months.includes(at.getMonth() + 1) && (isEither ? onDate || onDay : onDate && onDay)
  }
  return { kind: 'cron', text: fields.join(' '), isOpenHours: minute.startsWith('*'), minutes, hours, isOn }
}

function parseWindow(text: string): Window | undefined {
  const [, on = '*', start = '', end = ''] = /^(?:(\S+)\s+)?([\d:]+)\s*-\s*([\d:]+)$/.exec(text) ?? []
  const days = parseField(on, 0, 6, DAYS)
  const from = parseTime(start)
  const to = parseTime(end)
  return days === undefined || from === undefined || to === undefined || from === DAY || from === to ? undefined : { kind: 'window', days, from, to }
}

// The entries of a schedule, none for `always`; undefined when any of it cannot be read.
export function parseSchedule(text: string): Entry[] | undefined {
  if (text.trim() === 'always') return []
  const parts = text.split(/[;\n]/).map(part => part.trim()).filter(Boolean)
  const entries = parts.map(part => parseWindow(part) ?? parseCron(part))
  return parts.length === 0 || entries.includes(undefined) ? undefined : (entries as Entry[])
}

// Days Monday first, three or more in a row as a range; none for every day.
function daysText(days: number[], names: readonly string[], dash: string): string {
  if (days.length === 7) return ''
  const runs: number[][] = []
  for (const day of [1, 2, 3, 4, 5, 6, 7].filter(d => days.includes(d % 7))) {
    if (runs.at(-1)?.at(-1) === day - 1) runs.at(-1)!.push(day)
    else runs.push([day])
  }
  const name = (day: number) => names[day % 7]!
  return runs.map(run => (run.length > 2 ? `${name(run[0]!)}${dash}${name(run.at(-1)!)}` : run.map(name).join(','))).join(',')
}

export const windowText = ({ days, from, to }: Omit<Window, 'kind'>) => [daysText(days, DAYS, '-'), `${timeText(from)}-${timeText(to)}`].filter(Boolean).join(' ')

// A schedule as a person reads it, with their names for the days, Sunday first; a cron line as it is written.
export const scheduleText = (entries: Entry[], names: readonly string[]) =>
  entries.map(e => (e.kind === 'cron' ? e.text : [daysText(e.days, names, '–'), `${timeText(e.from)}–${timeText(e.to)}`].filter(Boolean).join(' '))).join(' · ')

const isMoment = (entry: Entry) => entry.kind === 'cron' && !entry.isOpenHours

export function isOpen(entries: Entry[], at: number): boolean {
  if (entries.length === 0) return true
  const date = new Date(at)
  const minute = date.getHours() * 60 + date.getMinutes()
  const day = date.getDay()
  return entries.some(e => {
    if (e.kind === 'cron') return e.isOpenHours && e.isOn(date) && e.hours.includes(date.getHours())
    if (e.from < e.to) return e.days.includes(day) && minute >= e.from && minute < e.to
    return (e.days.includes(day) && minute >= e.from) || (e.days.includes((day + 6) % 7) && minute < e.to)
  })
}

// The moments an entry opens, or a cron comes due, on the day `days` after the one `at` falls on.
function startsOn(entries: Entry[], at: number, days: number): number[] {
  const date = new Date(at)
  const time = (minute: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, minute).getTime()
  const day = new Date(time(0))
  return entries.flatMap(e => {
    if (e.kind === 'window') return e.days.includes(day.getDay()) ? [time(e.from)] : []
    if (!e.isOn(day)) return []
    return e.hours.flatMap(hour => (e.isOpenHours ? [0] : e.minutes).map(minute => time(hour * 60 + minute)))
  })
}

// The next `count` moments after `at` at which reviews start: a window opening, or a cron coming due. Eight years reach any 29 February.
export function upcoming(entries: Entry[], at: number, count: number): number[] {
  const found: number[] = []
  for (let days = 0; days <= 8 * 366 && found.length < count && entries.length > 0; days++) {
    const moments = new Set(startsOn(entries.filter(isMoment), at, days))
    const starts = new Set([...moments, ...startsOn(entries, at, days).filter(t => moments.has(t) || !isOpen(entries, t - 60_000))])
    found.push(...[...starts].filter(t => t > at).sort((a, b) => a - b))
  }
  return found.slice(0, count)
}

// `at` itself while the schedule is open, else when reviews start next.
export const opensAt = (at: number, entries: Entry[]) => (isOpen(entries, at) ? at : upcoming(entries, at, 1)[0] ?? at)

// The last moment a cron came due after `since`, up to `at`. A machine that slept through it finds it on waking, up to a month later.
export function lastDue(entries: Entry[], at: number, since: number): number | undefined {
  const moments = entries.filter(isMoment)
  for (let days = 0; days >= -31 && moments.length > 0; days--) {
    const due = startsOn(moments, at, days).filter(t => t <= at && t > since)
    if (due.length > 0) return Math.max(...due)
  }
  return undefined
}

// The time alone today, with the month and day before it on any other day.
export function momentText(at: number, now: number): string {
  const date = new Date(at)
  const time = timeText(date.getHours() * 60 + date.getMinutes())
  if (date.toDateString() === new Date(now).toDateString()) return time
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${time}`
}
