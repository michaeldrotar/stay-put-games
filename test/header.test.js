import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
// Styles that a game might have, and that should not reach the strip
const HOSTILE = '* { letter-spacing: 3px; box-shadow: 0 0 9px red } a, a:hover, nav a, main a { display: inline; padding: 40px; color: red; font: 60px serif; text-decoration: underline } a::before { content: "!"; background: red }'
const page = css => `<!DOCTYPE html><html lang="en"><title>A game</title><meta name="viewport" content="width=device-width">
<style>body { margin: 0 } main { height: 3000px } ${css}</style><link rel="stylesheet" href="https://www.stayputgames.com/header/header.css">
<stay-put-header role="navigation" aria-label="Stay Put Games"><a href="https://www.stayputgames.com/">Stay Put Games</a></stay-put-header><main><h1>Hello</h1></main></html>`

let browser
before(async () => { browser = await chromium.launch() })
after(() => browser.close())

async function open({ css = '', width = 1280 } = {}) {
  const tab = await browser.newPage({ viewport: { width, height: 700 }, reducedMotion: 'reduce' })
  await tab.route('**/*', route => new URL(route.request().url()).pathname === '/header/header.css'
    ? route.fulfill({ contentType: 'text/css', body: readFileSync('public/header/header.css') })
    : route.fulfill({ contentType: 'text/html; charset=utf-8', body: page(css) }))
  await tab.goto('http://game.test/')
  return tab
}
const strip = { x: 0, y: 0, width: 300, height: 32 }

test('looks the same whatever the game’s styles are', async () => {
  const plain = await open(), hostile = await open({ css: HOSTILE })
  assert.ok((await plain.screenshot({ clip: strip })).equals(await hostile.screenshot({ clip: strip })))
})

test('shows the house beside the name', async () => {
  const tab = await open()
  const before = await tab.screenshot({ clip: { x: 16, y: 6, width: 16, height: 18 } })
  await tab.addStyleTag({ content: 'stay-put-header:not(#_) > a[href][href]::before { visibility: hidden }' })
  assert.ok(!before.equals(await tab.screenshot({ clip: { x: 16, y: 6, width: 16, height: 18 } })))
})

test('stays at the top of the page', async () => {
  const tab = await open()
  const before = await tab.screenshot({ clip: strip })
  await tab.evaluate(() => scrollTo(0, 1000))
  assert.ok(before.equals(await tab.screenshot({ clip: strip })))
})

test('fits a narrow phone, is big enough to press and passes axe', async () => {
  const tab = await open({ width: 320 })
  const { width, height } = await tab.getByRole('link', { name: 'Stay Put Games' }).boundingBox()
  assert.ok(width >= 44 && height >= 44)
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await tab.addScriptTag({ path: axe })
  assert.deepEqual((await tab.evaluate(() => axe.run())).violations.map(({ id }) => id), [])
})

// A page with the real scripts. `breaks` says which requests fail, and `clerk` is what stands in for Clerk.
async function signInPage(t, { breaks = () => false, clerk = '' } = {}) {
  const context = await browser.newContext(), tab = await context.newPage()
  t.after(() => context.close())
  await tab.route('**/*', route => {
    const { hostname, pathname } = new URL(route.request().url())
    if (breaks(hostname + pathname)) return route.abort()
    if (hostname.includes('clerk')) return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: clerk })
    return pathname === '/'
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: `${page('')}<script type="module" src="/header/header.js"></script>` })
      : route.fulfill({ contentType: pathname.endsWith('.js') ? 'text/javascript' : 'text/css', body: readFileSync(`public${pathname}`) })
  })
  return { context, tab, enter: tab.getByRole('link', { name: 'Sign in' }) }
}

test('leaves alone what a game’s saves need to stay in step with the account', async t => {
  const { tab, enter } = await signInPage(t), notes = JSON.stringify({ user: 'ada', saves: {}, aside: { ben: { saves: {}, data: { 1: 'ben’s' } } } })
  await tab.addInitScript(text => localStorage.setItem('stay-put-account', text), notes)
  await tab.goto('http://localhost/')
  await enter.waitFor()
  assert.equal(await tab.evaluate(() => localStorage.getItem('stay-put-account')), notes)
})

test('keeps the name of someone who was signed in until Clerk says otherwise', async t => {
  let reachable = false
  const { context, tab, enter } = await signInPage(t, { breaks: url => !reachable && url.includes('clerk'), clerk: 'window.Clerk = { user: null, load: async () => {}, addListener() {} }' })
  await context.addCookies([{ name: '__client_uat', value: '1', url: 'http://localhost/' }])
  await tab.addInitScript(() => localStorage.setItem('stay-put-player', '{"name":"Ada"}'))
  await tab.clock.install()
  const failed = tab.waitForEvent('requestfailed')
  await tab.goto('http://localhost/')
  await failed
  await tab.clock.runFor(1000)
  assert.deepEqual([await tab.getByRole('button', { name: 'Ada' }).isVisible(), await enter.isVisible()], [true, false])
  reachable = true
  await tab.clock.runFor(60_000)
  await enter.waitFor()
})

for (const [when, wake] of [
  ['after a while', tab => tab.clock.runFor(60_000)],
  ['once the device is back online', tab => tab.evaluate(() => dispatchEvent(new Event('online')))],
]) test(`shows the way to sign in by itself ${when}, when it couldn’t load at first`, async t => {
  let down = true
  const { tab, enter } = await signInPage(t, { breaks: url => down && url.includes('/account/') })
  await tab.clock.install()
  const failed = tab.waitForEvent('requestfailed')
  await tab.goto('http://localhost/')
  await failed
  await tab.clock.runFor(1000)
  assert.equal(await enter.count(), 0)
  down = false
  await wake(tab)
  await enter.waitFor()
})

// WebKit could otherwise never load sign-in again on that page.
test('only needs one file to show the way to sign in', async t => {
  const { tab, enter } = await signInPage(t, { breaks: url => /\/account\/(?!session\.js)/.test(url) })
  await tab.goto('http://localhost/')
  await enter.waitFor()
})
