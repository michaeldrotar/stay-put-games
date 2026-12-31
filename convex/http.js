import { httpRouter } from 'convex/server'
import { Webhook } from 'standardwebhooks'
import { api, internal } from './_generated/api.js'
import { httpAction } from './_generated/server.js'

const http = httpRouter()
// Clerk says here that an account was deleted, wherever its player did that.
http.route({
  path: '/clerk-events',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.CLERK_WEBHOOK_SIGNING_SECRET
    if (!secret) return new Response('Webhook not configured', { status: 503 })
    let event
    try {
      event = new Webhook(secret).verify(await request.text(), {
        'webhook-id': request.headers.get('svix-id'),
        'webhook-timestamp': request.headers.get('svix-timestamp'),
        'webhook-signature': request.headers.get('svix-signature'),
      })
    } catch {
      return new Response('Invalid signature', { status: 400 })
    }
    if (event.type === 'user.deleted') await ctx.runMutation(internal.saves.accountDeleted, { user: event.data.id })
    return new Response(null, { status: 204 })
  }),
})
// Every game asks for this, so the site's own servers keep it for a minute. Browsers always ask them, so that players who reload together see the same.
http.route({
  path: '/holidays',
  method: 'GET',
  handler: httpAction(async ctx => Response.json(await ctx.runQuery(api.holidays.settings, {}), {
    headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=0, s-maxage=60' },
  })),
})
export default http
