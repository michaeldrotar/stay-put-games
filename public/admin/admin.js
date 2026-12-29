// Keeps the pages under /admin to admins, here and in the games, and to copies on this computer.
// `admin` is fulfilled for them, and then everything marked `data-admin` shows. To anyone else, there's no such page.
// The files of a page are public all the same, so anything private has to come from a server that checks who is asking.
import { LOCAL, followUser } from '../account/session.js'
import { isAdmin } from './is-admin.js'

// What Vercel says at an address with nothing there.
const NOTHING = '<head><meta name="color-scheme" content="light dark"></head><body><pre style="white-space: pre-wrap">The page could not be found\n\nNOT_FOUND</pre></body>'

export const admin = new Promise(async open => {
  if (!await isAdmin()) {
    document.documentElement.innerHTML = NOTHING
    return
  }
  for (const part of document.querySelectorAll('[data-admin]')) part.hidden = false
  open()
  // Whoever comes next starts again with a closed page.
  let known = false
  if (!LOCAL) followUser(user => { if (known || !user) location.reload(); known = true })
})
