import test from 'node:test'
import assert from 'node:assert/strict'
import { convexTest } from 'convex-test'
import { Webhook } from 'standardwebhooks'
import { api } from '../convex/_generated/api.js'
import schema from '../convex/schema.js'
import { pack, unpack } from '../public/account/pack.js'
import { createSync } from '../public/account/sync.js'
import { TERMS } from '../public/account/terms.js'

const modules = {
  '../convex/_generated/api.js': () => import('../convex/_generated/api.js'),
  '../convex/saves.js': () => import('../convex/saves.js'),
  '../convex/http.js': () => import('../convex/http.js'),
}
const QUERIES = ['pull', 'all', 'read', 'admin', 'browse', 'agreement']
const CLOSED = new Error('The page closed')
const refuses = (promise, message) => assert.rejects(promise, error => message.test(String(error.data ?? error.message)))

// The real store, and devices that play a game whose save is a list of what its player did.
function setUp() {
  const backend = convexTest(schema, modules)
  const as = (user, roles) => {
    const player = backend.withIdentity({ subject: user, roles })
    return (name, args = {}) => player[QUERIES.includes(name) ? 'query' : 'mutation'](api.saves[name], args)
  }
  function device({ version = 1, ...extra } = {}) {
    const box = new Map(), saves = new Map(), owners = []
    const self = {
      saves, box, online: true, answers: true, idle: true, choice: undefined, asked: 0, user: null,
      play(slot, ...did) { saves.set(slot, JSON.stringify([...JSON.parse(saves.get(slot) ?? '[]'), ...did])) },
      at: slot => saves.has(slot) ? JSON.parse(saves.get(slot)) : null,
    }
    const game = {
      id: 'riftwright', version, ...extra, idle: () => self.idle,
      read: slot => saves.get(slot) === 'damaged' ? undefined : saves.get(slot) ?? null,
      write(slot, data) { if (self.closed ||= self.closes === slot) throw CLOSED; if (data?.includes('ada’s') && (self.noRoom === 'saves' || self.noRoom === 'some saves' && slot === '2')) return false; if (data === null) saves.delete(slot); else saves.set(slot, data); return true },
      describe: data => `Did ${JSON.parse(data).length}`,
      choose: async () => { self.asked++; self.onChoose?.(); return self.choice },
    }
    const sync = createSync(game, async (name, args) => {
      if (!self.online) throw new Error('Offline')
      const answer = await as(self.user)(name, args).catch(error => { throw Object.assign(error, { refused: error.data }) })
      await self.delay
      if (!self.answers) throw new Error('The answer got lost')
      return answer
    }, { getItem: key => box.get(key) ?? null, setItem(key, value) { if (self.closed) throw CLOSED; if (self.noRoom === 'notes') throw new Error('No room'); box.set(key, value) } })
    // What session.js notes when this device changes hands.
    const hands = () => ({ since: `${owners.length}`, deleted: owners.flatMap((owner, i) => owner === 'deleted' ? [`${i + 1}`] : []) })
    self.check = user => {
      self.user = user
      if (owners.length && owners.at(-1) === null) owners[owners.length - 1] = user
      else if (owners.at(-1) !== user) owners.push(user)
      return sync.check(user, hands())
    }
    self.signOut = () => { owners.push(null); return sync.switchTo(null, hands()) }
    // Nobody is signed in, and nobody signed out either.
    self.runOut = () => sync.switchTo(null, hands())
    self.remove = user => { owners.forEach((owner, i) => { if (owner === user) owners[i] = 'deleted' }); owners.push(null) }
    // What a game does to say that a slot has nothing to do with the account's save any more.
    self.forget = slot => { const notes = JSON.parse(box.get('stay-put-account')); delete notes.saves[slot]; box.set('stay-put-account', JSON.stringify(notes)) }
    self.send = user => { self.user = user; return sync.sendChanges(user) }
    return self
  }
  return { backend, as, device }
}

test('a guest’s save goes into their new account and on to their next device', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  pc.play('1', 'a')
  assert.equal(await pc.check('ada'), 'saved')
  await phone.check('ada')
  assert.deepEqual(phone.at('1'), ['a'])

  phone.play('1', 'b')
  assert.equal(await phone.send('ada'), true)
  await pc.check('ada')
  assert.deepEqual(pc.at('1'), ['a', 'b'])
  assert.equal(pc.asked + phone.asked, 0)
})

