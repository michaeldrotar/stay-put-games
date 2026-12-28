import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { POST } from '../api/mail.js'

const secret = Buffer.from('a secret for the tests')
Object.assign(process.env, { RESEND_API_KEY: 'key', RESEND_WEBHOOK_SECRET: `whsec_${secret.toString('base64')}`, MAIL_TO: 'owner@x.test' })

const mail = { id: 'e1', from: 'Ada "A" L <ada@x.test>', reply_to: [] }
const received = (email = mail, folder = 'inbox') => ({ type: 'inbox.email.received', data: { inbox_id: 'i1', email_id: 'e1', email, thread: { folder } } })

/** Delivers an event, and says what was answered and which emails went out. */
async function deliver(context, event, { age = 0, key = secret, files = [], sending = 200 } = {}) {
  const sent = []
  context.mock.method(console, 'error', () => {})
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname } = new URL(url)
    if (pathname === '/emails') {
      sent.push(JSON.parse(options.body))
      return Response.json({}, { status: sending })
    }
    if (pathname.startsWith('/inboxes')) return Response.json({ email_address: 'hello@stayputgames.com' })
    if (pathname.endsWith('/attachments')) return Response.json({ data: files })
    return Response.json({ subject: 'Hi', html: '<p>Hello</p>', text: 'Hello' })
  })
  const body = JSON.stringify(event), time = Math.floor(Date.now() / 1000) - age
  const signature = createHmac('sha256', key).update(`m1.${time}.${body}`).digest('base64')
  const headers = { 'svix-id': 'm1', 'svix-timestamp': String(time), 'svix-signature': `v1,${signature}` }
  const { status } = await POST(new Request('https://x.test/api/mail', { method: 'POST', headers, body }))
  return { status, sent }
}

test('forwards an email so that a reply goes to its writer', async context => {
  const { status, sent: [email] } = await deliver(context, received())
  assert.equal(status, 204)
  assert.equal(email.from, '"Ada A L (ada@x.test)" <hello@stayputgames.com>')
  assert.deepEqual([email.to, email.reply_to, email.subject, email.text], ['owner@x.test', 'ada@x.test', 'Hi', 'Hello'])
})

test('replies go where the writer asked', async context => {
  const { sent: [email] } = await deliver(context, received({ ...mail, from: 'ada@x.test', reply_to: ['desk@x.test'] }))
  assert.equal(email.from, '"ada@x.test" <hello@stayputgames.com>')
  assert.deepEqual(email.reply_to, ['desk@x.test'])
})

test('brings the attachments along', async context => {
  const files = [{ filename: 'map.png', content_type: 'image/png', content_id: 'img1', download_url: 'https://x.test/map.png' }]
  const { sent: [email] } = await deliver(context, received(), { files })
  assert.deepEqual(email.attachments, [{ path: 'https://x.test/map.png', filename: 'map.png', content_type: 'image/png', content_id: 'img1' }])
})

for (const [what, event, options, status] of [
  ['a call Resend did not sign', received(), { key: Buffer.from('another') }, 401],
  ['an old call', received(), { age: 600 }, 401],
  ['spam', received(mail, 'spam'), {}, 204],
  ['other events', { type: 'inbox.email.sent', data: {} }, {}, 204]
]) test(`sends nothing for ${what}`, async context => {
  assert.deepEqual(await deliver(context, event, options), { status, sent: [] })
})

test('asks Resend to try again when sending fails', async context => {
  assert.equal((await deliver(context, received(), { sending: 500 })).status, 502)
})
