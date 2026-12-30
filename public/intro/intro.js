const FILES = new URL('.', import.meta.url)
const WHITE = '#fffaf0'

/**
 * Plays the Stay Put Games intro over the whole page. It ends on white and fades away.
 * Resolves when it is over, or right away if it cannot play. M mutes and unmutes it, and any
 * other press or key skips it.
 *
 * Browsers only allow sound after the player has pressed something, so call this from a
 * press when you can. Without one, it plays silently.
 *
 * With reduced motion turned on it is skipped, unless `always` is true.
 */
export async function playIntro({ always = false } = {}) {
  if (!always && matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const screen = document.createElement('div')
  screen.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#15171c;cursor:pointer;overflow:hidden;transition:opacity .5s'
  const video = document.createElement('video')
  video.src = new URL(innerWidth / innerHeight < 0.88 ? 'stay-put-games-tall.mp4' : 'stay-put-games-wide.mp4', FILES)
  video.playsInline = true
  video.preload = 'auto'
  video.setAttribute('aria-label', 'Stay Put Games')
  video.style.cssText = 'display:block;width:100%;height:100%;object-fit:cover'
  screen.append(video)
  document.body.append(screen)

  const events = new AbortController()
  const over = new Promise(resolve => {
    const on = (target, type, run = resolve) => target.addEventListener(type, run, { signal: events.signal, capture: true })
    on(video, 'ended')
    on(video, 'error')
    on(screen, 'click')
    on(window, 'keydown', event => {
      event.stopImmediatePropagation() // so that the game doesn't act on it too
      const m = event.key?.toLowerCase() === 'm'
      if (m && (event.metaKey || event.ctrlKey || event.altKey)) return
      event.preventDefault()
      if (!m) resolve()
      else if (!event.repeat) video.muted = !video.muted
    })
  })
  try {
    // While the video is still loading, a press skips it too.
    await Promise.race([over, video.play().catch(() => {
      video.muted = true
      return video.play()
    })])
    await over
  } catch {
    // The video could not play, so the page simply carries on.
  }
  events.abort()
  video.removeAttribute('src')
  video.load() // Lets go of the video and its decoder right away.
  screen.style.background = WHITE
  video.style.visibility = 'hidden'
  screen.style.pointerEvents = 'none'
  requestAnimationFrame(() => requestAnimationFrame(() => (screen.style.opacity = 0)))
  setTimeout(() => screen.remove(), 600)
}
