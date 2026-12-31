import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server.js'
import { HOLIDAYS, MAX_DAYS } from '../public/holidays/holidays.js'
import { isAdmin } from './saves.js'

const fail = message => { throw new ConvexError(message) }

// Convex sets this address itself. On a store that runs on this computer, anyone may try things out, as on the rest of a local copy.
const local = () => /^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.CONVEX_CLOUD_URL ?? '')

const read = async ctx => Object.fromEntries((await ctx.db.query('holidays').collect()).map(({ holiday, before, after }) => [holiday, { before, after }]))

// How many days each holiday lasts. Games read it too, at /holidays in http.js.
export const settings = query({ args: {}, handler: read })

// Sets how many days a holiday lasts.
export const change = mutation({
  args: { holiday: v.string(), before: v.number(), after: v.number() },
  handler: async (ctx, { holiday, ...wanted }) => {
    if (!local() && !await isAdmin(ctx)) fail('Only an admin can change this.')
    if (!Object.hasOwn(HOLIDAYS, holiday)) fail('There is no such holiday.')
    if (Object.values(wanted).some(days => !Number.isInteger(days) || days < 0 || days > MAX_DAYS)) fail(`Choose from 0 to ${MAX_DAYS} days.`)
    const row = await ctx.db.query('holidays').withIndex('by_holiday', q => q.eq('holiday', holiday)).unique()
    if (row) await ctx.db.patch('holidays', row._id, wanted)
    else await ctx.db.insert('holidays', { holiday, ...wanted })
    return read(ctx)
  },
})
