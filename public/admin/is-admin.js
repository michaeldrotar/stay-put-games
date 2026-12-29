// Whether an admin is here, for admin pages and developer features. The save store decides who that is.
// It never asks anyone to sign in, so whoever hears no can carry on as if there were nothing to find.
import { LOCAL, available, maySignedIn, openSession, store } from '../account/session.js'

export async function isAdmin() {
  if (LOCAL) return true
  if (!available || !maySignedIn()) return false
  try {
    await openSession()
    return await store('admin')
  } catch { return false }
}
