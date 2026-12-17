import { clearSyncError, useSyncError } from '../lib/syncErrors'

/** A save the server refused, shown instead of silently vanishing. */
export default function SyncNotice() {
  const message = useSyncError()
  if (!message) return null
  return (
    <p className="status-banner status-warn" role="alert">
      <span>{message}</span>
      <button type="button" className="linklike banner-action" onClick={clearSyncError}>
        Dismiss
      </button>
    </p>
  )
}
