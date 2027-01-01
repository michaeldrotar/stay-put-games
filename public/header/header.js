// Adds who is signed in to the strip that header.css draws. README.md explains how a game adds both.
// It runs inside other sites, so nothing here may throw into the page or change anything outside the element.

// Tries until it works: soon, then less often, and right away when the device is back online.
async function keepTrying(act) {
  for (let time = 3000; ; time = Math.min(time * 2, 60_000)) {
    try { return await act() } catch { await pause(time) }
  }
}
const pause = time => new Promise(resolve => {
  const go = () => { clearTimeout(timer); removeEventListener('online', go); resolve() }, timer = setTimeout(go, time)
  addEventListener('online', go)
})
const session = keepTrying(() => import(new URL('../account/session.js', import.meta.url)))
// Who was signed in here last, so their name is there at once the next time. account/sync.js keeps its own notes in `stay-put-account`.
const KEY = 'stay-put-player'

const HTML = `<style>
* { box-sizing: border-box }
[hidden] { display: none !important }
.hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }
a { color: inherit; text-decoration: none }
button { margin: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer }
/* The strip is thin, so what can be pressed reaches 12 pixels below it. */
.press { position: relative; display: flex; align-items: center; justify-content: flex-end; gap: 7px; min-width: 44px; height: 44px; padding: 0 8px 13px; transition: transform .1s }
.press:active { transform: scale(.96) }
.name { overflow: hidden; max-width: 130px; text-overflow: ellipsis }
.face { display: grid; place-items: center; flex: none; overflow: hidden; width: 20px; height: 20px; background: #ffc83d; color: #15171c; font-size: 12px; font-weight: 900; line-height: 1; clip-path: polygon(0 5%, 97% 0, 100% 96%, 4% 100%) }
.face img { display: block; width: 100%; height: 100%; object-fit: cover }
:focus-visible { outline: none; color: #f4efe4 }
.press:focus-visible::after { content: ''; position: absolute; inset: 3px 3px 16px; outline: 2px solid #ffc83d }
.menu :focus-visible { outline: 2px solid #ffc83d; outline-offset: -3px }

.menu { position: fixed; inset: 32px 0 auto auto; min-width: 200px; max-width: min(320px, 100vw); margin: 0; padding: 8px max(8px, env(safe-area-inset-right)) 8px 8px; border: solid #34373f; border-width: 0 0 1px 1px; background: #15171c; color: #f4efe4; font-size: 14px }
.menu p { overflow: hidden; margin: 0; padding: 8px 12px; border-bottom: 1px solid #34373f; color: #b9b6ae; font-size: 13px; font-weight: 400; line-height: 1.4; text-overflow: ellipsis }
.menu :is(a, button) { display: flex; align-items: center; width: 100%; min-height: 44px; padding: 0 12px; transition: transform .1s }
.menu :is(a, button):active { transform: scale(.97) }
/* What the game adds. Its own styles would win otherwise. */
[name=menu]::slotted(*) { all: unset !important; display: flex !important; align-items: center !important; box-sizing: border-box !important; width: 100% !important; min-height: 44px !important; padding: 0 12px !important; cursor: pointer !important; transition: transform .1s !important }
[name=menu]::slotted(:active) { transform: scale(.97) !important }
[name=menu]::slotted(:focus-visible) { outline: 2px solid #ffc83d !important; outline-offset: -3px !important }

@media (hover: hover) {
  .press:hover { color: #f4efe4 }
  .menu :is(a, button):hover { transform: translateX(3px) }
  [name=menu]::slotted(:hover:not(:active)) { transform: translateX(3px) !important }
}
@media (prefers-reduced-motion: reduce) { *, [name=menu]::slotted(*) { transition: none !important; transform: none !important } }
</style>
<slot></slot>
<div>
<a class="press" id="sign-in" hidden>Sign in</a>
<button class="press" type="button" id="who" popovertarget="menu" hidden><span class="hidden">Account</span><span class="name"></span><span class="face" aria-hidden="true"></span></button>
<div class="menu" id="menu" popover><p></p><slot name="menu"></slot><a>Your account</a><button type="button">Sign out</button></div>
</div>`

const remember = player => { try { if (player) localStorage.setItem(KEY, JSON.stringify(player)); else localStorage.removeItem(KEY) } catch {} }
const remembered = () => { try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null } }

async function start(header) {
  // Without accounts, or until this has loaded, the strip is only the way to the studio.
  const { ACCOUNT_PAGE, available, followUser, hasPage, maySignedIn, openSession, signIn, signInPage } = await session
  if (!available || !header.isConnected || header.shadowRoot) return
  const root = header.attachShadow({ mode: 'open' })
  root.innerHTML = HTML
  const $ = selector => root.querySelector(selector)
  const enter = $('#sign-in'), who = $('#who'), menu = $('#menu'), face = $('.face')

  const show = player => {
    enter.hidden = !!player
    who.hidden = !player
    if (!player) return menu.hidePopover()
    // An email address stays in the menu, because other people may see the screen.
    const { name = '', email = '', image } = player
    $('.name').textContent = name || 'Account'
    who.querySelector('.hidden').hidden = !name
    $('.menu p').textContent = email
    face.textContent = (name || email).slice(0, 1).toUpperCase()
    if (image) face.replaceChildren(Object.assign(new Image(), { src: image, alt: '' }))
  }
  $('.menu a').href = ACCOUNT_PAGE
  enter.href = signInPage(location.href)
  enter.addEventListener('click', event => { if (!hasPage) { event.preventDefault(); signIn() } })
  menu.addEventListener('click', event => { if (event.target.slot === 'menu') menu.hidePopover() })
  $('.menu button').addEventListener('click', async () => {
    await (await openSession()).signOut(() => {}) // Stays on this page.
    enter.focus()
  })

  // The sign-in service loads only for people who are signed in.
  if (!maySignedIn()) return remember(null), show(null)
  show(remembered() ?? {})
  // Until Clerk answers, whoever was signed in still is.
  keepTrying(() => followUser(async id => {
    const user = id && (await openSession()).user
    const player = user ? { name: user.firstName || user.username || '', email: user.primaryEmailAddress?.emailAddress, image: user.hasImage ? user.imageUrl : undefined } : null
    remember(player)
    show(player)
  }))
}

if (globalThis.customElements && 'popover' in HTMLElement.prototype && !customElements.get('stay-put-header')) {
  customElements.define('stay-put-header', class extends HTMLElement {
    connectedCallback() { start(this).catch(error => console.warn('Stay Put Games header:', error)) }
  })
}
