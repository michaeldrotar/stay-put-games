import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const [A, B, X, Y, LB, MENU, UP, DOWN, LEFT, RIGHT] = [0, 1, 2, 3, 4, 9, 12, 13, 14, 15]
// A game that reads the controller itself, except while the keyboard has it, and keeps what it got.
const game = field => `<!DOCTYPE html><html lang="en"><title>A game</title><meta name="viewport" content="width=device-width">
<style>* { letter-spacing: 3px; box-shadow: 0 0 9px red } button { width: 9px; color: #800 }</style>
<main><h1>Hello</h1><form><label for="field">Code</label> ${field}<button>Join</button></form></main>
<script>
const pads = [], got = [], keys = []
navigator.getGamepads = () => pads
const plug = (id = 'Xbox 360 Controller (XInput)') => pads.push({ id, index: 0, connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) })
addEventListener('keydown', event => keys.push(event.key))
const field = document.getElementById('field')
let typing = false, result, was = []
async function type() {
  const { openKeyboard } = await import('https://www.stayputgames.com/keyboard/keyboard.js')
  typing = true
  result = await openKeyboard(field)
  typing = false
}
function frame() {
  requestAnimationFrame(frame)
  if (typing || !pads[0]) return
  const now = pads[0].buttons.map(button => button.pressed)
  now.forEach((down, i) => { if (down && !was[i]) got.push(i) })
  was = now
}
frame()
</script></html>`

let browser
before(async () => { browser = await chromium.launch() })
after(() => browser.close())

async function open(t, field = '<input id="field">', { pad = 'Xbox 360 Controller (XInput)', width = 1280, height = 720 } = {}) {
  const tab = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: true })
  t.after(() => tab.close())
  await tab.route('**/*', route => route.request().url().endsWith('/keyboard/keyboard.js')
    ? route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: readFileSync('public/keyboard/keyboard.js') })
    : route.fulfill({ contentType: 'text/html; charset=utf-8', body: game(field) }))
  await tab.goto('http://game.test/')
  const frames = () => tab.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))))
  const hold = async (button, down = true) => { await tab.evaluate(([i, down]) => { pads[0].buttons[i] = { pressed: down, value: Number(down) } }, [button, down]); await frames() }
  const press = async (...buttons) => { for (const button of buttons) { await hold(button); await hold(button, false) } }
  const panel = tab.getByRole('dialog', { name: 'Keyboard Code' })
  if (pad) await tab.evaluate(id => plug(id), pad)
  await tab.evaluate(() => { type() })
  if (pad) await panel.waitFor()
  await frames()
  return {
    tab, panel, hold, press, frames,
    value: () => tab.locator('#field').inputValue(),
    at: () => tab.evaluate(() => document.activeElement.shadowRoot?.activeElement.dataset.key ?? document.activeElement.id),
    keys: (which = '') => panel.locator(`button${which}`).evaluateAll(all => all.map(key => key.dataset.key).join(' ')),
    result: () => tab.evaluate(() => result),
    got: () => tab.evaluate(() => got),
  }
}

test('types into the field with a controller alone', async t => {
  const { press, value, at, panel, result } = await open(t, '<input id="field" value="Hi">')
  assert.equal(await at(), 'g')
  await press(Y, A, RIGHT, A, LB, A, UP, A)
  assert.equal(await value(), 'Hi ghHY')
  await press(X, X, LB, DOWN, LEFT, A)
  assert.equal(await value(), 'Hi ghg')
  await press(MENU)
  assert.ok(await panel.isHidden())
  assert.equal(await result(), true)
  assert.equal(await at(), 'field')
})

test('goes round at the ends, stays in line and repeats what is held', async t => {
  const { tab, press, hold, at, value } = await open(t)
  await press(LEFT, LEFT, LEFT, LEFT, LEFT)
  assert.equal(await at(), "'")
  await press(DOWN, DOWN, UP)
  assert.equal(await at(), '-')
  await press(DOWN, DOWN, DOWN)
  assert.equal(await at(), '0')
  await tab.evaluate(() => { pads[0].axes = [-1, 0] })
  await tab.waitForTimeout(700)
  await tab.evaluate(() => { pads[0].axes = [0, 0] })
  assert.ok(Number(await at()) < 9)
  await press(A, A, A, A, A)
  await hold(X)
  await tab.waitForTimeout(1100)
  assert.equal(await value(), '')
})

