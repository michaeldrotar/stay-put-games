// Draws every frame, mixes the sound and writes the videos, the homepage's sound and the still pictures.
// `npm run render -- quick` leaves out the videos, which take the longest.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import ffmpeg from 'ffmpeg-static'
import { HOME, LENGTH } from '../public/intro/cues.js'
import { draw } from '../public/intro/scene.js'
import { soundtrack, wav } from './sound.js'
import { stills } from './still.js'

const FPS = 60
const BLUR = 6 // drawings blended into each frame, spread over half of it like a film shutter
const out = name => fileURLToPath(new URL(`../public/intro/${name}`, import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'stay-put-'))
const audio = join(work, 'sound.wav')

async function encode(args, feed = () => {}) {
  const run = spawn(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = once(run, 'close')
  await feed(run.stdin)
  run.stdin.end()
  const [code] = await done
  if (code) throw new Error(`ffmpeg stopped with code ${code}`)
}

const video = (name, width, height) => encode([
  '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(FPS * BLUR), '-i', '-',
  '-i', audio,
  '-vf', `tmix=frames=${BLUR},select='eq(mod(n,${BLUR}),${BLUR - 1})',setpts=N/${FPS}/TB,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
  '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '20',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(LENGTH), out(name)
], async stdin => {
  const canvas = createCanvas(width, height)
  const g = canvas.getContext('2d')
  for (let i = 0; i < LENGTH * FPS * BLUR; i++) {
    draw(g, width, height, (Math.floor(i / BLUR) + (i % BLUR) / BLUR / 2) / FPS, { flat: true })
    if (!stdin.write(Buffer.from(canvas.data()))) await once(stdin, 'drain')
  }
})

async function sound(name, options) {
  const file = join(work, `${basename(name)}.wav`)
  writeFileSync(file, wav(soundtrack(options)))
  await encode(['-i', file, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out(name)])
}

function still(name, width, height, t) {
  const canvas = createCanvas(width, height)
  draw(canvas.getContext('2d'), width, height, t, { flat: true })
  writeFileSync(out(name), canvas.toBuffer('image/png'))
}

try {
  still('../og.png', 1200, 630, HOME)
  for (const [name, svg] of Object.entries(stills())) writeFileSync(out(`../${name}`), svg)
  await Promise.all([
    sound('home.m4a', { home: true }),
    sound('../admin/workbench/sound.m4a', {}),
    sound('../admin/workbench/sound-glow.m4a', { glow: true })
  ])

  if (process.argv[2] !== 'quick') {
    writeFileSync(audio, wav(soundtrack()))
    await Promise.all([
      video('stay-put-games.mp4', 1920, 1080),
      video('stay-put-games-wide.mp4', 2340, 1080),
      video('stay-put-games-tall.mp4', 1080, 2340)
    ])
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
