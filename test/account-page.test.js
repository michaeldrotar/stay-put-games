import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { convexTest } from 'convex-test'
import { chromium } from 'playwright'
import { api } from '../convex/_generated/api.js'
import schema from '../convex/schema.js'

const modules = { '../convex/_generated/api.js': () => import('../convex/_generated/api.js'), '../convex/saves.js': () => import('../convex/saves.js') }
const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const TYPES = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml' }

// The page with the real store behind it, and a stand-in for Clerk that signs in at once.
async function open(t, { signedIn = true } = {}) {
  const ada = convexTest(schema, modules).withIdentity({ subject: 'ada' })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 700 }, reducedMotion: 'reduce' })
  await page.route('**/*', async (route, request) => {
    const { hostname, port, pathname } = new URL(request.url())
    if (hostname.endsWith('clerk.accounts.dev')) return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: pathname.includes('clerk-js') ? `
      const listeners = [], set = user => { Clerk.user = user; Clerk.session = user && { getToken: async () => 'pass' }; listeners.forEach(tell => tell()) }
      const ada = { id: 'ada', primaryEmailAddress: { emailAddress: 'ada@example.com' }, delete: async () => set(null) }
      window.Clerk = { user: null, session: null, load: async () => ${signedIn} && set(ada), addListener: tell => listeners.push(tell), openSignIn: () => set(ada), signOut: async then => { set(null); then() } }` : '' })
    if (port === '3230') {
      if (request.method() === 'OPTIONS') return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
      const { path, args } = request.postDataJSON(), value = await ada[pathname.endsWith('query') ? 'query' : 'mutation'](api.saves[path.split(':')[1]], args)
      return route.fulfill({ json: { status: 'success', value }, headers: { 'access-control-allow-origin': '*' } })
    }
    if (hostname !== 'localhost') return route.abort()
    const file = pathname === '/account' ? '/account/index.html' : pathname
    return route.fulfill({ body: await readFile(new URL(`../public${file}`, import.meta.url)), contentType: TYPES[file.split('.').pop()] ?? 'application/octet-stream' })
  })
  const save = (slot, data, base = 0, extra = {}) => ada.mutation(api.saves.push, { game: 'riftwright', slot, data, version: 1, note: data, base, ...extra })
  const accessible = async state => {
    await page.evaluate(axe)
    assert.deepEqual((await page.evaluate(() => window.axe.run())).violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)]), [], state)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${state} fits`)
  }
  return { page, ada, save, accessible, start: () => page.goto('http://localhost/account') }
}

test('a guest can sign in and out', async t => {
  const { page, start, accessible } = await open(t, { signedIn: false })
  await start()
  const button = page.getByRole('button', { name: 'Sign in or make an account' })
  await button.waitFor()
  await accessible('signed out')
  await button.click()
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
