import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api.js'
import { internalMutation, mutation, query } from './_generated/server.js'
import { GAMES } from '../public/account/games.js'

const DAY = 86_400_000
const MAX_DATA = 200_000
const MAX_NOTE = 80
const MAX_WRITES = 1000 // a day, for each save
const KEEP = { earlier: 3, replaced: 10 } // for each save

const fail = message => { throw new ConvexError(message) }

async function me(ctx) {
  const identity = await ctx.auth.getUserIdentity()
  return identity?.subject ?? fail('Sign in first.')
}

const place = { game: v.string(), slot: v.string() }
const content = { data: v.string(), version: v.number(), note: v.string() }

function check({ game, slot, data = '', note = '' }) {
  if (!Object.hasOwn(GAMES, game) || !GAMES[game].slots.includes(slot)) fail('That game has no such save.')
  if (data.length > MAX_DATA) fail('This save is too large to keep online.')
  if (note.length > MAX_NOTE) fail('That description is too long.')
}

const rows = (ctx, table, user, { game, slot } = {}) => ctx.db.query(table).withIndex(table === 'saves' ? 'by_user_game_slot' : 'by_user_game_slot_why', q => {
  const own = q.eq('user', user)
  return game ? slot ? own.eq('game', game).eq('slot', slot) : own.eq('game', game) : own
})
const find = (ctx, user, at) => rows(ctx, 'saves', user, at).unique()
const show = ({ slot, revision, version, note, savedAt, data }) => ({ slot, revision, version, note, savedAt, gone: data === undefined, ...(data !== undefined && { data }) })

// Keeps a copy, and lets go of the oldest one of its kind when there are too many.
async function keep(ctx, { user, game, slot, version, note, savedAt, data }, why) {
  const kept = await ctx.db.query('copies').withIndex('by_user_game_slot_why', q => q.eq('user', user).eq('game', game).eq('slot', slot).eq('why', why)).collect()
  if (why === 'earlier' && kept.some(copy => savedAt - copy.savedAt < DAY)) return
  if (kept.some(copy => copy.data === data)) return
  for (const copy of kept.slice(0, Math.max(0, kept.length + 1 - KEEP[why]))) await ctx.db.delete('copies', copy._id)
  await ctx.db.insert('copies', { user, game, slot, version, note, savedAt, data, why })
}

// Puts `next` in place of `row`. `next` without data deletes the save.
async function replace(ctx, user, at, row, next) {
  const now = Date.now(), day = Math.floor(now / DAY), writes = row?.day === day ? row.writes + 1 : 1
  if (writes > MAX_WRITES) fail('That’s as often as a save can change in one day.')
  const revision = (row?.revision ?? 0) + 1
  const value = { user, game: at.game, slot: at.slot, version: next.version, note: next.note, data: next.data, savedAt: now, revision, day, writes }
  if (row) await ctx.db.replace('saves', row._id, value)
  else await ctx.db.insert('saves', value)
  return { revision }
}

// A game's saves. `have` is the revision that the device already holds of each, and those come without their data.
export const pull = query({
  args: { game: v.string(), have: v.record(v.string(), v.number()) },
  handler: async (ctx, { game, have }) => (await rows(ctx, 'saves', await me(ctx), { game }).collect()).map(row => {
    const { data, ...rest } = show(row)
    return have[row.slot] === row.revision || data === undefined ? rest : { ...rest, data }
  }),
})

// Saves over revision `base`. If something newer is there, nothing changes and `newer` holds it.
// `chosen` means the player picked this over what was there, so that is kept.
export const push = mutation({
  args: { ...place, ...content, base: v.number(), chosen: v.optional(v.boolean()) },
  handler: async (ctx, { base, chosen, ...next }) => {
    check(next)
    const user = await me(ctx), row = await find(ctx, user, next)
    if (row && (row.revision !== base || row.version > next.version)) return { newer: show(row) }
    if (row?.data !== undefined) await keep(ctx, row, chosen ? 'replaced' : 'earlier')
    return replace(ctx, user, next, row, next)
  },
})

// Keeps what a device had when its player picked the online save instead.
export const setAside = mutation({
  args: { ...place, ...content },
  handler: async (ctx, copy) => {
    check(copy)
    await keep(ctx, { ...copy, user: await me(ctx), savedAt: Date.now() }, 'replaced')
  },
})

// For a save that was erased in the game. It can still be restored from the account page.
export const erase = mutation({
  args: { ...place, base: v.number() },
  handler: async (ctx, { base, ...at }) => {
    check(at)
    const user = await me(ctx), row = await find(ctx, user, at)
    if (!row) return { revision: 0 }
    if (row.revision !== base) return { newer: show(row) }
    if (row.data === undefined) return { revision: row.revision }
    await keep(ctx, row, 'replaced')
    return replace(ctx, user, at, row, { version: row.version, note: '' })
  },
})

