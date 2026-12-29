import { useEffect } from 'react'
import { ensureAccount } from './accounts'
import { reportSyncError } from './syncErrors'
import { useAuth } from './AuthContext'

/** Create the account when a page is about to save a record, import, or edit labels. */
export function useEnsureAccount(): void {
  const { user } = useAuth()
  useEffect(() => {
    if (!user) return
    void ensureAccount(user).catch((err) => {
      reportSyncError('Your collection could not be set up. Reload to try again.', err)
    })
  }, [user])
}
