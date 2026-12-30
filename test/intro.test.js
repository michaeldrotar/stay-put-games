import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'

let browser
before(async () => { browser = await chromium.launch() })
after(() => browser.close())

test('a press skips the intro while its video is still on the way', { timeout: 20_000 }, async () => {
  const tab = await browser.newPage()
  await tab.route('**/*', route => {
    const { pathname } = new URL(route.request().url())
    if (pathname.endsWith('.mp4')) return // never arrives
    return pathname === '/intro/intro.js'
      ? route.fulfill({ contentType: 'text/javascript', body: readFileSync('public/intro/intro.js') })
      : route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>A game</title>' })
  })
  await tab.goto('http://game.test/')
  await tab.evaluate(async () => {
    const { playIntro } = await import('/intro/intro.js')
    window.over = playIntro()
  })
  await tab.locator('video').waitFor()
  await tab.keyboard.press('a')
  await tab.evaluate(() => window.over)
  await tab.locator('video').waitFor({ state: 'detached' })
})
