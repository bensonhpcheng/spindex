import { useEffect, useState } from 'react'
import {
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { db } from './firebase'
import { reportSyncError } from './syncErrors'
import type { ListeningSummary } from './listening'

/**
 * accounts/{accountId}/listening/{memberId} — one summary per member
 * (ADR-036). Holds totals only; the export itself never leaves the device.
 */
export interface ListeningDoc extends ListeningSummary {
  memberId: string
  dismissed: string[]
}

const listeningRef = (accountId: string) => collection(db, 'accounts', accountId, 'listening')

/** Replaces the member's previous summary — re-importing never double-counts. Keeps dismissals. */
export function saveListening(
  accountId: string,
  memberId: string,
  summary: ListeningSummary,
  dismissed: string[],
): void {
  void setDoc(doc(listeningRef(accountId), memberId), {
    ...summary,
    dismissed,
    importedAt: serverTimestamp(),
  }).catch((err) => reportSyncError('Your listening data could not be saved.', err))
}

export function dismissInsight(accountId: string, memberId: string, key: string): void {
  void updateDoc(doc(listeningRef(accountId), memberId), { dismissed: arrayUnion(key) }).catch(
    (err) => reportSyncError('Could not hide that suggestion.', err),
  )
}

export function useListening(accountId: string | null): {
  docs: ListeningDoc[]
  loading: boolean
} {
  const [state, setState] = useState<{ docs: ListeningDoc[]; loading: boolean }>({
    docs: [],
    loading: true,
  })
  useEffect(() => {
    if (!accountId) return setState({ docs: [], loading: false })
    return onSnapshot(
      listeningRef(accountId),
      (snap) =>
        setState({
          docs: snap.docs.map(
            (d) => ({ dismissed: [], ...d.data(), memberId: d.id }) as unknown as ListeningDoc,
          ),
          loading: false,
        }),
      () => setState({ docs: [], loading: false }),
    )
  }, [accountId])
  return state
}
