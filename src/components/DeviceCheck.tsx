import { useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { useRecords } from '../lib/recordsStore'
import { useOnline } from '../lib/useOnline'
import { APP_VERSION, BUILT_AT, checkForUpdate } from '../lib/pwa'

/**
 * ADR-052: "why doesn't my iPhone match my PC?" Everything needed to compare
 * two devices at a glance: same app version, same account, same collection,
 * same number of records, and whether this one is in step with the cloud.
 */
export default function DeviceCheck() {
  const { user, accountId } = useAuth()
  const { records, fromCache, pending } = useRecords()
  const online = useOnline()
  const [checking, setChecking] = useState(false)
  const [newer, setNewer] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const built = BUILT_AT
    ? new Date(BUILT_AT).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : ''
  const state = !online
    ? {
        dot: 'status-dot-warn',
        text: 'Offline — showing this device’s copy. Changes upload when you’re back online.',
      }
    : pending
      ? { dot: 'status-dot-warn', text: 'Uploading changes…' }
      : fromCache
        ? { dot: 'status-dot-warn', text: 'Connecting to the cloud…' }
        : { dot: '', text: 'Up to date with the cloud' }

  async function update() {
    setChecking(true)
    setNote(null)
    const result = await checkForUpdate()
    setChecking(false)
    setNewer(result.kind === 'newer')
    setNote(
      result.kind === 'latest'
        ? `You have the latest version (${APP_VERSION}).`
        : result.kind === 'newer'
          ? `A newer version (${result.version}) is out. It’s downloading, and Spindex reloads by itself when it’s ready and nothing is half filled in. Still here after a minute? Close Spindex completely and open it again.`
          : 'Couldn’t check just now. Try again with a better signal.',
    )
  }

  return (
    <div className="settings-card">
      <h3>This device</h3>
      <p className="sync-state">
        <span className={`status-dot ${state.dot}`} aria-hidden="true" /> {state.text}
      </p>
      <dl className="device-facts">
        <dt>Signed in</dt>
        <dd>
          {user?.isAnonymous ? 'Not synced (this device only)' : (user?.email ?? 'Google account')}
        </dd>
        <dt>Shelf ID</dt>
        <dd>
          <code>…{accountId?.slice(-6)}</code> · {records.length} records
          <span className="device-hint">
            Which shelf this is. Same on all your devices; never changes with updates.
          </span>
        </dd>
        <dt>App version</dt>
        <dd>
          <code>{APP_VERSION}</code>
          {built && <span className="muted"> · {built}</span>}
          <span className="device-hint">
            Which copy of Spindex this is. Changes with every update.
          </span>
        </dd>
      </dl>
      <p className="muted small">
        Two devices show the same records when their <strong>Shelf ID</strong> matches. If it
        doesn&rsquo;t, choose Sync with Google on the one that differs. On iPhone, the Home Screen
        app and Safari keep separate data, so sign in inside the Home Screen app itself.
      </p>
      <button
        type="button"
        className="btn btn-sm"
        disabled={checking}
        onClick={() => void update()}
      >
        {checking ? 'Checking…' : 'Check for update'}
      </button>
      {note && (
        <p className="small device-note" role="status">
          {note}
        </p>
      )}
      {newer && (
        <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
          Reload
        </button>
      )}
    </div>
  )
}
