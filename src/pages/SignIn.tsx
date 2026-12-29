import { useEffect, useRef, useState } from 'react'
import { useHoldUpdate } from '../lib/updateHold'
import { useAuth } from '../lib/AuthContext'
import { googleProblem, googleUrl, prefersRedirect, takeGoogleReturn } from '../lib/googleRedirect'

export default function SignIn() {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, error } = useAuth()
  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  useHoldUpdate(Boolean(email) || Boolean(password))

  // Back from Google (ADR-060).
  const signIn = useRef(signInWithGoogle)
  signIn.current = signInWithGoogle
  useEffect(() => {
    const back = takeGoogleReturn('signin')
    if (!back) return
    if ('idToken' in back) void signIn.current(back.idToken)
    else setProblem(googleProblem[back.problem])
  }, [])

  async function onGoogle() {
    setProblem(null)
    if (!prefersRedirect()) return signInWithGoogle()
    try {
      window.location.assign(await googleUrl({ action: 'signin' }))
    } catch {
      setProblem(googleProblem.start)
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      if (mode === 'signin') await signInWithEmail(email, password)
      else await registerWithEmail(email, password)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="signin">
      <h2>{mode === 'signin' ? 'Sign in' : 'Create an account'}</h2>
      <p>Spindex keeps track of the records you already own.</p>

      <button type="button" onClick={() => void onGoogle()} disabled={busy}>
        Continue with Google
      </button>

      <p className="divider">or</p>

      <form onSubmit={onSubmit}>
        <label>
          Email
          <input
            type="email"
            value={email}
            autoComplete="email"
            required
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit" disabled={busy}>
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>

      {(problem ?? error) && (
        <p role="alert" className="error">
          {problem ?? error}
        </p>
      )}

      <button
        type="button"
        className="linklike"
        onClick={() => setMode(mode === 'signin' ? 'register' : 'signin')}
      >
        {mode === 'signin' ? 'Need an account? Create one' : 'Already have an account? Sign in'}
      </button>
    </section>
  )
}
