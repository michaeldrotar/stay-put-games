import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { convexTest } from 'convex-test'
import { chromium } from 'playwright'
import { api } from '../convex/_generated/api.js'
import schema from '../convex/schema.js'

const modules = { '../convex/_generated/api.js': () => import('../convex/_generated/api.js'), '../convex/saves.js': () => import('../convex/saves.js') }

// A game whose saves are lists of what its player did, and what it was told about the account.
const GAME = `<!DOCTYPE html><title>A game</title><script type="module">
import { openAccount } from '/account/account.js'
window.told = []
window.play = (slot, ...did) => localStorage.setItem(slot, JSON.stringify([...JSON.parse(localStorage.getItem(slot) ?? '[]'), ...did]))
window.account = openAccount({
  id: 'riftwright', version: 1, idle: () => true, read: slot => localStorage.getItem(slot), describe: () => 'A save',
  write(slot, text) { if (text === null) localStorage.removeItem(slot); else localStorage.setItem(slot, text); return true },
  choose: async () => { told.push('asked') }, adopt: async () => false,
}, ({ signedIn, status }) => { window.signedIn = signedIn; told.push(status) })
</script>`

// Stands in for Clerk. When its server can't be reached it starts anyway, as whoever an old cookie names.
const CLERK = `const sessionOf = id => id && { id, getToken: async () => 'pass', lastActiveToken: { getRawString: () => 'pass' } }
const start = id => Object.assign(Clerk, { session: sessionOf(id), user: id && { id } })
const ask = async () => {
  const answer = await fetch('/clerk/client')
  if (!answer.ok) throw new Error('Clerk is out of reach.')
  const id = await answer.json()
  Clerk.client = { lastActiveSessionId: id, signedInSessions: id ? [sessionOf(id)] : [] }
  return id
}
window.Clerk = {
  addListener() {}, setActive: async ({ session }) => start(session),
  load: () => ask().then(id => { start(id); Clerk.status = 'ready' }, () => { start(localStorage.getItem('old-cookie')); Clerk.status = 'degraded' }),
  __internal_reloadInitialResources: async () => { if (await ask() !== Clerk.user?.id) start(null) },
}`

