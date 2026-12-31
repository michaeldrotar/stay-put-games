// The holidays page: when each one comes, and how many days around it it lasts in the games.
import { store } from '../../account/session.js'
import { DAY, HOLIDAYS, MAX_DAYS, times } from '../../holidays/holidays.js'
import { admin } from '../admin.js'

const $ = id => document.getElementById(id)
const IDS = Object.keys(HOLIDAYS)
const PAUSE = 700 // Someone who uses the keyboard has let go once it's been still for this long.
const format = options => { const { format } = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }); return format }
const FULL = format({ weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }), SHORT = format({ month: 'short', day: 'numeric' }), MONTH = format({ month: 'short' })

// `saved` is what the games get, and `draft` what the page shows. Both hold the days before and after each holiday, or nothing for one that was never set.
let saved, draft, rows = []
const UNSET = { before: 0, after: 0 }
const same = (a, b) => a?.before === b?.before && a?.after === b?.after

// The calendar days behind the moments: the first begins 14 hours before it does in UTC, and the last ends 12 hours after.
const firstDay = ({ starts }) => starts + 14 * DAY / 24
const lastDay = ({ ends }) => ends - 1.5 * DAY
const dates = (from, to) => from === to ? SHORT(from) : `${SHORT(from)} – ${MONTH(from) === MONTH(to) ? new Date(to).getUTCDate() : SHORT(to)}`
const span = holiday => dates(firstDay(holiday), lastDay(holiday))
const list = names => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]

const shared = (a, b) => [Math.max(firstDay(a), firstDay(b)), Math.min(lastDay(a), lastDay(b))]
function overlapText(holiday, others) {
  if (others.length > 1) return `Overlaps ${list(others.map(({ name }) => name))}.`
  if (!others.length) return ''
  const [other] = others, [from, to] = shared(holiday, other)
  // When one's last day is the day before the other's first, both are on somewhere in the world.
  return `Overlaps ${other.name}${from > to ? ' as one ends and the other starts' : `, ${dates(from, to)}`}.`
}

function make(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...children)
  return element
}

// Where some days are in a year, from January to December. Days around New Year are at both ends.
function bars(from, to, className = '') {
  return [new Date(from).getUTCFullYear(), new Date(to).getUTCFullYear()].filter((year, i, years) => !i || year !== years[0]).map(year => {
    const start = Date.UTC(year, 0, 1), length = Date.UTC(year + 1, 0, 1) - start
    const left = Math.max(0, (from - start) / length), bar = make('span', { className })
    bar.style.setProperty('--from', left)
    bar.style.setProperty('--length', Math.min(1, (to + DAY - start) / length) - left)
    return bar
  })
}

const side = (id, name, label) => `<div class="side"><label class="hidden" for="${id}-${name}">${label}</label>
<input type="range" id="${id}-${name}" name="${name}" min="0" max="${MAX_DAYS}"${name === 'before' ? ' dir="rtl"' : ''}>${'<i></i>'.repeat(MAX_DAYS)}</div>`

