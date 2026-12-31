import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { convexTest } from 'convex-test'
import { chromium } from 'playwright'
import { api } from '../convex/_generated/api.js'
import schema from '../convex/schema.js'
import { TERMS } from '../public/account/terms.js'

const modules = { '../convex/_generated/api.js': () => import('../convex/_generated/api.js'), '../convex/saves.js': () => import('../convex/saves.js'), '../convex/holidays.js': () => import('../convex/holidays.js') }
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
      const { path, args } = request.postDataJSON(), [part, name] = path.split(':'), value = await ada[pathname.endsWith('query') ? 'query' : 'mutation'](api[part][name], args)
      return route.fulfill({ json: { status: 'success', value }, headers: { 'access-control-allow-origin': '*' } })
    }
    if (hostname !== new URL(site).hostname) return route.abort()
    if (port === '7000') return route.fulfill({ body: GAME, contentType: 'text/html; charset=utf-8' })
    const file = /^\/(account|sign-in|admin|admin\/(workbench|workbench\/keyboard|holidays))$/.test(pathname) ? `${pathname}/index.html` : pathname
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
  const site = 'https://www.stayputgames.com', paths = ['/admin', '/admin/workbench', '/admin/workbench/keyboard', '/admin/holidays']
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

// The days before and after each holiday that the store has.
const DAYS = { 'new-year': [2, 2], valentines: [2, 0], 'st-patricks': [2, 0], easter: [7, 1], perseids: [2, 2], halloween: [14, 1], thanksgiving: [3, 3], christmas: [24, 1] }
// The holidays page with a pointer that drags one side of a holiday to a number of days. `unset` is a holiday that the store has no days for.
async function openHolidays(t, now, { unset, ...options } = {}) {
  const site = await open(t, { site: 'https://www.stayputgames.com', roles: ['admin'], ...options }), { page, ada } = site
  await page.clock.setFixedTime(new Date(now))
  for (const [holiday, [before, after]] of Object.entries(DAYS)) if (holiday !== unset) await ada.mutation(api.holidays.change, { holiday, before, after })
  await site.start('/admin/holidays')
  const row = name => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: new RegExp(`^${name}( On now)?$`) }) })
  const place = async (label, days) => {
    const slider = page.getByLabel(label)
    await slider.evaluate(element => element.scrollIntoView({ block: 'center' }))
    const { x, y, width, height } = await slider.boundingBox(), out = (days - .5) / 30 * width
    return [label.startsWith('Days before') ? x + width - out : x + out, y + height / 2]
  }
  const drag = async (label, from, to) => {
    await page.mouse.move(...await place(label, from))
    await page.mouse.down()
    await page.mouse.move(...await place(label, to), { steps: 4 })
  }
  const text = async name => (await row(name).innerText()).replace(/\s+/g, ' ').replace(/ Days before .* Days after \S+( Year| Easter)?/, '').trim()
  return { ...site, row, place, drag, text, saved: async holiday => { const days = (await ada.query(api.holidays.settings, {}))[holiday]; return days && [days.before, days.after] } }
}

test('an admin sees every holiday from January to December', async t => {
  const { page, row, text, accessible } = await openHolidays(t, '2027-12-31T18:00Z')
  await row('New Year').waitFor()
  assert.deepEqual(await page.getByRole('listitem').getByRole('heading').evaluateAll(all => all.map(({ firstChild }) => firstChild.textContent)), [
    'New Year', 'Valentine’s Day', 'St. Patrick’s Day', 'Western Easter', 'Perseid meteor shower', 'Halloween', 'US Thanksgiving', 'Christmas'])
  assert.equal(await text('New Year'), 'New Year On now Sat, Jan 1, 2028 Dec 30 – Jan 3, 5 days')
  assert.equal(await text('Western Easter'), 'Western Easter Sun, Apr 16, 2028 Apr 9 – 17, 9 days')
  await accessible('holidays')
})

test('dragging the dots sets how many days a holiday lasts', async t => {
  const { page, place, drag, text, saved, accessible } = await openHolidays(t, '2027-06-01T18:00Z')
  const tops = () => page.getByRole('listitem').evaluateAll(all => all.map(item => item.getBoundingClientRect().top + scrollY))
  await place('Days after Christmas', 1)
  const before = await tops()
  await drag('Days after Christmas', 1, 8)
  assert.match(await text('Christmas'), /Dec 1 – Jan 2, 33 days Overlaps New Year, Dec 30 – Jan 2\.$/)
  assert.match(await text('New Year'), /Overlaps Christmas, Dec 30 – Jan 2\.$/)
  await page.mouse.move(...await place('Days after Christmas', 30))
  assert.match(await text('Christmas'), /Overlaps New Year, Dec 30 – Jan 3\.$/)
  assert.deepEqual(await tops(), before, 'nothing moves')
  assert.deepEqual(await saved('christmas'), [24, 1], 'nothing is saved before letting go')
  await page.mouse.move(...await place('Days after Christmas', 8))
  await page.mouse.up()
  await page.getByText('Saved. Christmas is Dec 1 – Jan 2.').waitFor()
  assert.deepEqual(await saved('christmas'), [24, 8])
  await accessible('saved')
  await page.getByRole('button', { name: 'Undo' }).press('Enter')
  await page.getByText('Undone. Christmas is Dec 1 – 26.').waitFor()
  assert.deepEqual(await saved('christmas'), [24, 1])
  assert.equal(await page.evaluate(() => document.activeElement.id), 'christmas-after')

  // Back to the square is zero, and so is anything on its other side.
  await drag('Days before Western Easter', 7, -4)
  await page.mouse.up()
  await page.getByText('Saved. Western Easter is Apr 16 – 17.').waitFor()
  assert.deepEqual(await saved('easter'), [0, 1])
})

