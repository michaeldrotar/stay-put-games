import { LENGTH, LAND, GLOW, GROW, LATCH, SWING, OPEN, FLOP, PUSH, WHITE, HOME } from '../public/intro/cues.js'

export const RATE = 48000
const TAU = Math.PI * 2

const note = name => 440 * 2 ** (({ C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 })[name[0]] / 12 + Number(name.at(-1)) - 4)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ramp = (t, a, b) => clamp((t - a) / (b - a))

function random(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 31 - 1
  }
}

/** A resonant filter whose cutoff can move. Returns low, band and high outputs. */
function filter() {
  let low = 0, band = 0
  return (x, freq, q) => {
    const f = 2 * Math.sin((Math.PI * Math.min(freq, RATE / 7)) / RATE)
    low += f * band
    const high = x - low - band / q
    band += f * high
    return { low, band, high }
  }
}

/** The whole soundtrack as [left, right], normalized. For the homepage, it settles once the door is open. `glow` adds the light coming on. */
export function soundtrack({ home = false, glow = false } = {}) {
  const late = glow ? GROW : 0
  const N = Math.round((LENGTH + late) * RATE)
  const dry = [new Float32Array(N), new Float32Array(N)]
  const send = [new Float32Array(N), new Float32Array(N)]

  const play = (at, seconds, { gain = 1, pan = 0, room = 0.2, growing = false }, voice) => {
    const start = Math.round((at > GLOW && !growing ? at + late : at) * RATE)
    const l = gain * Math.cos(((pan + 1) * Math.PI) / 4), r = gain * Math.sin(((pan + 1) * Math.PI) / 4)
    for (let i = 0; i < seconds * RATE && start + i < N; i++) {
      const t = i / RATE
      const v = voice(t) * Math.min(1, (seconds - t) * 200)
      dry[0][start + i] += v * l
      dry[1][start + i] += v * r
      send[0][start + i] += v * l * room
      send[1][start + i] += v * r * room
    }
  }

  const marimba = (at, name, opts) => {
    const f = note(name)
    play(at, 1.6, { room: 0.35, ...opts }, t =>
      Math.min(1, t * 700) * (Math.sin(TAU * f * t) * Math.exp(-t * 5) + 0.28 * Math.sin(TAU * f * 3.93 * t) * Math.exp(-t * 15) + 0.1 * Math.sin(TAU * f * 9.5 * t) * Math.exp(-t * 45)))
  }
  const wood = (at, pitch, opts) => {
    const noise = random(Math.round(at * 1000) + 7), lp = filter()
    play(at, 0.5, { room: 0.3, ...opts }, t => {
      const body = [1, 1.62, 2.41, 3.77].reduce((s, m, i) => s + Math.sin(TAU * pitch * m * t * (1 + 0.25 * Math.exp(-t * 60))) * Math.exp(-t * (16 + i * 14)) / (1 + i), 0)
      return body * 0.6 + lp(noise(), 2600, 0.8).low * Math.exp(-t * 90) * 0.9
    })
  }
  const thump = (at, opts) => play(at, 0.7, { room: 0.1, ...opts }, t => Math.sin(TAU * (46 * t + 5 * (1 - Math.exp(-t * 26)) / 1)) * Math.exp(-t * 7.5))
  const bass = (at, name, seconds, opts) => {
    const f = note(name)
    play(at, seconds, { room: 0.05, ...opts }, t => Math.min(1, t * 120) * Math.exp((-t * 2.2) / seconds) * (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * 2 * f * t) + 0.12 * Math.sin(TAU * 3 * f * t)))
  }
  const pad = (at, names, seconds, attack, bright, opts) => names.forEach((name, n) => [-1, 1].forEach(side => {
    const f = note(name) * (1 + side * 0.0028), lp = filter()
    play(at, seconds, { room: 0.6, pan: side * 0.6, ...opts }, t => {
      let saw = 0
      for (let h = 1; h <= 9; h++) saw += Math.sin(TAU * f * h * t + n + h * side) / h
      return lp(saw, bright(t + at), 0.8).low * Math.min(1, t / attack) ** 1.5 * Math.min(1, (seconds - t) / 0.9) * 0.16
    })
  }))
  const sweep = (at, seconds, shape, freq, q, opts) => {
    const noise = random(Math.round(at * 997)), f = filter()
    play(at, seconds, { room: 0.25, ...opts }, t => f(noise(), freq(t / seconds), q).band * shape(t / seconds))
  }

  // The house goes up, one letter and one note at a time.
  const tune = [['P', 'C4', 150, -0.35], ['U', 'E4', 168, 0], ['T2', 'G4', 186, 0.35], ['S', 'A4', 200, -0.45], ['T', 'C5', 214, -0.15], ['A', 'D5', 232, 0.15], ['Y', 'E5', 250, 0.45]]
  for (const [letter, name, pitch, pan] of tune) {
    marimba(LAND[letter], name, { gain: 0.42, pan })
    wood(LAND[letter], pitch, { gain: 0.42, pan })
  }
  thump(LAND.P, { gain: 0.45 })
  thump(LAND.S, { gain: 0.45 })
  bass(LAND.P, 'C2', 0.5, { gain: 0.3 })
  bass(LAND.S, 'A1', 0.7, { gain: 0.32 })

  // Two beams slam together into the roof.
  for (const [at, pitch, pan, gain, chord, root] of [[LAND.beamLeft, 98, -0.3, 0.8, ['F4', 'A4', 'C5'], 'F1'], [LAND.beamRight, 84, 0.3, 1, ['G4', 'B4', 'D5'], 'G1']]) {
    sweep(at - 0.3, 0.3, k => k ** 3, k => 500 + 1600 * k, 1.2, { gain: 0.16, pan })
    wood(at, pitch, { gain, pan })
    thump(at, { gain: gain * 0.95 })
    bass(at, root, 0.8, { gain: 0.34 })
    chord.forEach(name => marimba(at, name, { gain: 0.24, pan: -pan }))
  }
  ;['G5', 'A5', 'B5', 'D6', 'G6'].forEach((name, i) => {
    marimba(LAND.games[i], name, { gain: 0.2, pan: (i - 2) * 0.25 })
    wood(LAND.games[i], 420 + i * 40, { gain: 0.14, pan: (i - 2) * 0.25 })
  })

  if (glow) {
    pad(GLOW, ['C3', 'G3', 'E4'], GROW + 1.2, GROW, t => 180 + 900 * ramp(t, GLOW, GLOW + GROW) ** 2, { gain: 0.4, growing: true })
    ;['C4', 'G4', 'C5', 'E5', 'G5', 'B5'].forEach((name, i) => marimba(GLOW + 0.25 + i * 0.5, name, { gain: 0.04 + i * 0.02, room: 0.8, pan: i % 2 ? 0.3 : -0.3, growing: true }))
  }

  // The latch, then a slow wooden creak as the U swings in.
  wood(LATCH, 620, { gain: 0.3, room: 0.5 })
  wood(LATCH + 0.07, 480, { gain: 0.22, room: 0.5 })
  {
    const grit = random(5), a = filter(), b = filter(), seconds = OPEN - SWING + 0.1
    let phase = 0, pulse = 0
    play(SWING - 0.05, seconds, { gain: 0.2, room: 0.55, pan: -0.1 }, t => {
      const k = t / seconds
      phase += (34 + 46 * Math.sin(Math.PI * k) + 9 * Math.sin(t * 23)) / RATE
      if (phase > 1) { phase -= 1 + 0.12 * grit(); pulse = 1 + 0.4 * grit() }
      pulse *= 0.93
      return (a(pulse, 640 + 260 * k, 14).band + 0.7 * b(pulse, 1480 + 420 * k, 16).band) * Math.sin(Math.PI * k) ** 0.7
    })
  }

  // Light pours out: a warm chord that opens up with the door, and grows on the way in.
  const bright = t => 260 + 700 * ramp(t, LATCH, SWING) + 2300 * ramp(t, SWING, OPEN + 0.2) ** 2 + 3200 * ramp(t, PUSH, WHITE) ** 2
  pad(LATCH, ['C3', 'G3', 'D4', 'E4', 'B4'], PUSH - LATCH + 0.9, 1.3, bright, { gain: 0.42 })
  if (!home) pad(PUSH, ['F3', 'C4', 'E4', 'A4', 'D5'], WHITE - PUSH + 0.35, 0.8, bright, { gain: 0.46 })
  bass(SWING, 'C2', PUSH - SWING, { gain: 0.3 })
  if (!home) {
    bass(PUSH, 'F1', 0.8, { gain: 0.36 })
    bass(PUSH + 0.75, 'G1', 0.75, { gain: 0.38 })
  }

  // GAMES gets knocked flat, last letter first.
  FLOP.forEach((at, i) => {
    const down = at + 0.27, pan = (i - 2) * 0.25
    sweep(at + 0.1, 0.19, k => k ** 2, k => 700 + 900 * k, 1, { gain: 0.09, pan })
    wood(down, 128 + i * 9, { gain: 0.3, pan })
    marimba(down, ['C5', 'D5', 'E5', 'G5', 'B5'][i], { gain: 0.24, pan })
  })

  if (home) {
    ;['C4', 'G4', 'C5', 'E5', 'G5'].forEach((name, i) => marimba(HOME + i * 0.09, name, { gain: 0.24, room: 0.7, pan: (i - 2) * 0.25 }))
    bass(HOME, 'C2', 1.6, { gain: 0.3 })
    pad(HOME, ['C3', 'G3', 'E4', 'C5'], LENGTH - HOME - 0.2, 0.3, t => 2400 - 1900 * ramp(t, HOME, LENGTH), { gain: 0.24 })
  } else {
    // Flying in.
    const run = ['C5', 'E5', 'F5', 'A5', 'C6', 'A5', 'G5', 'B5', 'D6', 'G6', 'B6', 'D7']
    run.forEach((name, i) => marimba(PUSH + i * 0.125, name, { gain: 0.1 + i * 0.009, pan: i % 2 ? 0.4 : -0.4 }))
    sweep(PUSH, WHITE - PUSH + 0.25, k => (k < 0.86 ? (k / 0.86) ** 3 : (1 - k) / 0.14), k => 300 + 3800 * k ** 2, 0.9, { gain: 0.3 })

    // Home.
    thump(WHITE, { gain: 0.8 })
    bass(WHITE, 'C2', 1, { gain: 0.42 })
    ;['C4', 'G4', 'C5', 'E5', 'G5', 'C6'].forEach((name, i) => marimba(WHITE + i * 0.012, name, { gain: 0.26, room: 0.7, pan: (i - 2.5) * 0.2 }))
    pad(WHITE, ['C3', 'G3', 'E4', 'C5'], LENGTH - WHITE, 0.04, () => 2400, { gain: 0.3 })
  }

  const wet = reverb(send)
  const mix = [0, 1].map(c => dry[c].map((v, i) => v + wet[c][i]))
  for (const channel of mix) channel.forEach((v, i) => {
    channel[i] = Math.tanh(v * 0.75) * ramp(LENGTH + late - i / RATE, 0, 0.35)
  })
  const peak = Math.max(...mix.map(c => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)))
  return mix.map(c => c.map(v => (v / peak) * 0.6))
}

