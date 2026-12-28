// The sign-in page. It sends people back to the page they came from.
import { ACCOUNT_PAGE, available, followUser, openSession, wayBack } from '../account/session.js'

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

if (wayBack()) $('back').href = back
if (!available) $('status').textContent = 'Accounts aren’t open yet.'
else try {
  let signedIn = false
  await followUser(user => { if (user) { signedIn = true; location.replace(back) } })
  if (!signedIn) (await openSession()).mountSignIn($('form'), {
    withSignUp: true, routing: 'hash', appearance,
    forceRedirectUrl: back, signUpForceRedirectUrl: back,
  })
} catch { $('status').textContent = 'Sign-in could not load. Reload the page to try again.' }
