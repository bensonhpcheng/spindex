import { useState } from 'react'
import { DiscogsRejected, connectDiscogs, disconnectDiscogs, discogsLogin } from '../lib/discogs'
import { useHoldUpdate } from '../lib/updateHold'

/** ADR-056: Settings → Discogs. The token stays in this browser. */
export default function DiscogsCard() {
  const [login, setLogin] = useState(discogsLogin)
  const [token, setToken] = useState('')
  useHoldUpdate(token !== '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function connect(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      setLogin(await connectDiscogs(token))
      setToken('')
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
            fill in a record. Connected on this device only.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              disconnectDiscogs()
              setLogin(null)
            }}
          >
            Disconnect
          </button>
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
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <p className="muted small">
            The token is kept in this browser only and sent only to Discogs. It can act on your
            Discogs account, so connect only devices you trust. Disconnect when you are done on a
            shared computer.
          </p>
        </>
      )}
    </div>
  )
}
