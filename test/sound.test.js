import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'

let browser
before(async () => { browser = await chromium.launch() })
after(() => browser.close())

// Ten quiet seconds, because the test browser can't play the real files.
const wav = Buffer.alloc(44 + 80_000, 128)
wav.write('RIFF', 0)
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(8000, 24)
wav.writeUInt32LE(8000, 28)
wav.writeUInt16LE(1, 32)
wav.writeUInt16LE(8, 34)
wav.write('data', 36)
wav.writeUInt32LE(80_000, 40)

const TYPES = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', html: 'text/html' }
async function open(path, pages = {}) {
  const tab = await browser.newPage()
  await tab.route('**/*', route => {
    const { hostname, pathname } = new URL(route.request().url())
    if (hostname !== 'site.test') return route.abort()
    const type = pathname.split('.')[1] ?? 'html'
    if (type === 'm4a' || type === 'mp4') return route.fulfill({ contentType: 'audio/wav', body: wav })
    const body = pages[pathname] ?? readFileSync(`public${pathname}${type === 'html' ? '/index.html' : ''}`)
    return route.fulfill({ contentType: TYPES[type], body })
  })
  await tab.goto(`http://site.test${path}`)
  return tab
}

test('M does what the Mute button does on the homepage, only while the intro plays', async () => {
  const tab = await open('/?intro', {
    // Keeps hold of the sound, which is never in the page.
    '/home.js': readFileSync('public/home.js', 'utf8').replace('const music =', 'const music = window.music =')
  })
  const heard = () => tab.evaluate(() => !music.paused && !music.muted && music.volume === 1)
  const button = name => tab.getByRole('button', { name, exact: true })
  await button('Unmute').waitFor()
  assert.equal(await heard(), false, 'it starts without sound')

  await tab.keyboard.press('Meta+m')
  await tab.evaluate(() => {
    const field = document.body.appendChild(document.createElement('input'))
    field.style.cssText = 'position:fixed;top:0' // scrolling to it would skip the intro
    field.focus()
  })
  await tab.keyboard.press('m')
  assert.equal(await button('Unmute').count(), 1, 'Cmd+M and typing leave it alone')
  await tab.evaluate(() => document.querySelector('input').remove())

  await tab.keyboard.down('m')
  await tab.keyboard.down('m')
  await tab.keyboard.up('m')
  await button('Mute').waitFor()
  assert.equal(await heard(), true, 'holding M counts once')
  // Checked in the same moment as the press, so a fade would fail.
  assert.equal(await tab.evaluate(() => {
    dispatchEvent(new KeyboardEvent('keydown', { key: 'M' }))
    return music.paused
  }), true, 'muting is silent right away')
  await button('Unmute').waitFor()

  await tab.keyboard.press('Escape')
  await button('Replay intro').waitFor()
  await tab.keyboard.press('m')
  await button('Replay intro').click()
  await button('Unmute').waitFor()
  assert.equal(await heard(), false, 'M did nothing while there was nothing to mute')
  await tab.close()
})

test('M mutes the shared intro once, and belongs to the game again when it ends', async () => {
  const tab = await open('/game', { '/game': '<!DOCTYPE html><title>A game</title><button>Start</button>' })
  await tab.evaluate(() => {
    window.pressed = 0
    addEventListener('keydown', event => { if (event.key === 'm') pressed++ })
    document.querySelector('button').onclick = async () => {
      const { playIntro } = await import('/intro/intro.js')
      window.over = playIntro().then(() => { window.done = true })
      // The same place that the intro listens, but later.
      addEventListener('keydown', event => { if (event.key === 'm') pressed++ }, { capture: true, once: true })
    }
  })
  await tab.getByRole('button').click()
  const video = tab.locator('video')
  await video.waitFor({ state: 'attached' })
  await tab.waitForFunction(() => document.querySelector('video').currentTime > 0)
  const state = () => tab.evaluate(() => [document.querySelector('video').muted, document.querySelector('video').paused, pressed, !!window.done])

  await tab.keyboard.down('m')
  await tab.keyboard.down('m')
  await tab.keyboard.up('m')
  assert.deepEqual(await state(), [true, false, 0, false], 'muted once, still playing, and the game heard nothing')
  await tab.keyboard.press('m')
  assert.deepEqual(await state(), [false, false, 0, false])

  await tab.keyboard.press('a')
  await tab.evaluate(() => over)
  await tab.keyboard.press('m')
  assert.equal(await tab.evaluate(() => pressed), 2, 'both of the game’s listeners hear it again')
  await tab.close()
})
