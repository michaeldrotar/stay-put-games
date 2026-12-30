// Which holidays are on, for every game. README.md explains how a game uses it.
// Only what the owner changed on /admin/holidays is kept in the store. Everything else is here.
const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const MAX_DAYS = 30 // before or after

const western = year => {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7
  const value = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114
  return Date.UTC(year, Math.floor(value / 31) - 1, value % 31 + 1)
}
const on = (month, day) => year => Date.UTC(year, month - 1, day)
const nth = (count, weekday, month) => year => {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  return Date.UTC(year, month - 1, 1 + (weekday - first + 7) % 7 + 7 * (count - 1))
}

// From January to December, as the admin page shows them. `date` gives the day in a year, as its midnight in UTC.
// `before` and `after` are how many days around it a holiday lasts, until the owner sets them.
export const HOLIDAYS = {
  'new-year': { name: 'New Year', before: 2, after: 2, date: on(1, 1) },
  valentines: { name: 'Valentine’s Day', before: 2, after: 0, date: on(2, 14) },
  'st-patricks': { name: 'St. Patrick’s Day', before: 2, after: 0, date: on(3, 17) },
  easter: { name: 'Western Easter', before: 7, after: 1, date: western },
  perseids: { name: 'Perseid meteor shower', before: 2, after: 2, date: on(8, 12) },
  halloween: { name: 'Halloween', before: 14, after: 1, date: on(10, 31) },
  thanksgiving: { name: 'US Thanksgiving', before: 3, after: 3, date: nth(4, 4, 11) },
  christmas: { name: 'Christmas', before: 24, after: 1, date: on(12, 25) },
}

// How many days a holiday lasts. `settings` holds what the owner changed, by holiday.
export const choices = (id, settings = {}) => ({ before: HOLIDAYS[id].before, after: HOLIDAYS[id].after, ...settings[id] })

// This time and the next ones that a holiday comes.
// It's on while it is one of its days anywhere: from the first midnight, at UTC+14, to the last one, at UTC−12.
export function times(id, settings, now) {
  const { name, date } = HOLIDAYS[id], { before, after } = choices(id, settings), year = new Date(now).getUTCFullYear()
  return [year - 1, year, year + 1, year + 2].map(date).map(day => (
    { id, name, day: new Date(day).toISOString().slice(0, 10), starts: day - before * DAY - 14 * HOUR, ends: day + (after + 1) * DAY + 12 * HOUR }
  )).filter(({ ends }) => ends > now)
}

const yearAfter = now => new Date(now).setUTCFullYear(new Date(now).getUTCFullYear() + 1)

export const schedule = (settings, now) => Object.keys(HOLIDAYS)
  .flatMap(id => times(id, settings, now))
  .filter(({ starts }) => starts <= yearAfter(now))
  .sort((a, b) => a.starts - b.starts)

// A copy of this site on a computer asks the store on that computer.
const SETTINGS = () => /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(import.meta.url) ? 'http://127.0.0.1:3231/holidays' : new URL('/api/holidays', import.meta.url)

// The holidays that are on now or start within the next year, sorted by `starts`. `now` can be another moment, to preview it. It never fails: without an answer, the defaults apply.
export async function holidays(now = Date.now()) {
  try {
    const response = await fetch(SETTINGS(), { signal: AbortSignal.timeout(3000) })
    if (response.ok) return schedule(await response.json(), now)
  } catch {}
  return schedule({}, now)
}
