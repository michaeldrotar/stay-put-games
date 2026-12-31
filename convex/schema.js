import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

// `user` is the player's Clerk ID, which stays the same when they change their email address or the site moves.
// `version` is the game's own save version, and `note` is how the game describes the save to its player.
const save = { user: v.string(), game: v.string(), slot: v.string(), version: v.number(), note: v.string(), savedAt: v.number() }

export default defineSchema({
  // One row for each save a player has. `revision` goes up with every change, so a device can tell when it is behind.
  // A save without `data` was deleted, and the row tells the player's other devices.
  // `day` and `writes` count today's changes.
  saves: defineTable({ ...save, data: v.optional(v.string()), revision: v.number(), day: v.number(), writes: v.number() })
    .index('by_user_game_slot', ['user', 'game', 'slot'])
    .index('by_game', ['game']),
  // What a save replaced. `earlier` copies are routine. `replaced` ones hold progress that a player chose against, erased or restored over, or that the new save doesn’t carry on from.
  copies: defineTable({ ...save, data: v.string(), why: v.union(v.literal('earlier'), v.literal('replaced')) })
    .index('by_user_game_slot_why', ['user', 'game', 'slot', 'why']),
  // Which version of the terms each player agreed to, and when. One row for each version.
  agreements: defineTable({ user: v.string(), version: v.string(), agreedAt: v.number() })
    .index('by_user_version', ['user', 'version']),
  // How many days a holiday lasts, where an admin changed that. The rest is in public/holidays/holidays.js.
  holidays: defineTable({ holiday: v.string(), before: v.optional(v.number()), after: v.optional(v.number()) })
    .index('by_holiday', ['holiday']),
})
