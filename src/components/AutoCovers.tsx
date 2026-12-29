import { useEffect, useRef } from 'react'
import { useAuth } from '../lib/AuthContext'
import { backfillEditions, setCover, setTracks, useRecords } from '../lib/recordsStore'
import { lookupRecordCover, MISS_RETRY_MS } from '../lib/coverLookup'
import { editionFromRecord } from '../lib/records'
import { findTracklist } from '../lib/tracklist'
import { useOnline } from '../lib/useOnline'

const TRACKS_TRIED = 'spindex.tracksTried'
/** MusicBrainz asks for ≤ 1 request/second; a tracklist is two, so space albums well apart. */
const TRACKS_GAP_MS = 4000

function tracksTried(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(TRACKS_TRIED) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

function markTracksTried(id: string) {
  const all = tracksTried()
  all[id] = Date.now()
  try {
    localStorage.setItem(TRACKS_TRIED, JSON.stringify(all))
  } catch {
    // not remembered; retried next time
  }
}

/**
 * ADR-050: keeps every record's newer fields filled in, in the background,
 * whatever screen is open:
 * 1. edition, worked out from the title and notes (no network, one batch);
 * 2. a real cover for records with none (generated art only if none is found,
 *    or if the owner chose it: coverUrl 'generated');
 * 3. a tracklist, when one can be found.
 */
export default function AutoCovers() {
  const { accountId } = useAuth()
  const { records, loading } = useRecords()
  const online = useOnline()
  const tried = useRef(new Set<string>())
  const editionsDone = useRef<string | null>(null)

  // 1. Editions: once per shelf and session, for records saved before editions existed.
  useEffect(() => {
    if (!accountId || loading || editionsDone.current === accountId) return
    editionsDone.current = accountId
    const updates = records
      .filter((r) => r.edition === undefined)
      .map((r) => ({ id: r.id, edition: editionFromRecord(r.title, r.notes) }))
    if (updates.length) backfillEditions(accountId, updates)
  }, [accountId, loading, records])

  const needCover = records.filter((r) => r.coverUrl == null)
  const triedTracks = tracksTried()
  const needTracks = records.filter(
    (r) => r.tracks == null && !(Date.now() - (triedTracks[r.id] ?? 0) < MISS_RETRY_MS),
  )
  const signature = `${needCover.map((r) => r.id).join()}#${needTracks.map((r) => r.id).join()}`

  // 2 and 3. Covers first (what you see), then tracklists.
  useEffect(() => {
    if (!accountId || loading || !online) return
    let live = true
    const covers = needCover.filter((r) => !tried.current.has(`c${r.id}`))
    const tracks = needTracks.filter((r) => !tried.current.has(`t${r.id}`))
    void (async () => {
      for (const r of covers) {
        if (!live) return
        tried.current.add(`c${r.id}`)
        const url = await lookupRecordCover(r)
        if (url && live) setCover(accountId, r.id, url)
      }
      for (const r of tracks) {
        if (!live) return
        tried.current.add(`t${r.id}`)
        try {
          const found = await findTracklist(r.artist, r.title, r.format ?? 'vinyl')
          if (!live) return
          if (found) setTracks(accountId, r.id, found)
          markTracksTried(r.id)
        } catch {
          // offline or blocked: try again another time
        }
        await new Promise((res) => setTimeout(res, TRACKS_GAP_MS))
      }
    })()
    return () => {
      live = false
      covers.forEach((r) => tried.current.delete(`c${r.id}`))
      tracks.forEach((r) => tried.current.delete(`t${r.id}`))
    }
    // Re-run when the set of records needing work changes, not on every snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, loading, online, signature])

  return null
}
