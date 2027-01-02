// The account page: who is signed in, and what their games keep online.
import { GAMES } from './games.js'
import { agree, available, followUser, freshPass, mustAgree, openSession, signIn, store } from './session.js'

const $ = id => document.getElementById(id)
const say = text => { $('status').textContent = text }
const when = time => new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

// Asks before anything that can't be undone.
function sure(question, detail, yes) {
  const dialog = document.querySelector('dialog')
  $('question').textContent = question
  $('detail').textContent = detail
  $('yes').textContent = yes
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true }))
}
$('yes').onclick = () => document.querySelector('dialog').close('yes')
$('no').onclick = () => document.querySelector('dialog').close()

function make(tag, text, props) {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...[text].flat())
  return element
}

// A button that is out of use while it works. `about` says which save it is for, to people who can't see that.
function action(label, about, work, quiet = true) {
  const button = make('button', [label, make('span', ` ${about}`, { className: 'hidden' })], { type: 'button', className: quiet ? 'quiet' : '' })
  button.onclick = async () => {
    button.disabled = true
    try { await work() } catch (error) { say(error.refused ?? 'That didn’t work. Check your connection and try again.') }
    button.disabled = false
  }
  return button
}

async function download({ id, game, slot }) {
  const link = make('a', '', { href: URL.createObjectURL(new Blob([await store('read', { id })], { type: 'application/json' })), download: `${game}-${slot}.json` })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

function line(save, current) {
  const about = `${save.note}, ${when(save.savedAt)}`
  const remove = async () => {
    const detail = current ? 'This deletes it and its earlier copies online, and from your devices the next time you play there. It can’t be undone.' : 'It can’t be undone.'
    if (!await sure(current ? 'Delete this save?' : 'Delete this copy?', `${about}. ${detail}`, 'Delete')) return
    await store('remove', { id: save.id })
    await list('Deleted.')
  }
  const restore = async () => {
    await store('restore', { id: save.id })
    await list('Restored. Your devices get it the next time you play. What it replaced is under earlier copies.')
  }
  return make('li', [make('p', save.note), make('p', when(save.savedAt)), make('div', [
    ...(current ? [] : [action('Restore', about, restore, false)]),
    action('Download', about, () => download(save)),
    action('Delete', about, remove),
  ], { className: 'row' })])
}

async function list(done = '') {
  const { saves, copies } = await store('all')
  const games = Object.entries(GAMES).filter(([id]) => [...saves, ...copies].some(({ game }) => game === id))
  $('saves').replaceChildren(...games.length ? games.flatMap(([id, { name, play }]) => {
    const own = list => list.filter(({ game }) => game === id), current = own(saves), earlier = own(copies)
    return [
      make('h3', make('a', name, { href: play })),
      make('ul', current.map(save => line(save, true))),
      ...(earlier.length ? [make('details', [make('summary', `Earlier copies (${earlier.length})`), make('ul', earlier.map(copy => line(copy, false)))])] : []),
    ]
  }) : [make('p', 'Nothing yet. When you sign in inside a game that offers it, your save shows up here.')])
  say(done)
  if (done) $('status').scrollIntoView({ block: 'center' })
}

async function removeAccount() {
  const { user } = await openSession()
  if (!await sure('Delete your account?', 'Everything your games keep online for you is deleted, in every game. It can’t be undone. Games already on your devices stay there.', 'Delete everything')) return
  $('delete').disabled = true
  say('Deleting…')
  try {
    // Clerk can refuse, so the account goes first. The pass from before still works for a minute.
    const pass = await freshPass()
    await user.delete()
    // A copy of session.js from before an update may not have this, and importing it by name would fail then.
    await import('./session.js').then(session => session.noteDeleted?.(user.id))
    await store('removeAll', {}, false, pass).catch(() => {}) // Clerk tells the store too.
    say('Your account and everything in it is deleted.')
  } catch {
    say('Your account could not be deleted. Sign out, sign in again and then try once more.')
  }
  $('delete').disabled = false
}

const failed = () => say('Sign-in could not load. Reload the page to try again.')
if (!available) say('Accounts aren’t open yet.')
else followUser(async user => {
  $('guest').hidden = !!user
  $('player').hidden = !user
  if (!user) {
    $('saves').replaceChildren()
    return $('status').textContent === 'Loading…' && say('')
  }
  const clerk = await openSession()
  $('who').textContent = `Signed in as ${clerk.user.primaryEmailAddress?.emailAddress ?? clerk.user.fullName}.`
  await list().catch(() => say('Your saves could not be loaded. Reload the page to try again.'))
  $('terms').hidden = !await mustAgree().catch(() => false)
}).catch(failed)

$('sign-in').onclick = () => signIn().catch(failed)
$('sign-out').onclick = async () => (await openSession()).signOut(() => say('You’re signed out.')).catch(failed)
// This page has the only button that deletes an account, because games have to hear of that.
$('profile').onclick = async () => (await openSession()).openUserProfile({ appearance: { elements: { profileSection__danger: { display: 'none' } } } })
$('delete').onclick = removeAccount
$('agree').onclick = async () => {
  try { await agree() } catch (error) { return say(error.refused ?? 'That didn’t work. Check your connection and try again.') }
  $('terms').hidden = true
  $('saves-title').focus()
  say('Thanks! You agreed to our terms.')
}