test('the game gets neither the press that opened it nor the one that closed it', async t => {
  const { tab, press, hold, got, result, panel, value } = await open(t)
  await press(B)
  assert.equal(await result(), false)
  await hold(A)
  await tab.evaluate(() => { result = undefined; type() })
  await panel.waitFor()
  await hold(A, false)
  assert.equal(await value(), '')
  await press(A)
  await hold(MENU)
  assert.ok(await panel.isHidden())
  assert.equal(await result(), undefined, 'the controller is still the keyboard’s while the button is held')
  await hold(MENU, false)
  assert.equal(await result(), true)
  assert.deepEqual(await got(), [A], 'only the press that opened it')
  await press(DOWN)
  assert.deepEqual(await got(), [A, DOWN])
})

const OFF = '[aria-disabled=true]'
test('has the smallest layout with everything the field takes, always whole', async t => {
  const digits = '1 2 3 4 5 6 7 8 9 0', top = 'q w e r t y u i o p a s d f g h j k l', bottom = 'z x c v b n m', end = 'shift space delete done'
  const text = `close ${digits} ${top} ' ${bottom} , . - ${end}`, letters = `close ${top} ${bottom} ${end}`, number = `close ${digits} delete done`
  for (const [field, keys, off] of [
    ['<input id="field">', text, ''],
    ['<input id="field" autocapitalize="characters">', text, ''],
    ['<input id="field" pattern="[A-Z0-9]+">', text, "' , . - shift space"],
    ['<input id="field" pattern="[A-Za-z0-9_]+">', text, "' , . - space"],
    ['<input id="field" pattern="[A-Za-z ]+">', letters, ''],
    ['<input id="field" pattern="[BCDFGHJKLMNPQRSTVWXZ]{5}">', letters, 'e y u i o a shift space'],
    ['<input id="field" pattern="[0-5]{4}">', number, '6 7 8 9'],
    ['<input id="field" inputmode="numeric">', number, ''],
    ['<input id="field" type="number">', number, ''],
    ['<input id="field" type="email">', `close ${digits} ${top} @ ${bottom} . _ - + delete done`, ''],
  ]) {
    const one = await open(t, field)
    assert.equal(await one.keys(), keys, field)
    assert.equal(await one.keys(OFF), off, field)
  }
})

test('the keys stay in their place on a phone', async t => {
  const rows = async width => (await open(t, undefined, { width })).panel.locator('button').evaluateAll(all => Object.values(Object.groupBy(all, key => key.offsetTop + key.parentNode.offsetTop)).map(row => row.map(key => key.dataset.key).join(' ')))
  assert.deepEqual(await rows(320), await rows(1280))
})

test('a key that the field doesn’t take can be reached, and does nothing', async t => {
  const { tab, press, value, at, panel } = await open(t, '<input id="field" pattern="[BCDFGHJKLMNPQRSTVWXZ]{5}">')
  await press(UP, LEFT, LEFT, LEFT, LEFT, A, RIGHT, RIGHT)
  assert.equal(await at(), 'e')
  await press(A, Y, LB)
  await panel.getByRole('button', { name: 'O', exact: true }).click({ force: true })
  await press(RIGHT, A)
  assert.equal(await at(), 'r')
  assert.equal(await value(), 'QR')
})

test('Shift gives the second character that is on a key', async t => {
  const { press, value, panel, keys } = await open(t, '<input id="field" pattern="[A-Za-z0-9_]+">')
  assert.match(await panel.getByRole('button', { name: 'Hyphen' }).innerText(), /_/)
  await press(LB)
  assert.equal(await keys(OFF), "1 2 3 4 5 6 7 8 9 0 ' , . space")
  await panel.getByRole('button', { name: 'Underscore' }).click()
  await press(A, LB, A)
  assert.equal(await value(), '_Gg')
})

test('keeps to the field’s limits and tells the page about every change', async t => {
  const { tab, press, value } = await open(t, '<input id="field" autocapitalize="characters" maxlength="3">')
  await tab.evaluate(() => {
    window.heard = []
    for (const type of ['input', 'change']) field.addEventListener(type, () => heard.push(`${type} ${field.value}`))
    field.addEventListener('beforeinput', event => { if (event.data === 'H') event.preventDefault() })
  })
  await press(A, RIGHT, A, RIGHT, A, A, A, MENU)
  assert.equal(await value(), 'GJJ')
  assert.deepEqual(await tab.evaluate(() => heard), ['input G', 'input GJ', 'input GJJ', 'change GJJ'])
})