test('a guest’s save moves to an empty slot when the account has another one there', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  pc.play('1', 'a')
  await pc.check('ada')
  phone.play('1', 'b')
  assert.equal(await phone.check('ada'), 'saved')
  assert.deepEqual([phone.at('1'), phone.at('2')], [['a'], ['b']])
  await pc.check('ada')
  assert.deepEqual([pc.at('1'), pc.at('2')], [['a'], ['b']])
  assert.equal(phone.asked, 0)
})

for (const [choice, kept, other] of [['here', ['a', 'phone'], ['a', 'pc']], ['online', ['a', 'pc'], ['a', 'phone']]]) {
  test(`when both devices moved on and the player picks ${choice}, the other save can be restored`, async () => {
    const { as, device } = setUp(), pc = device(), phone = device()
    pc.play('1', 'a')
    await pc.check('ada')
    await phone.check('ada')
    pc.play('1', 'pc')
    await pc.send('ada')
    phone.play('1', 'phone')
    assert.equal(await phone.send('ada'), false)

    phone.idle = false
    assert.equal(await phone.check('ada'), 'waiting')
    phone.idle = true
    assert.equal(await phone.check('ada'), 'waiting')
    assert.deepEqual(phone.at('1'), ['a', 'phone'])

    phone.choice = choice
    assert.equal(await phone.check('ada'), 'saved')
    await pc.check('ada')
    assert.deepEqual([phone.at('1'), pc.at('1')], [kept, kept])

    const [copy] = (await as('ada')('all')).copies.filter(({ why }) => why === 'replaced')
    assert.deepEqual(JSON.parse(await as('ada')('read', { id: copy.id })), other)
    await as('ada')('restore', { id: copy.id })
    await pc.check('ada')
    assert.deepEqual(pc.at('1'), other)
  })
}

test('a difference that isn’t progress is neither sent nor asked about', async () => {
  const { as, device } = setUp(), progress = text => JSON.stringify(JSON.parse(text).filter(did => did !== 'waited')), pc = device({ progress }), phone = device({ progress })
  pc.play('1', 'a')
  await pc.check('ada')
  await phone.check('ada')
  pc.play('1', 'waited')
  await pc.send('ada')
  assert.deepEqual((await as('ada')('pull', { game: 'riftwright', have: {} })).map(({ revision }) => revision), [1])
  phone.play('1', 'b')
  await phone.send('ada')
  assert.equal(await pc.check('ada'), 'saved')
  assert.deepEqual([pc.at('1'), pc.asked], [['a', 'b'], 0])
})

test('a save that didn’t grow out of the one in the account never replaces it without asking', async () => {
  const { device } = setUp(), pc = device()
  pc.play('1', 'a')
  await pc.check('ada')
  for (const slot of ['2', '3']) pc.play(slot, slot)
  await pc.check('ada')
  pc.saves.set('1', '["imported"]')
  pc.forget('1')
  assert.equal(await pc.send('ada'), false)
  assert.equal(await pc.check('ada'), 'waiting')
  assert.deepEqual([pc.at('1'), pc.asked], [['imported'], 1])
  pc.choice = 'online'
  assert.equal(await pc.check('ada'), 'saved')
  assert.deepEqual(pc.at('1'), ['a'])
})

// Each save here starts with what its player did first, and gets longer as they get further.
const judged = { score: text => JSON.parse(text).length, started: text => JSON.parse(text)[0] }
for (const [what, before, after, kept] of [
  ['an older save', ['a', 'b', 'c'], ['a', 'b'], true],
  ['a save that got further another way', ['a', 'b'], ['a', 'c', 'd'], false],
  ['another playthrough', ['a', 'b'], ['new', 'b', 'c'], true],
]) test(`${what} in place of the one in the account ${kept ? 'leaves a copy that can be restored' : 'is routine'}`, async () => {
  const { as, device } = setUp(), pc = device(judged)
  // The routine copy of the day is already there.
  pc.play('1', 'a')
  await pc.check('ada')
  pc.saves.set('1', JSON.stringify(before))
  await pc.send('ada')
  pc.saves.set('1', JSON.stringify(after))
  assert.equal(await pc.send('ada'), true)
  assert.equal(pc.asked, 0)

  const copies = (await as('ada')('all')).copies.filter(({ why }) => why === 'replaced')
  assert.deepEqual(await Promise.all(copies.map(async ({ id }) => JSON.parse(await as('ada')('read', { id })))), kept ? [before] : [])
})

