// Draws every frame, mixes the sound and writes the videos and the share image.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import ffmpeg from 'ffmpeg-static'
import { LENGTH } from './cues.js'
import { draw } from './scene.js'
import { soundtrack, wav } from './sound.js'

const FPS = 60
const BLUR = 6 // drawings blended into each frame, spread over half of it like a film shutter
const out = name => fileURLToPath(new URL(`../public/intro/${name}`, import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'stay-put-'))
const audio = join(work, 'sound.wav')

async function video(name, width, height) {
  const run = spawn(ffmpeg, [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(FPS * BLUR), '-i', '-',
    '-i', audio,
    '-vf', `tmix=frames=${BLUR},select='eq(mod(n,${BLUR}),${BLUR - 1})',setpts=N/${FPS}/TB,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '20',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(LENGTH), out(name)
  ], { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = once(run, 'close')
  const canvas = createCanvas(width, height)
  const g = canvas.getContext('2d')
  for (let i = 0; i < LENGTH * FPS * BLUR; i++) {
    draw(g, width, height, (Math.floor(i / BLUR) + (i % BLUR) / BLUR / 2) / FPS)
    if (!run.stdin.write(Buffer.from(canvas.data()))) await once(run.stdin, 'drain')
  }
  run.stdin.end()
  const [code] = await done
  if (code) throw new Error(`ffmpeg stopped with code ${code}`)
}

function still(name, width, height, t) {
  const canvas = createCanvas(width, height)
  draw(canvas.getContext('2d'), width, height, t)
  writeFileSync(out(name), canvas.toBuffer('image/png'))
}

try {
  writeFileSync(audio, wav(soundtrack()))
  still('../og.png', 1200, 630, 5.2)
  await Promise.all([
    video('stay-put-games.mp4', 1920, 1080),
    video('stay-put-games-wide.mp4', 2340, 1080),
    video('stay-put-games-tall.mp4', 1080, 2340)
  ])
} finally {
  rmSync(work, { recursive: true, force: true })
}
