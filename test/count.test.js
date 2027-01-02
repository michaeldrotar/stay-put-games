import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const SCRIPT = readFileSync(new URL('../public/count.js', import.meta.url), 'utf8')

/** Opens a page in a pretend browser and collects what it sends. */
function open(address, { referrer = '', browser = {}, stored = {}, ids = {}, game = {}, cookie = '' } = {}) {
  const sent = [], listeners = {}, frames = [], timers = []
  const listen = (type, listener) => (listeners[type] ??= []).push(listener)
  const url = new URL(address), storage = new Map(Object.entries(stored))
  let now = 1_800_000_000_000
  const document = { referrer, cookie, hidden: false, addEventListener: listen, getElementById: id => ids[id] ?? null }
  const window = {
    ...game, document, URL, URLSearchParams, Intl,
    location: { hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash, origin: url.origin },
    navigator: { userAgent: 'Mozilla/5.0 Chrome/159.0', ...browser },
    screen: { width: 1920, height: 1080 },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    Date: { now: () => now },
    addEventListener: listen,
    requestAnimationFrame: draw => frames.push(draw),
    setTimeout: (run, after) => timers.push({ run, at: now + after }),
    fetch: async (to, request) => { sent.push({ to, ...JSON.parse(request.body), credentials: request.credentials }) }
  }
  window.window = window
  runInNewContext(SCRIPT, window)
  const fire = (type, event = {}) => listeners[type]?.forEach(listener => listener(event))
  /** Lets the browser draw for a while, and says how many of its frames the script asked for. */
  function draw(seconds, rate, playing = true) {
    let asked = 0
    for (let i = 0; i < seconds * rate; i++) {
      now += 1000 / rate
      if (playing && i % rate === 0) fire('pointermove', { pointerType: 'mouse' })
      for (const timer of timers.splice(0)) timer.at <= now ? timer.run() : timers.push(timer)
      const due = frames.splice(0)
      if (due.length) asked++
      due.forEach(frame => frame(now))
    }
    return asked
  }
  return {
    sent, fire, window,
    wait(seconds) { now += seconds * 1000 },
    play(seconds, type = 'pointermove', event = { pointerType: 'mouse' }) { for (let i = 0; i <= seconds; i++) { if (i) now += 1000; fire(type, event) } },
    draw,
    hide() { document.hidden = true; fire('visibilitychange') },
    return() { document.hidden = false; fire('visibilitychange') }
  }
}
const GAME = 'https://parallaxascension.stayputgames.com/play'
const events = (page, name) => page.sent.filter(({ event }) => event === name).map(({ properties }) => properties)
const seconds = page => events(page, 'game_left').map(({ seconds }) => seconds)

test('a visit says which site and page it was, and where it came from', () => {
  const [visit, ...rest] = open('https://parallaxascension.stayputgames.com/?utm_source=newsletter', { referrer: 'https://www.stayputgames.com/secret?q=1' }).sent
  assert.equal(rest.length, 0)
  assert.equal(visit.event, '$pageview')
  const { $host, $pathname, $referrer, $referring_domain, utm_source } = visit.properties
  assert.deepEqual({ $host, $pathname, $referrer, $referring_domain, utm_source }, {
    $host: 'parallaxascension.stayputgames.com', $pathname: '/', $referrer: 'https://www.stayputgames.com/', $referring_domain: 'www.stayputgames.com', utm_source: 'newsletter'
  })
})

test('a visit says which language the browser is in', () => {
  const { sent: [visit] } = open('https://www.stayputgames.com/', { browser: { language: 'pt-BR' } })
  assert.equal(visit.properties.$browser_language, 'pt-BR')
})

test('a save, an email address or a cookie never leaves with a visit', () => {
  const { sent } = open('https://parallaxascension.stayputgames.com/?utm_campaign=ada@example.com&code=private#moved=private', { referrer: 'https://example.com/private' })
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
  ['a preview site', 'https://parallax-ascension-git-test.vercel.app/play'],
  ['a developer preview', `${GAME}?dev`, { cookie: '__client_uat=1800000000' }],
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

test('asking for a preview without signing in is an ordinary visit', () => {
  assert.equal(open(`${GAME}?dev`, { cookie: '__client_uat=0' }).sent.length, 1)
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

test('leaving a game says how it was played and how smoothly it ran', () => {
  const page = open(GAME, { game: { counting: () => ({ phase: 4 }) } })
  page.play(5)
  page.play(300, 'keydown')
  page.draw(100, 60)
  page.draw(100, 20)
  page.hide()
  const [{ input, fps, slow_share, phase }] = events(page, 'game_left')
  assert.deepEqual({ input, phase }, { input: 'keys', phase: 4 })
  assert.ok(fps > 37 && fps < 43, `${fps} frames a second`)
  assert.ok(slow_share > 0.4 && slow_share < 0.6, `${slow_share} of the time was slow`)
})

test('counting leaves most frames to the game, and all of them while nobody plays', () => {
  const page = open(GAME)
  assert.equal(page.draw(60, 60, false), 0)
  const asked = page.draw(100, 60)
  assert.ok(asked > 500 && asked < 700, `${asked} of 6000 frames`)
  page.draw(45, 60, false)
  assert.equal(page.draw(60, 60, false), 0)
  assert.ok(page.draw(100, 60) > 500, 'it counts again when someone plays again')
})

test('what happens in a game is counted, even from before the script arrived', () => {
  const page = open(GAME, { game: { counts: [['match_started', { rival: 'Pip' }]] } })
  page.play(20)
  page.window.counts.push(['match_over', { won: true }])
  assert.partialDeepStrictEqual(events(page, 'match_started'), [{ rival: 'Pip', played: 0, $pathname: '/play' }])
  assert.partialDeepStrictEqual(events(page, 'match_over'), [{ won: true, played: 20 }])
})

test('an error says its kind and place, and never its message or a save', () => {
  const page = open(GAME), error = new TypeError('private')
  page.fire('error', { message: 'private', error, filename: 'https://parallaxascension.stayputgames.com/assets/play.js', lineno: 3, colno: 14 })
  page.fire('error', { message: 'private', error, filename: 'https://parallaxascension.stayputgames.com/play?save=private#private', lineno: 1, colno: 2 })
  page.fire('error', { message: 'private', error, filename: 'chrome-extension://private/content.js', lineno: 1, colno: 1 })
  assert.deepEqual(events(page, 'game_error').map(({ error, at }) => [error, at]), [['TypeError', '/assets/play.js:3:14'], ['TypeError', '/play:1:2']])
  assert.doesNotMatch(JSON.stringify(page.sent), /private/)
})

test('a game that keeps failing is counted three times at most', () => {
  const page = open(GAME)
  for (let i = 0; i < 10; i++) page.fire('unhandledrejection', { reason: new Error('again') })
  assert.equal(events(page, 'game_error').length, 3)
})
