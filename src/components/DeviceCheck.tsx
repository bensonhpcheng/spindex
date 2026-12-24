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
    // A newer version reloads the page by itself; still here means this is the latest.
    setTimeout(
      () =>
        setNote(
          result === 'unsupported'
            ? 'This browser doesn’t install updates in the background — reload the page instead.'
            : 'This is the latest version.',
        ),
      2500,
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
        <dt>Collection</dt>
        <dd>
          <code>…{accountId?.slice(-6)}</code> · {records.length} records
        </dd>
        <dt>App version</dt>
        <dd>
          <code>{APP_VERSION}</code>
          {built && <span className="muted"> · {built}</span>}
        </dd>
      </dl>
      <p className="muted small">
        Two devices show the same collection when the <strong>Collection</strong> code matches. If
        it doesn&rsquo;t, choose Sync with Google on the one that differs. On iPhone, the Home
        Screen app and Safari keep separate data, so sign in inside the Home Screen app itself.
      </p>
      <button
        type="button"
        className="btn btn-sm"
        disabled={checking}
        onClick={() => void update()}
      >
        {checking ? 'Checking…' : 'Check for update'}
      </button>
      {note && <p className="muted small">{note}</p>}
    </div>
  )
}
