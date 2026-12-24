import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { readInvite } from '../lib/accounts'
import type { Invite } from '../lib/accounts'

/** ADR-048: /join/:accountId/:code — accept an invite to a shared shelf. */
export default function Join() {
  const { accountId: target = '', code = '' } = useParams()
  const { user, accountId, joinWithInvite, error } = useAuth()
  const navigate = useNavigate()
  const [invite, setInvite] = useState<Invite | null | 'loading'>('loading')
  const [state, setState] = useState<'idle' | 'joining' | 'invalid'>('idle')

  useEffect(() => {
    if (!user) return
    void readInvite(target, code).then(setInvite)
  }, [user, target, code])

  if (accountId === target) {
    return (
      <section className="join">
        <h2>You&rsquo;re in</h2>
        <p className="muted">This device is using the shared shelf.</p>
        <Link to="/" className="btn btn-primary">
          Open Spindex
        </Link>
      </section>
    )
  }

  const expired =
    invite && invite !== 'loading' && invite.expiresAt && invite.expiresAt.toMillis() < Date.now()

  if (invite === null || expired || state === 'invalid') {
    return (
      <section className="join">
        <h2>This invite has expired or was already used</h2>
        <p className="muted">Ask for a new link from Settings → Share this shelf.</p>
      </section>
    )
  }

  async function accept() {
    setState('joining')
    const result = await joinWithInvite(target, code)
    if (result === 'joined') navigate('/', { replace: true })
    else setState(result === 'invalid' ? 'invalid' : 'idle')
  }

  return (
    <section className="join">
      <h2>Join a record shelf</h2>
      {invite === 'loading' ? (
        <p className="muted">Checking the invite…</p>
      ) : (
        <>
          <p className="lede">
            <strong>{invite.fromName}</strong> invited you to share their Spindex shelf as{' '}
            <strong>{invite.memberName}</strong>.
          </p>
          <ul className="steps">
            <li>You&rsquo;ll see and edit the same records, from your own devices.</li>
            <li>Your Spotify suggestions and turntable plays are your own.</li>
            <li>Sign in with your own Google account — it keeps you signed in.</li>
          </ul>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={state === 'joining'}
            onClick={() => void accept()}
          >
            {state === 'joining' ? 'Joining…' : 'Sign in with Google and join'}
          </button>
          {error && <p className="error">{error}</p>}
        </>
      )}
    </section>
  )
}
