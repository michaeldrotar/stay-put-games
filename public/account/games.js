// The games that can save to a Stay Put Games account. The store turns down anything else.
// `slots` names the saves a game has, and `play` is where the account page sends people.
export const GAMES = {
  riftwright: { name: 'Riftwright', play: 'https://riftwright.stayputgames.com/play', slots: ['1', '2', '3'] },
  'parallax-ascension': { name: 'Parallax Ascension', play: 'https://parallaxascension.stayputgames.com/play', slots: ['1'] },
}

// The longest save that the store takes.
export const MAX_DATA = 200_000