// The real script in a real browser, with the real store behind it. `site` can make things go wrong.
async function open(t) {
  const ada = convexTest(schema, modules).withIdentity({ subject: 'ada' })
  const site = { signInLoads: true, clerkAnswers: true, user: 'ada', hold: null }
  const server = createServer(async (request, response) => {
    const send = (body, type) => response.writeHead(200, { 'content-type': type, 'access-control-allow-origin': '*' }).end(body), { pathname } = new URL(request.url, 'http://localhost')
    if (pathname === '/') return send(GAME, 'text/html')
    if (pathname === '/clerk/client') return site.clerkAnswers ? send(JSON.stringify(site.user), 'application/json') : response.writeHead(500).end()
    if (pathname.startsWith('/clerk/')) return site.signInLoads ? send(pathname.includes('clerk-js') ? CLERK : '', 'text/javascript') : response.writeHead(503).end()
    if (pathname.startsWith('/account/')) {
      const code = await readFile(new URL(`../public${pathname}`, import.meta.url), 'utf8')
      return send(code.replace('https://${CLERK}/npm', '/clerk').replace('https://${CLERK}/npm', '/clerk').replace("'http://127.0.0.1:3230'", 'location.origin.replace("127.0.0.1", "localhost")'), 'text/javascript')
    }
    if (!pathname.startsWith('/api/')) return response.writeHead(404).end()
    // The store is at another address, so browsers ask first. It's also some way off.
    if (request.method === 'OPTIONS') return setTimeout(() => response.writeHead(200, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-max-age': '0' }).end(), 100)
    let body = ''
    for await (const part of request) body += part
    const { path, args } = JSON.parse(body), name = path.split(':')[1]
    const answer = await ada[pathname.split('/').pop()](api.saves[name], args).then(value => ({ status: 'success', value }), ({ data }) => ({ status: 'error', errorData: data }))
    await site.hold?.(name)
    send(JSON.stringify(answer), 'application/json')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch()
  t.after(async () => { await browser.close(); server.closeAllConnections(); server.close() })
  const url = `http://127.0.0.1:${server.address().port}/`, context = await browser.newContext()
  await context.addCookies([{ name: '__client_uat', value: '1', url }])
  const page = await context.newPage()
  await page.clock.install()
  return {
    page, site, start: () => page.goto(url),
    play: (slot, ...did) => page.evaluate(([slot, did]) => play(slot, ...did), [slot, did]),
    told: status => page.waitForFunction(status => window.told?.at(-1) === status, status),
    // As when someone switches to another tab or app, or comes back.
    look: away => page.evaluate(away => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: away })
      document.dispatchEvent(new Event('visibilitychange'))
    }, away),
    online: async () => Object.fromEntries((await ada.query(api.saves.pull, { game: 'riftwright', have: {} })).map(({ slot, data }) => [slot, JSON.parse(data)])),
  }
}
const until = async (what, done) => { for (let i = 0; i < 200; i++) { if (await done()) return; await new Promise(resolve => setTimeout(resolve, 20)) } assert.fail(`Waited too long for ${what}`) }

for (const [when, wake] of [
  ['after a while', page => page.clock.runFor(5 * 60_000)],
  ['once the device is back online', page => page.evaluate(() => dispatchEvent(new Event('online')))],
]) test(`sign-in that couldn’t load is tried again ${when}`, async t => {
  const { page, site, start, play, told, online } = await open(t)
  site.signInLoads = false
  await start()
  await told('offline')
  await play('1', 'a')
  site.signInLoads = true
  await wake(page)
  await told('saved')
  assert.deepEqual(await online(), { 1: ['a'] })
})

test('someone who was signed in stays so while Clerk can’t be reached, and is sent once it’s back', async t => {
  const { page, site, start, play, told, online } = await open(t)
  site.clerkAnswers = false
  await start()
  await told('offline')
  assert.equal(await page.evaluate(() => signedIn), true)
  await play('1', 'a')
  await page.evaluate(() => account.check())
  await told('offline')
  site.clerkAnswers = true
  await page.clock.runFor(5 * 60_000)
  await told('saved')
  assert.deepEqual([await page.evaluate(() => signedIn), await online()], [true, { 1: ['a'] }])
})

test('someone who signed out elsewhere while Clerk couldn’t be reached is signed out once it’s back', async t => {
  const { page, site, start, play, told, online } = await open(t)
  Object.assign(site, { clerkAnswers: false, user: null })
  await start()
  await told('offline')
  await play('1', 'a')
  site.clerkAnswers = true
  await page.evaluate(() => { account.check() })
  await page.waitForFunction(() => !signedIn)
  assert.deepEqual([await page.evaluate(() => [told.at(-1), localStorage.getItem('1')]), await online()], [[null, '["a"]'], {}])
})

test('an old cookie of someone else doesn’t decide whose saves are here while Clerk can’t be reached', async t => {
  const { page, site, start, told, online } = await open(t), notes = JSON.stringify({ user: 'ada', saves: {}, aside: {} })
  await page.addInitScript(notes => { if (!localStorage.length) Object.assign(localStorage, { 'old-cookie': 'ben', 'stay-put-account': notes, 1: '["a"]' }) }, notes)
  site.clerkAnswers = false
  await start()
  await told('offline')
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('stay-put-account'), localStorage.getItem('1')]), [notes, '["a"]'])
  site.clerkAnswers = true
  await page.evaluate(() => { account.check() })
  await told('saved')
  assert.deepEqual(await online(), { 1: ['a'] })
})

test('a device without a connection says so right away', async t => {
  const { page, site, start, told } = await open(t)
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }))
  site.signInLoads = false
  await start()
  await told('offline')
  assert.equal(await page.evaluate(() => told.includes('saving')), false)
})

test('what changed is sent when the player leaves, even while something else is being checked', async t => {
  const { page, site, start, play, told, look, online } = await open(t)
  await start()
  await told('saved')
  await play('1', 'a')
  await page.evaluate(() => account.check())
  await play('1', 'b')
  let carryOn
  site.hold = name => name === 'pull' && new Promise(resolve => { carryOn = resolve })
  await page.evaluate(() => { account.check() })
  await until('the check', () => carryOn)
  await look(true)
  await until('the save', async () => (await online())[1].length === 2)
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('stay-put-account')).saves[1].revision === 2)

  // The answer to the check is from before that save.
  carryOn()
  await told('saved')
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('1'), localStorage.getItem('2'), told.includes('asked')]), ['["a","b"]', null, false])
})

test('a store that never answers doesn’t stop later saves', async t => {
  const { page, site, start, play, told, online } = await open(t)
  await start()
  await told('saved')
  await play('1', 'a')
  let asked
  site.hold = () => { asked = true; return new Promise(() => {}) }
  await page.evaluate(() => { account.check() })
  await until('the check', () => asked)
  await page.clock.runFor(60_000)
  await told('offline')
  site.hold = null
  await page.clock.runFor(5 * 60_000)
  await told('saved')
  assert.deepEqual(await online(), { 1: ['a'] })
})

test('a large save still arrives when the tab closes', async t => {
  const { page, start, play, told, online } = await open(t), parts = Array.from({ length: 1500 }, (_, i) => ({ uid: Math.sin(i).toString(36).slice(3, 11), def: 'Kanone für Zoë', dura: Math.cos(i) }))
  await start()
  await told('saved')
  await play('1', ...parts)
  await page.close({ runBeforeUnload: true })
  await until('the save', async () => (await online())[1])
  assert.deepEqual(await online(), { 1: parts })
})
