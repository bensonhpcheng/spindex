import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import { recordsRef } from './accounts'
import type { Facts } from './enrich'
import { acceptableCover, buildNewRecord, buildRecordUpdate } from './records'
import { watchShelf } from './shelfSync'
import { reportSyncError } from './syncErrors'
import { useAuth } from './AuthContext'
import type { PlayDoc } from './spins'
import type { CollectionRecord, ImportExtras, RecordInput } from './records'

/*
 * Writes are fire-and-forget on purpose. A Firestore write promise resolves
 * only once the server acknowledges it, so awaiting one in a record store with
 * no signal would freeze the form forever. The local cache applies the write
 * immediately and onSnapshot reflects it; the SDK syncs when signal returns
 * (SPEC §4.2: "Adding a record offline queues the write for sync").
 *
 * Every change to a record must set updatedAt: other devices ask only for what
 * changed since (ADR-067).
 */

function report(action: string) {
  return (err: unknown) =>
    reportSyncError(
      (err as { code?: string } | null)?.code === 'permission-denied'
        ? // ADR-052: almost always rules older than the app (a new field they don't know).
          `Couldn’t ${action}: the database refused it. Its rules are likely out of date — re-publish firestore.rules in the Firebase console.`
        : `Couldn’t ${action}. It was not saved — please try again.`,
      err,
    )
}

