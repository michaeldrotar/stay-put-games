// Keeps a game's saves on this device and in the player's account the same. account.js decides when, and README.md says what `game` holds.
// The device always saves first. Nothing here replaces a save unless the account holds that exact save, or its player chose to.
import { GAMES, MAX_DATA } from './games.js'

const KEY = 'stay-put-account'

// A short fingerprint, to tell if a save changed since it was last sent.
export function print(text) {
  if (text === null) return ''
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${text.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`
}

// `store(name, details, leaving)` asks the save store as whoever is signed in.
export function createSync(game, store, box = localStorage) {
  const { slots } = GAMES[game.id]
  // Two saves with the same mark hold the same progress.
  const mark = data => print(data && game.progress ? game.progress(data) : data)
  // `user` is whose saves these are. `saves` has what the account held of each when they last matched.
  // `aside` holds the saves of other people who signed in here, until they are back.
  const load = () => {
    let state
    try { state = JSON.parse(box.getItem(KEY)) } catch { /* Damaged, so everything is compared again. */ }
    const { user = null, saves = {}, aside = {} } = state ?? {}
    return { user, saves, aside }
  }
  const change = update => {
    const state = load()
    update(state)
    box.setItem(KEY, JSON.stringify(state))
  }
  // An answer can arrive late, when someone else has signed in or a newer one is already here. It doesn't count then.
  const remember = (slot, revision, data, user = load().user) => change(state => {
    if (state.user === user && !(state.saves[slot]?.revision > revision)) state.saves[slot] = { revision, mark: mark(data), ...(data && { score: game.score?.(data), started: game.started?.(data) }) }
  })
  // Whether a save can be what became of the one in the account. Otherwise the account keeps that one too.
  const carriesOn = (base, data) => (!game.score || game.score(data) >= base.score) && (!game.started || game.started(data) === base.started)
  const forget = slot => change(state => { delete state.saves[slot] })
  const isSent = (slot, data = game.read(slot), base = load().saves[slot]) => data === undefined || (base?.revision ? base.mark === mark(data) : data === null)

  // The answer to a save can get lost, such as when the page closes. So each slot also notes what it `tried` to send since the last answer.
  // It's only there to ask fewer questions, so a device without room for it still sends.
  const noteTry = (slot, data) => { try { change(state => {
    const held = state.saves[slot] ??= { revision: 0 }, tried = mark(data)
    held.tried = [...(held.tried ?? []).filter(other => other !== tried).slice(-19), tried]
  }) } catch { /* No room. */ } }
  // Whether the account's `row` came from this device after all. Then it counts as answered.
  function isOwn(slot, { revision, data = null }) {
    const held = load().saves[slot]
    if (held?.revision === revision || !held?.tried?.includes(mark(data))) return false
    remember(slot, revision, data)
    return true
  }

  // Sends what is on this device. Gives what the account holds instead, if that is newer than revision `base`, or 'large' if it can't be sent.
  async function send(slot, base, { chosen, leaving } = {}) {
    const { user, saves: { [slot]: held } } = load(), data = game.read(slot), at = { game: game.id, slot, base }
    if (data?.length > MAX_DATA) return 'large'
    noteTry(slot, data)
    const { newer, revision } = data === null
      ? await store('erase', at, leaving)
      : await store('push', { ...at, data, version: game.version, note: game.describe(data).slice(0, 80), ...((chosen || held && !carriesOn(held, data)) && { chosen: true }) }, leaving)
    if (newer) return load().user === user && isOwn(slot, newer) ? send(slot, newer.revision, { chosen, leaving }) : newer
    remember(slot, revision, data, user)
  }

  function take(slot, { data = null, revision }) {
    if (!game.write(slot, data)) return false
    // The game may store it a little differently.
    remember(slot, revision, game.read(slot))
    return true
  }

  // Brings one save together with its `row` in the account. Gives the row again if that changed in the meantime, or why it has to wait.
  async function settle(slot, row, rows) {
    if (row) isOwn(slot, row)
    const here = game.read(slot), base = load().saves[slot], sent = isSent(slot, here, base)
    if (here === undefined) return 'unreadable'
    if (!row) {
      forget(slot)
      return here === null ? undefined : send(slot, 0)
    }
    if (row.revision === base?.revision) return sent ? undefined : send(slot, row.revision)
    if (here === null ? row.gone : !row.gone && mark(here) === mark(row.data)) return void remember(slot, row.revision, here)
    // Someone who carried on playing after the save was deleted elsewhere keeps their progress.
    if (row.gone && !sent) return send(slot, row.revision)
    if (row.version > game.version) return 'outdated'
    if (!game.idle()) return 'waiting'
    if (sent || here === null) return take(slot, row) ? undefined : 'unreadable'

    // Both have progress. If this device's save was never in the account, both can stay when there is room.
    const free = !base?.revision && slots.find(other => other !== slot && game.read(other) === null && (rows[other]?.gone ?? true))
    if (free) {
      if (!game.write(free, here)) return 'unreadable'
      if (!take(slot, row)) { game.write(free, null); return 'unreadable' }
      const newer = await send(free, rows[free]?.revision ?? 0)
      if (newer === 'large') return newer
      rows[free] = newer ?? { slot: free, ...load().saves[free] }
      return
    }
    if (here.length > MAX_DATA) return 'large' // It couldn't be kept if the player picked the other one.
    const choice = await game.choose({ slot, here, online: row.data, savedAt: row.savedAt })
    if (choice === 'here') return send(slot, row.revision, { chosen: true })
    if (choice !== 'online') return 'waiting'
    const latest = game.read(slot)
    if (latest !== null) await store('setAside', { game: game.id, slot, data: latest, version: game.version, note: game.describe(latest).slice(0, 80) })
    // They may have carried on in the meantime. Then they are asked again.
    if (game.read(slot) !== latest) return row
    if (!game.idle()) return 'waiting'
    return take(slot, row) ? undefined : 'unreadable'
  }

  // Saves that belong to someone else are put aside for them. A new account can start with a copy of them.
  async function settleOwner(user) {
    const { user: before, aside: { [user]: own } } = load()
    if (before === user) return true
    if (!before) { change(state => { state.user = user }); return true }
    if (!game.idle() || slots.some(slot => game.read(slot) === undefined)) return false
    const here = () => Object.fromEntries(slots.map(slot => [slot, game.read(slot)]).filter(([, save]) => save !== null))
    const put = saves => slots.map(slot => game.write(slot, saves[slot] ?? null)).every(done => done !== false)
    const bring = !own && Object.keys(here()).length > 0 && await game.adopt(Object.values(here()))
    // Everyone's saves stay put aside until the switch worked, because the device can run out of room at any point.
    const data = here()
    change(state => { state.aside[before] = { saves: state.saves, data } })
    try {
      if (!bring && !put(own?.data ?? {})) throw new Error('This device has no room for the saves of whoever signed in.')
      change(state => {
        delete state.aside[user]
        state.saves = own?.saves ?? {}
        state.user = user
      })
    } catch (error) {
      if (put(data)) change(state => { delete state.aside[before] })
      throw error
    }
    return true
  }

  return {
    // Whether the saves on this device were last sent by `user`.
    owner: () => load().user,

    // Compares everything. Gives 'saved', or why something has to wait.
    async check(user) {
      if (!await settleOwner(user)) return 'waiting'
      const { saves } = load(), have = Object.fromEntries(Object.entries(saves).map(([slot, { revision }]) => [slot, revision]))
      const rows = Object.fromEntries((await store('pull', { game: game.id, have })).map(row => [row.slot, row]))
      let status = 'saved'
      for (const slot of slots) {
        // A save that was sent while the rows were on their way is newer than its row.
        const { revision = 0 } = load().saves[slot] ?? {}
        if (revision > (have[slot] ?? 0)) rows[slot] = { slot, revision }
        let result = rows[slot]
        // Another device can save at the same moment, so this looks again a few times.
        for (let tries = 0; tries < 4; tries++) {
          try { result = await settle(slot, result, rows) } catch (error) {
            // Only this save was turned down, so the others go on.
            if (!error.refused) throw error
            console.warn('Stay Put Games account:', error)
            result = 'offline'
          }
          if (typeof result !== 'object') break
        }
        // A question for the player comes before anything else there is to say.
        if (result && status !== 'waiting') status = typeof result === 'string' ? result : 'waiting'
      }
      return status
    },

    // Sends what changed, without asking for anything else. Gives false when `check` has to sort something out.
    async sendChanges(user, leaving) {
      if (load().user !== user) return false
      const { saves } = load(), changed = slots.filter(slot => !isSent(slot))
      const sent = await Promise.allSettled(changed.map(slot => send(slot, saves[slot]?.revision ?? 0, { leaving })))
      const failed = sent.find(({ status, reason }) => status === 'rejected' && !reason.refused)
      if (failed) throw failed.reason
      return sent.every(({ status, value }) => status === 'fulfilled' && !value)
    },
  }
}