test('a device that doesn’t know how far the account’s save was keeps a copy of it', async () => {
  const { as, device } = setUp(), pc = device()
  pc.play('1', 'a')
  await pc.check('ada')
  const updated = device(judged)
  for (const from of ['saves', 'box']) for (const [key, value] of pc[from]) updated[from].set(key, value)
  updated.play('1', 'b')
  await updated.send('ada')
  updated.play('1', 'c')
  await updated.send('ada')
  assert.deepEqual((await as('ada')('all')).copies.filter(({ why }) => why === 'replaced').map(({ note }) => note), ['Did 1'])
})

test('nothing changes on the device while the game is busy', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  pc.play('1', 'a')
  await pc.check('ada')
  await phone.check('ada')
  phone.play('1', 'b')
  await phone.send('ada')
  pc.idle = false
  assert.equal(await pc.check('ada'), 'waiting')
  assert.deepEqual(pc.at('1'), ['a'])
})

test('a player who plays on while their choice is being saved keeps the save they chose', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  pc.play('1', 'a')
  await pc.check('ada')
  await phone.check('ada')
  pc.play('1', 'pc')
  await pc.send('ada')
  phone.play('1', 'phone')
  phone.choice = 'online'
  let saved
  phone.onChoose = () => { phone.delay = new Promise(resolve => { saved = resolve }) }
  const checking = phone.check('ada')
  while (!saved) await new Promise(resolve => setTimeout(resolve))
  phone.onChoose = undefined
  phone.idle = false
  saved()
  assert.equal(await checking, 'waiting')
  assert.deepEqual(phone.at('1'), ['a', 'phone'])
  phone.idle = true
  assert.equal(await phone.check('ada'), 'saved')
  assert.deepEqual(phone.at('1'), ['a', 'pc'])
})

test('a player who carries on after an answer got lost isn’t asked about their own save', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  await pc.check('ada')
  pc.answers = false
  for (const step of ['a', 'b', 'c']) {
    pc.play('1', step)
    await assert.rejects(pc.send('ada'))
  }
  pc.answers = true
  pc.play('1', 'd')
  assert.equal(await pc.check('ada'), 'saved')
  assert.deepEqual([pc.at('1'), pc.at('2'), pc.asked], [['a', 'b', 'c', 'd'], null, 0])

  // What another device did after that is still something to ask about.
  await phone.check('ada')
  pc.answers = false
  pc.play('1', 'e')
  await assert.rejects(pc.send('ada'))
  await phone.check('ada')
  phone.play('1', 'phone')
  await phone.send('ada')
  pc.answers = true
  pc.play('1', 'f')
  assert.equal(await pc.check('ada'), 'waiting')
  assert.equal(pc.asked, 1)
})

test('someone else signing in on the same device never mixes the saves', async () => {
  const { device } = setUp(), pc = device()
  pc.play('1', 'ada’s')
  await pc.check('ada')
  pc.play('1', 'not sent yet')
  await pc.check('ben')
  assert.deepEqual([pc.at('1'), pc.asked], [null, 0])
  pc.play('1', 'ben’s')
  await pc.check('ben')
  await pc.check('ada')
  assert.deepEqual([pc.at('1'), pc.asked], [['ada’s', 'not sent yet'], 0])

  const other = device()
  await other.check('ben')
  assert.deepEqual(other.at('1'), ['ben’s'])
})

