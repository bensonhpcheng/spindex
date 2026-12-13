import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  linkWithPopup,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
} from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from './firebase'
import { ensureAccount, renameDefaultMember } from './accounts'

interface AuthState {
  user: User | null
  /** True until the first onAuthStateChanged fires — avoids a sign-in flash on reload. */
  loading: boolean
  error: string | null
  signInWithGoogle: () => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  registerWithEmail: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /**
   * ADR-042: upgrade the silent (anonymous) account to a Google one, keeping
   * the same uid — and so the same collection. Resolves 'exists' when that
   * Google account already has its own Spindex collection.
   */
  linkGoogle: () => Promise<'linked' | 'exists' | 'failed'>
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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Firebase persists the session in IndexedDB by default, so auth state
    // survives reloads without extra configuration.
    return onAuthStateChanged(auth, (nextUser) => {
      // ADR-042: no sign-in screen. With no session, sign in silently. The
      // anonymous uid is persisted, so this happens once per browser.
      if (!nextUser) {
        setUser(null)
        signInAnonymously(auth).catch((err) => {
          setError(readableAuthError(err))
          setLoading(false) // fall back to the sign-in screen
        })
        return
      }
      setUser(nextUser)
      setLoading(false)
      if (nextUser) {
        // Bootstrap is idempotent: it no-ops when the account already exists.
        void ensureAccount(nextUser).catch(() => {
          setError('Signed in, but your account could not be set up. Reload to retry.')
        })
      }
    })
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      error,
      async signInWithGoogle() {
        setError(null)
        try {
          await signInWithPopup(auth, new GoogleAuthProvider())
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
      },
      async linkGoogle() {
        setError(null)
        const current = auth.currentUser
        if (!current) return 'failed'
        try {
          const result = await linkWithPopup(current, new GoogleAuthProvider())
          await renameDefaultMember(result.user)
          setUser(result.user)
          return 'linked'
        } catch (err) {
          if ((err as { code?: string })?.code === 'auth/credential-already-in-use') return 'exists'
          setError(readableAuthError(err))
          return 'failed'
        }
      },
    }),
    [user, loading, error],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside an AuthProvider')
  return ctx
}