/** Returns the new record's ID synchronously so the UI can navigate to it. */
export function addRecord(
  accountId: string,
  input: RecordInput,
  extras: ImportExtras = {},
): string {
  const ref = doc(recordsRef(accountId))
  void setDoc(ref, {
    ...buildNewRecord(input, extras),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch(report('save the record'))
  return ref.id
}

/**
 * Sheet import (ADR-040). Batched: Firestore allows 500 writes per batch, and a
 * batch is one round trip, so 300 records cost one sync, not 300. Like single
 * writes, not awaited — works offline and syncs later.
 */
export function importRecords(
  accountId: string,
  items: { input: RecordInput; extras: ImportExtras }[],
): void {
  for (let start = 0; start < items.length; start += 450) {
    const batch = writeBatch(db)
    for (const { input, extras } of items.slice(start, start + 450)) {
      batch.set(doc(recordsRef(accountId)), {
        ...buildNewRecord(input, extras),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
    void batch.commit().catch(report('import records'))
  }
}

export function updateRecord(
  accountId: string,
  recordId: string,
  input: RecordInput,
  extras: ImportExtras = {},
): void {
  void updateDoc(doc(recordsRef(accountId), recordId), {
    ...buildRecordUpdate(input, extras),
    updatedAt: serverTimestamp(),
  }).catch(report('update the record'))
}

/** ADR-072: only the facts a scan added; everything else on the record stays as it is. */
export function enrichRecord(accountId: string, recordId: string, facts: Facts): void {
  if (Object.keys(facts).length === 0) return
  void updateDoc(doc(recordsRef(accountId), recordId), {
    ...facts,
    ...(facts.coverUrl ? { coverUrl: acceptableCover(facts.coverUrl) } : {}),
    updatedAt: serverTimestamp(),
  }).catch(report('update the record'))
}

export function setCover(accountId: string, recordId: string, coverUrl: string | null): void {
  void updateDoc(doc(recordsRef(accountId), recordId), {
    coverUrl: acceptableCover(coverUrl),
    updatedAt: serverTimestamp(),
  }).catch(report('save the cover'))
}

/**
 * ADR-046: log one turntable play. One batch: a play document (for the
 * calendar and history) and a counter on the record (so lifetime stats cost
 * no extra reads). Fire-and-forget like every write, so it works offline.
 */
export function logPlay(
  accountId: string,
  record: Pick<CollectionRecord, 'id' | 'lastPlayedAt'>,
  memberId: string,
): { playId: string; previous: Timestamp | null } {
  const playRef = doc(collection(db, 'accounts', accountId, 'plays'))
  const batch = writeBatch(db)
  batch.set(playRef, { recordId: record.id, memberId, playedAt: serverTimestamp() })
  batch.update(doc(recordsRef(accountId), record.id), {
    playCount: increment(1),
    lastPlayedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  void batch.commit().catch(report('log the play'))
  return { playId: playRef.id, previous: record.lastPlayedAt ?? null }
}

/** ADR-057: one year of the play log. One read per play, and only when the recap is opened. */
export async function loadPlays(accountId: string, year: number): Promise<PlayDoc[]> {
  const plays = collection(db, 'accounts', accountId, 'plays')
  const from = where('playedAt', '>=', Timestamp.fromDate(new Date(year, 0, 1)))
  // A play the cloud hasn't confirmed sorts after every date, so this year has no upper limit.
  const snap = await getDocs(
    year >= new Date().getFullYear()
      ? query(plays, from)
      : query(plays, from, where('playedAt', '<', Timestamp.fromDate(new Date(year + 1, 0, 1)))),
  )
  // Offline with nothing kept on this device is "can't tell", not "no plays".
  if (snap.empty && snap.metadata.fromCache) throw new Error('No connection')
  return snap.docs.map((d) => {
    const v = d.data({ serverTimestamps: 'estimate' })
    return {
      recordId: String(v.recordId),
      memberId: String(v.memberId),
      at: (v.playedAt as Timestamp).toDate(),
    }
  })
}

/** Undo a play logged by mistake: remove it and restore the counter and the previous date. */
export function undoPlay(
  accountId: string,
  recordId: string,
  playId: string,
  previous: Timestamp | null,
): void {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'accounts', accountId, 'plays', playId))
  batch.update(doc(recordsRef(accountId), recordId), {
    playCount: increment(-1),
    lastPlayedAt: previous,
    updatedAt: serverTimestamp(),
  })
  void batch.commit().catch(report('undo the play'))
}

/** ADR-047: replace the record's tracklist (null clears it). */
export function setTracks(
  accountId: string,
  recordId: string,
  tracks: NonNullable<CollectionRecord['tracks']> | null,
): void {
  void updateDoc(doc(recordsRef(accountId), recordId), {
    tracks,
    updatedAt: serverTimestamp(),
  }).catch(report('save the tracklist'))
}

/** ADR-050: fill in editions on records saved before they existed, in batches. */
export function backfillEditions(
  accountId: string,
  updates: readonly { id: string; edition: string }[],
): void {
  for (let i = 0; i < updates.length; i += 450) {
    const batch = writeBatch(db)
    for (const u of updates.slice(i, i + 450)) {
      batch.update(doc(recordsRef(accountId), u.id), {
        edition: u.edition,
        updatedAt: serverTimestamp(),
      })
    }
    void batch.commit().catch(report('update editions'))
  }
}

export function deleteRecord(accountId: string, recordId: string): void {
  void deleteDoc(doc(recordsRef(accountId), recordId)).catch(report('delete the record'))
}

interface RecordsState {
  records: CollectionRecord[]
  loading: boolean
  error: string | null
  /** ADR-052: true while showing this device's offline copy, before the cloud answers. */
  fromCache?: boolean
  /** Changes made here that the cloud hasn't confirmed yet. */
  pending?: boolean
}

const RecordsContext = createContext<RecordsState | null>(null)

/**
 * The whole collection, live. One listener for the whole app, shared by every
 * page: navigating no longer drops and re-opens it, so pages never flash empty
 * and Import always compares against the loaded collection. Sort and filter
 * happen in memory, so they cost zero Firestore reads and work offline.
 */
export function RecordsProvider({ children }: { children: ReactNode }) {
  const { accountId } = useAuth()
  const [state, setState] = useState<RecordsState & { of: string | null }>({
    of: null,
    records: [],
    loading: true,
    error: null,
  })

  useEffect(() => {
    if (!accountId) {
      setState({ of: null, records: [], loading: false, error: null })
      return
    }
    setState({ of: accountId, records: [], loading: true, error: null })
    return watchShelf(
      accountId,
      (shelf) => setState({ of: accountId, loading: false, error: null, ...shelf }),
      () =>
        setState({
          of: accountId,
          records: [],
          loading: false,
          error: 'Could not load your collection.',
        }),
    )
  }, [accountId])

  // The render in which the shelf changes still holds the last one's answer. Passing it on
  // flashed "empty" at people, and unmounted the welcome while Google's answer was in it.
  const value = useMemo<RecordsState>(
    () => (state.of === accountId ? state : { records: [], loading: true, error: null }),
    [state, accountId],
  )
  return createElement(RecordsContext.Provider, { value }, children)
}

export function useRecords(): RecordsState {
  const ctx = useContext(RecordsContext)
  if (!ctx) throw new Error('useRecords must be used inside a RecordsProvider')
  return ctx
}
