import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api.js'
import { internalMutation, mutation, query } from './_generated/server.js'
import { GAMES, MAX_DATA } from '../public/account/games.js'
import { unpack } from '../public/account/pack.js'
import { TERMS } from '../public/account/terms.js'

const DAY = 86_400_000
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
// `chosen` means the player picked this over what was there, or it didn’t carry on from it, so that is kept.
// `packed` means that pack.js made the data smaller, to send it while the page closes.
export const push = mutation({
  args: { ...place, ...content, base: v.number(), chosen: v.optional(v.boolean()), packed: v.optional(v.boolean()) },
  handler: async (ctx, { base, chosen, packed, ...next }) => {
    if (packed) next.data = unpack(next.data, 3 * MAX_DATA) ?? fail('This save arrived damaged.') // A character takes up to 3 bytes.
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

// The newest version of the terms that a player agreed to, or null.
const agreed = async (ctx, user) => (await ctx.db.query('agreements').withIndex('by_user_version', q => q.eq('user', user)).order('desc').first())?.version ?? null

export const agreement = query({
  args: {},
  handler: async ctx => agreed(ctx, await me(ctx)),
})

export const agree = mutation({
  args: { version: v.string() },
  handler: async (ctx, { version }) => {
    const user = await me(ctx)
    if (version !== TERMS) fail('The terms have changed. Reload the page to see the new ones.')
    if (await agreed(ctx, user) !== version) await ctx.db.insert('agreements', { user, version, agreedAt: Date.now() })
  },
})

// The oldest version of the terms that says we may look at saves.
const MAY_LOOK = '2026-12-28'

// Admins have `admin` among the roles that Clerk keeps for their account and signs into their pass.
export async function isAdmin(ctx) {
  const roles = (await ctx.auth.getUserIdentity())?.roles
  return Array.isArray(roles) && roles.includes('admin')
}
export const admin = query({ args: {}, handler: isAdmin })

// Every player's saves of one game, a few at a time, for an admin. Nobody else gets an answer.
// It leaves out whose they are, and the saves of players who haven’t agreed to that.
export const browse = query({
  args: { game: v.string(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { game, cursor }) => {
    if (!await isAdmin(ctx)) fail('Only an admin can see this.')
    const self = await me(ctx)
    const { page, isDone, continueCursor } = await ctx.db.query('saves').withIndex('by_game', q => q.eq('game', game)).paginate({ cursor, numItems: 20 })
    const may = await Promise.all(page.map(async ({ user }) => user === self || await agreed(ctx, user) >= MAY_LOOK))
    return { saves: page.filter(({ data }, i) => data !== undefined && may[i]).map(({ data, savedAt }) => ({ data, savedAt })), next: isDone ? null : continueCursor }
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
  for (const row of await ctx.db.query('agreements').withIndex('by_user_version', q => q.eq('user', user)).collect()) await ctx.db.delete('agreements', row._id)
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
