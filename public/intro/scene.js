import { LAND, GLOW, GROW, LATCH, SWING, OPEN, FLOP, PUSH, WHITE, HOME } from './cues.js'
import shapes from './shapes.js'

export const COLORS = { night: '#15171c', cream: '#f4efe4', side: '#77736b', glow: '#ffeeb0', beam: '#ffc83d', jamb: '#e0a92a', white: '#fffaf0' }
const C = COLORS

// The logo stands in the plane z = 0. y points down, z points into the house.
const DISTANCE = 2200
const CLOSER = 2080
const FLOOR = 610
const SOURCE = 260 // how far behind the doorway the light sits
const AJAR = 0.13
const WIDE = 1.16

const corner = (sx, sy) => shapes.U[0].reduce((a, p) => (sx * p[0] + sy * p[1] > sx * a[0] + sy * a[1] ? p : a))
const [TL, TR, BR, BL] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
const DOOR = [TL, TR, BR, BL]
// With `glow`, the doorway is a little larger than the U, so that light shows all around it.
const GAP = 9
const LIP = (GAP * (BR[1] - BL[1])) / (BR[0] - BL[0])
const FRAME = [[TL[0] - GAP, TL[1] - GAP], [TR[0] + GAP, TR[1] - GAP], [BR[0] + GAP, BR[1] + LIP], [BL[0] - GAP, BL[1] - LIP]]
const SLIT = GAP / (FRAME[2][0] - FRAME[3][0]) // the light that gets past each side of the closed U
const SLOT = { from: 0.41, to: 0.6 } // and through the middle of it
const TUCK = 1.5 // the ground light starts just under the doorstep, so no seam shows
export const CX = (TL[0] + BR[0]) / 2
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

const LOOK = [197, 292] // the height the camera centers on, before and after the door opens
const EYE = -290
const look = t => mix(...LOOK, smooth(seg(t, LATCH, OPEN))) + shake(t)

/** The corners of the doorstep, and the box around the house, in the logo's own units. */
export const DOORSTEP = [BL, BR]
export const HOUSE = (() => {
  const points = Object.entries(shapes).filter(([name]) => name !== 'games').flatMap(([, rings]) => rings.flat())
  const x = points.map(p => p[0]), y = points.map(p => p[1])
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }
})()

/** Paint for a beam that starts at height `y` and has `length` to go: it thins out toward how far it has come. */
function fade(g, y, length, { reach, color }) {
  if (reach >= 1) return color
  const end = y + length * reach * 1.6
  const paint = g.createLinearGradient(0, end - length * 0.6, 0, end)
  paint.addColorStop(0, color)
  paint.addColorStop(1, color.replace('rgb(', 'rgba(').replace(')', ',0)'))
  return paint
}

/** With `glow`, the scene pauses while the light grows from 0 to 1. */
const clock = (time, glow) => (glow ? { t: Math.min(time, Math.max(GLOW, time - GROW)), light: seg(time, GLOW, GLOW + GROW) } : { t: time, light: 1 })

/**
 * Draw the intro at `time` (seconds) on a 2D canvas context of size W by H.
 * `flat` keeps the letters flat. `glow` lights the U from behind before it opens.
 */
export function draw(g, W, H, time, { flat, glow } = {}) {
  const { t, light } = clock(time, glow)
  const push = seg(t, PUSH, WHITE) ** 2
  const cam = {
    x: W / 2,
    y: H / 2,
    eye: mix(EYE, CY, push),
    look: mix(look(t), CY, clamp(push * 1.6)),
    d: mix(DISTANCE, CLOSER, smooth(seg(t, 2.6, PUSH))) * (60 / DISTANCE) ** push,
    F: Math.min(H / 1400, W / 1230) * DISTANCE
  }
  g.fillStyle = C.night
  g.fillRect(0, 0, W, H)
  const below = ((H / 2) * cam.d) / cam.F + cam.look - FLOOR
  paint(g, cam, t, { push, below, flat, glow, light })

  const white = seg(t, WHITE - 0.35, WHITE)
  if (white) {
    g.globalAlpha = white
    g.fillStyle = C.white
    g.fillRect(0, 0, W, H)
    g.globalAlpha = 1
  }
}

/**
 * The same opening for a page that is itself lit by the door. Draws everything but the ground.
 * At the end, the house fills `box` ({ x, y, width } in canvas pixels). `rise` is how far below
 * the house, in pixels, GAMES starts from.
 *
 * Returns the ends of the doorstep, how much of it the light has yet to reach from the right
 * (1 to 0), and how far down the page the light has come (0 to 1).
 */
export function drawHome(g, box, rise, t) {
  const size = box.width / (HOUSE.right - HOUSE.left)
  const cam = {
    x: box.x + (CX - HOUSE.left) * size,
    y: box.y + (LOOK[1] - HOUSE.top) * size,
    eye: EYE,
    look: look(t),
    d: mix(DISTANCE, CLOSER, smooth(seg(t, 2.6, HOME))),
    F: size * CLOSER
  }
  const { beams, sill } = paint(g, cam, t, { push: 0, rise: rise / size, calm: 1 - seg(t, HOME - 0.35, HOME), flat: true })
  const scale = cam.F / cam.d
  const screen = ([x, y]) => [cam.x + (x - CX) * scale, cam.y + (y - cam.look) * scale]
  return {
    left: screen(sill[0]),
    right: screen(sill[1]),
    from: beams[0]?.from ?? 1,
    reach: beams[0]?.reach ?? 0
  }
}

