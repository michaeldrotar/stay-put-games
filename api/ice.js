// Gives an online match its pass to Cloudflare's relay, for players whose browsers can't reach each other.
// Cloudflare relays 1,000 GB a month for free, then charges for every GB and never stops by itself.
const CUTOFF = 800e9
const HOUR = 3_600_000

const RELAY = [
  'turn:turn.cloudflare.com:3478?transport=udp',
  'turn:turn.cloudflare.com:443?transport=udp',
  'turn:turn.cloudflare.com:3478?transport=tcp',
  'turns:turn.cloudflare.com:443?transport=tcp',
  'turn:turn.cloudflare.com:80?transport=tcp',
  'turns:turn.cloudflare.com:5349?transport=tcp'
]
// Helps two browsers find a direct way to each other. Free without a limit.
const DIRECT = { urls: 'stun:stun.cloudflare.com:3478' }

const USAGE = `query ($account: String!, $from: Date!, $to: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $from, date_leq: $to }) {
        sum { egressBytes }
      }
    }
  }
}`

async function ask(url, token, body, ms) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms)
  })
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`)
  return response.json()
}

let last = { hour: 0, used: 0 }

/** The bytes relayed this month, for every key on the account, so for all the games. Asked once an hour. */
async function usedThisMonth() {
  const now = new Date(), hour = Math.floor(now / HOUR)
  if (last.hour === hour) return last.used
  const { data } = await ask('https://api.cloudflare.com/client/v4/graphql', process.env.CLOUDFLARE_USAGE_TOKEN, {
    query: USAGE,
    variables: {
      account: process.env.CLOUDFLARE_ACCOUNT_ID,
      from: `${now.toISOString().slice(0, 7)}-01`,
      to: now.toISOString().slice(0, 10)
    }
  }, 3000)
  const account = data?.viewer.accounts[0]
  if (!account) throw new Error('Cloudflare gave no usage')
  const used = account.callsTurnUsageAdaptiveGroups[0]?.sum.egressBytes ?? 0
  last = { hour, used }
  return used
}

async function servers() {
  try {
    if (await usedThisMonth() >= CUTOFF) return [DIRECT]
    const { iceServers } = await ask(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${process.env.CLOUDFLARE_TURN_KEY_ID}/credentials/generate-ice-servers`,
      process.env.CLOUDFLARE_TURN_KEY_SECRET, { ttl: 3600 }, 4000
    )
    const { username, credential } = iceServers.find(server => server.username && server.credential)
    return [DIRECT, { urls: RELAY, username, credential }]
  } catch (error) {
    console.error('No relay pass:', error.message)
    return [DIRECT]
  }
}

export async function POST(request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  return Response.json({ iceServers: await servers() }, { headers: { 'Cache-Control': 'no-store' } })
}
