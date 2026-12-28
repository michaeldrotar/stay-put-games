import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const settings = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(settings)) process.loadEnvFile(settings)

export const BUCKET = 'stay-put-games'
export const FREE = { storage: 10e9, writes: 1e6, reads: 10e6, requests: 1e5, relay: 1000e9 }

async function ask(path, options = {}) {
  const { CLOUDFLARE_API_TOKEN: token } = process.env
  if (!token) throw new Error(`Put CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in ${settings}`)
  const response = await fetch(`https://api.cloudflare.com/client/v4/${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } })
  const reply = await response.json()
  const errors = reply.errors?.map(({ message }) => message) ?? []
  if (!response.ok || errors.length) throw new Error(`Cloudflare answered ${response.status}: ${errors.join(', ')}`)
  return reply
}

const account = (path, options) => ask(`accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/${path}`, options)

const USAGE = `query ($account: String!, $month: Date!, $today: Date!, $start: Time!, $now: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    storage: r2StorageAdaptiveGroups(limit: 1000, filter: { datetime_geq: $start, datetime_leq: $now }) { max { payloadSize metadataSize } dimensions { bucketName } }
    operations: r2OperationsAdaptiveGroups(limit: 1000, filter: { datetime_geq: $start, datetime_leq: $now }) { sum { requests } dimensions { actionType } }
    requests: workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: $start, datetime_leq: $now }) { sum { requests } dimensions { date } }
    relay: callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $month, date_leq: $today }) { sum { egressBytes } }
  } }
}`
const READS = /^(Head|Get|UsageSummary|LifecycleStorageTierTransition)/
const FREE_OPERATIONS = /^(Delete|Abort)/

/** What the whole Cloudflare account has used of each free amount. Months and days are UTC, like Cloudflare's. */
export async function usage(now = new Date()) {
  const today = now.toISOString().slice(0, 10)
  const month = `${today.slice(0, 7)}-01`
  const { data } = await ask('graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: USAGE, variables: { account: process.env.CLOUDFLARE_ACCOUNT_ID, month, today, start: `${month}T00:00:00Z`, now: now.toISOString() } }),
  })
  const [{ storage, operations, requests, relay }] = data.viewer.accounts
  const total = (list, count) => list.reduce((sum, item) => sum + count(item), 0)
  const calls = (wanted) => total(operations.filter(({ dimensions }) => wanted(dimensions.actionType)), ({ sum }) => sum.requests)
  const days = Object.values(Object.groupBy(requests, ({ dimensions }) => dimensions.date)).map((day) => total(day, ({ sum }) => sum.requests))
  return {
    storage: total(storage, ({ max }) => max.payloadSize + max.metadataSize),
    writes: calls((action) => !READS.test(action) && !FREE_OPERATIONS.test(action)),
    reads: calls((action) => READS.test(action)),
    requests: Math.max(0, ...days),
    relay: relay[0]?.sum.egressBytes ?? 0,
  }
}

/** Puts a file in the bucket. Past half the free storage it refuses, since nothing here should ever need that much. */
export async function upload(key, body, type) {
  const { storage } = await usage()
  if (storage > FREE.storage / 2) throw new Error(`Cloudflare already stores ${(storage / 1e9).toFixed(1)} GB of the free 10 GB, so nothing more is uploaded`)
  await account(`r2/buckets/${BUCKET}/objects/${key}`, { method: 'PUT', headers: { 'Content-Type': type }, body })
}
