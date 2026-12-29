import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server.js'
import { HOLIDAYS, MAX_DAYS, choices } from '../public/holidays/holidays.js'
import { isAdmin } from './saves.js'

const fail = message => { throw new ConvexError(message) }

// Convex sets this address itself. On a store that runs on this computer, anyone may try things out, as on the rest of a local copy.
const local = () => /^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.CONVEX_CLOUD_URL ?? '')

const read = async ctx => Object.fromEntries((await ctx.db.query('holidays').collect()).map(({ _id, _creationTime, holiday, ...changed }) => [holiday, changed]))

// What differs from the days in holidays.js, by holiday. Games read it too, at /holidays in http.js.
export const settings = query({ args: {}, handler: read })

// Sets how many days a holiday lasts, and keeps what differs from holidays.js.
export const change = mutation({
  args: { holiday: v.string(), before: v.number(), after: v.number() },
  handler: async (ctx, { holiday, ...wanted }) => {
    if (!local() && !await isAdmin(ctx)) fail('Only an admin can change this.')
    if (!Object.hasOwn(HOLIDAYS, holiday)) fail('There is no such holiday.')
    if (Object.values(wanted).some(days => !Number.isInteger(days) || days < 0 || days > MAX_DAYS)) fail(`Choose from 0 to ${MAX_DAYS} days.`)
    const defaults = choices(holiday), changed = Object.fromEntries(Object.entries(wanted).filter(([name, value]) => value !== defaults[name]))
    const row = await ctx.db.query('holidays').withIndex('by_holiday', q => q.eq('holiday', holiday)).unique()
    if (row) await ctx.db.delete('holidays', row._id)
    if (Object.keys(changed).length) await ctx.db.insert('holidays', { holiday, ...changed })
    return read(ctx)
  },
})
