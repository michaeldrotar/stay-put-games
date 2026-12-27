// Writes the homepage's still pictures as SVG: the house with its door open, and GAMES on the ground.
import { HOME } from '../public/intro/cues.js'
import { CX, DOORSTEP, HOUSE, drawHome } from '../public/intro/scene.js'

const SIDE = '#77736b'
const round = v => Math.round(v * 10) / 10
const points = d => d.slice(1, -1).split('L').map(p => p.split(' ').map(Number))
const area = p => p.reduce((sum, [x, y], i) => sum + p.at(i - 1)[0] * y - x * p.at(i - 1)[1], 0)

/** Stands in for a canvas context and keeps what it is asked to draw. */
function recorder() {
  const fills = []
  let path = '', door = ''
  return {
    fills,
    beginPath: () => (path = ''),
    moveTo: (x, y) => (path += `M${round(x)} ${round(y)}`),
    lineTo: (x, y) => (path += `L${round(x)} ${round(y)}`),
    closePath: () => (path += 'Z'),
    fill() { fills.push({ path, color: this.fillStyle, door }) },
    stroke() {},
    save() {},
    clip: () => (door = path),
    restore: () => (door = '')
  }
}

export function stills() {
  const g = recorder()
  // One pixel per unit, with the top left corner of the house at 0, 0.
  const width = HOUSE.right - HOUSE.left, height = HOUSE.bottom - HOUSE.top
  drawHome(g, { x: 0, y: 0, width }, 0, HOME)
  const games = g.fills.splice(-5).map(f => f.path).join('')
  const door = g.fills.find(f => f.door).door

  let sides = ''
  const flushSides = () => {
    const path = sides && `<path fill="${SIDE}" stroke="${SIDE}" stroke-linejoin="bevel" d="${sides}"/>`
    sides = ''
    return path
  }
  let house = ''
  for (const { path, color, door } of g.fills) {
    if (color === SIDE) {
      // Turn every wall the same way round, so that overlapping ones cannot cancel out.
      sides += path.split('Z').filter(Boolean).map(d => points(d + 'Z')).map(p => (area(p) < 0 ? p.reverse() : p)).map(p => `M${p.map(q => q.join(' ')).join('L')}Z`).join('')
    } else {
      house += `${flushSides()}<path fill="${color}" fill-rule="evenodd"${door && ' clip-path="url(#door)"'} d="${path}"/>`
    }
  }
  const ground = DOORSTEP[0][1] - HOUSE.top
  const flat = games.split('Z').filter(Boolean).flatMap(d => points(d + 'Z'))
  const half = Math.ceil(Math.max(...flat.map(p => Math.abs(p[0] - (CX - HOUSE.left)))))
  const depth = Math.ceil(Math.max(...flat.map(p => p[1])) - ground)
  return {
    'house.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><clipPath id="door"><path d="${door}"/></clipPath>${house}</svg>\n`,
    'shadow.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${CX - HOUSE.left - half} ${ground} ${2 * half} ${depth}"><path fill="#15171c" fill-rule="evenodd" d="${games}"/></svg>\n`
  }
}
