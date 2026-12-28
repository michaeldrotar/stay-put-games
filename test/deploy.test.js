import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liveProblems, plan } from '../nightly/plan.js'

const by = (commit, state = 'READY') => ({ state, meta: { commit } })
const main = 'aaaaaaaaaa'

test('A site is published when its main has something new', () => {
  assert.equal(plan({ main, live: by('bbb'), deployments: [by('bbb')] }).deploy, true)
})

test('A site whose main is live is left alone, whether GitHub or a person published it', () => {
  assert.equal(plan({ main, live: by(main), deployments: [] }).deploy, false)
  assert.equal(plan({ main, live: { meta: { githubCommitSha: main } }, deployments: [] }).deploy, false)
})

test('A commit that failed or was rolled back is only published again when someone asks', () => {
  const site = { main, live: by('bbb'), deployments: [by(main, 'ERROR'), by('bbb')] }
  assert.equal(plan(site).deploy, false)
  assert.equal(plan({ ...site, asked: true }).deploy, true)
})

const site = { url: 'https://x.test', pages: ['/', '/play'], relay: true }
const relay = (...iceServers) => () => Response.json({ iceServers })
const web = (ice, play = 200) => async (url) => (url.endsWith('/api/ice') ? ice() : new Response('', { status: url.endsWith('/play') ? play : 200 }))

test('A live site is fine when its pages open and it gives out relay passes', async () => {
  assert.deepEqual(await liveProblems(site, web(relay({ username: 'user' }))), [])
})

test('A page that fails and a missing relay pass are both reported', async () => {
  assert.equal((await liveProblems(site, web(relay({ urls: 'stun:x' }), 500), 0)).length, 2)
})

test('A site that needs a moment after publishing is fine', async () => {
  let asked = 0
  const slow = () => relay(asked++ ? { username: 'user' } : { urls: 'stun:x' })()
  assert.deepEqual(await liveProblems(site, web(slow), 0), [])
})
