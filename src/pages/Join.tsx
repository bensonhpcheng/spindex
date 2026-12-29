import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { readInvite } from '../lib/accounts'
import { useRecords } from '../lib/recordsStore'
import {
  LEAVING_MS,
  googleProblem,
  googleUrl,
  inAppBrowser,
  prefersRedirect,
  takeGoogleReturn,
} from '../lib/googleRedirect'
import type { Invite } from '../lib/accounts'
import { useHoldUpdate } from '../lib/updateHold'

/** ADR-048: /join/:accountId/:code — accept an invite to a shared shelf. */
export default function Join() {
  const { accountId: target = '', code = '' } = useParams()
  const { user, accountId, joinWithInvite, error } = useAuth()
  const { records } = useRecords()
  const navigate = useNavigate()
  const [invite, setInvite] = useState<Invite | null | 'loading'>('loading')
  const [state, setState] = useState<'idle' | 'joining' | 'invalid'>('idle')
  const [problem, setProblem] = useState<string | null>(null)
  useHoldUpdate()

  useEffect(() => {
    if (!user) return
    void readInvite(target, code).then(setInvite)
  }, [user, target, code])

  async function join(idToken?: string) {
    // A pop-up may never answer, so only a trip that did come back holds the button.
    if (idToken || !user?.isAnonymous) setState('joining')
    setProblem(null)
    const result = await joinWithInvite(target, code, idToken)
    if (result === 'joined') navigate('/', { replace: true })
    else setState(result === 'invalid' ? 'invalid' : 'idle')
  }

  // Back from Google (ADR-060): finish joining.
  const joinRef = useRef(join)
  joinRef.current = join
  const ready = Boolean(user)
  useEffect(() => {
    if (!ready) return
    const back = takeGoogleReturn('join')
    if (!back) return
    if ('idToken' in back) void joinRef.current(back.idToken)
    else setProblem(googleProblem[back.problem])
  }, [ready])

  async function accept() {
    // Someone already signed in with Google needs no trip.
    if (!prefersRedirect() || (user && !user.isAnonymous)) return join()
    setState('joining')
    setProblem(null)
    try {
      window.location.assign(await googleUrl({ action: 'join', path: `/join/${target}/${code}` }))
      setTimeout(() => setState((s) => (s === 'joining' ? 'idle' : s)), LEAVING_MS)
    } catch {
      setState('idle')
      setProblem(googleProblem.start)
    }
  }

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
            {records.length > 0 && (
              <li>
                <strong>
                  You already have {records.length} {records.length === 1 ? 'record' : 'records'} on
                  this device.
                </strong>{' '}
                Your own shelf is kept, but out of sight until you leave the shared one. To keep
                using your own, don&rsquo;t join.
              </li>
            )}
          </ul>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={state === 'joining'}
            onClick={() => void accept()}
          >
            {state === 'joining' ? 'Joining…' : 'Sign in with Google and join'}
          </button>
          {inAppBrowser() && <p className="error">{googleProblem.inApp}</p>}
          {prefersRedirect() && !inAppBrowser() && user?.isAnonymous && (
            <p className="muted small">
              Google opens on a full page, then brings you back here. Stuck there?{' '}
              <button type="button" className="linklike" onClick={() => void join()}>
                Use a pop-up instead
              </button>
            </p>
          )}
          {(problem ?? error) && <p className="error">{problem ?? error}</p>}
        </>
      )}
    </section>
  )
}
