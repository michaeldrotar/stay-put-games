import { HOME } from '/intro/cues.js'
import { follow, start } from '/intro/clock.js'
import { drawHome } from '/intro/scene.js'

const $ = id => document.getElementById(id)
const root = document.documentElement
const house = document.querySelector('.house')
const light = $('light'), games = $('games'), footer = $('footer'), controls = $('controls'), soundButton = $('sound'), replay = $('replay'), skip = $('skip')
const REWIND = 0.9, LEAVE = 0.5 // seconds

// Sound

const music = new Audio('/intro/home.m4a')
music.preload = 'none' // until the intro plays
let muted = true

let fading
/** Fades the sound out instead of cutting it off. */
function hush() {
  clearInterval(fading)
  fading = setInterval(() => {
    music.volume = Math.max(0, music.volume - 0.07)
    if (music.volume) return
    clearInterval(fading)
    music.pause()
  }, 20)
}
function silence() {
  clearInterval(fading)
  music.pause()
}
function hear(time) {
  clearInterval(fading)
  music.volume = 1
  start(music, time).catch(() => {})
}
/** Safari only lets sound start later if it was started once during a press. */
function unlock() {
  music.muted = true
  music.play().then(() => { music.pause(); music.muted = false }, () => { music.muted = false })
}

// The opening

let scene

/** Mute and Skip while the intro plays, Replay when it is done. */
function show(playing) {
  const focused = document.activeElement
  soundButton.hidden = skip.hidden = !playing
  replay.hidden = playing
  replay.classList.remove('busy')
  controls.classList.remove('leaving')
  if (controls.contains(focused) && focused.hidden) (playing ? skip : replay).focus({ preventScroll: true })
}

/**
 * Builds the house over the page and opens its door, so that the light reveals the page.
 * The last frame matches the page, and melts into it.
 */
function play({ rewind = false } = {}) {
  try { localStorage.introSeen = '1' } catch {}
  music.preload = 'auto'

  // How far down the light reaches both sides of the finished page
  const spread = parseFloat(getComputedStyle(light).clipPath.match(/100% ([\d.]+)px/)[1])
  const canvas = document.createElement('canvas')
  canvas.className = 'stage'
  canvas.ariaHidden = 'true' // the heading already says it
  const g = canvas.getContext('2d')
  let t = rewind ? HOME : 0
  let speed = rewind ? -HOME / REWIND : 1
  let last, skipped = false

  scene = {
    hear() {
      if (muted || skipped) return
      if (speed === 1) hear(t)
      else unlock()
    },
    skip() {
      if (skipped) return
      skipped = true
      speed = Math.max(1, (HOME - Math.max(0, t)) / LEAVE)
      hush()
    }
  }

  function step(now) {
    const dt = Math.min(0.1, Math.max(0, now - (last ?? now)) / 1000)
    last = now
    t = speed === 1 ? follow(t, dt, music) : t + dt * speed
    if (speed < 0 && t <= 0) {
      t = 0
      speed = 1
      show(true)
      scene.hear()
    }
    if (speed > 0 && t >= HOME - LEAVE * speed) controls.classList.add('leaving')
    if (speed > 0 && t >= HOME) return finish()
    draw()
    requestAnimationFrame(step)
  }

  function draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2)
    const box = house.getBoundingClientRect()
    const width = root.clientWidth
    // Browsers line images up with whole pixels, so the drawing does too.
    const snap = v => Math.round(v * dpr) / dpr
    const x = snap(box.x + scrollX), y = snap(box.y + scrollY)
    const houseWidth = snap(box.right + scrollX) - x
    const height = Math.max(innerHeight, y + box.height * 1.35)
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, width, height)
    shine(drawHome(g, { x, y, width: houseWidth }, Math.max(300, height - y - box.height + 40), t), width)
  }

  /** Uncovers the part of the page that the light has reached. */
  function shine({ left, right, from, reach }, width) {
    const ground = light.getBoundingClientRect().y + scrollY
    // Each edge of the light leaves the doorstep for the matching point on the spread line.
    const edge = along => {
      const x = left[0] + (right[0] - left[0]) * along
      const y = left[1] + (right[1] - left[1]) * along - 1 // tucked under the doorstep, so no seam shows
      const end = (Math.min(root.scrollHeight, innerHeight * 1.65) - y) * reach // the same pace however long the page is
      return [[x, y], [x + ((along * width - x) * end) / (ground + spread - y), y + end]]
    }
    const [near, far] = edge(1), [start, end] = edge(from)
    for (const part of [light, games]) {
      const at = part.getBoundingClientRect()
      const corners = [start, near, far, end].map(([x, y]) => `${(x - at.x).toFixed(2)}px ${(y - at.y - scrollY).toFixed(2)}px`)
      part.style.clipPath = `polygon(${corners})`
    }
  }

  function finish() {
    scene = null
    root.classList.remove('opening')
    light.style.clipPath = games.style.clipPath = ''
    canvas.animate({ opacity: [1, 0] }, 200).onfinish = () => {
      canvas.remove()
      canvas.width = canvas.height = 0 // gives its memory back right away
    }
    games.inert = footer.inert = false
    history.scrollRestoration = 'auto'
    show(false)
    choose()
  }

  games.inert = footer.inert = true
  history.scrollRestoration = 'manual' // a reload starts at the house
  if (rewind) replay.classList.add('busy')
  else show(true)
  choose()
  root.classList.add('opening')
  root.classList.remove('dark')
  document.body.append(canvas)
  scene.hear()
  step(performance.now())
}

