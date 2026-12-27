import { readFileSync } from 'node:fs'
import { LAND, LATCH, SWING, OPEN, FLOP, PUSH, WHITE } from './cues.js'

const shapes = JSON.parse(readFileSync(new URL('./shapes.json', import.meta.url)))

export const COLORS = { night: '#15171c', cream: '#f4efe4', side: '#77736b', glow: '#ffeeb0', beam: '#ffc83d', jamb: '#e0a92a', white: '#fffaf0' }
const C = COLORS

// The logo stands in the plane z = 0. y points down, z points into the house.
const DISTANCE = 2200
const FLOOR = 610
const SOURCE = 260 // how far behind the doorway the light sits
const AJAR = 0.13
const WIDE = 1.16

const corner = (sx, sy) => shapes.U[0].reduce((a, p) => (sx * p[0] + sy * p[1] > sx * a[0] + sy * a[1] ? p : a))
const [TL, TR, BR, BL] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
const DOOR = [TL, TR, BR, BL]
const CX = (TL[0] + BR[0]) / 2
const CY = (TL[1] + BR[1]) / 2

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const seg = (t, a, b) => clamp((t - a) / (b - a))
const mix = (a, b, k) => a + (b - a) * k
const smooth = k => k * k * (3 - 2 * k)
const out = k => 1 - (1 - k) ** 3
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
const tint = (a, b, k) => `rgb(${rgb(a).map((v, i) => Math.round(mix(v, rgb(b)[i], clamp(k)))).join()})`

/** How far a piece still has to travel, and how squashed it is once it lands. */
function landing(t, at, from = -2400) {
  if (t < at) return { dy: from * (1 - seg(t, at - 0.4, at) ** 2), squash: 1 }
  const k = t - at
  return { dy: Math.sign(from) * 20 * Math.sin(Math.PI * seg(k, 0, 0.13)), squash: 1 - 0.13 * Math.exp(-k * 16) * Math.cos(k * 38) }
}

const heavy = [[LAND.beamLeft, 13], [LAND.beamRight, 20]]
const shake = t => heavy.reduce((s, [at, size]) => (t < at ? s : s + size * Math.exp(-(t - at) * 11) * Math.sin((t - at) * 75)), 0)

export const doorAngle = t => {
  const crack = AJAR * out(seg(t, LATCH, LATCH + 0.22))
  const swing = (WIDE - AJAR) * smooth(seg(t, SWING, OPEN))
  return crack + swing + 0.7 * smooth(seg(t, PUSH, mix(PUSH, WHITE, 0.7)))
}

