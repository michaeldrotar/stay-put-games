// When each thing happens, in seconds. The picture and the sound both follow these.
export const LENGTH = 8

export const LAND = {
  P: 0.5, U: 0.625, T2: 0.75,
  S: 1, T: 1.125, A: 1.25, Y: 1.375,
  beamLeft: 1.75, beamRight: 2,
  games: [2.25, 2.3125, 2.375, 2.4375, 2.5]
}
export const LATCH = 3.25 // the U opens a crack
export const SWING = 3.75 // and then all the way
export const OPEN = 4.75
// The light sweeps from right to left and knocks each letter of GAMES flat.
export const FLOP = [4.42, 4.32, 4.22, 4.1, 3.98]
export const PUSH = 5.5 // the camera heads for the doorway
export const WHITE = 7 // and the light fills the picture
