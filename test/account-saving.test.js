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
window.at = slot => localStorage.getItem(slot)
window.play = (slot, ...did) => localStorage.setItem(slot, JSON.stringify([...JSON.parse(localStorage.getItem(slot) ?? '[]'), ...did]))
window.account = openAccount({
  id: 'riftwright', version: 1, idle: () => true, read: slot => localStorage.getItem(slot), describe: () => 'A save',
  write(slot, text) { if (text === null) localStorage.removeItem(slot); else localStorage.setItem(slot, text); return true },
  choose: async () => { told.push('asked') },
}, ({ signedIn, status }) => { window.signedIn = signedIn; told.push(status) })
</script>`

// Stands in for Clerk. When its server can't be reached it starts anyway, as whoever an old cookie names.
const CLERK = `const sessionOf = id => id && { id, getToken: async () => 'pass', lastActiveToken: { getRawString: () => 'pass' } }
const listeners = []
const start = id => { Object.assign(Clerk, { session: sessionOf(id), user: id && { id } }); listeners.forEach(tell => tell()) }
const ask = async () => {
  const answer = await fetch('/clerk/client')
  if (!answer.ok) throw new Error('Clerk is out of reach.')
  const id = await answer.json()
  Clerk.client = { lastActiveSessionId: id, signedInSessions: id ? [sessionOf(id)] : [] }
  return id
}
window.Clerk = {
  addListener: tell => listeners.push(tell), signOut: async () => { if (!(await fetch('/clerk/sign-out')).ok) throw new Error('Clerk is out of reach.'); start(null) },
  setActive: async ({ session }) => start(session),
  load: () => ask().then(id => { start(id); Clerk.status = 'ready' }, () => { start(localStorage.getItem('old-cookie')); Clerk.status = 'degraded' }),
  __internal_reloadInitialResources: async () => { if (await ask() !== Clerk.user?.id) start(null) },
}`

// Any other page of ours, such as the account page.
const PAGE = `<!DOCTYPE html><title>Another page</title><script type="module">import { followUser, noteDeleted, openSession } from '/account/session.js'; await followUser(() => {}); window.signOut = async () => (await openSession()).signOut(() => {}); window.noteDeleted = noteDeleted</script>`

// The real script in a real browser, with the real store behind it. `site` can make things go wrong.
async function open(t) {
  const ada = convexTest(schema, modules).withIdentity({ subject: 'ada' })
  const site = { signInLoads: true, clerkAnswers: true, user: 'ada', hold: null }
  const server = createServer(async (request, response) => {
    const send = (body, type) => response.writeHead(200, { 'content-type': type, 'access-control-allow-origin': '*' }).end(body), { pathname } = new URL(request.url, 'http://localhost')
    if (pathname === '/') return send(GAME, 'text/html')
    if (pathname === '/other') return send(PAGE, 'text/html')
    if (/^\/clerk\/(client|sign-out)$/.test(pathname)) {
      if (!site.clerkAnswers) return response.writeHead(500).end()
      if (pathname.endsWith('out')) site.user = null
      // This is the same after signing out as after a sign-in that ran out.
      response.setHeader('set-cookie', `__client_uat=${site.user ? 1 : 0}; path=/`)
      return send(JSON.stringify(site.user), 'application/json')
    }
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
    page, site, start: () => page.goto(url), tab: async path => { const tab = await context.newPage(); await tab.goto(url + path); return tab },
    // What is in the first slot, and what the game can say about that.
    shown: async (expected, tab = page) => { await until(`${expected}`, async () => `${await tab.evaluate(() => [window.at?.('1'), window.account?.left()])}` === `${expected}`) },
    signIn: user => { site.user = user; return context.addCookies([{ name: '__client_uat', value: '1', url }]) },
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

const SIGN_OUT = async page => { await page.waitForFunction(() => window.signOut); await page.evaluate(() => signOut()) }
for (const [where, signOut] of [
  ['in the game', async ({ page }) => page.evaluate(() => Clerk.signOut(() => {}))],
  ['in another tab', async ({ tab, look }) => { await SIGN_OUT(await tab('other')); await look(true); await look(false) }],
  ['somewhere else while the game was closed', async ({ page, tab }) => { const other = await tab('other'); await page.goto('about:blank'); await SIGN_OUT(other) }],
]) test(`signing out ${where} hides the save until its player is back`, async t => {
  const game = await open(t), { page, start, play, told, look, shown, signIn, online } = game
  await start()
  await told('saved')
  await play('1', 'a')
  await page.evaluate(() => account.check())
  await play('1', 'b')
  await signOut(game)
  if (page.url() === 'about:blank') await start()
  await shown([null, 'out'])
  await play('1', 'guest')
  await start()
  await shown(['["guest"]', 'out'])

  await signIn('ada')
  await start()
  await shown(['["a","b"]', 'ended'])
  await told('saved')
  assert.deepEqual(await online(), { 1: ['a', 'b'], 2: ['guest'] })
})

test('a player whose sign-in ran out keeps their save on screen, also the next time', async t => {
  const { page, site, start, play, told, shown, signIn, online } = await open(t)
  await start()
  await told('saved')
  site.user = null
  for (const did of ['a', 'b']) {
    await start()
    await page.waitForFunction(() => window.signedIn === false || !document.cookie.includes('__client_uat=1'))
    await play('1', did)
  }
  await shown(['["a","b"]', 'ended'])
  await signIn('ada')
  await start()
  await told('saved')
  assert.deepEqual(await online(), { 1: ['a', 'b'] })
})

test('someone who can’t be signed out is still signed in', async t => {
  const { page, site, start, play, told, shown } = await open(t)
  await start()
  await told('saved')
  await play('1', 'a')
  site.clerkAnswers = false
  await assert.rejects(page.evaluate(() => Clerk.signOut(() => {})))
  await page.evaluate(() => account.check())
  await shown(['["a"]', 'ended'])
  site.user = null
  await start()
  await shown(['["a"]', 'ended'])
})

test('someone else who signed in elsewhere since then doesn’t see the save, even once their sign-in ran out', async t => {
  const { page, site, start, play, told, shown, signIn, tab } = await open(t)
  await start()
  await told('saved')
  await play('1', 'a')
  await page.goto('about:blank')
  await signIn('ben')
  const other = await tab('other')
  await other.waitForFunction(() => window.signOut)
  await other.close()
  Object.assign(site, { user: null })
  await start()
  await shown([null, 'out'])
})

test('what every stayputgames.com address gets never says who signed in', async t => {
  const { page, start, told, tab } = await open(t)
  await start()
  await told('saved')
  await SIGN_OUT(await tab('other'))
  assert.match(await page.evaluate(() => document.cookie.split('; ').filter(cookie => cookie.startsWith('stay-put')).join()), /^stay-put-hands=\d+$/)
})

test('the save of an account that was deleted while the game was closed joins whoever signs in next', async t => {
  const { page, start, play, told, shown, signIn, tab, site } = await open(t)
  await start()
  await told('saved')
  await play('1', 'a')
  await page.goto('about:blank')
  const other = await tab('other')
  await other.waitForFunction(() => window.noteDeleted)
  await other.evaluate(() => noteDeleted('ada'))
  site.user = null
  await start()
  await shown(['["a"]', null])
  await signIn('new')
  await start()
  await told('saved')
  await shown(['["a"]', 'ended'])
})

test('two open tabs agree on whose save is on screen', async t => {
  const { page, start, play, told, shown, tab } = await open(t)
  await start()
  await told('saved')
  await play('1', 'a')
  const other = await tab('')
  await other.waitForFunction(() => window.told?.at(-1) === 'saved')
  await page.evaluate(() => Clerk.signOut(() => {}))
  await shown([null, 'out'])
  await other.evaluate(() => dispatchEvent(new Event('focus')))
  await shown([null, 'out'], other)
  await other.evaluate(() => play('1', 'guest'))
  await page.evaluate(() => account.check())
  await shown(['["guest"]', 'out'])
})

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