/** Draw the intro at time t (seconds) on a 2D canvas context of size W by H. */
export function draw(g, W, H, t) {
  const push = seg(t, PUSH, WHITE) ** 2
  const drift = smooth(seg(t, 2.6, PUSH))
  const cam = {
    y: mix(-290, CY, push),
    look: mix(mix(197, 292, smooth(seg(t, LATCH, OPEN))), CY, clamp(push * 1.6)) + shake(t),
    d: mix(DISTANCE, 2080, drift) * (60 / DISTANCE) ** push
  }
  const F = Math.min(H / 1400, W / 1230) * DISTANCE
  const shift = ((cam.look - cam.y) * F) / cam.d
  const depth = 120 * smooth(seg(t, LATCH, OPEN))

  const place = (x, y, z = 0) => [x - CX, y - cam.y, z + cam.d]
  const trace = rings => {
    const near = 8
    g.beginPath()
    for (const ring of rings) {
      const clipped = []
      ring.forEach((b, i) => {
        const a = ring.at(i - 1)
        if (a[2] > near !== b[2] > near) {
          const k = (near - a[2]) / (b[2] - a[2])
          clipped.push([mix(a[0], b[0], k), mix(a[1], b[1], k), near])
        }
        if (b[2] > near) clipped.push(b)
      })
      clipped.forEach(([x, y, z], i) => g[i ? 'lineTo' : 'moveTo'](W / 2 + (x * F) / z, H / 2 + (y * F) / z - shift))
      if (clipped.length) g.closePath()
    }
  }
  const fill = (rings, color, seam) => {
    trace(rings)
    g.fillStyle = color
    g.fill('evenodd')
    if (seam) {
      g.strokeStyle = color
      g.lineWidth = 1
      g.stroke()
    }
  }
  const face = (rings, at, color) => fill(rings.map(r => r.map(([x, y]) => at(x, y, 0))), color)
  const sides = (rings, at) => {
    if (depth < 0.5) return
    for (const ring of rings) ring.forEach((b, i) => {
      const a = ring.at(i - 1)
      fill([[at(...a, 0), at(...b, 0), at(...b, depth), at(...a, depth)]], C.side, true)
    })
  }

  g.fillStyle = C.night
  g.fillRect(0, 0, W, H)

  // The beam on the ground starts as a sliver at the free edge of the U and widens as it opens.
  const angle = doorAngle(t)
  const sweep = Math.min(angle / WIDE, 1) * (Math.PI / 2)
  const left = mix(BR[0], BL[0], 1 - Math.cos(sweep))
  const fan = (x, z) => CX + ((x - CX) * (SOURCE - z)) / SOURCE
  if (angle > 0) {
    const reach = -DISTANCE * out(seg(t, LATCH, LATCH + 0.5))
    const sill = mix(BL[1], BR[1], (left - BL[0]) / (BR[0] - BL[0]))
    fill([[place(left, sill), place(...BR), place(fan(BR[0], reach), FLOOR, reach), place(fan(left, reach), FLOOR, reach)]], C.beam)
  }

  const pieces = ['P', 'T2', 'S', 'T', 'A', 'Y', 'beamLeft', 'beamRight'].map(name => {
    const { dy, squash } = landing(t, LAND[name])
    const base = Math.max(...shapes[name][0].map(p => p[1]))
    return [shapes[name], (x, y, z) => place(x, base + (y - base) * squash + dy, z)]
  })
  for (const piece of pieces) sides(...piece)

  // Everything in the doorway is inside the house, so the opening hides whatever swings past its edges.
  if (angle > 0) {
    g.save()
    trace([DOOR.map(p => place(...p))])
    g.clip()
    fill([DOOR.map(p => place(...p))], tint(C.glow, C.white, push * 1.5))
    fill([[place(...BL), place(...BR), place(BR[0] + 60, BR[1], 150), place(BL[0] - 60, BL[1], 150)]], tint(C.beam, C.white, push * 1.7), true)
    fill([[place(...TR), place(...BR), place(...BR, 60), place(...TR, 60)]], tint(C.jamb, C.white, push * 1.4))
    const hinge = (x, y) => {
      const h = mix(TL[0], BL[0], (y - TL[1]) / (BL[1] - TL[1]))
      return place(h + (x - h) * Math.cos(angle), y, (x - h) * Math.sin(angle))
    }
    face([DOOR], hinge, C.night)
    face(shapes.U, hinge, tint(C.cream, C.side, Math.sin(Math.min(angle, 1.57)) * 0.55))
    g.restore()
  } else {
    const { dy, squash } = landing(t, LAND.U)
    face(shapes.U, (x, y) => place(x, BR[1] + (y - BR[1]) * squash + dy), C.cream)
  }
  for (const piece of pieces) face(...piece, C.cream)

  shapes.games.forEach((rings, i) => {
    const { dy, squash } = landing(t, LAND.games[i], 1000)
    const k = seg(t, FLOP[i], FLOP[i] + 0.3) ** 1.7
    const tilt = (k * Math.PI) / 2
    const stretch = mix(1, 3.9, k)
    const narrow = mix(1, 0.3, k)
    const base = Math.max(...rings[0].map(p => p[1]))
    face(rings, (x, y) => {
      const h = base + (y - base) * squash - FLOOR
      const z = -h * Math.sin(tilt) * stretch
      return place(CX + (x - CX) * narrow * (1 - z / SOURCE), FLOOR + dy + h * Math.cos(tilt), z)
    }, tint(C.cream, C.night, (k - 0.25) * 4))
  })

  // Dust in the light
  const dust = seg(t, OPEN - 0.5, OPEN + 0.3) * (1 - seg(push, 0.1, 0.4))
  if (dust) {
    g.globalAlpha = dust
    for (let i = 0; i < 16; i++) {
      const r = n => ((Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1
      const z = -80 - r(1) * 800
      const x = fan(mix(BL[0] + 12, BR[0] - 12, (r(2) + t * 0.02) % 1), z)
      const y = FLOOR - 25 - ((r(3) * 230 + t * (14 + 22 * r(4))) % 230)
      const s = 4 + 5 * r(5)
      const spin = t * (r(6) - 0.5) * 3 + i
      fill([[0, 1, 2, 3].map(n => place(x + s * Math.cos(spin + n * 1.57), y + s * Math.sin(spin + n * 1.5), z))], C.glow)
    }
    g.globalAlpha = 1
  }

  const white = seg(t, WHITE - 0.35, WHITE)
  if (white) {
    g.globalAlpha = white
    g.fillStyle = C.white
    g.fillRect(0, 0, W, H)
    g.globalAlpha = 1
  }
}
