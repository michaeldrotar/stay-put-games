// Who is signed in, and asking the save store as them. Clerk only loads when someone signs in or already has.
// It loads its other files when it needs them. WebKit never loads a file again after something that it imports up front has failed.

export const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
const CLERK = LOCAL ? 'usable-bengal-4902.clerk.accounts.dev' : 'clerk.stayputgames.com'
const STORE = LOCAL ? 'http://127.0.0.1:3230' : 'https://disciplined-loris-630.convex.cloud'
// Previews and copies elsewhere have no accounts.
export const available = !!STORE && (LOCAL || /(^|\.)stayputgames\.com$/.test(location.hostname))
export const ACCOUNT_PAGE = new URL('./', import.meta.url).href.replace(/\/$/, '')

// People only get sent back to our own sites.
const OURS = LOCAL ? [/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/] : [/^https:\/\/([a-z]+\.)?stayputgames\.com$/]
const SIGN_IN = new URL('../sign-in', import.meta.url).href
export const signInPage = back => `${SIGN_IN}?back=${encodeURIComponent(back)}`
export function wayBack() {
  try {
    const back = new URL(new URLSearchParams(location.search).get('back'))
    return OURS.some(ours => ours.test(back.origin)) ? back.href : null
  } catch { return null }
}

// Clerk leaves this cookie for every stayputgames.com address. It is above zero while someone is signed in.
export const maySignedIn = () => /(^|; )__client_uat\w*=[1-9]/.test(document.cookie)

// When this browser last changed hands: someone signed out, or someone else signed in. A game hides a player's saves if that happened since it last saw them.
// Clerk's own cookies are the same after signing out as after a sign-in that ran out. Every stayputgames.com address gets this, so it never says who it was.
const HANDS = 'stay-put-hands'
const cookie = name => document.cookie.match(new RegExp(`(?:^|; )${name}=([\\d.]+)`))?.[1]
// This is the longest that browsers keep a cookie.
const setCookie = (name, value) => { document.cookie = `${name}=${value}; path=/; max-age=34560000; samesite=lax${LOCAL ? '' : '; domain=stayputgames.com; secure'}` }
// The time in minutes, but always another one than before.
const changeHands = () => setCookie(HANDS, Math.max(Math.floor(Date.now() / 60_000), +(cookie(HANDS) ?? 0) + 1))
export const hands = () => ({ since: cookie(HANDS), deleted: cookie(DELETED)?.split('.') ?? [] })

// Only the studio's own site, where everyone signs in, notes who it was each time. It stays in the browser.
const AT_HOME = new URL(import.meta.url).origin === location.origin
const readOwners = () => { try { return JSON.parse(localStorage.getItem(HANDS)) ?? {} } catch { return {} } }
const writeOwners = owners => { try { localStorage.setItem(HANDS, JSON.stringify(Object.fromEntries(Object.entries(owners).slice(-50)))) } catch { /* No room. */ } }
function takeHold(user) {
  const owners = readOwners(), since = cookie(HANDS)
  if (!since || (owners[since] ?? user) !== user) changeHands()
  writeOwners({ ...owners, [cookie(HANDS)]: user })
}

// Which of those times belong to accounts that were deleted here. Their saves are a guest's then. sync.js does that in `release`.
const DELETED = 'stay-put-deleted'
export function noteDeleted(user) {
  const owners = Object.entries(readOwners()), times = owners.filter(([, owner]) => owner === user).map(([since]) => since)
  setCookie(DELETED, [...hands().deleted, ...times].slice(-50).join('.'))
  writeOwners(Object.fromEntries(owners.filter(([, owner]) => owner !== user)))
  changeHands()
}

if (available) for (const name of [HANDS, DELETED]) if (cookie(name)) setCookie(name, cookie(name)) // Every visit keeps them for longer.

// Signing out goes through here wherever its button is.
function noteSignOut(clerk) {
  const signOut = clerk.signOut.bind(clerk)
  clerk.signOut = async (...details) => {
    const before = cookie(HANDS)
    changeHands()
    try { await signOut(...details) } catch (error) {
      if (before) setCookie(HANDS, before)
      throw error
    }
    changeHands() // A page that was just opening may still have seen them.
  }
}

function script(src, attributes = {}) {
  return new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    Object.assign(tag, { src, async: true, crossOrigin: 'anonymous', onload: resolve, onerror: () => { tag.remove(); reject(new Error('Sign-in could not load.')) } })
    for (const [name, value] of Object.entries(attributes)) tag.setAttribute(name, value)
    document.head.append(tag)
  })
}