function makeRow(id) {
  const { name } = HOLIDAYS[id], item = make('li')
  item.innerHTML = `<div class="about"><h2><span>${name}</span><span class="tag" hidden>On now</span></h2><div class="dates"><p class="date"></p><p class="span"></p></div></div>
<div class="strip">${side(id, 'before', `Days before ${name}`)}<span class="day"></span>${side(id, 'after', `Days after ${name}`)}</div>
<div class="year" aria-hidden="true"></div>
<p class="note"></p>
<div class="said"><p role="status"></p><button type="button" class="retry" hidden>Try again</button><button type="button" class="undo" hidden>Undo</button></div>`
  const $$ = selector => item.querySelector(selector), strip = $$('.strip'), said = $$('.said')
  const inputs = { before: $$('[name=before]'), after: $$('[name=after]') }
  // From the square outwards
  const dots = { before: [...item.querySelectorAll('[name=before] ~ i')].reverse(), after: [...item.querySelectorAll('[name=after] ~ i')] }
  let timer, failed = false, back, last = 'before'

  function show(all, now) {
    const days = draft[id] ?? UNSET, holiday = all.find(holiday => holiday.id === id) ?? times(id, { [id]: days }, now)[0]
    for (const name of ['before', 'after']) {
      inputs[name].value = days[name]
      dots[name].forEach((dot, i) => dot.classList.toggle('lit', i < days[name]))
    }
    const on = !!draft[id] && holiday.starts <= now, others = !draft[id] ? [] : all.filter(other => other !== holiday && other.starts < holiday.ends && holiday.starts < other.ends)
    item.classList.toggle('on', on)
    $$('.tag').hidden = !on
    $$('.date').textContent = FULL(Date.parse(holiday.day))
    const length = days.before + 1 + days.after
    $$('.span').textContent = draft[id] ? `${span(holiday)}, ${length} ${length === 1 ? 'day' : 'days'}` : 'Off until you set it'
    $$('.year').replaceChildren(...draft[id] ? bars(firstDay(holiday), lastDay(holiday)) : [], ...others.flatMap(other => {
      const [from, to] = shared(holiday, other)
      return from > to ? [] : bars(from, to, 'both')
    }))
    $$('.note').textContent = `${failed && !same(draft[id], saved[id]) ? 'Not saved. ' : ''}${overlapText(holiday, others)}`
  }

  function say(text, buttons = {}) {
    for (const row of rows) if (row.id !== id) row.quiet()
    $$('[role=status]').textContent = text
    said.classList.toggle('shown', !!text)
    said.classList.toggle('failed', !!buttons.retry)
    // A button that goes away gives the focus back to the days it was about.
    const focused = document.activeElement
    $$('.retry').hidden = !buttons.retry
    $$('.undo').hidden = !buttons.undo
    if (said.contains(focused) && !focused.checkVisibility()) inputs[last].focus()
  }
  const quiet = () => { if (said.classList.contains('shown')) { $$('[role=status]').textContent = ''; said.classList.remove('shown'); $$('.retry').hidden = $$('.undo').hidden = true } }

  function change(name, days) {
    last = name
    const current = draft[id] ?? UNSET
    if (current[name] === days) return
    draft[id] = { ...current, [name]: days }
    update()
  }
  // Sends the days to the games. `undoing` puts back what was there, and that can't be undone again.
  async function save(undoing = false) {
    clearTimeout(timer)
    timer = undefined
    if (same(draft[id], saved[id])) {
      if (failed) { failed = false; say(''); update() }
      return
    }
    const wanted = draft[id], before = saved[id]
    try {
      const settings = await alone(() => store('holidays:change', { holiday: id, ...wanted }))
      saved[id] = settings[id]
      failed = false
      back = before
      const { starts, ends } = times(id, { [id]: wanted }, Date.now())[0]
      say(`${undoing ? 'Undone' : 'Saved'}. ${name} is ${span({ starts, ends })}. Games have it within a minute.`, { undo: !undoing && !!before })
    } catch (error) {
      failed = true
      back = saved[id]
      say(`${name} is not saved. ${error.refused ?? 'Check your connection.'}`, { retry: true, undo: true })
    }
    update()
  }

  $$('.undo').onclick = () => {
    draft[id] = back
    update()
    if (same(draft[id], saved[id])) { failed = false; say(`Undone. ${name} is as it was.`); update() } else save(true)
  }
  $$('.retry').onclick = () => save()
  strip.oninput = ({ target }) => {
    change(target.name, target.valueAsNumber)
    clearTimeout(timer)
    timer = setTimeout(save, PAUSE)
  }
  strip.addEventListener('focusout', () => { if (timer) save() })

  // The dots follow the pointer itself, because phones only let people drag a native slider by its handle.
  strip.onpointerdown = event => {
    if (event.button || !event.isPrimary) return
    event.preventDefault()
    const square = $$('.day').getBoundingClientRect(), name = event.clientX < square.left + square.width / 2 ? 'before' : 'after', start = draft[id]
    const step = inputs[name].offsetWidth / MAX_DAYS, edge = inputs[name].getBoundingClientRect()
    const follow = ({ clientX }) => change(name, Math.min(MAX_DAYS, Math.max(0, Math.ceil((name === 'before' ? edge.right - clientX : clientX - edge.left) / step))))
    const stop = () => { strip.onpointermove = strip.onpointerup = strip.onpointercancel = null }
    strip.setPointerCapture(event.pointerId)
    inputs[name].focus({ preventScroll: true, focusVisible: false })
    // A finger may be about to scroll the page. Then the browser cancels this, and nothing has changed.
    if (event.pointerType !== 'touch') follow(event)
    strip.onpointermove = follow
    strip.onpointerup = event => { stop(); follow(event); save() }
    strip.onpointercancel = () => { stop(); draft[id] = start; update() }
  }
  return { id, item, show, quiet }
}

// One change at a time, so that the last one wins.
let queue = Promise.resolve()
const alone = work => { const turn = queue.then(work); queue = turn.catch(() => {}); return turn }

const upcoming = now => IDS.flatMap(id => times(id, draft, now))
function update() {
  const now = Date.now(), all = upcoming(now)
  for (const { show } of rows) show(all, now)
}

async function open() {
  try {
    const settings = await store('holidays:settings')
    saved = { ...settings }
    draft = { ...settings }
  } catch {
    $('problem').hidden = false
    return
  }
  rows = IDS.map(makeRow)
  $('list').replaceChildren(...rows.map(({ item }) => item))
  $('problem').hidden = true
  $('page').hidden = false
  update()
}
$('again').onclick = async () => {
  await open()
  if ($('problem').hidden) document.querySelector('.strip input').focus()
}
addEventListener('beforeunload', event => { if (saved && IDS.some(id => !same(draft[id], saved[id]))) event.preventDefault() })

await admin
await open()
