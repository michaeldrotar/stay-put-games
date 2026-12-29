// Forwards email for an address at stayputgames.com to the owner's own mailbox. Resend calls this when one arrives.
import { createHmac, timingSafeEqual } from 'node:crypto'

const MINUTE = 60_000
// Never one of the owner's own addresses: Gmail would take the email for one the owner wrote, and reply to itself.
const FORWARDER = 'forwarder@stayputgames.com'
// Forwards what was written to an address that has no inbox, so the owner's mailbox can tell it apart. Replies to it come from HELLO.
const OTHERS = 'other@stayputgames.com', HELLO = 'hello@stayputgames.com'
const ours = address => /@stayputgames\.com>?$/i.test(address)

/** Whether Resend sent this, and just now. */
function signed(headers, body) {
  const id = headers.get('svix-id'), time = headers.get('svix-timestamp')
  if (!(Math.abs(Date.now() - time * 1000) < 5 * MINUTE)) return false
  const secret = Buffer.from(process.env.RESEND_WEBHOOK_SECRET.replace('whsec_', ''), 'base64')
  const expected = createHmac('sha256', secret).update(`${id}.${time}.${body}`).digest()
  return (headers.get('svix-signature') ?? '').split(' ').some(signature => {
    const given = Buffer.from(signature.replace('v1,', ''), 'base64')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
}

async function resend(path, options) {
  const response = await fetch(`https://api.resend.com${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...options?.headers },
    signal: AbortSignal.timeout(20_000)
  })
  if (!response.ok) throw new Error(`Resend answered ${response.status} to ${path.split('/')[1]}`)
  return response.json()
}

async function forward(email_id, { to, from, by, note = '' }, delivery) {
  const [{ subject, html, text, reply_to }, { data: files }] = await Promise.all([
    resend(`/emails/receiving/${email_id}?html_format=cid`),
    resend(`/emails/receiving/${email_id}/attachments?limit=100`)
  ])
  // It has to come from our own domain to be delivered, so the name says who wrote it, and a reply goes to them.
  // It is addressed to our own address, so that the owner's mailbox replies as that address.
  const [, name, address] = from.match(/^(.*?)\s*<(.+)>$/) ?? [, '', from]
  const writer = [name.replace(/["\\\r\n]/g, ''), name ? `(${address})` : address, note].join(' ').trim()
  await resend('/emails', {
    method: 'POST',
    headers: { 'Idempotency-Key': delivery }, // Resend may call twice for one email
    body: JSON.stringify({
      from: `"${writer}" <${by}>`,
      to,
      bcc: process.env.MAIL_TO,
      reply_to: reply_to?.length ? reply_to : address,
      subject: subject || '(no subject)',
      html: html ?? undefined,
      text: text ?? (html ? undefined : '(empty)'),
      attachments: files.map(file => ({
        path: file.download_url,
        filename: file.filename ?? 'attachment',
        content_type: file.content_type,
        content_id: file.content_id ?? undefined
      }))
    })
  })
}

async function fromInbox({ inbox_id, thread_id, email_id, email: { from } }, delivery) {
  // The copy that reaches our own address has done its job.
  if ([FORWARDER, OTHERS].some(address => from.includes(address))) return resend(`/inboxes/${inbox_id}/threads/${thread_id}`, { method: 'DELETE' })
  const { email_address } = await resend(`/inboxes/${inbox_id}`)
  await forward(email_id, { to: email_address, from, by: FORWARDER }, delivery)
}

// Resend reports every email here, also those that reach an inbox. Our own, such as sign-in codes for a test account, are no news.
async function fromElsewhere({ email_id, from, to = [], cc = [], received_for = [] }, delivery) {
  const written = [...new Set([...to, ...cc, ...received_for].map(address => address.toLowerCase()).filter(ours))]
  if (ours(from) || !written.length) return
  const { data: inboxes } = await resend('/inboxes')
  if (inboxes.some(({ email_address }) => written.includes(email_address))) return
  await forward(email_id, { to: HELLO, from, by: OTHERS, note: `to ${written.join(', ')}` }, delivery)
}

export async function POST(request) {
  const { RESEND_API_KEY, RESEND_WEBHOOK_SECRET, MAIL_TO } = process.env
  if (!RESEND_API_KEY || !RESEND_WEBHOOK_SECRET || !MAIL_TO) return new Response(null, { status: 503 })
  const body = await request.text()
  if (!signed(request.headers, body)) return new Response(null, { status: 401 })
  const { type, data } = JSON.parse(body)
  try {
    const delivery = request.headers.get('svix-id')
    if (type === 'inbox.email.received' && data.email && data.thread?.folder !== 'spam') await fromInbox(data, delivery)
    if (type === 'email.received') await fromElsewhere(data, delivery)
    return new Response(null, { status: 204 })
  } catch (error) {
    console.error('Not forwarded:', error.message)
    return new Response(null, { status: 502 }) // Resend tries again later
  }
}
