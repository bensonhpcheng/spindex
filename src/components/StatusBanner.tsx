import { useOnline } from '../lib/useOnline'
import { persistenceSupported } from '../lib/firebase'

/**
 * T-05: a calm, persistent notice when offline — the whole app still works,
 * so this reassures rather than alarms. Also warns on browsers where Firestore
 * cannot keep an offline copy (SPEC §4.2).
 */
export default function StatusBanner() {
  const online = useOnline()
  if (!persistenceSupported()) {
    return (
      <p className="status-banner status-warn" role="status">
        This browser can’t keep an offline copy of your collection. Use Chrome, Safari or Firefox
        for the record-store check.
      </p>
    )
  }
  if (online) return null
  return (
    <p className="status-banner" role="status">
      <span className="status-dot" aria-hidden="true" /> Offline — everything still works. Changes
      sync when you’re back online.
    </p>
  )
}
