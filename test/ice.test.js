import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

const GB = 1e9
const usage = (...sizes) => Response.json({
  data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: sizes.map(size => ({ sum: { egressBytes: size } })) }] } }
})
const pass = () => Response.json({ iceServers: [{ urls: ['turn:x'], username: 'user', credential: 'word' }] })
const refused = () => Response.json({ errors: [{}] }, { status: 403 })

let POST, runs = 0
beforeEach(async () => { ({ POST } = await import(`../api/ice.js?${runs++}`)) })

/** Asks for a pass while Cloudflare gives these answers, and says which ways to connect came back. */
async function ways(context, used, relay = pass) {
  context.mock.method(console, 'error', () => {})
  context.mock.method(globalThis, 'fetch', async url => url.includes('graphql') ? used() : relay())
  const response = await POST(new Request('https://x.test/api/ice', { method: 'POST' }))
  const { iceServers } = await response.json()
  return iceServers.map(({ username, urls }) => username ? 'relay' : String(urls).split(':')[0])
}

for (const [when, used, relay, expected] of [
  ['nothing is used yet', () => usage(), pass, ['stun', 'relay']],
  ['799 GB are used', () => usage(799 * GB), pass, ['stun', 'relay']],
  ['800 GB are used', () => usage(800 * GB), pass, ['stun']],
  ['the usage is unknown', refused, pass, ['stun']],
  ['Cloudflare gives no pass', () => usage(), refused, ['stun']]
]) test(`${expected.includes('relay') ? 'gives a relay pass' : 'connects directly'} when ${when}`, async context => {
  assert.deepEqual(await ways(context, used, relay), expected)
})

test('notices within the hour that the limit is reached', async context => {
  context.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 5, 10, 30) })
  assert.deepEqual(await ways(context, () => usage(799 * GB)), ['stun', 'relay'])
  context.mock.timers.tick(3_600_000)
  assert.deepEqual(await ways(context, () => usage(801 * GB)), ['stun'])
})

test('refuses other sites', async () => {
  const headers = { 'Sec-Fetch-Site': 'cross-site' }
  assert.equal((await POST(new Request('https://x.test/api/ice', { method: 'POST', headers }))).status, 403)
})
