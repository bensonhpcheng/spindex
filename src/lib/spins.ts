import { filterRecords, sortRecords } from './records'
import type { CollectionRecord } from './records'

/**
 * Now Spinning (ADR-046): pure helpers, kept out of the page so they can be tested.
 */

/** A second tap on the same record within this window is almost always a double tap. */
export const REPEAT_WINDOW_MS = 20 * 60_000

type Spinnable = Pick<CollectionRecord, 'artist' | 'title' | 'year' | 'createdAt'> & {
  playCount?: number
  lastPlayedAt?: { toMillis(): number } | null
}

export const lastPlayedMillis = (r: Spinnable): number | null =>
  r.lastPlayedAt ? r.lastPlayedAt.toMillis() : null

/** Minutes since the last play when it falls inside the repeat window, else null. */
export function recentRepeat(r: Spinnable, now = Date.now()): number | null {
  const last = lastPlayedMillis(r)
  if (last === null || now - last >= REPEAT_WINDOW_MS || now < last) return null
  return Math.max(0, Math.round((now - last) / 60_000))
}

/** Most recently played first. */
export function recentlyPlayed<T extends Spinnable>(records: readonly T[], limit = 8): T[] {
  return records
    .filter((r) => lastPlayedMillis(r) !== null)
    .sort((a, b) => lastPlayedMillis(b)! - lastPlayedMillis(a)!)
    .slice(0, limit)
}

/** The full rack: shelf order (artist, then year), narrowed by the search box. */
export function spinRack<T extends Spinnable>(records: readonly T[], query: string): T[] {
  return sortRecords(filterRecords(records, query), 'artist')
}

export interface PlayTotals {
  plays: number
  played: number
  neverPlayed: number
}

export function playTotals(records: readonly Spinnable[]): PlayTotals {
  let plays = 0
  let played = 0
  for (const r of records) {
    plays += r.playCount ?? 0
    if ((r.playCount ?? 0) > 0) played++
  }
  return { plays, played, neverPlayed: records.length - played }
}

export function timesLabel(n: number): string {
  return n === 0 ? 'Not played yet' : n === 1 ? 'Played once' : `Played ${n} times`
}
