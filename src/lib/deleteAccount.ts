import {
  GoogleAuthProvider,
  deleteUser,
  reauthenticateWithPopup,
  signOut as fbSignOut,
} from 'firebase/auth'
import type { User } from 'firebase/auth'
import { collection, deleteDoc, doc, getDocsFromServer, writeBatch } from 'firebase/firestore'
import type { DocumentReference } from 'firebase/firestore'
import { accountRef, removeAccess } from './accounts'
import { auth, db } from './firebase'
import { deleteServices } from './services'

/** Everything under accounts/{uid}. Firestore does not delete these with the account. */
const PARTS = ['records', 'plays', 'listening', 'wishlist', 'invites', 'access', 'members'] as const

/** Firebase only deletes a login that signed in within the last five minutes. */
async function signedInJustNow(user: User): Promise<boolean> {
  const { authTime } = await user.getIdTokenResult()
  return Date.now() - Date.parse(authTime) < 3 * 60_000
}

const SIGN_IN_AGAIN =
  'To be sure it’s you: sign out, sign in again, then come straight back here. Nothing has been deleted.'

/**
 * ADR-066: delete this person's own shelf, everything in it, and their login.
 * A shelf they joined stays with its owner; only their listening data and
 * their access to it go. Resolves null when done, else what to tell them.
 */
export async function deleteAccount(workingIn: string | null): Promise<string | null> {
  const user = auth.currentUser
  if (!user) return 'You’re not signed in.'
  const refs: DocumentReference[] = []
  try {
    if (!user.isAnonymous && !(await signedInJustNow(user))) {
      if (!user.providerData.some((p) => p.providerId === 'google.com')) return SIGN_IN_AGAIN
      try {
        await reauthenticateWithPopup(user, new GoogleAuthProvider())
      } catch {
        return SIGN_IN_AGAIN
      }
    }
    // Asks the server, so being offline stops here, before anything is gone.
    const found = await Promise.all(
      PARTS.map((part) => getDocsFromServer(collection(db, 'accounts', user.uid, part))),
    )
    refs.push(...found.flatMap((snap) => snap.docs.map((d) => d.ref)))
    // First, because it is what older database rules refuse.
    await deleteDoc(accountRef(user.uid))
  } catch {
    return 'Your account can’t be deleted right now. Check your connection and try again. Nothing has been deleted.'
  }
  try {
    await deleteServices(user.uid)
    if (workingIn && workingIn !== user.uid) await leave(workingIn, user.uid)
    for (let start = 0; start < refs.length; start += 450) {
      const batch = writeBatch(db)
      for (const ref of refs.slice(start, start + 450)) batch.delete(ref)
      await batch.commit()
    }
    await deleteUser(user).catch((err: { code?: string }) => {
      // A silent login has no name or email on it, and nothing left behind it.
      if (user.isAnonymous && err.code === 'auth/requires-recent-login') return fbSignOut(auth)
      throw err
    })
  } catch {
    return 'Only part of your account was deleted. Choose Delete again to finish.'
  }
  for (const key of Object.keys(localStorage))
    if (key.startsWith('spindex.')) localStorage.removeItem(key)
  return null
}

async function leave(accountId: string, uid: string): Promise<void> {
  const members = await getDocsFromServer(collection(db, 'accounts', accountId, 'members'))
  const mine = members.docs.find((d) => d.get('authUid') === uid)?.id ?? null
  if (mine) await deleteDoc(doc(db, 'accounts', accountId, 'listening', mine))
  await removeAccess(accountId, uid, mine)
}