test('a holiday that was never set is off until its days are', async t => {
  const { page, drag, text, saved, accessible } = await openHolidays(t, '2027-10-31T18:00Z', { unset: 'halloween' })
  await page.getByRole('heading', { name: 'Halloween' }).waitFor()
  assert.equal(await text('Halloween'), 'Halloween Sun, Oct 31, 2027 Off until you set it')
  await accessible('never set')
  await drag('Days before Halloween', 0, 3)
  await page.mouse.up()
  await page.getByText('Saved. Halloween is Oct 28 – 31.').waitFor()
  assert.deepEqual(await saved('halloween'), [3, 0])
  assert.match(await text('Halloween'), /^Halloween On now Sun, Oct 31, 2027 Oct 28 – 31, 4 days/)
})

test('the days can be set with the keyboard', async t => {
  const { page, saved } = await openHolidays(t, '2027-06-01T18:00Z')
  const slider = page.getByLabel('Days before Halloween')
  await slider.focus()
  // The days before are on the left, so that is where more of them are.
  for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowRight']) await page.keyboard.press(key)
  await page.getByText('Saved. Halloween is Oct 16 – Nov 1.').waitFor()
  assert.deepEqual(await saved('halloween'), [15, 1])
  await page.keyboard.press('Home')
  await page.keyboard.press('Tab')
  await page.getByText('Saved. Halloween is Oct 31 – Nov 1.').waitFor()
})

test('a finger drags the dots sideways and scrolls the page up and down', async t => {
  const { page, place, saved } = await openHolidays(t, '2027-06-01T18:00Z')
  const fingers = await page.context().newCDPSession(page), touch = (type, ...at) => fingers.send('Input.dispatchTouchEvent', { type, touchPoints: at.length ? [{ x: at[0], y: at[1] }] : [] })
  await fingers.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  const [x, y] = await place('Days after Western Easter', 20), scrolled = await page.evaluate(() => scrollY)
  await touch('touchStart', x, y)
  for (let i = 1; i <= 10; i++) await touch('touchMove', x, y - i * 15)
  await touch('touchEnd')
  await page.waitForFunction(before => scrollY > before + 50, scrolled)
  assert.equal(await page.getByLabel('Days after Western Easter').inputValue(), '1')

  const [from, height] = await place('Days after Western Easter', 1), [to] = await place('Days after Western Easter', 10)
  await touch('touchStart', from, height)
  for (let i = 1; i <= 10; i++) await touch('touchMove', from + (to - from) * i / 10, height)
  await touch('touchEnd')
  await page.getByText('Saved. Western Easter').waitFor()
  assert.deepEqual(await saved('easter'), [7, 10])
})

test('the holidays page says when the store can’t be reached, and when a change isn’t saved', async t => {
  const { page, drag, text, saved, accessible } = await openHolidays(t, '2027-06-01T18:00Z')
  await page.getByRole('heading', { name: 'Halloween' }).waitFor()
  await page.route('**/api/query', route => route.abort())
  await page.reload()
  // Without the store, nobody can be told apart from an admin either, so this is a copy on this computer.
  const local = await open(t, { signedIn: false })
  await local.page.route('**/api/query', route => route.abort())
  await local.start('/admin/holidays')
  await local.page.getByText('The holidays could not load.').waitFor()
  await local.accessible('without the store')
  await local.page.unroute('**/api/query')
  await local.page.getByRole('button', { name: 'Try again' }).click()
  await local.page.getByRole('heading', { name: 'Halloween' }).waitFor()

  await page.unroute('**/api/query')
  await page.reload()
  await page.getByRole('heading', { name: 'Halloween' }).waitFor()
  await page.route('**/api/mutation', route => route.abort())
  await drag('Days after Halloween', 1, 5)
  await page.mouse.up()
  await page.getByText('Halloween is not saved. Check your connection.').waitFor()
  assert.match(await text('Halloween'), /Not saved\./)
  await accessible('not saved')
  await page.unroute('**/api/mutation')
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.getByText('Saved. Halloween').waitFor()
  assert.deepEqual(await saved('halloween'), [14, 5])
})
