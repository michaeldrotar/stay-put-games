// Every site, in the order they're published. The games load things from stay-put-games, so it goes first.
// `record` is what `npm run media` needs to record only the demo video.
export const SITES = [
  { name: 'stay-put-games', project: 'stay-put-games', url: 'https://www.stayputgames.com', pages: ['/', '/count.js'], relay: true },
  { name: 'margin-of-error', project: 'play-margin-of-error', url: 'https://marginoferror.stayputgames.com', pages: ['/', '/play'], record: [] },
  { name: 'bellamys-big-adventure', project: 'play-bellamy', url: 'https://bellamy.stayputgames.com', pages: ['/', '/play'], record: [] },
  { name: 'riftwright', project: 'riftwright', url: 'https://riftwright.stayputgames.com', pages: ['/', '/play'], record: [] },
  { name: 'parallax', project: 'parallax', url: 'https://parallax.stayputgames.com', pages: ['/', '/play'], record: ['demo'] },
  { name: 'opposition', project: 'opposition', url: 'https://opposition.stayputgames.com', pages: ['/', '/play'], record: ['demo'] },
  { name: 'michaeldrotar.com', project: 'michaeldrotar-com', url: 'https://www.michaeldrotar.com', pages: ['/'] },
]

/** The sites with these names, or all of them. */
export function pick(names) {
  const unknown = names.filter((name) => !SITES.some((site) => site.name === name))
  if (unknown.length) throw new Error(`There is no site called ${unknown.join(' or ')}. Choose from ${SITES.map(({ name }) => name).join(', ')}.`)
  return names.length ? SITES.filter(({ name }) => names.includes(name)) : SITES
}
