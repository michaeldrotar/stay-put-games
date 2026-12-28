import { spawn } from 'node:child_process'
import ffmpeg from 'ffmpeg-static'

const [WIDTH, HEIGHT, BLOCK] = [240, 135, 15]
// Two recordings of the same game differ by up to 4 of 255 in some block, from the squeezing alone.
const DIFFERENT = 8

function run(args) {
  return new Promise((resolve, reject) => {
    const process = spawn(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'pipe', 'inherit'] })
    const parts = []
    process.stdout.on('data', (part) => parts.push(part))
    process.on('close', (code) => (code ? reject(new Error(`ffmpeg: ${code}`)) : resolve(Buffer.concat(parts))))
  })
}

const pixels = (file) => run(['-i', file, '-vf', `scale=${WIDTH}:${HEIGHT}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])

/** How much each frame differs, as the average over its most different block, from 0 to 255. */
function differences(a, b) {
  const size = WIDTH * HEIGHT * 3
  return Array.from({ length: Math.min(a.length, b.length) / size }, (_, frame) => {
    const blocks = new Float64Array((WIDTH / BLOCK) * (HEIGHT / BLOCK))
    for (let i = 0; i < size; i++) {
      const pixel = Math.floor(i / 3)
      const block = Math.floor(Math.floor(pixel / WIDTH) / BLOCK) * (WIDTH / BLOCK) + Math.floor((pixel % WIDTH) / BLOCK)
      blocks[block] += Math.abs(a[frame * size + i] - b[frame * size + i])
    }
    return Math.max(...blocks) / (BLOCK * BLOCK * 3)
  })
}

/** Whether two videos look different, and the eight frames to look at: the most different of each eighth. */
export async function compare(before, after) {
  const [a, b] = await Promise.all([before, after].map(pixels))
  const list = differences(a, b)
  const part = list.length / 8
  const frames = Array.from({ length: 8 }, (_, i) => {
    const from = Math.floor(i * part)
    const share = list.slice(from, Math.floor((i + 1) * part))
    return from + share.indexOf(Math.max(...share))
  })
  return { same: a.length === b.length && Math.max(...list) < DIFFERENT, frames }
}

/** A picture of those frames in pairs, with the video before above the one after. */
export async function sheet(before, after, frames, out) {
  const cells = (i) => `[${i}]select='${frames.map((frame) => `eq(n,${frame})`).join('+')}',scale=480:270,tile=4x2:padding=4[${'ab'[i]}]`
  await run(['-i', before, '-i', after, '-filter_complex', `${cells(0)};${cells(1)};[a][b]vstack=inputs=2`, '-frames:v', '1', '-update', '1', '-q:v', '3', out])
}
