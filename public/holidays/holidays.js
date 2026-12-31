// Which holidays are on, for every game. README.md explains how a game uses it.
// This knows when each one comes. How many days it lasts is only in the store, where the owner sets it on /admin/holidays.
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
export const HOLIDAYS = {
  'new-year': { name: 'New Year', date: on(1, 1) },
  valentines: { name: 'Valentine’s Day', date: on(2, 14) },
  'st-patricks': { name: 'St. Patrick’s Day', date: on(3, 17) },
  easter: { name: 'Western Easter', date: western },
  perseids: { name: 'Perseid meteor shower', date: on(8, 12) },
  halloween: { name: 'Halloween', date: on(10, 31) },
  thanksgiving: { name: 'US Thanksgiving', date: nth(4, 4, 11) },
  christmas: { name: 'Christmas', date: on(12, 25) },
}

// This time and the next ones that a holiday comes. `settings` holds how many days `before` and `after` it each one lasts. Without those it never comes.
// It's on while it is one of its days anywhere: from the first midnight, at UTC+14, to the last one, at UTC−12.
export function times(id, settings, now) {
  if (!settings[id]) return []
  const { name, date } = HOLIDAYS[id], { before, after } = settings[id], year = new Date(now).getUTCFullYear()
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

// The holidays that are on now or start within the next year, sorted by `starts`. `now` can be another moment, to preview it. It never fails: without an answer, there are none.
export async function holidays(now = Date.now()) {
  try {
    const response = await fetch(SETTINGS(), { signal: AbortSignal.timeout(3000) })
    if (response.ok) return schedule(await response.json(), now)
  } catch {}
  return []
}
