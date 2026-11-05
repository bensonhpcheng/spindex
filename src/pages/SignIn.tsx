import { useState } from 'react'
import { useAuth } from '../lib/AuthContext'

export default function SignIn() {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, error } = useAuth()
  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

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

      <button type="button" onClick={() => void signInWithGoogle()} disabled={busy}>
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

      {error && (
        <p role="alert" className="error">
          {error}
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