test('nothing gets lost or mixed up when there is no room to switch between accounts', async () => {
  for (const noRoom of ['notes', 'saves', 'some saves']) {
    const { as, device } = setUp(), pc = device()
    const online = async user => (await as(user)('pull', { game: 'riftwright', have: {} })).map(({ slot, data }) => [slot, JSON.parse(data)])
    for (const slot of ['1', '2']) pc.play(slot, 'ada’s')
    await pc.check('ada')
    pc.play('1', 'not sent yet')
    await pc.check('ben')
    for (const slot of ['1', '2']) pc.play(slot, 'ben’s')
    await pc.check('ben')
    pc.play('1', 'not sent either')
    if (noRoom === 'notes') {
      pc.noRoom = noRoom
      assert.throws(() => pc.signOut(), /room/)
    }

    pc.noRoom = noRoom
    await assert.rejects(pc.check('ada'), /room/, noRoom)
    assert.deepEqual([pc.at('1'), pc.at('2')], [['ben’s', 'not sent either'], ['ben’s']], noRoom)
    assert.deepEqual(await online('ada'), [['1', ['ada’s']], ['2', ['ada’s']]], noRoom)

    pc.noRoom = undefined
    assert.equal(await pc.check('ada'), 'saved')
    assert.deepEqual(await online('ada'), [['1', ['ada’s', 'not sent yet']], ['2', ['ada’s']]], noRoom)
    await pc.check('ben')
    assert.deepEqual(await online('ben'), [['1', ['ben’s', 'not sent either']], ['2', ['ben’s']]], noRoom)
  }
})

test('an answer that arrives after someone else signed in doesn’t count for them', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  phone.play('1', 'ben’s')
  await phone.check('ben')
  pc.play('1', 'a')
  await pc.check('ada')
  pc.play('1', 'b')
  let answer
  pc.delay = new Promise(resolve => { answer = resolve })
  const late = pc.send('ada')
  await new Promise(resolve => setTimeout(resolve, 20))
  pc.delay = undefined
  await pc.check('ben')
  answer()
  await late
  assert.deepEqual(pc.at('1'), ['ben’s'])
  phone.play('1', 'more')
  await phone.send('ben')
  await pc.check('ben')
  assert.deepEqual(pc.at('1'), ['ben’s', 'more'])
  await pc.check('ada')
  assert.deepEqual([pc.at('1'), pc.asked], [['a', 'b'], 0])
})

test('signing out hides a player’s saves until they are back, even if the store can’t be reached', async () => {
  const { device } = setUp(), pc = device()
  pc.play('1', 'a')
  await pc.check('ada')
  pc.play('1', 'not sent yet')
  assert.equal(pc.signOut(), undefined)
  assert.equal(pc.at('1'), null)

  pc.online = false
  await assert.rejects(pc.check('ada'))
  assert.deepEqual(pc.at('1'), ['a', 'not sent yet'])
  pc.online = true
  assert.equal(await pc.check('ada'), 'saved')
  const phone = device()
  await phone.check('ada')
  assert.deepEqual([phone.at('1'), pc.asked], [['a', 'not sent yet'], 0])
})

test('a player whose sign-in ran out carries on with their own save', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  pc.play('1', 'a')
  await pc.check('ada')
  for (const did of ['b', 'c']) {
    pc.runOut()
    pc.play('1', did)
  }
  assert.deepEqual(pc.at('1'), ['a', 'b', 'c'])
  await pc.check('ben')
  assert.equal(pc.at('1'), null)
  await pc.check('ada')
  await phone.check('ada')
  assert.deepEqual([phone.at('1'), pc.asked], [['a', 'b', 'c'], 0])
})

test('what a guest did joins whoever signs in, beside what they hadn’t sent yet', async () => {
  const { device } = setUp(), pc = device(), phone = device()
  pc.play('1', 'a')
  await pc.check('ada')
  pc.play('1', 'not sent yet')
  pc.signOut()
  pc.play('1', 'guest')
  assert.equal(await pc.check('ada'), 'saved')
  assert.deepEqual([pc.at('1'), pc.at('2')], [['a', 'not sent yet'], ['guest']])
  await phone.check('ada')
  assert.deepEqual([phone.at('1'), phone.at('2'), pc.asked], [['a', 'not sent yet'], ['guest'], 0])

  // Then the guest has none any more.
  pc.signOut()
  assert.deepEqual([pc.at('1'), pc.at('2')], [null, null])
  await pc.check('ben')
  assert.deepEqual([pc.at('1'), pc.at('2')], [null, null])
})

