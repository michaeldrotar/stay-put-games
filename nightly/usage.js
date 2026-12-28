// npm run usage     what Cloudflare has counted against its free amounts
import { FREE, usage } from './cloudflare.js'

const used = await usage()
const rows = [
  ['Video storage', 'storage', 'GB', 1e9],
  ['Video uploads this month', 'writes', '', 1],
  ['Reads from storage this month', 'reads', '', 1],
  ['Video loads on the busiest day', 'requests', '', 1],
  ['Online match relay this month', 'relay', 'GB', 1e9],
]
for (const [what, key, unit, size] of rows) {
  const share = (used[key] / FREE[key]) * 100
  const amount = (value) => `${(value / size).toLocaleString('en-US', { maximumFractionDigits: 3 })} ${unit}`.trim()
  console.log(`${share >= 50 ? 'LOOK: ' : ''}${what}: ${amount(used[key])} of ${amount(FREE[key])} free (${share.toFixed(2)}%)`)
}
