// An on-screen keyboard for people who play with a controller. README.md explains how a game opens and styles it.
// It runs inside other sites, so it changes nothing outside its own element and the field.

/** Milliseconds until what is held counts again, and from then on. */
const FIRST = 400, AGAIN = 110
const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
/** The layouts, each of which always looks the same, from the smallest. A field gets the first that has all it takes. */
const LAYOUTS = {
  digits: ['123', '456', '789', '0', ['delete', 'done']],
  letters: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', ['shift', 'space', 'delete', 'done']],
  text: ['1234567890', 'qwertyuiop', "asdfghjkl'", 'zxcvbnm,.-', ['shift', 'space', 'delete', 'done']],
  email: ['1234567890', 'qwertyuiop', 'asdfghjkl@', 'zxcvbnm._-', ['+', 'delete', 'done']],
}
/** What Shift makes of the keys of the text layout that aren't letters. */
const SHIFTED = { 1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')', "'": '"', ',': ';', '.': '?', '-': '_' }
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz']
const NAMES = { '!': 'Exclamation mark', '@': 'At sign', '#': 'Number sign', $: 'Dollar sign', '%': 'Percent', '^': 'Caret', '&': 'Ampersand', '*': 'Asterisk', '(': 'Left parenthesis', ')': 'Right parenthesis', "'": 'Apostrophe', '"': 'Quotation mark', ',': 'Comma', ';': 'Semicolon', '.': 'Period', '?': 'Question mark', '-': 'Hyphen', _: 'Underscore', '+': 'Plus' }
const WORDS = { shift: 'Shift', space: 'Space', delete: 'Delete', close: 'Close' }
const DONE = { go: 'Go', search: 'Search', send: 'Send', next: 'Next' }