function paint(g, cam, t, { push, below, rise = 1000, calm = 1, flat, glow, light = 1 }) {
  const shift = ((cam.look - cam.eye) * cam.F) / cam.d
  const depth = flat ? 0 : 120 * smooth(seg(t, LATCH, OPEN))
  const opening = glow ? FRAME : DOOR
  const [, topRight, sillRight, sillLeft] = opening
  const lit = smooth(light) ** 1.5

  const place = (x, y, z = 0) => [x - CX, y - cam.eye, z + cam.d]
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
      clipped.forEach(([x, y, z], i) => g[i ? 'lineTo' : 'moveTo'](cam.x + (x * cam.F) / z, cam.y + (y * cam.F) / z - shift))
      if (clipped.length) g.closePath()
    }
  }
  const fill = (rings, color, seam) => {
    trace(rings)
    g.fillStyle = color
    g.fill('evenodd')
    if (seam) {
      g.strokeStyle = color
      g.lineWidth = Math.min(1, cam.F / cam.d)
      g.lineJoin = 'bevel'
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

  // The beam on the ground starts as a sliver at the free edge of the U and widens as it opens.
  const angle = doorAngle(t)
  const sweep = Math.min(angle / WIDE, 1) * (Math.PI / 2)
  const swept = 1 - Math.cos(sweep)
  // The light starts far behind the house and comes up to the door, so the beams start narrow and spread.
  const source = mix(1400, SOURCE, smooth(light))
  const fan = (x, z) => CX + ((x - CX) * (source - z)) / source
  // Each beam covers a stretch of the doorstep, from 0 (left) to 1 (right). `start` is how far in front of it the light lands.
  const beams = []
  if (glow && light) {
    const beam = { start: 0, reach: smooth(seg(light, 0.1, 1)), spread: SOURCE / source, color: tint(C.night, C.beam, smooth(seg(light, 0.05, 0.95))) }
    // The shadow of the U slides away to the left as it opens.
    const shadow = 1 - swept
    beams.push({ ...beam, from: 0, to: SLIT * shadow }, { ...beam, from: SLOT.from * shadow, to: SLOT.to * shadow, start: 55 })
    beams.push({ ...beam, from: (1 - SLIT) * shadow, to: 1 })
  } else if (angle > 0) beams.push({ from: 1 - swept, to: 1, start: 0, reach: out(seg(t, LATCH, LATCH + 0.5)), spread: 1, color: C.beam })
  if (below) for (const { from, to, start, reach, color } of beams) {
    const far = glow ? DISTANCE : DISTANCE * reach
    const spot = (s, z) => place(fan(mix(sillLeft[0], sillRight[0], s), -z), z ? FLOOR : mix(sillLeft[1], sillRight[1], s) - TUCK, -z)
    const scale = cam.F / cam.d
    fill([[spot(from, start), spot(to, start), spot(to, far), spot(from, far)]], glow ? fade(g, cam.y + (FLOOR - cam.look) * scale, below * scale, { reach, color }) : color)
  }

  const pieces = ['P', 'T2', 'S', 'T', 'A', 'Y', 'beamLeft', 'beamRight'].map(name => {
    const { dy, squash } = landing(t, LAND[name])
    const base = Math.max(...shapes[name][0].map(p => p[1]))
    return [shapes[name], (x, y, z) => place(x, base + (y - base) * squash + dy, z)]
  })
  for (const piece of pieces) sides(...piece)

  // Everything in the doorway is inside the house, so the opening hides whatever swings past its edges.
  if (angle > 0 || (glow && lit)) {
    g.save()
    trace([opening.map(p => place(...p))])
    g.clip()
    g.globalAlpha = lit
    fill([opening.map(p => place(...p))], push ? tint(C.glow, C.white, push * 1.5) : tint(glow ? C.beam : C.glow, C.glow, angle - AJAR))
    fill([[place(...sillLeft), place(...sillRight), place(sillRight[0] + 60, sillRight[1], 150), place(sillLeft[0] - 60, sillLeft[1], 150)]], tint(C.beam, C.white, push * 1.7), true)
    fill([[place(...topRight), place(...sillRight), place(...sillRight, 60), place(...topRight, 60)]], tint(C.jamb, C.white, push * 1.4))
    g.globalAlpha = 1
    const hinge = (x, y) => {
      const h = mix(TL[0], BL[0], (y - TL[1]) / (BL[1] - TL[1]))
      return place(h + (x - h) * Math.cos(angle), y, (x - h) * Math.sin(angle))
    }
    if (!glow) face([DOOR], hinge, C.night)
    face(shapes.U, hinge, tint(C.cream, C.side, Math.sin(Math.min(angle, 1.57)) * 0.55))
    g.restore()
  } else {
    const { dy, squash } = landing(t, LAND.U)
    face(shapes.U, (x, y) => place(x, BR[1] + (y - BR[1]) * squash + dy), C.cream)
  }
  for (const piece of pieces) face(...piece, C.cream)

  shapes.games.forEach((rings, i) => {
    const { dy, squash } = landing(t, LAND.games[i], rise)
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
  const dust = seg(t, OPEN - 0.5, OPEN + 0.3) * (1 - seg(push, 0.1, 0.4)) * calm
  if (dust > 0.001) {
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

  return { beams, sill: [sillLeft, sillRight] }
}
