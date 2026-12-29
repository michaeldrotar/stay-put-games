import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { convexTest } from 'convex-test'
import { chromium } from 'playwright'
import { api } from '../convex/_generated/api.js'
import schema from '../convex/schema.js'
import { TERMS } from '../public/account/terms.js'

const modules = { '../convex/_generated/api.js': () => import('../convex/_generated/api.js'), '../convex/saves.js': () => import('../convex/saves.js') }
const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const TYPES = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', css: 'text/css' }
const GAME = `<!DOCTYPE html><html lang="en"><title>A game</title><meta name="viewport" content="width=device-width"><style>body { margin: 0 } main button, button { color: red; font: 40px serif; min-height: 90px; background: lime }</style>
<link rel="stylesheet" href="http://localhost/header/header.css"><script async type="module" src="http://localhost/header/header.js"></script>
<stay-put-header role="navigation" aria-label="Stay Put Games"><a href="http://localhost/">Stay Put Games</a><button type="button" slot="menu" onclick="document.title = 'Pressed'">Change player name</button></stay-put-header><main><h1>Hello</h1></main></html>`

// The page with the real store behind it, and a stand-in for Clerk that signs in at once and remembers it in a cookie, as Clerk does.
// `joined` is when they made their account and agreed to the terms there.
async function open(t, { signedIn = true, joined = '2027-01-01', site = 'http://localhost', roles } = {}) {
  const ada = convexTest(schema, modules).withIdentity({ subject: 'ada', roles })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 700 }, reducedMotion: 'reduce' })
  if (signedIn) await page.context().addCookies([{ name: '__client_uat', value: '1', domain: new URL(site).hostname, path: '/' }])
  await page.route('**/*', async (route, request) => {
    const { hostname, port, pathname } = new URL(request.url())
    if (/(^clerk\.stayputgames\.com|clerk\.accounts\.dev)$/.test(hostname)) return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: pathname.includes('clerk-js') ? `
      const listeners = [], set = user => { document.cookie = '__client_uat=' + (user ? 1 : 0) + ';path=/'; Clerk.user = user; Clerk.session = user && { getToken: async () => 'pass' }; listeners.forEach(tell => tell()) }
      const ada = { id: 'ada', legalAcceptedAt: ${joined && `new Date('${joined}')`}, primaryEmailAddress: { emailAddress: 'ada@example.com' }, delete: async () => set(null) }
      window.Clerk = { user: null, session: null, load: async () => { if (/__client_uat=1/.test(document.cookie)) set(ada) }, addListener: tell => listeners.push(tell), mountSignIn: form => { const go = document.createElement('button'); go.textContent = 'Continue'; go.onclick = () => set(ada); form.append(go) }, signOut: async then => { set(null); then() } }` : '' })
    if (port === '3230' || hostname.endsWith('.convex.cloud')) {
      if (request.method() === 'OPTIONS') return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
      const { path, args } = request.postDataJSON(), value = await ada[pathname.endsWith('query') ? 'query' : 'mutation'](api.saves[path.split(':')[1]], args)
      return route.fulfill({ json: { status: 'success', value }, headers: { 'access-control-allow-origin': '*' } })
    }
    if (hostname !== new URL(site).hostname) return route.abort()
    if (port === '7000') return route.fulfill({ body: GAME, contentType: 'text/html; charset=utf-8' })
    const file = /^\/(account|sign-in|admin|admin\/workbench)$/.test(pathname) ? `${pathname}/index.html` : pathname
    return route.fulfill({ body: await readFile(new URL(`../public${file}`, import.meta.url)), contentType: TYPES[file.split('.').pop()] ?? 'application/octet-stream', headers: { 'access-control-allow-origin': '*' } })
  })
  const save = (slot, data, base = 0, extra = {}) => ada.mutation(api.saves.push, { game: 'riftwright', slot, data, version: 1, note: data, base, ...extra })
  const accessible = async state => {
    await page.evaluate(axe)
    assert.deepEqual((await page.evaluate(() => window.axe.run())).violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)]), [], state)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${state} fits`)
  }
  return { page, ada, save, accessible, start: (path = '/account') => page.goto(`${site}${path}`) }
}

test('a guest can sign in and out', async t => {
  const { page, start, accessible } = await open(t, { signedIn: false })
  await start()
  const button = page.getByRole('button', { name: 'Sign in or make an account' })
  await button.waitFor()
  await accessible('signed out')
  await button.click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByText('Signed in as ada@example.com.').waitFor()
  await page.getByText('Nothing yet.').waitFor()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByText('You’re signed out.').waitFor()
  assert.ok(await button.isVisible())
})

test('a player can restore, download and delete saves', async t => {
  const { page, ada, save, start, accessible } = await open(t)
  await save('1', 'First')
  await save('1', 'Second', 1, { chosen: true })
  await start()
  await page.getByText('Earlier copies (1)').click()
  await accessible('with saves')

  await page.getByRole('button', { name: 'Restore First' }).click()
  await page.getByText('Restored.').waitFor()
  const current = async () => (await ada.query(api.saves.all, {})).saves.map(({ note }) => note)
  assert.deepEqual(await current(), ['First'])

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download First' }).click()])
  assert.equal(await readFile(await file.path(), 'utf8'), 'First')

  const remove = page.getByRole('button', { name: 'Delete First' })
  await remove.click()
  await accessible('asking')
  await page.getByRole('button', { name: 'Keep it' }).click()
  assert.deepEqual(await current(), ['First'])
  await remove.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByText('Nothing yet.').waitFor()
  assert.deepEqual(await ada.query(api.saves.all, {}), { saves: [], copies: [] })
})

test('deleting the account deletes its saves', async t => {
  const { page, ada, save, start } = await open(t)
  await save('1', 'First')
  await start()
  await page.getByRole('button', { name: 'Delete account' }).click()
  await page.getByRole('button', { name: 'Delete everything' }).click()
  await page.getByText('Your account and everything in it is deleted.').waitFor()
  assert.deepEqual((await ada.query(api.saves.all, {})).saves, [])
})

test('signing in from a game’s strip comes back to the game', async t => {
  const { page, accessible } = await open(t, { signedIn: false }), game = 'http://localhost:7000/maps?by=ada'
  const studio = () => page.screenshot({ clip: { x: 0, y: 0, width: 150, height: 32 } })
  await page.route('**/header.js', route => route.abort())
  await page.goto(game)
  const before = await studio()
  await page.unroute('**/header.js')
  await page.goto(game)
  const enter = page.getByRole('link', { name: 'Sign in' })
  await enter.waitFor()
  assert.ok(before.equals(await studio()), 'the way to the studio looks the same with sign-in beside it')
  await accessible('signed out of the strip')
  await enter.click()
  await page.getByRole('button', { name: 'Continue' }).waitFor()
  await accessible('sign-in page')
  assert.equal(await page.getByRole('link', { name: 'Not now' }).getAttribute('href'), game)
  await page.getByRole('button', { name: 'Continue' }).click()

  await page.waitForURL(game)
  const who = page.getByRole('button', { name: 'Account' })
  await who.click()
  await page.getByText('ada@example.com').waitFor()
  const own = page.getByRole('button', { name: 'Change player name' })
  assert.ok(await own.isVisible())
  await accessible('menu')
  // The game's own item looks like the others, whatever its styles are, and closes the menu.
  const looks = button => button.evaluate(it => { const { color, fontSize, fontWeight, paddingLeft, minHeight, backgroundColor } = getComputedStyle(it); return { color, fontSize, fontWeight, paddingLeft, minHeight, backgroundColor } })
  assert.deepEqual(await looks(own), await looks(page.getByRole('button', { name: 'Sign out' })))
  await own.click()
  assert.ok(await own.isHidden())
  assert.equal(await page.title(), 'Pressed')
  await who.click()
  assert.equal(await page.getByRole('link', { name: 'Your account' }).getAttribute('href'), 'http://localhost/account')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await enter.waitFor()
  assert.ok(await who.isHidden())
})

test('whoever has not agreed to the current terms is asked when they sign in', async t => {
  const { page, ada, accessible } = await open(t, { signedIn: false, joined: null }), game = 'http://localhost:7000/maps'
  const signIn = async () => {
    await page.goto(`http://localhost/sign-in?back=${encodeURIComponent(game)}`)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('heading', { name: 'Do you agree to our terms?' }).waitFor()
  }
  await signIn()
  await accessible('asking to agree')
  await page.getByRole('link', { name: 'Not now' }).click()
  await page.waitForURL(game)
  assert.equal(await ada.query(api.saves.agreement, {}), null)

  await page.context().clearCookies()
  await signIn()
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.waitForURL(game)
  assert.equal(await ada.query(api.saves.agreement, {}), TERMS)
})

