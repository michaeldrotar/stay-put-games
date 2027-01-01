// Lets a game keep its saves in a Stay Put Games account. README.md explains how a game adds it.
// It runs inside other sites, so it never throws into the game. The game's own saves carry on whatever happens here.
import { ACCOUNT_PAGE, available, followUser, maySignedIn, signIn, store } from './session.js'
import { createSync } from './sync.js'

const EVERY = 5 * 60_000
const RECENT = 30_000

export { ACCOUNT_PAGE, available }

// `onChange` gets { signedIn, status } on every change. `status` is null while there is nothing to say, or
// 'saving', 'saved', 'offline', 'waiting' (the game has to be idle first), 'outdated' (reload the game), 'unreadable' or 'large'.
export function openAccount(game, onChange) {
  const sync = createSync(game, store)
  // Someone who signed in before counts as signed in until Clerk has answered and knows better.
  let expected = maySignedIn(), user = null, status = null, checked = 0, busy = false, again = false, leaving = false, following

  const show = next => {
    status = next
    try { onChange({ signedIn: !!user || expected, status }) } catch (error) { console.error(error) }
  }
  // One at a time, across tabs too.
  const alone = work => navigator.locks ? navigator.locks.request('stay-put-account', work) : work()
  async function run(work) {
    if (!user) return
    if (busy) { again = true; return }
    busy = true
    const asked = user
    show('saving')
    let next
    try { next = await alone(() => work(asked)) } catch (error) {
      console.warn('Stay Put Games account:', error)
      next = 'offline'
    }
    busy = false
    if (user === asked) show(next)
    if (again) { again = false; check() }
  }
  function check() {
    if (expected) return connect()
    return run(async user => {
      const result = await sync.check(user)
      checked = Date.now()
      return result
    })
  }
  const send = () => user ? run(async user => await sync.sendChanges(user) ? 'saved' : sync.check(user)) : check()
  // The page may be gone in a moment, so this doesn't wait for anything else that is going on.
  function leave() {
    if (!user || leaving) return
    leaving = true
    sync.sendChanges(user, true).catch(() => {}).finally(() => { leaving = false })
  }

  const follow = () => following ??= followUser(next => {
    user = next
    expected = false
    show(null)
    check()
  }).catch(error => { following = undefined; throw error })
  // For someone who signed in before. If sign-in can't load or answer, the next check tries again.
  function connect() {
    show(navigator.onLine ? 'saving' : 'offline')
    return follow().catch(error => {
      console.warn('Stay Put Games account:', error)
      show('offline')
    })
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave()
    else if (Date.now() - checked > RECENT) check()
  })
  addEventListener('pagehide', leave)
  addEventListener('online', () => check())
  setInterval(() => { if (!document.hidden) send() }, EVERY)
  if (expected) connect()

  return {
    // Whether someone's account was used on this device before, so a signed-out player can be told that saving online stopped.
    usedBefore: () => !!sync.owner(),
    // Rejects when sign-in can't load or answer.
    async signIn() {
      await follow()
      if (!user) await signIn()
    },
    // Call this when the game becomes idle.
    check,
  }
}
