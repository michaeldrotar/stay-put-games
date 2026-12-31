// Every site, in the order they're published. The games load things from stay-put-games, so it goes first.
// `record` is what `npm run media` needs to record only the demo video. `old` is where a site was before:
// each page there has to be the one that sends players on with their saves.
export const SITES = [
  { name: 'stay-put-games', project: 'stay-put-games', url: 'https://www.stayputgames.com', pages: ['/', '/count.js'], relay: true },
  { name: 'book-of-nope', project: 'book-of-nope', url: 'https://bookofnope.stayputgames.com', pages: ['/', '/play'], old: ['https://marginoferror.stayputgames.com', 'https://www.playmarginoferror.com', 'https://playmarginoferror.vercel.app'], record: [] },
  { name: 'bellamys-big-adventure', project: 'play-bellamy', url: 'https://bellamy.stayputgames.com', pages: ['/', '/play'], old: ['https://www.playbellamy.com'], record: [] },
  { name: 'riftwright', project: 'riftwright', url: 'https://riftwright.stayputgames.com', pages: ['/', '/play'], record: [] },
  { name: 'parallax-ascension', project: 'parallax-ascension', url: 'https://parallaxascension.stayputgames.com', pages: ['/', '/play'], old: ['https://parallax.stayputgames.com'], record: ['demo'] },
  { name: 'parallax-duel', project: 'parallax-duel', url: 'https://parallaxduel.stayputgames.com', pages: ['/', '/play'], old: ['https://opposition.stayputgames.com'], record: ['demo'] },
  { name: 'michaeldrotar.com', project: 'michaeldrotar-com', url: 'https://www.michaeldrotar.com', pages: ['/'], old: ['https://www.michaeldrotar.com/parallax', 'https://www.michaeldrotar.com/opposition', 'https://www.michaeldrotar.com/riftwright'] },
]

/** The sites with these names, or all of them. */
export function pick(names) {
  const unknown = names.filter((name) => !SITES.some((site) => site.name === name))
  if (unknown.length) throw new Error(`There is no site called ${unknown.join(' or ')}. Choose from ${SITES.map(({ name }) => name).join(', ')}.`)
  return names.length ? SITES.filter(({ name }) => names.includes(name)) : SITES
}