test('a guest’s saves that an older version of this script put aside join whoever is signed in', async () => {
  const { device } = setUp(), pc = device()
  pc.play('1', 'a')
  await pc.check('ada')
  const notes = JSON.parse(pc.box.get('stay-put-account'))
  pc.box.set('stay-put-account', JSON.stringify({ ...notes, aside: { guest: { saves: {}, data: { 1: '["guest"]' } } } }))
  assert.equal(await pc.check('ada'), 'saved')
  assert.deepEqual([pc.at('1'), pc.at('2')], [['a'], ['guest']])
})

for (const [choice, kept, other] of [['here', ['guest'], ['1', 'not sent yet']], ['online', ['1', 'not sent yet'], ['guest']]]) {
  test(`without an empty slot for what a guest did, the player picks ${choice} and the other one can be restored`, async () => {
    const { as, device } = setUp(), pc = device(), phone = device()
    for (const slot of ['1', '2', '3']) pc.play(slot, slot)
    await pc.check('ada')
    pc.play('1', 'not sent yet')
    pc.signOut()
    pc.play('1', 'guest')

    // It waits for as long as they don’t pick, and what they do until then is sent too.
    assert.equal(await pc.check('ada'), 'waiting')
    pc.idle = false
    pc.play('2', 'more')
    assert.equal(await pc.send('ada'), false)
    assert.equal(await pc.check('ada'), 'waiting')
    pc.runOut()
    pc.idle = true
    await phone.check('ada')
    assert.deepEqual([phone.at('1'), phone.at('2')], [['1', 'not sent yet'], ['2', 'more']])

    pc.choice = choice
    assert.equal(await pc.check('ada'), 'saved')
    assert.equal(await pc.send('ada'), true)
    await phone.check('ada')
    assert.deepEqual([pc.at('1'), phone.at('1'), pc.asked], [kept, kept, 2])
    const copies = (await as('ada')('all')).copies.filter(({ why }) => why === 'replaced')
    assert.deepEqual(await Promise.all(copies.map(async ({ id }) => JSON.parse(await as('ada')('read', { id })))), [other])
  })
}

test('the saves of a deleted account are a guest’s, and everyone else’s stay put away', async () => {
  for (const open of [true, false]) {
    const { device } = setUp(), pc = device()
    await pc.check('ben')
    pc.play('1', 'ben’s')
    await pc.check('ada')
    pc.play('1', 'ada’s')
    await pc.check('ada')
    if (!open) {
      // Ada signed out, someone played without an account, and the game was closed when Ada came back to delete theirs.
      pc.signOut()
      pc.play('1', 'guest')
    }
    pc.remove('ada')
    pc.runOut()
    assert.deepEqual([pc.at('1'), pc.at('2')], open ? [['ada’s'], null] : [['guest'], ['ada’s']])
    await pc.check('new')
    assert.deepEqual([pc.at('1'), pc.at('2')], open ? [['ada’s'], null] : [['guest'], ['ada’s']])
    await pc.check('ben')
    assert.deepEqual([pc.at('1'), pc.at('2'), pc.asked], [['ben’s'], null, 0])
  }
})

test('a page that closes while the saves change hands loses and mixes nothing', async () => {
  for (const slot of ['1', '2']) for (const [from, to] of [['ada', null], ['ada', 'ben'], [null, 'ada']]) for (const played of [false, true]) {
    const { device } = setUp(), pc = device(), what = `${from} to ${to}, closed at ${slot}`
    await pc.check('ben')
    for (const slot of ['1', '2']) pc.play(slot, 'ben')
    await pc.check('ada')
    for (const slot of ['1', '2']) pc.play(slot, 'ada')
    if (!from) {
      pc.signOut()
      for (const slot of ['1', '2']) pc.play(slot, 'guest')
    }
    pc.closes = slot
    await assert.rejects(async () => to ? pc.check(to) : pc.signOut(), CLOSED, what)
    pc.closes = pc.closed = undefined
    if (played) pc.play('3', 'later')

    // The next page may not know who is here yet.
    pc.runOut()
    if (to) await pc.check(to)
    assert.deepEqual([pc.at('1'), pc.at('2')], to ? [[to], [to]] : [null, null], what)
    const everywhere = [...pc.saves.values(), pc.box.get('stay-put-account')].join()
    for (const did of ['ben', 'ada', ...from ? [] : ['guest'], ...played ? ['later'] : []]) assert.ok(everywhere.includes(did), `${what}: ${did}`)
    await pc.check('ada')
    assert.deepEqual([pc.at('1'), pc.at('2')], [['ada'], ['ada']], what)
  }
})

