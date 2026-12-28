import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import ffmpeg from 'ffmpeg-static'
import { compare } from '../nightly/compare.js'

const folder = mkdtempSync(join(tmpdir(), 'compare-'))
after(() => rmSync(folder, { recursive: true }))

/** A second of moving test picture. */
function film(name, { extra = 'null', quality = 23, seconds = 1 } = {}) {
  const file = join(folder, `${name}.mp4`)
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=960x540:rate=30:duration=${seconds}`, '-vf', extra, '-crf', `${quality}`, '-pix_fmt', 'yuv420p', file])
  return file
}
const usual = film('usual')

test('The same picture squeezed differently is the same', async () => {
  assert.equal((await compare(usual, film('squeezed', { quality: 28 }))).same, true)
})

test('A small thing that shows up for a moment is a change, and its frame is one to look at', async () => {
  const { same, frames } = await compare(usual, film('changed', { extra: "drawbox=x=600:y=300:w=60:h=60:color=white:t=fill:enable='eq(n,13)'" }))
  assert.equal(same, false)
  assert.ok(frames.includes(13))
})

test('A longer video is a change', async () => {
  assert.equal((await compare(usual, film('longer', { seconds: 1.2 }))).same, false)
})
