import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MEDIA, outdated, stamp } from '../nightly/versions.js'

const video = `${MEDIA}/riftwright/demo.mp4`
const still = `${MEDIA}/riftwright/demo.jpg`
const files = { [video]: 'aaa1', [still]: 'bbb2' }
const get = async (file) => (files[file] ? new Response(null, { headers: { ETag: `"${files[file]}"` } }) : new Response(null, { status: 404 }))

test('Every video and still gets its current version, whether or not it had one', async () => {
  assert.equal(await stamp(`<video src="${video}" poster="${still}?v=old">`, get), `<video src="${video}?v=aaa1" poster="${still}?v=bbb2">`)
})

test('The address of a file that can’t be reached stays as it is', async () => {
  const page = `<video src="${MEDIA}/gone/demo.mp4">`
  assert.equal(await stamp(page, get), page)
  assert.equal(await stamp(`"${video}"`, async () => { throw new TypeError('fetch failed') }), `"${video}"`)
})

test('A page is outdated when a version in it was replaced or is missing', async () => {
  assert.equal(await outdated(`"${video}?v=old" "${still}?v=bbb2"`, get), true)
  assert.equal(await outdated(`"${video}"`, get), true)
  assert.equal(await outdated(`"${video}?v=aaa1" "${MEDIA}/gone/demo.mp4?v=old"`, get), false)
})
