/**
 * Moves the picture along with its sound. Returns the new time, `dt` seconds after `time`.
 *
 * Sound takes a moment to start and drifts a little, so the picture eases toward it.
 * The picture never jumps or runs backwards. If the two are far apart, the sound moves instead.
 */
export function follow(time, dt, sound) {
  if (sound.paused || sound.seeking || sound.currentTime === sound.startedAt) return time + dt
  const ahead = sound.currentTime - time
  if (Math.abs(ahead) > 0.6) {
    start(sound, time + dt)
    return time + dt
  }
  return time + dt * Math.min(1.5, Math.max(0.5, 1 + ahead * 4))
}

/** Plays a sound from `time`. Rejects if the browser does not allow it yet. */
export function start(sound, time) {
  sound.currentTime = time
  sound.startedAt = sound.currentTime
  return sound.play()
}
