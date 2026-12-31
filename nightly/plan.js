/** Whether to publish a site. `outdated` means that a video on it has a newer version. A commit that was published before and isn't live either failed or was rolled back, so only a person asking brings it back. */
export function plan({ main, live, deployments, asked, outdated }) {
  const commit = ({ meta } = {}) => meta?.commit ?? meta?.githubCommitSha
  const short = main.slice(0, 7)
  if (commit(live ?? {}) === main && outdated) return { main, deploy: true, say: 'a new video is waiting' }
  if (commit(live ?? {}) === main) return { main, deploy: false, say: `up to date at ${short}` }
  const before = deployments.find((deployment) => commit(deployment) === main)
  if (before && !asked) return { main, deploy: false, say: `${short} was tried before (${before.state}) and isn't live, so it needs a look` }
  return { main, deploy: true, say: `${short} is waiting` }
}

async function look({ url, pages, relay, old = [] }, get) {
  const open = async (address) => {
    try {
      const response = await get(address)
      return { status: response.status, title: (await response.text()).match(/<title>([^<]*)/)?.[1] }
    } catch {
      return { status: 'nothing' }
    }
  }
  const problems = await Promise.all([
    ...pages.map(async (page) => {
      const { status } = await open(url + page)
      return status === 200 ? null : `${url}${page} answers ${status}`
    }),
    ...old.flatMap((address) => pages.map(async (page) => {
      const { status, title } = await open(address + page)
      return status === 200 && /moved/.test(title) ? null : `${address}${page} doesn't send players to the new address`
    })),
  ])
  if (relay) {
    const response = await get(`${url}/api/ice`, { method: 'POST' })
    const { iceServers = [] } = response.ok ? await response.json() : {}
    if (!iceServers.some(({ username }) => username)) problems.push(`${url}/api/ice gives out no relay pass`)
  }
  return problems.filter(Boolean)
}

/** What is wrong with the live site, if anything. A site that was just published can take a moment, so it gets a few tries. */
export async function liveProblems(site, get = fetch, wait = 5000) {
  for (let tries = 5; ; tries--) {
    const problems = await look(site, get)
    if (!problems.length || tries === 1) return problems
    await new Promise((resolve) => setTimeout(resolve, wait))
  }
}