test('agreeing while making an account counts, unless the terms are newer', async t => {
  for (const [joined, version] of [['2027-01-01', TERMS], ['2026-12-01', null]]) {
    const { page, ada, start, accessible } = await open(t, { joined }), ask = page.getByRole('button', { name: 'I agree' })
    await start()
    await page.getByText('Nothing yet.').waitFor()
    if (version) { await page.waitForTimeout(300); assert.ok(await ask.isHidden()) }
    else await ask.waitFor()
    assert.equal(await ada.query(api.saves.agreement, {}), version)
    if (version) continue
    await accessible('asking on the account page')
    await ask.click()
    await page.getByText('Thanks!').waitFor()
    assert.ok(await ask.isHidden())
    assert.equal(await ada.query(api.saves.agreement, {}), TERMS)
  }
})

test('sign-in never sends people to someone else’s site', async t => {
  const { page } = await open(t)
  for (const back of ['https://example.com/', 'http://localhost.example.com/', 'javascript:alert(1)', 'nonsense']) {
    await page.goto(`http://localhost/sign-in?back=${encodeURIComponent(back)}`)
    await page.waitForURL('http://localhost/account')
  }
})

test('the admin pages are only there for an admin, and on this computer', async t => {
  const site = 'https://www.stayputgames.com', paths = ['/admin', '/admin/workbench']
  const guest = await open(t, { signedIn: false, site }), player = await open(t, { site }), admin = await open(t, { site, roles: ['admin'] }), local = await open(t, { signedIn: false })
  const nothing = async ({ page }) => {
    await page.getByText('The page could not be found').waitFor()
    assert.equal(await page.locator('body').innerText(), 'The page could not be found\n\nNOT_FOUND')
    assert.equal(await page.title(), '')
  }
  for (const visitor of [guest, player]) for (const path of paths) {
    await visitor.start(path)
    await nothing(visitor)
  }

  for (const visitor of [local, admin]) {
    await visitor.start('/admin')
    await visitor.page.getByRole('heading', { name: 'Games' }).waitFor()
    await visitor.accessible('open')
    await visitor.start('/admin/workbench')
    await visitor.page.getByText('Frame 0').waitFor()
  }
  await admin.page.evaluate(() => window.Clerk.signOut(() => {}))
  await nothing(admin)
})