/** The buttons of the standard mapping, by where they are. */
const BOTTOM = 0, RIGHT = 1, SHORTCUTS = { 2: 'delete', 3: 'space', 4: 'shift', 6: 'shift', 9: 'done' }
/** One of the four buttons on the right, for a controller that nobody knows. */
const place = (name, at) => [name, [[12, 19], [19, 12], [5, 12], [12, 5]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.5"${i === at ? ' fill="currentColor"' : ''}/>`).join('')]
/** What is printed on each brand's buttons: a text, or a name and a drawing of it. */
const BRANDS = [
  { is: /057e|nintendo|joy-con|^pro controller/i, select: RIGHT, close: 'B', delete: 'Y', space: 'X', shift: 'L', done: '+' },
  { is: /054c|dualsense|dualshock|playstation|^wireless controller/i, close: ['Circle', '<circle cx="12" cy="12" r="8"/>'], delete: ['Square', '<path d="M5 5h14v14H5z"/>'], space: ['Triangle', '<path d="M12 4l9 15H3z"/>'], shift: 'L1', done: 'Options' },
  { is: /045e|xbox|xinput/i, close: 'B', delete: 'X', space: 'Y', shift: 'LB', done: ['Menu', '<path d="M4 7h16M4 12h16M4 17h16"/>'] },
  { is: /(?:)/, close: place('Right button', 1), delete: place('Left button', 2), space: place('Top button', 3), shift: 'L', done: ['Right middle button', '<rect x="2" y="8.500" width="9" height="7" rx="3.500"/><rect x="13" y="8.500" width="9" height="7" rx="3.500" fill="currentColor"/>'] },
]

const CSS = `
:host { all: initial !important; display: block !important; position: fixed !important; inset: auto 0 0 !important; z-index: 2147483647 !important; pointer-events: none !important }
* { box-sizing: border-box }
.hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
[part=panel] { --size: clamp(44px, 6.5vh, 60px); --gap: 4px; --columns: 10; display: grid; gap: var(--gap); width: min(100%, var(--size) * 12); max-height: 100dvh; margin: 0 auto; padding: 8px max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); overflow: hidden auto; pointer-events: auto; border-radius: var(--keyboard-radius, 4px) var(--keyboard-radius, 4px) 0 0; background: var(--keyboard-background, #f4efe4); color: var(--keyboard-color, #15171c); font: 600 18px/1.2 var(--keyboard-font, system-ui, sans-serif); -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; touch-action: manipulation }
.keys { display: contents }
.digits { --columns: 3; --size: clamp(44px, 9vh, 64px); max-width: 360px }
.row { display: flex; justify-content: center; gap: var(--gap); min-width: 0 }
.row > p { flex: 1; min-width: 0; margin: 0; padding: 0 6px; align-self: center }
[part=label], [part=text] { display: block; overflow: hidden; white-space: pre }
[part=label] { font-size: 13px; text-overflow: ellipsis }
[part=text] { height: 1.3em; font-size: 20px }
[part=text]::after { content: ''; display: inline-block; width: 2px; height: 1em; margin-left: 1px; vertical-align: -.15em; background: currentColor }
/* On a phone the keys are narrower than 44 pixels, like those of its own keyboard, because ten of them share a row. */
[part~=key] { position: relative; display: flex; justify-content: center; align-items: center; flex: 0 0 calc((100% - (var(--columns) - 1) * var(--gap)) / var(--columns)); height: var(--size); margin: 0; padding: 0; border: 1px solid var(--keyboard-line, transparent); border-radius: var(--keyboard-radius, 4px); background: var(--keyboard-key, #fff); color: inherit; font: inherit; cursor: pointer; transition: transform .1s }
[part~=action] { flex: 1 1 0; flex-wrap: wrap; align-content: center; gap: 2px 8px; font-size: 15px }
[part~=close] { flex: none; padding: 0 12px }
/* Where the controller is, so it always shows. The outline is for high contrast, which drops the background. */
[part~=key]:focus { z-index: 1; outline: 3px solid transparent; background: var(--keyboard-focus, #15171c); color: var(--keyboard-focus-color, #f4efe4); transform: scale(1.06) }
[part~=key][aria-pressed=true]:not(:focus) { box-shadow: inset 0 0 0 2px currentColor }
[part=second] { position: absolute; top: 4px; right: 5px; font-size: 12px; line-height: 1; opacity: .75 }
.not { opacity: .4 }
/* What the field doesn't take. The focus goes there too, and is only an outline. */
[part~=key][aria-disabled=true] { background: none; color: color-mix(in srgb, var(--keyboard-color, #15171c) 40%, transparent); cursor: default }
[part~=key][aria-disabled=true]:focus { outline: 3px solid var(--keyboard-focus, #15171c); outline-offset: -3px }
@media (forced-colors: active) { [part~=key][aria-disabled=true] { color: GrayText } }
[part~=key]:not([aria-disabled=true]):active { transform: scale(.92) }
@media (max-width: 499px) { [part=panel] { --gap: 3px; padding-inline: 4px } [part~=key]:has([part=second]) { padding-top: 14px } [part=second] { right: 4px } .keys [part~=action] { flex-flow: column; justify-content: center; align-items: center } }
/* A mouse that rests on a key while a controller moves says nothing. */
@media (hover: hover) { .mouse [part~=key]:hover:not(:active, [aria-disabled=true]) { transform: scale(1.06) } }
[part=hint] { display: grid; place-items: center; min-width: 22px; height: 20px; padding: 0 4px; border: 1.5px solid; border-radius: 10px; font-size: 12px; font-weight: 700; line-height: 1 }
[part=hint]:has(svg) { padding: 0; border: 0 }
svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round }
@media (prefers-reduced-motion: reduce) { [part~=key][part~=key] { transition: none; transform: none } }
`

const clamp = (at, length) => (at + length) % length
/** What every controller does now. Only those whose buttons are known to be where they should be. */
function read() {
  let all = []
  try { all = [...(navigator.getGamepads?.() ?? [])] } catch {}
  return all.filter(pad => pad?.connected && pad.mapping === 'standard').map(({ id, index, buttons, axes }) => ({ id, index, down: buttons.map(button => button.pressed || button.value > .5), x: axes[0] ?? 0, y: axes[1] ?? 0 }))
}
/** Where the d-pad or the left stick points. A stick keeps its direction until it is almost back. */
function wayOf({ down, x, y }, was) {
  const pressed = ['up', 'down', 'left', 'right'].find((way, i) => down[12 + i])
  if (pressed || Math.hypot(x, y) < (was ? .35 : .5)) return pressed
  return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down'
}

/** Which layout a field gets, and what it takes, from its own attributes. */
function layoutFor(field) {
  const { type, inputMode } = field
  // A pattern such as [A-Z]{5} says which characters there can be.
  const some = /^(\[[^\]]+\])([+*?]|\{[\d,]+\})?$/.exec(field.pattern ?? '')?.[1]
  let takes = () => true
  try { if (some) { const one = new RegExp(`^${some}$`); takes = char => one.test(char) } } catch {}
  const capitals = LETTERS.some(key => takes(key.toUpperCase()))
  /** Letters are always capitals. */
  const upper = capitals && (field.getAttribute('autocapitalize') === 'characters' || !LETTERS.some(takes))
  const others = [...Object.keys(SHIFTED), ...Object.values(SHIFTED)]
  const layout = /^(number|tel)$/.test(type) || /^(numeric|tel)$/.test(inputMode) ? 'digits'
    : type === 'email' || inputMode === 'email' ? 'email'
      : others.some(char => takes(char) && !/\d/.test(char)) ? 'text'
        : !others.some(takes) ? 'letters'
          : capitals || LETTERS.some(takes) || takes(' ') ? 'text' : 'digits'
  return { layout, takes, upper }
}

let current = null
/**
 * Opens the keyboard for a text field, if a controller is connected. What is typed goes into the field.
 * Resolves once it has closed and nothing on the controller is held any more: true for Done, false for anything else.
 * Until then, the page must not read the controller.
 */
export const openKeyboard = field => current ??= open(field).finally(() => { current = null })

async function open(field) {
  if (!read().length || field.disabled || field.readOnly) return false
  const { layout, takes, upper } = layoutFor(field)
  const before = field.value
  const host = document.createElement('stay-put-keyboard'), root = host.attachShadow({ mode: 'open' })
  const events = new AbortController()
  const on = (target, type, run) => target.addEventListener(type, run, { signal: events.signal, capture: true })
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const $ = selector => root.querySelector(selector)
  const keys = () => [...root.querySelectorAll('button')]
  let shifted = false, brand, column = null, isOpen = true, finish
  const over = new Promise(resolve => { finish = resolve })

  /** What a key types without and with Shift. */
  const charsOf = key => {
    const capital = LETTERS.includes(key) ? key.toUpperCase() : null
    return [upper && capital ? capital : key, layout === 'email' || layout === 'digits' ? key : capital ?? SHIFTED[key]]
  }
  const charOf = key => charsOf(key)[Number(shifted)]
  const canShift = LAYOUTS[layout].flatMap(row => [...row]).some(key => key.length === 1 && charsOf(key)[0] !== charsOf(key)[1] && takes(charsOf(key)[1]))
  /** Whether the field takes what a key does. The others stay where they are, so that every key is where people expect it. */
  const works = key => (key === 'shift' ? canShift : key === 'space' ? takes(' ') : key.length > 1 || takes(charOf(key)))
  /** What is on the keys, which Shift and the controller in use change. */
  function label() {
    for (const button of keys()) {
      const { key } = button.dataset
      button.setAttribute('aria-disabled', !works(key))
      button.part.toggle('disabled', !works(key))
      if (key.length === 1) {
        const char = charOf(key), other = charsOf(key)[Number(!shifted)]
        button.innerHTML = NAMES[char] ? `<span aria-hidden="true">${char}</span><span class="hidden">${NAMES[char]}</span>` : char
        // The other character that is on the key, unless it's only the same letter.
        if (layout !== 'text' || LETTERS.includes(key)) continue
        button.innerHTML += `<span part="second" aria-hidden="true"${takes(other) ? '' : ' class="not"'}>${other}</span><span hidden id="with-${keys().indexOf(button)}">${NAMES[other] ?? other} ${shifted ? 'without' : 'with'} Shift</span>`
        if (takes(other)) button.setAttribute('aria-describedby', `with-${keys().indexOf(button)}`)
        else button.removeAttribute('aria-describedby')
        continue
      }
      const hint = brand[key]
      button.innerHTML = `<span>${WORDS[key] ?? DONE[field.enterKeyHint] ?? 'Done'}</span> <span part="hint">${Array.isArray(hint) ? `<svg viewBox="0 0 24 24" aria-hidden="true">${hint[1]}</svg><span class="hidden">${hint[0]}</span>` : hint}</span>`
      if (key === 'shift') button.setAttribute('aria-pressed', shifted)
    }
  }
  function focus(key) {
    const button = keys().find(({ dataset }) => dataset.key === key) ?? $('.keys button')
    button.focus()
    column = middle(button)
  }
  const middle = button => { const { left, right } = button.getBoundingClientRect(); return (left + right) / 2 }
  /** Everything goes round at the ends. Up and down stay in line with where they started. */
  function go(way) {
    const lines = [...root.querySelectorAll('.row')].map(row => [...row.querySelectorAll('button')])
    const at = lines.findIndex(line => line.includes(root.activeElement))
    if (at < 0) return focus()
    if (way === 'left' || way === 'right') {
      const line = lines[at], next = line[clamp(line.indexOf(root.activeElement) + (way === 'left' ? -1 : 1), line.length)]
      next.focus()
      column = middle(next)
    } else {
      const far = button => { const { left, right } = button.getBoundingClientRect(); return Math.max(left - column, column - right, 0) }
      lines[clamp(at + (way === 'up' ? -1 : 1), lines.length)].reduce((a, b) => (far(b) < far(a) ? b : a)).focus()
    }
  }

  /** Changes the field the way typing does, so that whatever the page checks still applies. Gives false if it was refused. */
  function put(value, inputType, data = null) {
    const event = { inputType, data, bubbles: true, composed: true }
    if (value === field.value || (data && field.maxLength >= 0 && value.length > field.maxLength)) return false
    if (!field.dispatchEvent(new InputEvent('beforeinput', { ...event, cancelable: true }))) return false
    // Frameworks replace the field's own setter to follow what the page does, and would take this for that.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value)
    field.dispatchEvent(new InputEvent('input', event))
    show()
    return true
  }
  const type = char => put(field.value + char, 'insertText', char)
  const DOES = {
    delete: () => put([...field.value].slice(0, -1).join(''), 'deleteContentBackward'),
    space: () => type(' '),
    shift: () => {
      shifted = !shifted
      label()
      $('#news').textContent = `Shift ${shifted ? 'on' : 'off'}`
    },
    done: () => close(true),
    close: () => close(false),
  }
  function press(key) {
    const button = keys().find(({ dataset }) => dataset.key === key)
    if (!button) return
    const refused = !works(key) || (DOES[key] ?? (() => type(charOf(key))))() === false
    if (!still.matches) button.animate?.({ transform: refused ? ['translateX(-4px)', 'translateX(4px)', 'none'] : ['scale(.88)', 'scale(1.1)', 'none'] }, 140)
  }
  let shown
  function show() {
    if (shown === field.value) return
    shown = field.value
    const text = $('[part=text]')
    text.innerHTML = shown ? '' : '<span class="hidden">Empty</span>'
    if (shown) text.textContent = field.type === 'password' ? '•'.repeat(shown.length) : shown
    text.scrollLeft = text.scrollWidth
  }

  const was = new Map(read().map(pad => [pad.index, pad.down]))
  /** The direction that is held, or Delete, and when it counts again. What was held already does nothing. */
  const holding = (pads, last) => pads.map(pad => wayOf(pad, last)).find(Boolean) ?? (pads.some(({ down }) => down[2]) ? 'delete' : null)
  let held = holding(read()), again = Infinity
  function use({ id }) {
    $('[part=panel]').classList.remove('mouse')
    const next = BRANDS.find(({ is }) => is.test(id))
    if (next === brand) return
    brand = next
    label()
  }
  function frame(now) {
    if (!isOpen) return
    const pads = read()
    if (!pads.length || !field.isConnected || field.checkVisibility?.() === false) return close(false)
    const seen = document.hasFocus()
    for (const pad of pads) {
      const old = was.get(pad.index)
      was.set(pad.index, pad.down)
      const pressed = old && seen ? pad.down.flatMap((down, i) => (down && !old[i] ? [i] : [])) : []
      if (pressed.length || (seen && wayOf(pad))) use(pad)
      const select = brand.select ?? BOTTOM
      for (const i of pressed) {
        if (i === select) press(root.activeElement?.dataset.key)
        else press(i === BOTTOM || i === RIGHT ? 'close' : SHORTCUTS[i])
        if (!isOpen) return
      }
    }
    const next = seen ? holding(pads, held) : null
    const fresh = next !== held
    if (fresh || now >= again) {
      again = now + (fresh ? FIRST : AGAIN)
      held = next
      if (next && next !== 'delete') go(next)
      else if (next && !fresh) press(next)
    }
    show()
    requestAnimationFrame(frame)
  }

  /** `back`: the focus goes to the field, unless it was put somewhere else. */
  function close(done, back = true) {
    if (!isOpen) return
    isOpen = false
    events.abort()
    if (back && field.isConnected) field.focus({ preventScroll: true })
    host.remove()
    if (field.value !== before) field.dispatchEvent(new Event('change', { bubbles: true }))
    // The press that closed it isn't meant for the page as well.
    const rest = () => { if (read().some(pad => pad.down.includes(true) || wayOf(pad))) requestAnimationFrame(rest); else finish(done) }
    rest()
  }

  root.innerHTML = `<style>${CSS}</style><div part="panel" class="${layout}" role="dialog" aria-labelledby="name label"><div class="row"><p><span class="hidden" id="name">Keyboard</span><span part="label" id="label"></span><span part="text" role="status"></span></p><button type="button" part="key action close" data-key="close"></button></div><div class="keys">${LAYOUTS[layout].map(row => `<div class="row">${[...row].map(key => `<button type="button" part="key${key.length > 1 ? ` action ${key}` : ''}" data-key="${key}"></button>`).join('')}</div>`).join('')}</div><span class="hidden" id="news" role="status"></span></div>`
  $('#label').textContent = (field.labels?.[0]?.textContent || field.getAttribute('aria-label') || field.placeholder || 'Text').trim()
  use(read().find(({ down }) => down.includes(true)) ?? read()[0])
  show()

  const panel = $('[part=panel]')
  panel.addEventListener('mousedown', event => event.preventDefault()) // The focus stays where the controller left it.
  panel.addEventListener('pointermove', event => { if (event.movementX || event.movementY) panel.classList.add('mouse') })
  panel.addEventListener('click', event => { const key = event.target.closest('button')?.dataset.key; if (key) press(key) })
  // The game behind it doesn't get what is meant for the keyboard.
  for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) host.addEventListener(name, event => event.stopPropagation(), { passive: true })
  on(window, 'pointerdown', event => { if (!event.composedPath().includes(host)) close(false, false) })
  on(document, 'focusin', event => { if (event.target !== host) close(false, false) })
  on(window, 'keydown', event => {
    const { key, isComposing } = event
    if (ARROWS[key] || key === 'Escape') {
      event.preventDefault()
      if (key === 'Escape') close(false)
      else go(ARROWS[key])
    } else if (!isComposing && (/^(Backspace|Delete|Home|End|Dead|Process|Unidentified)$/.test(key) || (key.length === 1 && key !== ' '))) {
      close(false) // The field has the focus now, so the key goes there.
    } else if (!/^(Enter| |Tab)$/.test(key)) return
    event.stopPropagation()
  })

  // Above everything else, and inside the dialog the field is in, because nothing outside of one can be used.
  ;(field.closest('dialog') ?? document.body).append(host)
  if (host.showPopover) { host.popover = 'manual'; host.showPopover() }
  focus(layout === 'digits' ? '5' : 'g')
  if (!still.matches) panel.animate?.({ transform: ['translateY(40%)', 'none'] }, { duration: 160, easing: 'cubic-bezier(.2, 1.3, .4, 1)' })
  requestAnimationFrame(frame)
  return over
}
