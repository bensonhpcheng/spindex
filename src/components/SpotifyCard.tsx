import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  disconnectSpotify,
  isClientId,
  loginUrl,
  redirectUri,
  spotifyClientId,
  spotifyMessage,
  useSpotify,
} from '../lib/spotifyApi'
import { LEAVING_MS } from '../lib/googleRedirect'
import SpotifyMark from './SpotifyMark'
import { useHoldUpdate } from '../lib/updateHold'

/** ADR-059: Settings → Spotify. Optional; the zip upload works without it. */
export default function SpotifyCard() {
  const { name, finishing, problem } = useSpotify()
  const [typed, setClientId] = useState<string | null>(null)
  const clientId = typed ?? spotifyClientId()
  const [editing, setEditing] = useState(false)
  useHoldUpdate(editing)
  const [copied, setCopied] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const setup = editing || problem === 'setup'

  async function connect(event: React.FormEvent) {
    event.preventDefault()
    if (!isClientId(clientId)) {
      setError('A Client ID is 32 letters and numbers. Copy it again from your Spotify app.')
      return
    }
    setLeaving(true)
    try {
      window.location.assign(await loginUrl(clientId))
      setTimeout(() => setLeaving(false), LEAVING_MS)
    } catch {
      setLeaving(false)
      setError('This browser couldn’t start the login. Turn off private browsing and try again.')
    }
  }

  async function copy() {
    await navigator.clipboard?.writeText(redirectUri()).then(
      () => setCopied(true),
      () => undefined,
    )
  }

  return (
    <div className="settings-card">
      <h3 className="spotify-title">
        <SpotifyMark /> Spotify
      </h3>
      {finishing ? (
        <p className="sync-state" role="status">
          <span className="status-dot status-dot-warn" aria-hidden="true" /> Connecting…
        </p>
      ) : name ? (
        <>
          <p className="sync-state">
            <span className="status-dot" aria-hidden="true" /> Connected as {name}
          </p>
          <p className="muted">
            Buy shows your saved albums and what you play lately, minus what you own. On this device
            only; Spotify asks you to log in again every 6 months.
          </p>
          <div className="form-actions">
            <Link to="/buy?tab=spotify" className="btn btn-primary">
              See it in Buy
            </Link>
            <button type="button" className="btn" onClick={() => disconnectSpotify()}>
              Disconnect
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            Optional: see your saved Spotify albums and what you play lately, minus what you own,
            without a new zip. Spotify allows 5 people for this whole app, added by whoever runs it.
            Everyone else can upload their Spotify data in Buy.
          </p>
          <form onSubmit={(e) => void connect(e)}>
            {setup && (
              <>
                <ol className="steps">
                  <li>
                    Open{' '}
                    <a
                      href="https://developer.spotify.com/dashboard"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Spotify&rsquo;s developer dashboard
                    </a>{' '}
                    and choose <strong>Create app</strong>. Tick <strong>Web API</strong>.
                  </li>
                  <li>
                    Redirect URI: <code className="redirect-uri">{redirectUri()}</code>{' '}
                    <button type="button" className="linklike" onClick={() => void copy()}>
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </li>
                  <li>
                    Under <strong>User Management</strong>, add the Spotify email of each person who
                    will connect (5 at most).
                  </li>
                  <li>
                    Paste the app&rsquo;s <strong>Client ID</strong> here. Never the Client Secret.
                  </li>
                </ol>
                <input
                  className="client-id"
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value)
                    setEditing(true)
                    setError(null)
                  }}
                  placeholder="Client ID"
                  aria-label="Spotify Client ID"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </>
            )}
            <div className="form-actions">
              {(setup || isClientId(clientId)) && (
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={leaving || !clientId.trim()}
                >
                  {leaving ? 'Opening Spotify…' : 'Connect Spotify'}
                </button>
              )}
              {!setup && (
                <button type="button" className="btn" onClick={() => setEditing(true)}>
                  Set it up
                </button>
              )}
            </div>
          </form>
          {(error ?? problem) && (
            <p className="field-error" role="alert">
              {error ?? spotifyMessage[problem!]}
            </p>
          )}
          <p className="muted small">
            Privacy: Spindex reads your name, saved albums and top songs, and can&rsquo;t change
            anything on Spotify. Your login stays in this browser, so each device connects once;
            after the first, that is one tap. The albums are shown and then forgotten, never saved
            to the shared shelf. Disconnect deletes all of it here.
          </p>
        </>
      )}
      <p className="muted small">
        The deeper ranking still comes from your data export.{' '}
        <Link to="/buy">Upload it in Buy</Link>
      </p>
    </div>
  )
}
