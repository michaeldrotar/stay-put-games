// Counts visits and play on the Stay Put Games sites, without cookies. The README says how a site uses it.
// Every site's privacy page lists what this sends, so keep them in step.
{
  const KEY = 'phc_BAB2VZljdFI4ihSLVaIkLumI1d0xoR9tKGIQskpS4SR' // public: it can only add counts
  const OFF = 'uncounted'
  const IDLE = 30_000 // a longer pause is time away, not play
  const { hostname, pathname, search, origin } = location

  /** Without storage there's no way to know whether someone turned counting off, so they aren't counted. */
  const isOff = () => { try { return localStorage.getItem(OFF) !== null } catch { return true } }
  const asksForPrivacy = navigator.globalPrivacyControl || navigator.doNotTrack === '1'
  const live = hostname.endsWith('.stayputgames.com')
  const robot = navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)
  const preview = new URLSearchParams(search).has('dev')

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

  // Play time

  if (/^\/play(\/|$)/.test(pathname)) {
    let last = 0, unsent = 0, sent = false
    const active = () => {
      const now = Date.now()
      if (last) unsent += Math.min(Math.max(0, now - last), IDLE)
      last = now
    }
    for (const type of ['pointerdown', 'pointermove', 'keydown']) addEventListener(type, active, { capture: true, passive: true })
    addEventListener('gamepadconnected', () => setInterval(() => {
      if (!document.hidden && navigator.getGamepads().some(pad => pad && (pad.buttons.some(button => button.pressed) || pad.axes.some(axis => Math.abs(axis) > 0.5)))) active()
    }, 2000), { once: true })
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden || !last) return
      active()
      last = 0
      // Someone who keeps switching tabs is counted once a minute at most.
      if (unsent < (sent ? 60_000 : 1000)) return
      send('game_left', { seconds: Math.round(unsent / 1000) })
      unsent = 0
      sent = true
    })
  }

  // The button on a privacy page

  const button = document.getElementById('counting'), status = document.getElementById('counting-status')
  if (button && asksForPrivacy) status.textContent = 'Your browser asks sites not to track you, so nothing is counted.'
  else if (button) {
    const label = button.querySelector('span') ?? button // a site may add an icon
    const show = () => {
      const off = isOff()
      label.textContent = off ? 'Turn counting on' : 'Turn counting off'
      button.setAttribute('data-off', off)
      status.textContent = off ? 'Counting is off for this site in this browser.' : 'Counting is on for this site in this browser.'
    }
    button.addEventListener('click', () => {
      try { isOff() ? localStorage.removeItem(OFF) : localStorage.setItem(OFF, '1') } catch {}
      show()
    })
    show()
    button.hidden = false
  }
}