test('erasing a save reaches other devices, unless they played on', async () => {
  const { as, device } = setUp(), pc = device(), phone = device(), tablet = device()
  pc.play('1', 'a')
  await pc.check('ada')
  await phone.check('ada')
  await tablet.check('ada')
  tablet.play('1', 'b')
  pc.saves.delete('1')
  await pc.check('ada')
  await phone.check('ada')
  assert.equal(phone.at('1'), null)
  assert.deepEqual((await as('ada')('all')).copies.map(({ note, why }) => [note, why]), [['Did 1', 'replaced']])
  await tablet.check('ada')
  await phone.check('ada')
  assert.deepEqual(phone.at('1'), ['a', 'b'])
})

test('deleting a save on the account page deletes its copies too', async () => {
  const { as, device } = setUp(), pc = device()
  pc.play('1', 'a')
  await pc.check('ada')
  pc.play('1', 'b')
  await pc.send('ada')
  const { saves, copies } = await as('ada')('all')
  assert.equal(copies.length, 1)
  await as('ada')('remove', { id: saves[0].id })
  assert.deepEqual(await as('ada')('all'), { saves: [], copies: [] })
  await pc.check('ada')
  assert.equal(pc.at('1'), null)
})

test('an older version of the game leaves a newer save alone', async () => {
  const { device } = setUp(), next = device({ version: 2 }), old = device({ version: 1 })
  next.play('1', 'a')
  await next.check('ada')
  old.play('1', 'b')
  assert.equal(await old.check('ada'), 'outdated')
  await next.check('ada')
  assert.deepEqual([old.at('1'), next.at('1')], [['b'], ['a']])
})

test('a save that the game can’t read is left alone, here and online', async () => {
  const { as, device } = setUp(), pc = device()
  pc.play('1', 'a')
  await pc.check('ada')
  pc.saves.set('1', 'damaged')
  assert.equal(await pc.send('ada'), true)
  assert.equal(await pc.check('ada'), 'unreadable')
  assert.equal(pc.saves.get('1'), 'damaged')
  assert.equal((await as('ada')('all')).saves.length, 1)

  // The game can empty the slot to get the account's save back.
  pc.saves.delete('1')
  pc.forget('1')
  assert.equal(await pc.check('ada'), 'saved')
  assert.deepEqual(pc.at('1'), ['a'])
})

test('a save that the store turns down doesn’t hold up the others', async () => {
  const { backend, as, device } = setUp(), pc = device(), phone = device(), huge = 'x'.repeat(200_000)
  phone.play('3', 'a')
  await phone.check('ada')
  pc.play('1', huge)
  pc.play('2', 'b')
  assert.equal(await pc.check('ada'), 'large')
  assert.deepEqual([pc.at('1'), pc.at('3')], [[huge], ['a']])
  pc.play('2', 'c')
  assert.equal(await pc.send('ada'), false)
  assert.equal(await pc.check('ada'), 'large')
  const online = async () => Object.fromEntries((await as('ada')('pull', { game: 'riftwright', have: {} })).map(({ slot, data }) => [slot, JSON.parse(data)]))
  assert.deepEqual(await online(), { 2: ['b', 'c'], 3: ['a'] })

  // Slot 2 has changed too often today.
  await backend.run(async ctx => { for (const row of await ctx.db.query('saves').collect()) if (row.slot === '2') await ctx.db.patch('saves', row._id, { writes: 1000 }) })
  pc.saves.delete('1')
  pc.play('2', 'd')
  pc.play('3', 'e')
  assert.equal(await pc.check('ada'), 'offline')
  assert.deepEqual(await online(), { 2: ['b', 'c'], 3: ['a', 'e'] })
})

