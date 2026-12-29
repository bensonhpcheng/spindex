import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  linkWithCredential,
  linkWithPopup,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithCredential,
  signInWithPopup,
  signOut as fbSignOut,
} from 'firebase/auth'
import type { OAuthCredential, User } from 'firebase/auth'
import { auth } from './firebase'
import { reportSyncError } from './syncErrors'
import { doc, getDoc } from 'firebase/firestore'
import {
  accessRef,
  cachedAccountId,
  copyIntoAccount,
  ensureAccount,
  forgetJoinedAccount,
  joinAccount,
  readInvite,
  removeAccess,
  renameDefaultMember,
  resolveAccountId,
  snapshotLocalCollection,
} from './accounts'
import { deleteAccount } from './deleteAccount'
import { disconnectDiscogs } from './discogs'
import { useServiceSync } from './services'
import { disconnectSpotify } from './spotifyApi'
import { copyWants, snapshotWants } from './wantsStore'

interface AuthState {
  user: User | null
  /**
   * ADR-048: the collection this device works in. The user's own (uid), or a
   * shared one they joined by invite. Null until signed in.
   */
  accountId: string | null
  /** True when accountId is someone else's collection this user joined. */
  joined: boolean
  /** Sign in with Google if needed, then join the collection the invite is for. */
  joinWithInvite: (
    accountId: string,
    code: string,
    idToken?: string,
  ) => Promise<'joined' | 'invalid' | 'failed'>
  /** Leave a shared collection and go back to this user's own. */
  leaveShared: () => Promise<void>
  /** True until the first onAuthStateChanged fires — avoids a sign-in flash on reload. */
  loading: boolean
  error: string | null
  /** With an ID token (ADR-060) there is no pop-up; the same goes for the two below. */
  signInWithGoogle: (idToken?: string) => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  registerWithEmail: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** ADR-066: this person's own shelf and login. Resolves a message if it couldn't. */
  deleteMyAccount: () => Promise<string | null>
  /**
   * ADR-042: upgrade the silent (anonymous) account to a Google one, keeping
   * the same uid — and so the same collection. Resolves 'exists' when that
   * Google account already has its own Spindex collection.
   */
  linkGoogle: (idToken?: string) => Promise<'linked' | 'exists' | 'failed'>
  /**
   * After linkGoogle resolved 'exists': switch to that collection with the
   * credential from the first popup (a second popup would be blocked), copying
   * this device's records across first. Resolves the number of records moved.
   */
  switchToExisting: () => Promise<number | 'failed'>
}

const AuthContext = createContext<AuthState | null>(null)

