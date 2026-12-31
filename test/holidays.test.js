import test from 'node:test'
import assert from 'node:assert/strict'
import { convexTest } from 'convex-test'
import { api } from '../convex/_generated/api.js'
import schema from '../convex/schema.js'
import { holidays, schedule } from '../public/holidays/holidays.js'

const modules = {
  '../convex/_generated/api.js': () => import('../convex/_generated/api.js'),
  '../convex/holidays.js': () => import('../convex/holidays.js'),
  '../convex/http.js': () => import('../convex/http.js'),
}
const at = iso => Date.parse(iso)
const iso = time => new Date(time).toISOString().slice(0, 16)
// What the store could say.
const SET = { 'new-year': { before: 2, after: 2 }, valentines: { before: 2, after: 0 }, 'st-patricks': { before: 2, after: 0 }, easter: { before: 7, after: 1 }, perseids: { before: 2, after: 2 }, halloween: { before: 14, after: 1 }, thanksgiving: { before: 3, after: 3 }, christmas: { before: 24, after: 1 } }
const find = (id, now, settings = SET) => schedule(settings, at(now)).filter(holiday => holiday.id === id)
const day = (id, year) => find(id, `${year}-01-01T00:00Z`).find(({ day }) => day.startsWith(year)).day.slice(5)

test('holidays that move fall on the right day', () => {
  const known = {
    easter: { 2024: '03-31', 2025: '04-20', 2026: '04-05', 2027: '03-28', 2028: '04-16', 2030: '04-21', 2038: '04-25' },
    thanksgiving: { 2024: '11-28', 2025: '11-27', 2026: '11-26', 2027: '11-25', 2028: '11-23', 2029: '11-22' },
  }
  for (const [id, years] of Object.entries(known)) for (const [year, date] of Object.entries(years)) assert.equal(day(id, year), date, `${id} ${year}`)
})

test('a year has every holiday in order', () => {
  assert.deepEqual(schedule(SET, at('2027-01-10T00:00Z')).map(({ name, day }) => [name, day]), [
    ['Valentine’s Day', '2027-02-14'], ['St. Patrick’s Day', '2027-03-17'], ['Western Easter', '2027-03-28'], ['Perseid meteor shower', '2027-08-12'],
    ['Halloween', '2027-10-31'], ['US Thanksgiving', '2027-11-25'], ['Christmas', '2027-12-25'], ['New Year', '2028-01-01'],
  ])
})

test('a holiday is on from midnight in UTC, when its first day begins, until its last day is over', () => {
  const [halloween] = find('halloween', '2027-06-01T00:00Z')
  assert.deepEqual({ ...halloween, starts: iso(halloween.starts), ends: iso(halloween.ends) }, { id: 'halloween', name: 'Halloween', day: '2027-10-31', starts: '2027-10-17T00:00', ends: '2027-11-02T00:00' })
  assert.equal(find('halloween', '2027-11-01T23:59:59.999Z')[0].day, '2027-10-31')
  assert.equal(find('halloween', '2027-11-02T00:00Z')[0].day, '2028-10-31')
})

test('days around a holiday count February 29', () => {
  const around = { 'st-patricks': { before: 17, after: 0 } }
  assert.equal(iso(find('st-patricks', '2028-01-20T00:00Z', around)[0].starts), '2028-02-29T00:00')
  assert.equal(iso(find('st-patricks', '2027-01-20T00:00Z', around)[0].starts), '2027-02-28T00:00')
})

test('the list goes from what is still on to what starts within a year', () => {
  // In late December the new year's holiday is on, and in January it still is. The next one starts within the year.
  for (const now of ['2026-12-30T00:00Z', '2027-01-03T00:00Z']) assert.deepEqual(find('new-year', now).map(({ day }) => day), ['2027-01-01', '2028-01-01'])
  // What began before New Year stays on after it.
  assert.deepEqual(find('christmas', '2027-01-04T00:00Z', { christmas: { before: 24, after: 10 } }).map(({ day }) => day), ['2026-12-25', '2027-12-25'])
  assert.deepEqual(find('halloween', '2026-10-16T23:59Z').map(({ day }) => day), ['2026-10-31'])
  const [, next] = find('halloween', '2026-10-17T00:00Z')
  assert.equal(next.starts, at('2027-10-17T00:00Z'))
})

