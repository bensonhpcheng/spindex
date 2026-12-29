import { Timestamp, getCountFromServer, onSnapshot, query, where } from 'firebase/firestore'
import type { DocumentData, FirestoreError, QuerySnapshot } from 'firebase/firestore'
import { recordsRef } from './accounts'
import type { CollectionRecord } from './records'

/**
 * ADR-067. Everyone shares one free daily allowance of database reads, and
 * listening to a whole shelf after half an hour away reads every record again.
 *
 * So once this device holds a full copy, opening the shelf shows that copy and
 * asks two small questions: what changed since, and how many records are there?
 * Changes flow into the copy. A count that doesn't match means something was
 * deleted elsewhere (or the copy is damaged), and the whole shelf is read again.
 */
export interface ShelfState {
  records: CollectionRecord[]
  /** Not yet known to match the cloud. */
  fromCache: boolean
  pending: boolean
}

interface Mark {
  /** Newest change in the last full copy: seconds, nanoseconds. */
  since: [number, number]
  /** When that copy was made. */
  at: number
}

/** Below this a full read costs next to nothing. */
export const SMALL = 30
/** This many changes to read each time is the moment for a fresh copy. */
const MANY = 60
/** Whatever else happens, start over this often. */
const FULL_EVERY = 7 * 86_400_000
const RECOUNT_AFTER = 5 * 60_000

const markKey = (accountId: string) => `spindex.shelf.${accountId}`

export function readMark(accountId: string, now = Date.now()): Mark | null {
  try {
    const m = JSON.parse(localStorage.getItem(markKey(accountId)) ?? 'null') as Mark | null
    return m && m.since.length === 2 && now - m.at < FULL_EVERY && m.at <= now ? m : null
  } catch {
    return null
  }
}

export function newest(times: readonly (Timestamp | null | undefined)[]): Timestamp | null {
  return times.reduce<Timestamp | null>((a, b) => (b && (!a || b > a) ? b : a), null)
}

const toRecords = (snap: QuerySnapshot<DocumentData>) =>
  snap.docs.map(
    // Pending writes report createdAt as null instead of a placeholder.
    (d) => ({ id: d.id, ...d.data({ serverTimestamps: 'none' }) }) as CollectionRecord,
  )

export function watchShelf(
  accountId: string,
  next: (state: ShelfState) => void,
  fail: (err: FirestoreError) => void,
): () => void {
  const ref = recordsRef(accountId)
  let stops: (() => void)[] = []
  let ended = false
  const stop = () => {
    for (const s of stops) s()
    stops = []
  }

  function whole() {
    stop()
    if (ended) return
    stops.push(
      onSnapshot(
        ref,
        // Metadata changes too (no extra reads), so Settings can say whether this
        // device is in step with the cloud (ADR-052).
        { includeMetadataChanges: true },
        (snap) => {
          const { fromCache, hasPendingWrites } = snap.metadata
          const records = toRecords(snap)
          if (!fromCache && !hasPendingWrites) {
            const since = newest(records.map((r) => r.updatedAt))
            if (since && records.length >= SMALL) {
              const mark: Mark = { since: [since.seconds, since.nanoseconds], at: Date.now() }
              localStorage.setItem(markKey(accountId), JSON.stringify(mark))
            } else localStorage.removeItem(markKey(accountId))
          }
          next({ records, fromCache, pending: hasPendingWrites })
        },
        fail,
      ),
    )
  }

  function changesOnly(mark: Mark) {
    let copy: QuerySnapshot<DocumentData> | null = null
    let connected = false
    let matches = false
    let counting = false
    let counted = 0

    const show = () => {
      if (copy)
        next({
          records: toRecords(copy),
          fromCache: !matches || !connected,
          pending: copy.metadata.hasPendingWrites,
        })
    }
    async function recount() {
      // A save on its way up would throw the count off. Its answer brings us back here.
      if (counting || !connected || !copy || copy.metadata.hasPendingWrites) return
      counting = true
      try {
        const total = (await getCountFromServer(ref)).data().count
        if (ended || stops.length === 0) return
        if (total !== copy.size) return whole()
        counted = Date.now()
        matches = true
        show()
      } catch (err) {
        // No answer: still showing the copy, still marked as unconfirmed.
        if ((err as FirestoreError).code === 'permission-denied') whole()
      } finally {
        counting = false
      }
    }

    stops.push(
      onSnapshot(
        ref,
        { source: 'cache', includeMetadataChanges: true },
        (snap) => {
          // The mark outlived the copy: the browser cleared its storage.
          if (!copy && snap.size < SMALL) return whole()
          copy = snap
          show()
          if (!matches) void recount()
        },
        whole,
      ),
      onSnapshot(
        query(ref, where('updatedAt', '>', new Timestamp(...mark.since))),
        { includeMetadataChanges: true },
        (snap) => {
          const was = connected
          connected = !snap.metadata.fromCache
          if (!connected) return was ? show() : undefined
          if (snap.size > MANY) return whole()
          // Just (re)connected: a deletion elsewhere shows up only in the count.
          if (!was) {
            matches = false
            void recount()
          }
        },
        whole,
      ),
    )
    const back = () => {
      if (document.visibilityState === 'visible' && Date.now() - counted > RECOUNT_AFTER)
        void recount()
    }
    document.addEventListener('visibilitychange', back)
    stops.push(() => document.removeEventListener('visibilitychange', back))
  }

  const mark = readMark(accountId)
  if (mark) changesOnly(mark)
  else whole()
  return () => {
    ended = true
    stop()
  }
}