test('a packed save is kept as it was', async () => {
  const { as } = setUp(), push = data => as('ada')('push', { game: 'riftwright', slot: '1', data, packed: true, version: 1, note: '', base: 0 })
  const parts = Array.from({ length: 1500 }, (_, i) => ({ id: Math.sin(i).toString(36), name: 'Rivet gun' }))
  for (const text of ['', 'a', 'aaaaaaaa', 'Zoë 🤖 “hi”', '\\"\n\0', JSON.stringify(parts)]) assert.equal(unpack(pack(text), 200_000), text)
  await push(pack(JSON.stringify(parts)))
  assert.deepEqual(JSON.parse((await as('ada')('pull', { game: 'riftwright', have: {} }))[0].data), parts)

  await refuses(push('nonsense!'), /damaged/)
  await refuses(push(pack('x'.repeat(200_001))), /too large/)
  await refuses(push(pack('x'.repeat(5_000_000))), /damaged/)
})

test('only its player can see or change a save', async () => {
  const { backend, as, device } = setUp(), pc = device()
  pc.play('1', 'a')
  await pc.check('ada')
  const [{ id }] = (await as('ada')('all')).saves
  assert.deepEqual(await as('ben')('all'), { saves: [], copies: [] })
  assert.deepEqual(await as('ben')('pull', { game: 'riftwright', have: {} }), [])
  await refuses(as('ben')('read', { id }), /isn’t there/)
  await refuses(as('ben')('remove', { id }), /isn’t there/)
  await refuses(backend.query(api.saves.all, {}), /Sign in/)
})

test('the store turns down unknown games, huge saves and endless changes', async () => {
  const { backend, as } = setUp(), push = (over = {}) => as('ada')('push', { game: 'riftwright', slot: '1', data: 'x', version: 1, note: '', base: 0, ...over })
  await refuses(push({ game: 'chess' }), /no such save/)
  await refuses(push({ game: 'constructor' }), /no such save/)
  await refuses(push({ slot: '4' }), /no such save/)
  await refuses(push({ data: 'x'.repeat(200_001) }), /too large/)
  await push()
  await backend.run(async ctx => { const row = await ctx.db.query('saves').first(); await ctx.db.patch('saves', row._id, { writes: 1000 }) })
  await refuses(push({ base: 1 }), /in one day/)
})

test('copies don’t pile up', async () => {
  const { as } = setUp()
  let base = 0
  for (let i = 0; i < 15; i++) ({ revision: base } = await as('ada')('push', { game: 'riftwright', slot: '1', data: `save ${i}`, version: 1, note: `${i}`, base, chosen: true }))
  assert.deepEqual((await as('ada')('all')).copies.map(({ note }) => note).sort((a, b) => b - a), ['13', '12', '11', '10', '9', '8', '7', '6', '5', '4'])
})

test('deleting the account deletes everything in it, and only a signed message from Clerk can do that', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { backend, as, device } = setUp(), pc = device(), other = device()
  pc.play('1', 'a'); pc.play('2', 'b')
  await pc.check('ada')
  pc.saves.delete('2')
  await pc.check('ada')
  other.play('1', 'ben’s')
  await other.check('ben')

  process.env.CLERK_WEBHOOK_SIGNING_SECRET = `whsec_${btoa('a secret for this test')}`
  const date = new Date(), body = JSON.stringify({ type: 'user.deleted', data: { id: 'ada' } })
  const post = signature => backend.fetch('/clerk-events', { method: 'POST', body, headers: { 'svix-id': 'one', 'svix-timestamp': `${Math.floor(date / 1000)}`, 'svix-signature': signature } })
  assert.equal((await post('v1,nonsense')).status, 400)
  assert.equal((await as('ada')('all')).saves.length, 1)
  assert.equal((await post(new Webhook(process.env.CLERK_WEBHOOK_SIGNING_SECRET).sign('one', date, body))).status, 204)
  assert.deepEqual(await backend.run(async ctx => [...await ctx.db.query('saves').collect(), ...await ctx.db.query('copies').collect()].map(({ user }) => user)), ['ben'])

  // A game that was still open saves once more, and the second pass clears that.
  pc.play('1', 'c')
  await pc.check('ada')
  t.mock.timers.tick(120_000)
  await backend.finishInProgressScheduledFunctions()
  assert.deepEqual((await as('ada')('all')).saves, [])
})