// Everything the account page lists, without the saves themselves.
export const all = query({
  args: {},
  handler: async ctx => {
    const user = await me(ctx)
    const line = ({ _id, game, slot, note, savedAt, why }) => ({ id: _id, game, slot, note, savedAt, ...(why && { why }) })
    return {
      saves: (await rows(ctx, 'saves', user).collect()).filter(row => row.data !== undefined).map(line),
      copies: (await rows(ctx, 'copies', user).collect()).map(line).sort((a, b) => b.savedAt - a.savedAt),
    }
  },
})

// Since then, nobody can make an account without agreeing to the terms, which say that we may look at saves. Older accounts never agreed.
const TERMS_SINCE = Date.UTC(2026, 11, 28, 23, 37)
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
// A Clerk ID is `user_` and a KSUID, which starts with when it was made: 160 bits in base 62, the first 32 of them the seconds since 1.4 billion.
function agreed(user) {
  const [, id] = /^user_([0-9A-Za-z]{27})$/.exec(user) ?? []
  if (!id) return false
  const bits = [...id].reduce((sum, digit) => sum * 62n + BigInt(DIGITS.indexOf(digit)), 0n)
  return (Number(bits >> 128n) + 1.4e9) * 1000 >= TERMS_SINCE
}

// Every player's saves of one game, a few at a time, for the site's owner. OWNER_ID holds the ID that Clerk gave their account, and nobody else gets an answer.
// It leaves out whose they are, and the saves of players who never agreed to the terms.
export const browse = query({
  args: { game: v.string(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { game, cursor }) => {
    const owner = process.env.OWNER_ID
    if (!owner || await me(ctx) !== owner) fail('Only the site’s owner can see this.')
    const { page, isDone, continueCursor } = await ctx.db.query('saves').withIndex('by_game', q => q.eq('game', game)).paginate({ cursor, numItems: 20 })
    return { saves: page.filter(({ user, data }) => data !== undefined && (user === owner || agreed(user))).map(({ data, savedAt }) => ({ data, savedAt })), next: isDone ? null : continueCursor }
  },
})

const either = v.union(v.id('saves'), v.id('copies'))
async function mine(ctx, id) {
  const user = await me(ctx), table = ctx.db.normalizeId('saves', id) ? 'saves' : 'copies', row = await ctx.db.get(table, id)
  return row?.user === user && row.data !== undefined ? { table, row, user } : fail('That save isn’t there any more.')
}

export const read = query({
  args: { id: either },
  handler: async (ctx, { id }) => (await mine(ctx, id)).row.data,
})

// Makes a copy the current save again. What it replaces is kept.
export const restore = mutation({
  args: { id: v.id('copies') },
  handler: async (ctx, { id }) => {
    const { row: copy, user } = await mine(ctx, id), row = await find(ctx, user, copy)
    await ctx.db.delete('copies', id)
    if (row?.data !== undefined) await keep(ctx, row, 'replaced')
    await replace(ctx, user, copy, row, copy)
  },
})

// Deletes a copy, or a save together with its copies.
export const remove = mutation({
  args: { id: either },
  handler: async (ctx, { id }) => {
    const { table, row, user } = await mine(ctx, id)
    if (table === 'copies') return void await ctx.db.delete('copies', id)
    for (const copy of await rows(ctx, 'copies', user, row).collect()) await ctx.db.delete('copies', copy._id)
    await replace(ctx, user, row, row, { version: row.version, note: '' })
  },
})

async function wipe(ctx, user) {
  for (const table of ['saves', 'copies']) for (const row of await rows(ctx, table, user).collect()) await ctx.db.delete(table, row._id)
}

// Clerk calls this once an account is gone. A pass lasts another minute, so a game that is still open could save once more. The second pass clears that.
export const accountDeleted = internalMutation({
  args: { user: v.string(), again: v.optional(v.boolean()) },
  handler: async (ctx, { user, again }) => {
    await wipe(ctx, user)
    if (!again) await ctx.scheduler.runAfter(120_000, internal.saves.accountDeleted, { user, again: true })
  },
})

// The account page calls this just before it deletes the account.
export const removeAll = mutation({
  args: {},
  handler: async ctx => {
    const user = await me(ctx)
    await wipe(ctx, user)
    await ctx.scheduler.runAfter(120_000, internal.saves.accountDeleted, { user, again: true })
  },
})
