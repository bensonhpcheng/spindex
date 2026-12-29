import { useAuth } from '../lib/AuthContext'
import { useRecords } from '../lib/recordsStore'
import { useMembers } from '../lib/useMembers'
import { useWants } from '../lib/wantsStore'
import { downloadShelf } from '../lib/sheetTemplate'

/** ADR-068: everything on the shelf as a spreadsheet that Spindex can also read back in. */
export default function DownloadRecords() {
  const { accountId } = useAuth()
  const { records, loading, error } = useRecords()
  const { members } = useMembers(accountId)
  const { wants, loading: wantsLoading, error: wantsError } = useWants(accountId)
  if (records.length === 0 && wants.length === 0) return null
  // Never hand someone a partial copy that looks whole.
  const ready = !loading && !error && !wantsLoading && !wantsError && members.length > 0
  return (
    <button
      type="button"
      className="btn"
      disabled={!ready}
      onClick={() => downloadShelf(records, members, wants)}
    >
      Download my records
    </button>
  )
}
