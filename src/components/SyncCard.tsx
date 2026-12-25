import { useAuth } from '../lib/AuthContext'
import { googleProblem, inAppBrowser } from '../lib/googleRedirect'
import { useGoogleSync } from '../lib/useGoogleSync'

/** Settings → Sync & backup. Every step and failure is said here, next to the button. */
export default function SyncCard() {
  const { user, signOut } = useAuth()
  const { step, redirect, held, problem, start, popup, load, reset } = useGoogleSync('link')
  return (
    <div className="settings-card">
      <h3>Sync &amp; backup</h3>
      {step.kind === 'exists' ? (
        <div role="alert">
          <p className="sync-state">
            <span className="status-dot status-dot-warn" aria-hidden="true" /> One more tap
          </p>
          <p>
            This Google account already has a Spindex shelf. Load it on this device? Records added
            here so far are copied into it.
          </p>
          <div className="form-actions">
            <button type="button" className="btn btn-primary" onClick={() => void load()}>
              Load my shelf
            </button>
            <button type="button" className="btn" onClick={reset}>
              Not now
            </button>
          </div>
        </div>
      ) : user?.isAnonymous ? (
        <>
          <p className="sync-state">
            <span className="status-dot status-dot-warn" aria-hidden="true" /> This device only
          </p>
          <p className="muted">
            Connect a Google account to see the same collection on your phone, computer and the
            record-station iPad, and to keep it if this browser&rsquo;s data is cleared. Do this on
            every device, with the same Google account.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={held}
            onClick={() => void start()}
          >
            Sync with Google
          </button>
          {inAppBrowser() && <p className="field-error">{googleProblem.inApp}</p>}
          {redirect && !inAppBrowser() && (
            <p className="muted small">
              Google opens on a full page, then brings you back here. Stuck there?{' '}
              <button type="button" className="linklike" onClick={() => void popup()}>
                Use a pop-up instead
              </button>
            </p>
          )}
        </>
      ) : (
        <>
          <p className="sync-state">
            <span className="status-dot" aria-hidden="true" /> Synced
            {user?.email ? ` as ${user.email}` : ''}
          </p>
          <p className="muted">
            On another device, open Spindex, go to Settings and choose Sync with Google with the
            same account.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              reset()
              void signOut()
            }}
          >
            Sign out of this device
          </button>
        </>
      )}
      {(step.kind === 'busy' || step.kind === 'done') && (
        <p className="sync-note" role="status">
          {step.text}
        </p>
      )}
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}
