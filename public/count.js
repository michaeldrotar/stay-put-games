// Counts visits and play on the Stay Put Games sites, without cookies. The README says how a site uses it.
// Every site's privacy page lists what this sends, so keep them in step.
{
  const KEY = 'phc_BAB2VZljdFI4ihSLVaIkLumI1d0xoR9tKGIQskpS4SR' // public: it can only add counts
  const OFF = 'uncounted'
  const IDLE = 30_000 // a longer pause is time away, not play
  const { hostname, pathname, search, origin } = location

  /** Some people turned counting off with a button that was once here. Without storage there's no way to know, so they aren't counted. */
  const isOff = () => { try { return localStorage.getItem(OFF) !== null } catch { return true } }
  const asksForPrivacy = navigator.globalPrivacyControl || navigator.doNotTrack === '1'
  const live = hostname.endsWith('.stayputgames.com')
  const robot = navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)
  // Only admins have previews, so to anyone who isn't signed in, `?dev` means nothing.
  const preview = new URLSearchParams(search).has('dev') && /(^|; )__client_uat\w*=[1-9]/.test(document.cookie)

  function send(event, properties) {
    if (!live || robot || preview || asksForPrivacy || isOff()) return
    fetch('/ingest/i/v0/e', {
      method: 'POST',
      keepalive: true, // still arrives when the page is closing
      credentials: 'omit', // no site's cookies ever reach PostHog
      priority: 'low',
      body: JSON.stringify({
        api_key: KEY,
        event,
        distinct_id: '$posthog_cookieless',
        properties: {
          $cookieless_mode: true,
          $process_person_profile: false,
          $geoip_disable: true,
          // PostHog turns this and the IP address into a code for the day, and keeps neither.
          $raw_user_agent: navigator.userAgent,
          $timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          $browser_language: navigator.language,
          $host: hostname,
          $pathname: pathname,
          $current_url: origin + pathname, // the rest of an address can hold a save
          $device_type: matchMedia('(pointer: coarse)').matches ? (Math.min(screen.width, screen.height) < 600 ? 'Mobile' : 'Tablet') : 'Desktop',
          ...properties
        }
      })
    }).catch(() => {})
  }

  // Visits

  function visit() {
    const from = document.referrer.startsWith('http') ? new URL(document.referrer) : null
    const labels = [...new URLSearchParams(search)].filter(([name, value]) => /^utm_(source|medium|campaign)$/.test(name) && /^[\w .-]{1,40}$/.test(value))
    send('$pageview', { $referrer: from ? from.origin + '/' : '$direct', $referring_domain: from ? from.hostname : '$direct', ...Object.fromEntries(labels) })
  }
  if (document.prerendering) document.addEventListener('prerenderingchange', visit, { once: true })
  else visit()
  addEventListener('pageshow', event => { if (event.persisted) visit() })

  // Play

  if (/^\/play(\/|$)/.test(pathname)) {
    let last = 0, unsent = 0, sent = false, played = 0
    const used = {} // how long each way to play was used
    const active = how => {
      const now = Date.now()
      const added = last ? Math.min(Math.max(0, now - last), IDLE) : 0
      unsent += added
      played += added
      last = now
      if (how) used[how] = (used[how] ?? 0) + added
      if (!sampling) {
        sampling = true
        setTimeout(sample, 2000)
      }
    }
    for (const type of ['pointerdown', 'pointermove']) addEventListener(type, event => active(event.pointerType === 'mouse' ? 'mouse' : 'touch'), { capture: true, passive: true })
    addEventListener('keydown', () => active('keys'), { capture: true, passive: true })
    addEventListener('gamepadconnected', () => setInterval(() => {
      if (!document.hidden && navigator.getGamepads().some(pad => pad && (pad.buttons.some(button => button.pressed) || pad.axes.some(axis => Math.abs(axis) > 0.5)))) active('gamepad')
    }, 2000), { once: true })

    // Frames are counted for one second in every ten, and only while someone plays, so that counting doesn't keep a resting game awake.
    let sampling = false, seconds = 0, drawn = 0, slow = 0
    const sample = () => {
      if (!last || Date.now() - last > IDLE) return void (sampling = false) // until someone plays again
      let frames = 0, since
      requestAnimationFrame(function frame(now) {
        since ??= now
        if (now - since < 1000) {
          frames++
          return void requestAnimationFrame(frame)
        }
        // A gap is a page that was hidden or loading, not a slow game.
        if (last && now - since < 2000) {
          const rate = frames * 1000 / (now - since)
          seconds++
          drawn += rate
          if (rate < 30) slow++
        }
        setTimeout(sample, 9000)
      })
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden || !last) return
      active()
      last = 0
      // Someone who keeps switching tabs is counted once a minute at most.
      if (unsent < (sent ? 60_000 : 1000)) return
      send('game_left', {
        seconds: Math.round(unsent / 1000),
        input: Object.keys(used).sort((a, b) => used[b] - used[a])[0],
        ...(seconds && { fps: Math.round(drawn / seconds), slow_share: Math.round(slow / seconds * 100) / 100 }),
        ...window.counting?.()
      })
      unsent = seconds = drawn = slow = 0
      for (const how in used) delete used[how]
      sent = true
    })

    // What happens in the game. A game adds to `counts` whether or not this script has arrived.
    const count = ([event, properties]) => send(event, { ...properties, played: Math.round(played / 1000) })
    const waiting = window.counts ?? []
    window.counts = { push: count }
    waiting.forEach(count)

    // Only the kind of error and its place in the game's code: a message could quote a save.
    let errors = 0
    const failed = (error, place) => {
      if (place && !place.startsWith(origin)) return // a browser extension's
      // The page's own address may hold a save after the ? or #.
      if (errors++ < 3) count(['game_error', { error: error?.name ?? 'Error', at: place?.slice(origin.length).replace(/[?#].*(?=:\d+:\d+$)/, '') }])
    }
    addEventListener('error', event => event.message && failed(event.error, `${event.filename}:${event.lineno}:${event.colno}`))
    addEventListener('unhandledrejection', ({ reason }) => failed(reason, reason?.stack?.match(/https?:[^\s()?#]+:\d+:\d+/)?.[0]))
  }
}