test('works for email and number fields, and through a framework’s own setter', async t => {
  for (const [field, text] of [['type="email"', 'gg'], ['type="number"', '55']]) {
    const { tab, press, value } = await open(t, `<input id="field" ${field}>`)
    await tab.evaluate(() => { window.set = 0; Object.defineProperty(field, 'value', { get() { return Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get.call(this) }, set() { set++ } }) })
    await press(A, A, A, X)
    assert.equal(await value(), text)
    assert.equal(await tab.evaluate(() => set), 0)
  }
})

test('never shows without a controller', async t => {
  const { panel, result } = await open(t, undefined, { pad: null })
  assert.ok(await panel.isHidden())
  assert.equal(await result(), false)
})

test('makes way for a real keyboard without losing a letter', async t => {
  const { tab, press, panel, value, result, at } = await open(t)
  await press(A)
  await tab.keyboard.press('ArrowRight')
  await tab.keyboard.press('Enter')
  assert.equal(await value(), 'gh')
  await tab.keyboard.type('mid')
  assert.ok(await panel.isHidden())
  assert.equal(await value(), 'ghmid')
  assert.equal(await at(), 'field')
  assert.equal(await result(), false)
  assert.deepEqual(await tab.evaluate(() => keys), ['i', 'd'], 'the game hears no key that was meant for the keyboard')
})

test('makes way when the controller or the field is gone, or something else is used', async t => {
  for (const [what, at] of [
    [tab => tab.evaluate(() => { pads.length = 0 }), 'field'],
    [tab => tab.evaluate(() => { field.remove() }), ''],
    [tab => tab.keyboard.press('Escape'), 'field'],
    [tab => tab.mouse.click(5, 5), ''],
    [tab => tab.locator('#field').click(), 'field'],
  ]) {
    const one = await open(t)
    await one.press(A)
    await what(one.tab)
    await one.frames()
    assert.ok(await one.panel.isHidden(), String(what))
    assert.equal(await one.result(), false)
    assert.equal(await one.at(), at, String(what))
    if (at) assert.equal(await one.value(), 'g')
  }
})

test('works with a mouse and with touch', async t => {
  const { panel, value, at } = await open(t)
  await panel.getByRole('button', { name: 'q', exact: true }).click()
  await panel.getByRole('button', { name: 'Shift' }).click()
  await panel.getByRole('button', { name: 'Question mark' }).tap()
  assert.equal(await value(), 'q?')
  assert.equal(await at(), 'g')
})

test('names the buttons of the controller in use, and swaps two of them for Nintendo', async t => {
  for (const [pad, name] of [['Xbox Wireless Controller', 'Delete X'], ['DualSense Wireless Controller', 'Delete Square'], ['Pro Controller (Vendor: 057e)', 'Delete Y'], ['Something', 'Delete Left button']]) {
    const { panel, press, value } = await open(t, undefined, { pad })
    assert.ok(await panel.getByRole('button', { name, exact: true }).isVisible(), pad)
    const nintendo = name === 'Delete Y'
    await press(nintendo ? B : A, nintendo ? A : B)
    assert.equal(await value(), 'g')
    assert.ok(await panel.isHidden())
  }
})

test('fits every screen, is big enough to press and passes axe', async t => {
  await Promise.all([[320, 568], [390, 844], [667, 375], [500, 700], [1920, 1080]].flatMap(size => ['<input id="field">', '<input id="field" type="email">', '<input id="field" inputmode="numeric">', '<input id="field" pattern="[A-Z0-9]+">', '<input id="field" pattern="[B-Z]+">'].map(async field => {
    const [width, height] = size
    const { tab, panel, press } = await open(t, field, { width, height })
    const boxes = await panel.getByRole('button').evaluateAll(all => all.map(key => { const { left, right, top, bottom } = key.getBoundingClientRect(); return { left, right, top, bottom, fits: key.scrollWidth <= key.clientWidth + 1 } }))
    for (const { left, right, top, bottom, fits } of boxes) assert.ok(left >= 0 && right <= width && top >= 0 && bottom <= height && right - left >= Math.min(43.9, (width - 40) / 10) && bottom - top >= 43.9 && fits, `${width} × ${height} ${field} ${JSON.stringify({ left, right, top, bottom, fits })}`)
    await press(LB, A)
    await tab.addScriptTag({ path: axe })
    assert.deepEqual((await tab.evaluate(() => axe.run())).violations.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id} ${html}`)), [])
  })))
})
