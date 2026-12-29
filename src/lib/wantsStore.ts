import { useEffect, useState } from 'react'
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromCache,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { db } from './firebase'
import { loadProblem, reportSyncError } from './syncErrors'
import { findWant } from './wants'
import type { Want, WantInput } from './wants'

const wantsRef = (accountId: string) => collection(db, 'accounts', accountId, 'wishlist')

/** Fire-and-forget, like every write here: works with no signal and syncs later. */
export function addWant(accountId: string, want: WantInput): void {
  void setDoc(doc(wantsRef(accountId)), { ...want, createdAt: serverTimestamp() }).catch((err) =>
    reportSyncError('Couldn’t save that to the wantlist. Please try again.', err),
  )
}

export function removeWant(accountId: string, id: string): void {
  void deleteDoc(doc(wantsRef(accountId), id)).catch((err) =>
    reportSyncError('Couldn’t remove that from the wantlist.', err),
  )
}

/** This device's wishes, read before it switches to an existing collection (ADR-042). */
export async function snapshotWants(accountId: string): Promise<WantInput[]> {
  const ref = wantsRef(accountId)
  const snap = await getDocsFromCache(ref).catch(() => getDocs(ref))
  return snap.docs.map((d) => d.data() as WantInput)
}

/** Copies them across, leaving out any already on that wantlist. */
export async function copyWants(accountId: string, items: readonly WantInput[]): Promise<void> {
  if (items.length === 0) return
  const there = (await getDocs(wantsRef(accountId))).docs.map(
    (d) => ({ ...d.data(), id: d.id }) as Want,
  )
  for (const item of items) {
    // The owner label belongs to the collection being left.
    if (!findWant(there, item)) addWant(accountId, { ...item, addedBy: null })
  }
}

/** The shared wantlist, newest first. */
export function useWants(accountId: string | null): {
  wants: Want[]
  loading: boolean
  error?: string
} {
  const [state, setState] = useState<{ wants: Want[]; loading: boolean; error?: string }>({
    wants: [],
    loading: true,
  })
  useEffect(() => {
    if (!accountId) return setState({ wants: [], loading: false })
    setState({ wants: [], loading: true })
    return onSnapshot(
      wantsRef(accountId),
      (snap) => {
        setState({
          wants: snap.docs
            // Not confirmed by the cloud yet (null) means it was just added: first.
            .map((d) => ({ want: { ...d.data(), id: d.id } as Want, at: d.get('createdAt') }))
            .sort((a, b) => (b.at?.toMillis() ?? 9e15) - (a.at?.toMillis() ?? 9e15))
            .map((x) => x.want),
          loading: false,
        })
      },
      (err) => {
        // Never pass off "couldn't load" as "nothing here": keep what was showing.
        setState((s) => ({ wants: s.wants, loading: false, error: loadProblem('wantlist', err) }))
      },
    )
  }, [accountId])
  return state
}
