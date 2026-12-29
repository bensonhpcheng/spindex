import { sortRecords } from './records'
import { filterRecords } from './search'
import type { CollectionRecord } from './records'
import { groupTracks, totalMs } from './tracklist'
import type { Track } from './tracklist'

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

// ── Sides (ADR-057) ──────────────────────────────────────────────────────────

export interface Side {
  label: string
  tracks: Track[]
  /** Null when any track's length is unknown: a wrong flip reminder is worse than none. */
  ms: number | null
}

/** A vinyl record's sides, in order. Empty when the tracklist doesn't say (or it's a CD). */
export function sidesOf(r: { tracks?: Track[] | null; format?: string }): Side[] {
  if ((r.format ?? 'vinyl') !== 'vinyl') return []
  const groups = groupTracks(r.tracks ?? [])
  if (!groups.length || groups.some((g) => !g.label?.startsWith('Side '))) return []
  return groups.map((g) => ({
    label: g.label!,
    tracks: g.tracks,
    ms: g.tracks.every((t) => t.ms) ? totalMs(g.tracks) : null,
  }))
}

/**
 * ADR-073: which track is playing, worked out from the lengths. -1 when that
 * can't be told: a length is missing, or they have all ended.
 */
export function trackAt(tracks: readonly Track[], elapsed: number): number {
  let end = 0
  for (const [i, t] of tracks.entries()) {
    if (!t.ms) return -1
    end += t.ms
    if (elapsed < end) return i
  }
  return -1
}

/** How long after it ended a record nobody touched is taken as put away. */
export function isPutAway(left: number | null, elapsed: number, moreSides: boolean): boolean {
  if (left === null) return elapsed > 90 * 60_000
  return left < -(moreSides ? 45 : 10) * 60_000
}

// ── Pick for me (ADR-057) ────────────────────────────────────────────────────

export const PICK_MODES = ['any', 'forgotten', 'mellow', 'lively', 'short'] as const
export type PickMode = (typeof PICK_MODES)[number]
export const PICK_LABELS: Record<PickMode, string> = {
  any: 'Surprise me',
  forgotten: 'Longest unplayed',
  mellow: 'Mellow',
  lively: 'Lively',
  short: 'Short side',
}

/** "Short side": first side under 18 minutes. */
export const SHORT_SIDE_MS = 18 * 60_000

const MELLOW =
  /folk|jazz|classical|ambient|soul|r&b|acoustic|singer|bossa|easy|lounge|new age|stage/i
const LIVELY =
  /rock|metal|punk|funk|disco|dance|electronic|house|techno|hip.?hop|rap|latin|reggae|pop/i

type Pickable = Spinnable & {
  genres?: string[] | null
  tracks?: Track[] | null
  format?: string
}

export function pickCandidates<T extends Pickable>(records: readonly T[], mode: PickMode): T[] {
  const genre = (re: RegExp) => records.filter((r) => (r.genres ?? []).some((g) => re.test(g)))
  if (mode === 'mellow') return genre(MELLOW)
  if (mode === 'lively') return genre(LIVELY)
  if (mode === 'short')
    return records.filter((r) => {
      const ms = sidesOf(r)[0]?.ms
      return ms != null && ms <= SHORT_SIDE_MS
    })
  if (mode === 'forgotten') {
    // Never played first, then the oldest play; choose among the most forgotten fifth.
    const sorted = [...records].sort(
      (a, b) => (lastPlayedMillis(a) ?? 0) - (lastPlayedMillis(b) ?? 0),
    )
    const never = sorted.filter((r) => lastPlayedMillis(r) === null)
    return never.length ? never : sorted.slice(0, Math.max(3, Math.ceil(sorted.length / 5)))
  }
  return [...records]
}

/** One at random, never the same twice running when there is a choice. */
export function pickOne<T extends { id: string }>(
  from: readonly T[],
  notId?: string,
  random = Math.random,
): T | null {
  const pool = from.length > 1 ? from.filter((r) => r.id !== notId) : from
  return pool[Math.floor(random() * pool.length)] ?? null
}

// ── Year in vinyl (ADR-057) ──────────────────────────────────────────────────

export interface PlayDoc {
  recordId: string
  memberId: string
  at: Date
}

export function yearRecap<
  T extends { id: string; artist: string; createdAt: { toMillis(): number } | null },
>(plays: readonly PlayDoc[], records: readonly T[], year: number) {
  const mine = plays.filter((p) => p.at.getFullYear() === year)
  const byId = new Map(records.map((r) => [r.id, r]))
  const count = <K>(keys: K[]) => {
    const m = new Map<K, number>()
    for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1)
    return [...m].sort((a, b) => b[1] - a[1])
  }
  const months = Array.from({ length: 12 }, () => 0)
  for (const p of mine) months[p.at.getMonth()]++
  const onShelf = mine.filter((p) => byId.has(p.recordId))
  return {
    plays: mine.length,
    different: new Set(mine.map((p) => p.recordId)).size,
    top: count(onShelf.map((p) => p.recordId))
      .slice(0, 5)
      .map(([id, plays]) => ({ record: byId.get(id)!, plays })),
    topArtist: count(onShelf.map((p) => byId.get(p.recordId)!.artist))[0] ?? null,
    byMember: count(mine.map((p) => p.memberId)).map(([memberId, plays]) => ({ memberId, plays })),
    months,
    added: records.filter(
      // Not confirmed by the cloud yet means it was added just now.
      (r) => new Date(r.createdAt?.toMillis() ?? Date.now()).getFullYear() === year,
    ),
  }
}