/** Firebase error codes are not user-facing copy. Translate the ones users hit. */
function readableAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'That email and password combination did not match an account.'
    case 'auth/email-already-in-use':
      return 'An account already exists with that email. Try signing in instead.'
    case 'auth/weak-password':
      return 'Choose a password of at least six characters.'
    case 'auth/invalid-email':
      return 'That does not look like a valid email address.'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled.'
    case 'auth/popup-blocked':
      return 'This browser blocked the Google window. Allow pop-ups for this site, then try again.'
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for sign-in. Add it in the Firebase console (SETUP.md §2.5).'
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'Automatic sign-in is switched off. In the Firebase console, enable Authentication → Sign-in method → Anonymous (SETUP.md §2.2). Until then, sign in below.'
    case 'auth/network-request-failed':
      return 'No connection. Sign-in needs network access, though your collection works offline.'
    default:
      return 'Sign-in failed. Please try again.'
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [accountId, setAccountId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // A ref, not state: Settings calls switchToExisting right after linkGoogle,
  // inside the same closure, before any re-render.
  const pending = useRef<OAuthCredential | null>(null)
  useServiceSync(user)

  useEffect(() => {
    // Firebase persists the session in IndexedDB by default, so auth state
    // survives reloads without extra configuration.
    return onAuthStateChanged(auth, (nextUser) => {
      // ADR-042: no sign-in screen. With no session, sign in silently. The
      // anonymous uid is persisted, so this happens once per browser.
      if (!nextUser) {
        setUser(null)
        setAccountId(null)
        signInAnonymously(auth).catch((err) => {
          setError(readableAuthError(err))
          setLoading(false) // fall back to the sign-in screen
        })
        return
      }
      setUser(nextUser)
      // Paint from the last known account at once; confirm it in the background.
      setAccountId(cachedAccountId(nextUser.uid))
      void resolveAccountId(nextUser)
        .then(setAccountId)
        .catch(() => undefined)
      setLoading(false)
      // Ask the browser not to evict this origin's data (granted for installed apps).
      void navigator.storage?.persist?.().catch(() => false)
      if (nextUser) {
        // Bootstrap is idempotent: it no-ops when the account already exists.
        void ensureAccount(nextUser).catch((err) => {
          // The sign-in screen is not showing, so `error` would never be seen.
          reportSyncError('Your collection could not be set up. Reload to try again.', err)
        })
      }
    })
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      user,
      accountId,
      joined: Boolean(user && accountId && accountId !== user.uid),
      loading,
      error,
      async signInWithGoogle(idToken) {
        setError(null)
        try {
          if (idToken) await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
          else await signInWithPopup(auth, new GoogleAuthProvider())
        } catch (err) {
          setError(readableAuthError(err))
        }
      },
      async signInWithEmail(email, password) {
        setError(null)
        try {
          await signInWithEmailAndPassword(auth, email, password)
        } catch (err) {
          setError(readableAuthError(err))
        }
      },
      async registerWithEmail(email, password) {
        setError(null)
        try {
          await createUserWithEmailAndPassword(auth, email, password)
        } catch (err) {
          setError(readableAuthError(err))
        }
      },
      async signOut() {
        setError(null)
        await fbSignOut(auth)
        // Personal logins shouldn't be left for the next one to sign in here.
        disconnectSpotify()
        disconnectDiscogs()
      },
      deleteMyAccount: () => deleteAccount(accountId),
      async linkGoogle(idToken) {
        setError(null)
        const current = auth.currentUser
        if (!current) return 'failed'
        const given = idToken ? GoogleAuthProvider.credential(idToken) : null
        try {
          const result = given
            ? await linkWithCredential(current, given)
            : await linkWithPopup(current, new GoogleAuthProvider())
          // The link is made; a label that keeps saying "Me" doesn't undo it.
          await renameDefaultMember(result.user).catch(() => undefined)
          setUser(result.user)
          return 'linked'
        } catch (err) {
          if ((err as { code?: string })?.code === 'auth/credential-already-in-use') {
            pending.current = given ?? GoogleAuthProvider.credentialFromError(err as never)
            return 'exists'
          }
          setError(readableAuthError(err))
          return 'failed'
        }
      },
      async switchToExisting() {
        const anon = auth.currentUser
        const credential = pending.current
        if (!credential || !anon) return 'failed'
        try {
          const local = await snapshotLocalCollection(anon.uid)
          const wishes = await snapshotWants(anon.uid).catch(() => [])
          const result = await signInWithCredential(auth, credential)
          pending.current = null
          await ensureAccount(result.user)
          // A Google user may work in a shared collection (ADR-048): copy into that one.
          const target = await resolveAccountId(result.user)
          setAccountId(target)
          // Records first; a wantlist that can't be copied must not undo the switch.
          const moved = await copyIntoAccount(target, local)
          await copyWants(target, wishes).catch((err) =>
            reportSyncError('Your wantlist from this device could not be copied.', err),
          )
          return moved
        } catch (err) {
          setError(readableAuthError(err))
          return 'failed'
        }
      },
      async joinWithInvite(target, code, idToken) {
        setError(null)
        const given = idToken ? GoogleAuthProvider.credential(idToken) : null
        try {
          let current = auth.currentUser
          // Joining needs a real Google identity: a silent account would be lost
          // with the browser's data, taking the access with it.
          if (!current || current.isAnonymous) {
            try {
              current = given
                ? (
                    await (current
                      ? linkWithCredential(current, given)
                      : signInWithCredential(auth, given))
                  ).user
                : current
                  ? (await linkWithPopup(current, new GoogleAuthProvider())).user
                  : (await signInWithPopup(auth, new GoogleAuthProvider())).user
            } catch (err) {
              if ((err as { code?: string })?.code !== 'auth/credential-already-in-use') throw err
              // This Google account already uses Spindex: sign in to it as-is.
              const credential = given ?? GoogleAuthProvider.credentialFromError(err as never)
              if (!credential) throw err
              current = (await signInWithCredential(auth, credential)).user
            }
            setUser(current)
          }
          const invite = await readInvite(target, code)
          if (!invite || (invite.expiresAt && invite.expiresAt.toMillis() < Date.now())) {
            return 'invalid'
          }
          await joinAccount(current, target, code, invite)
          setAccountId(target)
          return 'joined'
        } catch (err) {
          setError(readableAuthError(err))
          return 'failed'
        }
      },
      async leaveShared() {
        const current = auth.currentUser
        if (!current || !accountId || accountId === current.uid) return
        const memberId = await getDoc(doc(accessRef(accountId), current.uid))
          .then((d) => (d.get('memberId') as string | undefined) ?? null)
          .catch(() => null)
        await removeAccess(accountId, current.uid, memberId).catch(() => undefined)
        await forgetJoinedAccount(current.uid)
        await ensureAccount(current).catch(() => undefined)
        setAccountId(current.uid)
      },
    }),
    [user, accountId, loading, error],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside an AuthProvider')
  return ctx
}
