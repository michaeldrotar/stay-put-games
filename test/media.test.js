import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../media/worker.js'

const video = 'a small video'
let reads = 0
const describe = { size: video.length, httpEtag: '"1"', writeHttpMetadata: (headers) => headers.set('Content-Type', 'video/mp4') }
// Answers like R2: https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
const MEDIA = {
  head: async () => describe,
  async get(key, { range, onlyIf }) {
    reads++
    if (key !== 'parallax-ascension/demo.mp4') return null
    if (onlyIf.get('If-None-Match') === '"1"') return describe
    const [, from] = range.get('Range')?.match(/bytes=(\d+)-/) ?? []
    if (from >= video.length) throw new Error('The requested range is not satisfiable')
    return { ...describe, body: video.slice(from), range: from ? { offset: Number(from) } : { offset: 0, length: video.length } }
  },
}
const ask = (path, options) => worker.fetch(new Request(`https://x.test${path}`, options), { MEDIA })

test('A video comes whole, or from the part a browser asks for', async () => {
  const whole = await ask('/parallax-ascension/demo.mp4')
  assert.deepEqual([whole.status, whole.headers.get('Content-Type'), await whole.text()], [200, 'video/mp4', video])
  const part = await ask('/parallax-ascension/demo.mp4', { headers: { Range: 'bytes=8-' } })
  assert.deepEqual([part.status, part.headers.get('Content-Range'), await part.text()], [206, 'bytes 8-12/13', 'video'])
  assert.equal((await ask('/parallax-ascension/demo.mp4', { headers: { Range: 'bytes=99-' } })).status, 416)
})

test('A browser that has the video already is told so', async () => {
  assert.equal((await ask('/parallax-ascension/demo.mp4', { headers: { 'If-None-Match': '"1"' } })).status, 304)
})

test('Browsers keep a video for good at the address of its version, and check any other address each time', async () => {
  const keep = async (path) => (await ask(path)).headers.get('Cache-Control')
  assert.match(await keep('/parallax-ascension/demo.mp4?v=1'), /max-age=31536000/)
  for (const path of ['/parallax-ascension/demo.mp4', '/parallax-ascension/demo.mp4?v=2']) assert.equal(await keep(path), 'no-cache')
})

test('Nothing else is served, or looked up in the bucket', async () => {
  reads = 0
  for (const path of ['/', '/parallax-ascension', '/parallax-ascension/other.mp4', '/../demo.mp4']) assert.equal((await ask(path)).status, 404)
  assert.equal((await ask('/parallax-ascension/demo.mp4', { method: 'PUT', body: 'x' })).status, 405)
  assert.equal(reads, 0)
})
