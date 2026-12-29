import { useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { DiscogsRejected, connectDiscogs, useDiscogs } from '../lib/discogs'
import type { DiscogsLogin } from '../lib/discogs'
import { forgetDiscogs, shareDiscogs } from '../lib/services'
import { useHoldUpdate } from '../lib/updateHold'

/** ADR-056, 071: Settings → Discogs. Once for every device, or this browser only for a guest. */
export default function DiscogsCard() {
  const { user } = useAuth()
  const uid = user && !user.isAnonymous ? user.uid : null
  const login = useDiscogs()
  const [token, setToken] = useState('')
  useHoldUpdate(token !== '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function share(uid: string, login: DiscogsLogin) {
    setBusy(true)
    setError(null)
    if (!(await shareDiscogs(uid, login)))
      setError(
        'Connected here, but it couldn’t be shared with your other devices. Try again later.',
      )
    setBusy(false)
  }

  async function connect(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const made = await connectDiscogs(token)
      setToken('')
      if (uid) await share(uid, made)
    } catch (err) {
      setError(
        err instanceof DiscogsRejected
          ? 'Discogs didn’t accept that token. Copy it again, or generate a new one.'
          : 'Couldn’t reach Discogs. Check your connection and try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings-card">
      <h3>Discogs</h3>
      {login ? (
        <>
          <p className="sync-state">
            <span className="status-dot" aria-hidden="true" /> Connected as {login.username}
          </p>
          <p className="muted">
            Scans and catalog numbers look on Discogs first, and you can paste a Discogs link to
            fill in a record.{' '}
            {login.everywhere
              ? 'Connected on every device where you’re signed in.'
              : uid
                ? 'Connected on this device only.'
                : 'Connected on this device only. Sync with Google to use it on your others.'}
          </p>
          {uid && !login.everywhere && (
            <p className="muted small">
              To share it, the token is kept in your private part of the database. People you share
              your shelf with can&rsquo;t see it; whoever runs Spindex technically could.
            </p>
          )}
          <div className="form-actions">
            {uid && !login.everywhere && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void share(uid, login)}
              >
                Use on all my devices
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                setError(null)
                void forgetDiscogs(uid).catch(() =>
                  setError(
                    'Disconnected here, but not on your other devices. Try again from one of them.',
                  ),
                )
              }}
            >
              {login.everywhere ? 'Disconnect everywhere' : 'Disconnect'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            Better matches for vinyl pressings, colors and shop exclusives, with tracklists. Free:
            sign in to Discogs, open{' '}
            <a
              href="https://www.discogs.com/settings/developers"
              target="_blank"
              rel="noopener noreferrer"
            >
              Settings → Developers
            </a>
            , choose <strong>Generate new token</strong>, and paste it here.
          </p>
          <form className="discogs-form" onSubmit={(e) => void connect(e)}>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Personal access token"
              aria-label="Discogs personal access token"
              autoComplete="off"
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !token.trim()}>
              {busy ? 'Checking…' : 'Connect'}
            </button>
          </form>
          <p className="muted small">
            {uid
              ? 'Connect once and it works on every device where you’re signed in. The token is kept in your private part of the database: people you share your shelf with can’t see it; whoever runs Spindex technically could.'
              : 'The token is kept in this browser only.'}{' '}
            It is sent only to Discogs, and can act on your Discogs account. On a shared computer,
            sign out of Spindex when you are done.
          </p>
        </>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