test('no progress is ever lost, whatever order things happen in', async () => {
  let seed = 7
  const random = n => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n }
  for (let round = 0; round < 400; round++) {
    const { backend, as, device } = setUp(), devices = [device(), device()], done = new Set(), log = []
    for (let step = 0; step < 24; step++) {
      const it = devices[random(2)], slot = `${1 + random(3)}`, user = random(3) ? 'ada' : 'ben', event = `${round}.${step}`
      Object.assign(it, { online: random(8) > 0, answers: random(8) > 0, idle: random(4) > 0, choice: ['here', 'online', undefined][random(3)], closes: [undefined, undefined, undefined, '1', '2', '3'][random(6)], closed: false })
      const action = random(7)
      log.push([devices.indexOf(it), action, slot, user, it.online, it.answers, it.idle, it.choice, it.closes].join(' '))
      if (action < 2) { it.play(slot, event); done.add(event) }
      else if (action === 2) await it.send(user).catch(() => {})
      else if (action === 3) {
        const { copies } = await as(user)('all')
        copies.sort((a, b) => a.id < b.id ? -1 : 1)
        if (copies.length) await as(user)('restore', { id: copies[random(copies.length)].id })
      }
      else if (action === 4) try { random(2) ? it.signOut() : it.runOut() } catch { /* It closed. */ }
      else await it.check(user).catch(() => {})
    }
    const stored = await backend.run(async ctx => [...await ctx.db.query('saves').collect(), ...await ctx.db.query('copies').collect()].map(({ data }) => data ?? ''))
    const everywhere = [...stored, ...devices.flatMap(({ saves, box }) => [...saves.values(), box.get('stay-put-account')])].join()
    for (const event of done) assert.ok(everywhere.includes(`${event}"`) || everywhere.includes(`${event}\\"`), `Lost ${event} after:\n${log.join('\n')}`)

    // Once everything is reachable again, one player's devices end up the same.
    for (const it of devices) Object.assign(it, { online: true, answers: true, idle: true, choice: 'online', closes: undefined, closed: false })
    for (const it of [...devices, ...devices]) assert.equal(await it.check('ada'), 'saved')
    assert.deepEqual(Object.fromEntries(devices[0].saves), Object.fromEntries(devices[1].saves), `Different saves after:\n${log.join('\n')}`)
  }
})

test('only an admin can look through saves, a few at a time, of players who agreed to the terms', async () => {
  const { as } = setUp(), owner = 'owner', save = { game: 'riftwright', slot: '1', version: 1, note: '', base: 0 }
  const players = Array.from({ length: 45 }, (_, i) => `player ${i}`), others = Array.from({ length: 25 }, (_, i) => `other ${i}`)
  for (const user of [owner, ...others, ...players]) await as(user)('push', { ...save, data: user })
  for (const user of players) await as(user)('agree', { version: TERMS })
  await as(players[0])('erase', { game: 'riftwright', slot: '1', base: 1 })
  const first = { game: 'riftwright', cursor: null }
  for (const roles of [undefined, ['moderator']]) {
    await refuses(as(owner, roles)('browse', first), /admin/)
    assert.equal(await as(owner, roles)('admin'), false)
  }
  assert.equal(await as(owner, ['admin'])('admin'), true)

  const seen = []
  for (let cursor = null, more = true; more; more = cursor !== null) {
    const { saves, next } = await as(owner, ['admin'])('browse', { game: 'riftwright', cursor })
    for (const save of saves) assert.deepEqual(Object.keys(save).sort(), ['data', 'savedAt'])
    seen.push(...saves.map(save => save.data))
    cursor = next
  }
  assert.deepEqual(seen.sort(), [owner, ...players.slice(1)].sort())
})

test('the account knows which terms its player agreed to, and only takes the current ones', async () => {
  const { as } = setUp()
  assert.equal(await as('ada')('agreement'), null)
  await refuses(as('ada')('agree', { version: '2020-01-01' }), /changed/)
  await as('ada')('agree', { version: TERMS })
  await as('ada')('agree', { version: TERMS })
  assert.equal(await as('ada')('agreement'), TERMS)
  assert.equal(await as('ben')('agreement'), null)
  await as('ada')('removeAll')
  assert.equal(await as('ada')('agreement'), null)
})
