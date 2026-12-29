// The sign-in page. It asks people to agree to new terms, and sends them back to the page they came from.
import { ACCOUNT_PAGE, agree, available, followUser, mustAgree, openSession, wayBack } from '../account/session.js'

const $ = id => document.getElementById(id)
const back = wayBack() ?? ACCOUNT_PAGE
const night = '#15171c'
// Flat, and part of the page rather than a box on it.
const appearance = {
  variables: { colorPrimary: night, colorForeground: night, colorMutedForeground: night, colorBackground: '#ffc83d', colorInput: '#fff', colorInputForeground: night, colorBorder: night, colorRing: night, colorDanger: '#8f1d14', borderRadius: '4px', fontFamily: 'inherit', fontSize: '16px', spacing: '1rem' },
  elements: {
    rootBox: { width: '100%' }, cardBox: { width: '100%', maxWidth: 'none', border: 0, borderRadius: 0, boxShadow: 'none', overflow: 'visible' },
    card: { padding: 0, border: 0, borderRadius: 0, boxShadow: 'none', background: 'none' }, footer: { background: 'none' }, footerItem: { border: 0 },
    formButtonPrimary: { minHeight: '48px', fontSize: '17px', fontWeight: 800, boxShadow: 'none', background: night, '&::after': { display: 'none' }, '&:hover': { background: night } },
    socialButtonsBlockButton: { minHeight: '48px', background: '#fff', border: `2px solid ${night}`, boxShadow: 'none', '&:hover': { background: '#fff' } }, socialButtonsBlockButtonText: { fontSize: '17px', fontWeight: 700 },
    formFieldInput: { minHeight: '48px', border: `2px solid ${night}`, boxShadow: 'none', fontSize: '17px' }, dividerLine: { background: night },
    otpCodeFieldInput: { background: '#fff', border: `2px solid ${night}`, boxShadow: 'none' }, formResendCodeLink: { color: night, opacity: 1 },
  },
}

const goBack = () => location.replace(back)
async function arrive() {
  // Nobody waits long for this. It asks again the next time they sign in.
  const slow = new Promise(resolve => setTimeout(resolve, 4000))
  if (!await Promise.race([mustAgree(), slow]).catch(() => false)) return goBack()
  $('form').hidden = $('lead').hidden = true
  $('terms').hidden = false
  document.querySelector('h1').textContent = 'Do you agree to our terms?'
  document.querySelector('h1').focus()
}
$('agree').onclick = async () => {
  try { await agree() } catch (error) { return void ($('problem').textContent = error.refused ?? 'That didn’t work. Check your connection and try again.') }
  goBack()
}

if (wayBack()) $('back').href = back
if (!available) $('status').textContent = 'Accounts aren’t open yet.'
else try {
  let arrived
  await followUser(user => { if (user) arrived ??= arrive() })
  // Clerk comes back to this page first, so that it can ask.
  const here = location.href.split('#')[0]
  if (!arrived) (await openSession()).mountSignIn($('form'), {
    withSignUp: true, routing: 'hash', appearance,
    forceRedirectUrl: here, signUpForceRedirectUrl: here,
  })
} catch { $('status').textContent = 'Sign-in could not load. Reload the page to try again.' }