test('a holiday that ends the day before another starts makes way for it', () => {
  const settings = { 'new-year': { before: 2, after: 6 }, christmas: { before: 14, after: 4 } }
  const [christmas] = find('christmas', '2027-06-01T00:00Z', settings), [newYear] = find('new-year', '2027-06-01T00:00Z', settings)
  assert.deepEqual([iso(christmas.ends), iso(newYear.starts)], ['2027-12-30T00:00', '2027-12-30T00:00'])
})

test('two holidays can be on at once', () => {
  const now = at('2026-12-31T00:00Z'), on = schedule({ ...SET, christmas: { before: 24, after: 7 } }, now).filter(({ starts }) => starts <= now)
  assert.deepEqual(on.map(({ id }) => id), ['christmas', 'new-year'])
})

test('games get the days that the owner set, and no holidays when those can’t be reached', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: at('2027-06-01T00:00Z') })
  const answers = answer => t.mock.method(globalThis, 'fetch', answer)
  answers(async () => Response.json({ halloween: { before: 0, after: 0 } }))
  assert.deepEqual((await holidays()).map(({ id, starts }) => [id, iso(starts)]), [['halloween', '2027-10-31T00:00']])
  for (const answer of [async () => { throw new TypeError('offline') }, async () => new Response('No', { status: 500 }), async () => new Response('<html>'), async () => Response.json(null)]) {
    answers(answer)
    assert.deepEqual(await holidays(), [])
  }
})

test('a game can look from another moment, with the owner’s settings', async t => {
  const moment = at('2030-10-20T00:00Z'), settings = { halloween: { before: 5, after: 1 } }
  t.mock.method(globalThis, 'fetch', async () => Response.json(settings))
  const [first] = await holidays(moment)
  assert.deepEqual([first.day, iso(first.starts)], ['2030-10-31', '2030-10-26T00:00'])
})

// The real store, on the live address unless a test says otherwise.
function setUp(t, address = 'https://disciplined-loris-630.convex.cloud') {
  const before = process.env.CONVEX_CLOUD_URL
  process.env.CONVEX_CLOUD_URL = address
  t.after(() => { if (before === undefined) delete process.env.CONVEX_CLOUD_URL; else process.env.CONVEX_CLOUD_URL = before })
  const store = convexTest(schema, modules)
  return { store, admin: store.withIdentity({ subject: 'ada', roles: ['admin'] }) }
}
const set = (who, holiday, choice = {}) => who.mutation(api.holidays.change, { holiday, before: 2, after: 2, ...choice })
const refuses = (promise, message) => assert.rejects(promise, error => message.test(String(error.data ?? error.message)))

test('only an admin can change a holiday', async t => {
  const { store, admin } = setUp(t)
  const others = [store, ...[undefined, [], ['player'], 'admin'].map(roles => store.withIdentity({ subject: 'eve', roles }))]
  for (const who of others) await refuses(set(who, 'easter', { before: 3 }), /Only an admin/)
  assert.deepEqual(await store.query(api.holidays.settings, {}), {})
  await set(admin, 'easter', { before: 3 })
  assert.deepEqual(await store.query(api.holidays.settings, {}), { easter: { before: 3, after: 2 } })
})

test('a store on this computer lets anyone try it', async t => {
  assert.deepEqual(await set(setUp(t, 'http://127.0.0.1:3230').store, 'easter', { before: 3 }), { easter: { before: 3, after: 2 } })
})

test('the store keeps the days of each holiday that was set', async t => {
  const { store, admin } = setUp(t)
  await set(admin, 'easter', { before: 3, after: 0 })
  await set(admin, 'halloween', { before: 30 })
  assert.deepEqual(await (await store.fetch('/holidays')).json(), { easter: { before: 3, after: 0 }, halloween: { before: 30, after: 2 } })
  assert.deepEqual(await set(admin, 'easter', { before: 0 }), { easter: { before: 0, after: 2 }, halloween: { before: 30, after: 2 } })
})

test('the store turns down what makes no sense', async t => {
  const { admin } = setUp(t)
  for (const days of [-1, 1.5, 31, NaN]) await refuses(set(admin, 'easter', { before: days }), /from 0 to 30/)
  await refuses(admin.mutation(api.holidays.change, { holiday: 'toString', before: 1, after: 1 }), /no such holiday/)
})

test('any site can read the settings, which only servers keep, for a minute', async t => {
  const { headers } = await setUp(t).store.fetch('/holidays')
  assert.equal(headers.get('access-control-allow-origin'), '*')
  assert.equal(headers.get('cache-control'), 'public, max-age=0, s-maxage=60')
})