async function load() {
  const key = `pk_${LOCAL ? 'test' : 'live'}_${btoa(`${CLERK}$`).replace(/=+$/, '')}`
  await Promise.all([
    script(`https://${CLERK}/npm/@clerk/ui@1/dist/ui.browser.js`),
    script(`https://${CLERK}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, { 'data-clerk-publishable-key': key }),
  ])
  // On the sign-in page itself, its address already says where to go back to.
  const signInUrl = location.href.startsWith(SIGN_IN) ? location.href.split('#')[0] : signInPage(location.href)
  const clerk = window.Clerk
  if (clerk.signOut) noteSignOut(clerk)
  await clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor }, signInUrl, afterSignOutUrl: location.href, allowedRedirectOrigins: OURS, localization, experimental: { rethrowOfflineNetworkErrors: true } })
  if (clerk.status && clerk.status !== 'ready') await askAgain(clerk)
  return clerk
}
// When Clerk can't be reached it starts anyway, with nobody or with whoever an old cookie names. This throws until it has really answered.
async function askAgain(clerk) {
  await clerk.__internal_reloadInitialResources()
  const { lastActiveSessionId, signedInSessions } = clerk.client
  const session = signedInSessions.find(({ id }) => id === lastActiveSessionId) ?? signedInSessions[0]
  // Clerk only picks one by itself the first time.
  if (session && clerk.session?.id !== session.id) await clerk.setActive({ session: session.id })
}
const code = { title: 'Check your email', subtitle: 'Enter the code we sent to' }
const consent = {
  continue: { title: 'One last thing', subtitle: 'Read what you agree to, then you’re in.' },
  checkbox: { label__termsOfServiceAndPrivacyPolicy: 'I agree to the {{ termsOfServiceLink || link("terms of use") }} and the {{ privacyPolicyLink || link("privacy page") }}' },
}
const localization = { signIn: { emailCode: code }, signUp: { emailCode: code, legalConsent: consent } }

let session
// Rejects while sign-in can't load or Clerk can't be reached. The next call tries again.
export const openSession = () => session ??= load().catch(error => { session = undefined; throw error })

// Asks Clerk once more who is signed in. Whoever follows that hears of it.
export const lookAgain = async () => askAgain(await openSession())

// Calls `onUser` with the ID of whoever is signed in, or null, now and on every change.
export async function followUser(onUser) {
  const clerk = await openSession()
  let user
  const update = () => {
    const next = clerk.user?.id ?? null
    // Clerk leaves the user undefined while it switches from one to the other.
    if (clerk.user === undefined || next === user) return
    user = next
    if (user && AT_HOME) takeHold(user)
    onUser(user)
  }
  clerk.addListener(update)
  update()
}

// The live sign-in page can't sign anyone in to a game that runs on this computer, so there it's Clerk's own window.
export const hasPage = !LOCAL || OURS[0].test(new URL(SIGN_IN).origin)
export async function signIn() {
  if (hasPage) return location.assign(signInPage(location.href))
  const clerk = await openSession()
  clerk.openSignIn({ withSignUp: true, fallbackRedirectUrl: location.href, signUpFallbackRedirectUrl: location.href })
}

const QUERIES = ['pull', 'all', 'read', 'admin', 'browse', 'agreement', 'holidays:settings']
// Browsers let a small `keepalive` request finish after the page closes. This many bytes, with some room to spare.
const MAX_KEEPALIVE = 60_000
// How long the store may take, even for a large save on a slow connection.
const PATIENCE = 60_000

// Gives up on `work` when it takes too long, so that nothing waits for it forever.
async function inTime(work) {
  const stop = new AbortController()
  let timer
  const late = new Promise((_, reject) => { timer = setTimeout(() => { reject(new Error('The save store took too long.')); stop.abort() }, PATIENCE) })
  try { return await Promise.race([work(stop.signal), late]) } finally { clearTimeout(timer) }
}

export const freshPass = () => window.Clerk?.session?.getToken()
let pack // From pack.js, once it has loaded.
// Asks the store for one of its functions in saves.js, or in another file, such as `holidays:change`.
// While the page is `leaving` there is no time to wait for a fresh pass or a file, so it uses what is at hand.
export const store = (name, args = {}, leaving = false, known) => inTime(async signal => {
  if (!pack) import('./pack.js').then(file => { pack = file.pack }, () => {})
  const pass = known ?? (leaving ? window.Clerk.session?.lastActiveToken?.getRawString() : await freshPass())
  if (!pass && !LOCAL) throw new Error('Nobody is signed in.')
  const write = args => new TextEncoder().encode(JSON.stringify({ path: name.includes(':') ? name : `saves:${name}`, args, format: 'json' }))
  const fits = body => body.length < MAX_KEEPALIVE
  let body = write(args)
  if (leaving && pack && args.data && !fits(body)) {
    const packed = write({ ...args, data: pack(args.data), packed: true })
    if (fits(packed)) body = packed
  }
  const response = await fetch(`${STORE}/api/${QUERIES.includes(name) ? 'query' : 'mutation'}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(pass && { authorization: `Bearer ${pass}` }) }, body, keepalive: leaving && fits(body), signal,
  })
  const answer = await response.json()
  if (answer.status !== 'success') throw Object.assign(new Error(answer.errorData ?? 'The save store could not answer.'), { refused: answer.errorData })
  return answer.value
})

export const agree = async () => store('agree', { version: (await import('./terms.js')).TERMS })
// Whether the person who is signed in still has to agree to the terms.
export async function mustAgree() {
  const { TERMS, TERMS_SINCE } = await import('./terms.js')
  if (await store('agreement') >= TERMS) return false
  if (!(window.Clerk.user.legalAcceptedAt >= TERMS_SINCE)) return true
  await agree()
  return false
}