/** A small wooden room. */
function reverb(input) {
  const N = input[0].length
  return input.map((x, side) => {
    const y = new Float32Array(N)
    for (const size of [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116]) {
      const line = new Float32Array(Math.round(size * 1.25) + side * 23)
      let at = 0, damp = 0
      for (let i = 0; i < N; i++) {
        const v = line[at]
        damp = v * 0.62 + damp * 0.38
        line[at] = x[i] + damp * 0.83
        at = (at + 1) % line.length
        y[i] += v * 0.16
      }
    }
    for (const size of [556, 441, 341, 225]) {
      const line = new Float32Array(size + side * 23)
      let at = 0
      for (let i = 0; i < N; i++) {
        const v = line[at], u = y[i]
        line[at] = u + v * 0.5
        y[i] = v - u
        at = (at + 1) % line.length
      }
    }
    return y
  })
}

/** Pack the soundtrack as a 16-bit WAV file. */
export function wav([left, right]) {
  const file = Buffer.alloc(44 + left.length * 4)
  file.write('RIFF', 0); file.writeUInt32LE(file.length - 8, 4); file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(2, 22)
  file.writeUInt32LE(RATE, 24); file.writeUInt32LE(RATE * 4, 28); file.writeUInt16LE(4, 32); file.writeUInt16LE(16, 34)
  file.write('data', 36); file.writeUInt32LE(left.length * 4, 40)
  left.forEach((v, i) => {
    file.writeInt16LE(Math.round(v * 32767), 44 + i * 4)
    file.writeInt16LE(Math.round(right[i] * 32767), 46 + i * 4)
  })
  return file
}