skip.onclick = () => scene?.skip()
addEventListener('keydown', event => { if (event.key === 'Escape') scene?.skip() })
// Scrolling down means someone is ready for the games.
addEventListener('scroll', () => { if (scrollY > 60) scene?.skip() }, { passive: true })
soundButton.onclick = () => {
  muted = !muted
  soundButton.classList.toggle('muted', muted)
  if (muted) silence()
  else scene?.hear()
}
addEventListener('keydown', event => {
  if (event.key?.toLowerCase() !== 'm' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) return
  if (!soundButton.hidden && !controls.classList.contains('leaving')) soundButton.click()
})
replay.onclick = () => {
  if (scene) return
  scrollTo({ top: 0, behavior: 'instant' })
  play({ rewind: true })
}

// Each game's clip looks like a picture until someone points at the game, focuses one of its links, or scrolls it to the middle of a touch screen.

const rows = [...games.children]
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const touch = matchMedia('(hover: none)')
const inView = new Set()
let pointed, focused, middle
function choose() {
  const chosen = scene ? null : pointed ?? focused ?? (touch.matches ? middle : null)
  for (const row of rows) {
    const on = row === chosen
    const video = row.querySelector('video')
    row.classList.toggle('on', on)
    if (on && inView.has(row) && !calm.matches) video.play().catch(() => {})
    else video.pause()
  }
}
const center = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) middle = target
    else if (middle === target) middle = null
  }
  choose()
}, { rootMargin: '-50% 0px -50% 0px' })
// A link keeps the focus when its game is scrolled away.
const view = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) inView[isIntersecting ? 'add' : 'delete'](target)
  choose()
})
for (const row of rows) {
  row.onpointerenter = event => { if (event.pointerType !== 'touch') { pointed = row; choose() } }
  row.onpointerleave = () => { pointed = null; choose() }
  row.addEventListener('focusin', event => { if (event.target.matches(':focus-visible')) { focused = row; choose() } })
  row.addEventListener('focusout', () => { focused = null; choose() })
  center.observe(row)
  view.observe(row)
}
calm.onchange = touch.onchange = choose

controls.hidden = false
window.homeStarted = true
if (root.classList.contains('dark')) play()
