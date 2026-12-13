import { useEffect, useState } from 'react'
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { recordsRef } from './accounts'
import { buildNewRecord, buildRecordUpdate } from './records'
import type { CollectionRecord, RecordInput } from './records'

/*
 * Writes are fire-and-forget on purpose. A Firestore write promise resolves
 * only once the server acknowledges it, so awaiting one in a record store with
 * no signal would freeze the form forever. The local cache applies the write
 * immediately and onSnapshot reflects it; the SDK syncs when signal returns
 * (SPEC §4.2: "Adding a record offline queues the write for sync").
 */

function report(action: string) {
  return (err: unknown) => console.error(`Spindex: could not ${action}`, err)
}

/** Returns the new record's ID synchronously so the UI can navigate to it. */
export function addRecord(accountId: string, input: RecordInput): string {
  const ref = doc(recordsRef(accountId))
  void setDoc(ref, {
    ...buildNewRecord(input),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch(report('save the record'))
  return ref.id
}

export function updateRecord(accountId: string, recordId: string, input: RecordInput): void {
  void updateDoc(doc(recordsRef(accountId), recordId), {
    ...buildRecordUpdate(input),
    updatedAt: serverTimestamp(),
  }).catch(report('update the record'))
}

export function deleteRecord(accountId: string, recordId: string): void {
  void deleteDoc(doc(recordsRef(accountId), recordId)).catch(report('delete the record'))
}

interface RecordsState {
  records: CollectionRecord[]
  loading: boolean
  error: string | null
}

/**
 * The whole collection, live. One listener; sort and filter happen in memory
 * so they cost zero Firestore reads and work offline. At 500 records this is
 * one initial read per record per device, then only changes.
 */
export function useRecords(accountId: string | null): RecordsState {
  const [state, setState] = useState<RecordsState>({ records: [], loading: true, error: null })

  useEffect(() => {
    if (!accountId) {
      setState({ records: [], loading: false, error: null })
      return
    }
    return onSnapshot(
      recordsRef(accountId),
      // Pending writes report createdAt as null instead of a placeholder.
      (snap) =>
        setState({
          records: snap.docs.map(
            (d) => ({ id: d.id, ...d.data({ serverTimestamps: 'none' }) }) as CollectionRecord,
          ),
          loading: false,
          error: null,
        }),
      () => setState({ records: [], loading: false, error: 'Could not load your collection.' }),
    )
  }, [accountId])

  return state
}
