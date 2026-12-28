import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const SCRIPT = readFileSync(new URL('../public/count.js', import.meta.url), 'utf8')

/** Opens a page in a pretend browser and collects what it sends. */
function open(address, { referrer = '', browser = {}, stored = {}, ids = {} } = {}) {
  const sent = [], listeners = {}
  const listen = (type, listener) => (listeners[type] ??= []).push(listener)
  const url = new URL(address), storage = new Map(Object.entries(stored))
  let now = 1_800_000_000_000
  const document = { referrer, hidden: false, addEventListener: listen, getElementById: id => ids[id] ?? null }
  runInNewContext(SCRIPT, {
    document, URL, URLSearchParams, Intl,
    location: { hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash, origin: url.origin },
    navigator: { userAgent: 'Mozilla/5.0 Chrome/159.0', ...browser },
    screen: { width: 1920, height: 1080 },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    Date: { now: () => now },
    addEventListener: listen,
    fetch: async (to, request) => { sent.push({ to, ...JSON.parse(request.body), credentials: request.credentials }) }
  })
  const fire = (type, event = {}) => listeners[type]?.forEach(listener => listener(event))
  return {
    sent, fire,
    wait(seconds) { now += seconds * 1000 },
    play(seconds) { for (let i = 0; i <= seconds; i++) { if (i) now += 1000; fire('pointermove') } },
    hide() { document.hidden = true; fire('visibilitychange') },
    return() { document.hidden = false; fire('visibilitychange') }
  }
}
const GAME = 'https://parallax.stayputgames.com/play'
const seconds = page => page.sent.filter(({ event }) => event === 'game_left').map(({ properties }) => properties.seconds)

test('a visit says which site and page it was, and where it came from', () => {
  const [visit, ...rest] = open('https://parallax.stayputgames.com/?utm_source=newsletter', { referrer: 'https://www.stayputgames.com/secret?q=1' }).sent
  assert.equal(rest.length, 0)
  assert.equal(visit.event, '$pageview')
  const { $host, $pathname, $referrer, $referring_domain, utm_source } = visit.properties
  assert.deepEqual({ $host, $pathname, $referrer, $referring_domain, utm_source }, {
    $host: 'parallax.stayputgames.com', $pathname: '/', $referrer: 'https://www.stayputgames.com/', $referring_domain: 'www.stayputgames.com', utm_source: 'newsletter'
  })
})

test('a save, an email address or a cookie never leaves with a visit', () => {
  const { sent } = open('https://parallax.stayputgames.com/?utm_campaign=ada@example.com&code=private#moved=private', { referrer: 'https://example.com/private' })
  assert.doesNotMatch(JSON.stringify(sent), /private|ada/)
  assert.equal(sent[0].credentials, 'omit')
})

test('coming back with the back button is another visit', () => {
  const page = open('https://www.stayputgames.com/')
  page.fire('pageshow', { persisted: false })
  assert.equal(page.sent.length, 1)
  page.fire('pageshow', { persisted: true })
  assert.equal(page.sent.length, 2)
})

for (const [who, address, options] of [
  ['a local copy', 'http://localhost:3000/'],
  ['a preview site', 'https://parallax-git-test.vercel.app/play'],
  ['a developer preview', `${GAME}?dev`],
  ['an automated browser', GAME, { browser: { webdriver: true } }],
  ['a crawler', GAME, { browser: { userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' } }],
  ['Do Not Track', GAME, { browser: { doNotTrack: '1' } }],
  ['Global Privacy Control', GAME, { browser: { globalPrivacyControl: true } }],
  ['someone who turned counting off', GAME, { stored: { uncounted: '1' } }]
]) test(`${who} sends nothing`, () => {
  const page = open(address, options)
  page.play(20)
  page.hide()
  assert.deepEqual(page.sent, [])
})

test('play time leaves out long pauses and time away', () => {
  const page = open(GAME)
  page.play(100)
  page.wait(600)
  page.play(20)
  page.hide()
  page.wait(3600)
  page.return()
  page.play(70)
  page.hide()
  assert.deepEqual(seconds(page), [150, 70])
})

test('switching tabs often is counted once a minute, and no time is lost', () => {
  const page = open(GAME)
  for (let i = 0; i < 13; i++) { page.play(10); page.hide(); page.return() }
  assert.deepEqual(seconds(page), [10, 60, 60])
})

test('a page that is not a game sends no play time', () => {
  const page = open('https://www.stayputgames.com/')
  page.play(100)
  page.hide()
  assert.equal(page.sent.length, 1)
})

test('the button on a privacy page turns counting off and on', () => {
  const clicks = [], ids = {
    counting: { hidden: true, querySelector: () => null, setAttribute() {}, addEventListener: (_, listener) => clicks.push(listener) },
    'counting-status': {}
  }
  const page = open('https://www.stayputgames.com/privacy', { ids })
  assert.equal(ids.counting.hidden, false)
  assert.equal(ids.counting.textContent, 'Turn counting off')
  clicks[0]()
  assert.equal(ids.counting.textContent, 'Turn counting on')
  page.fire('pageshow', { persisted: true })
  assert.equal(page.sent.length, 1)
  clicks[0]()
  page.fire('pageshow', { persisted: true })
  assert.equal(page.sent.length, 2)
})
