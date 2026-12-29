import type { CollectionRecord, Edition } from './records'
import { EDITION_LABELS, EDITIONS, albumYear, coreTitle, matchKey, sameAct } from './records'
import { sameAlbumTitle } from './listening'
import { bare } from './releaseLookup'
import { hash } from './sleeveArt'

/** ADR-057: questions about the shelf that more than one tab asks. Pure, so they can be tested. */

// ── Filters ──────────────────────────────────────────────────────────────────

export interface ShelfFilter {
  owner?: string
  decade?: number
  genre?: string
  edition?: Edition
  colored?: boolean
}

type Filterable = Pick<CollectionRecord, 'ownerMemberId' | 'year'> &
  Partial<Pick<CollectionRecord, 'pressYear' | 'genres' | 'edition' | 'variant' | 'format'>>

export const decadeOf = (r: Pick<Filterable, 'year' | 'pressYear'>): number | null => {
  const year = albumYear(r)
  return year === null ? null : Math.floor(year / 10) * 10
}
export const decadeLabel = (d: number) => `${d}s`

const COLORS =
  /\b(red|orange|yellow|green|blue(?! note)|purple|violet|pink|white|clear|translucent|transparent|splatter(ed)?|marbled?|swirl|gold(en)?|silver|turquoise|teal|aqua|magenta|cream|bone|amber|smoke|coke[- ]bottle|colou?red|picture disc|tie[- ]dye|glow)\b/i

/** A vinyl disc that isn't plain black, going by the edition details. */
export const isColored = (r: { variant?: string | null; format?: string }) =>
  (r.format ?? 'vinyl') === 'vinyl' && COLORS.test((r.variant ?? '').replace(/white label/gi, ''))

export function filterShelf<T extends Filterable>(records: readonly T[], f: ShelfFilter): T[] {
  return records.filter(
    (r) =>
      (!f.owner || r.ownerMemberId === f.owner) &&
      (f.decade === undefined || decadeOf(r) === f.decade) &&
      (!f.genre || (r.genres ?? []).includes(f.genre)) &&
      (!f.edition || (r.edition ?? 'standard') === f.edition) &&
      (!f.colored || isColored(r)),
  )
}

const FILTER_KEYS = ['owner', 'decade', 'genre', 'edition', 'colored'] as const

/** Filters live in the address, so a bar on the stats page can open the shelf already filtered. */
export function readFilter(params: URLSearchParams): ShelfFilter {
  const decade = params.get('decade')
  const edition = params.get('edition') as Edition | null
  return {
    ...(params.get('owner') ? { owner: params.get('owner')! } : {}),
    ...(decade && /^\d{3}0$/.test(decade) ? { decade: Number(decade) } : {}),
    ...(params.get('genre') ? { genre: params.get('genre')! } : {}),
    ...(edition && EDITIONS.includes(edition) ? { edition } : {}),
    ...(params.get('colored') ? { colored: true } : {}),
  }
}

export function writeFilter(params: URLSearchParams, f: ShelfFilter): URLSearchParams {
  const next = new URLSearchParams(params)
  for (const key of FILTER_KEYS) {
    const v = f[key]
    if (v === undefined || v === '' || v === false) next.delete(key)
    else next.set(key, v === true ? '1' : String(v))
  }
  return next
}

// ── Counts ───────────────────────────────────────────────────────────────────

export interface Count<K> {
  key: K
  label: string
  count: number
}

function tally<K extends string | number>(keys: readonly K[]): Map<K, number> {
  const map = new Map<K, number>()
  for (const k of keys) map.set(k, (map.get(k) ?? 0) + 1)
  return map
}

export function shelfCounts(records: readonly Filterable[]) {
  const decades = tally(records.map(decadeOf).filter((d): d is number => d !== null))
  // A decade with nothing in it still gets its row, so the gap shows.
  const known = [...decades.keys()]
  const rows: Count<number>[] = []
  if (known.length)
    for (let d = Math.min(...known); d <= Math.max(...known); d += 10)
      rows.push({ key: d, label: decadeLabel(d), count: decades.get(d) ?? 0 })
  const genres = [...tally(records.flatMap((r) => [...new Set(r.genres ?? [])]))]
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
  const editionCounts = tally(records.map((r) => r.edition ?? 'standard'))
  const editions = EDITIONS.filter((e) => editionCounts.has(e)).map((e) => ({
    key: e,
    label: EDITION_LABELS[e],
    count: editionCounts.get(e)!,
  }))
  return {
    decades: rows,
    genres,
    editions,
    colored: records.filter(isColored).length,
    withoutYear: records.filter((r) => decadeOf(r) === null).length,
    withoutGenre: records.filter((r) => !r.genres?.length).length,
  }
}

// ── "Do I own this?" ─────────────────────────────────────────────────────────

type Copy = Pick<CollectionRecord, 'artist' | 'title'> &
  Partial<Pick<CollectionRecord, 'discogsReleaseId' | 'catalogNo'>>

export interface Wanted {
  artist: string
  title: string
  discogsId?: number | null
  catalogNo?: string | null
}

export const sameAlbum = (
  a: { artist: string; title: string },
  b: { artist: string; title: string },
): boolean =>
  matchKey(a.artist) !== '' &&
  matchKey(a.artist) === matchKey(b.artist) &&
  coreTitle(a.title) !== '' &&
  sameAlbumTitle(coreTitle(a.title), coreTitle(b.title))

/** Owned under a longer or shorter name for the same act still counts as owned. */
export const ownsIt = (
  r: { artist: string; title: string },
  a: { artist: string; title: string },
): boolean =>
  sameAct(r.artist, a.artist) &&
  coreTitle(r.title) !== '' &&
  sameAlbumTitle(coreTitle(r.title), coreTitle(a.title))

export const samePressing = (r: Copy, w: Wanted) =>
  w.discogsId && r.discogsReleaseId
    ? r.discogsReleaseId === String(w.discogsId)
    : Boolean(w.catalogNo && r.catalogNo && bare(r.catalogNo) === bare(w.catalogNo)) &&
      sameAlbum(r, w)

/**
 * The copies on the shelf that answer a scan. A barcode can belong to several
 * pressings, so `exact` is only claimed when the number named just one.
 */
export function ownedCopies<T extends Copy>(
  records: readonly T[],
  found: readonly Wanted[],
): { copies: T[]; exact: T | null } {
  const copies = records.filter((r) => found.some((w) => samePressing(r, w) || ownsIt(r, w)))
  const exact = found.length === 1 ? copies.find((r) => samePressing(r, found[0])) : undefined
  return { copies, exact: exact ?? null }
}

// ── Record of the day ────────────────────────────────────────────────────────

export const localDay = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/**
 * The same record all day, on every device, without storing anything: whichever
 * scores lowest for today's date. Adding a record rarely changes it.
 */
export function recordOfTheDay<T extends { id: string }>(
  records: readonly T[],
  day = localDay(),
): T | null {
  let best: T | null = null
  let low = Infinity
  for (const r of records) {
    const score = hash(`${day}/${r.id}`)
    if (score < low) [best, low] = [r, score]
  }
  return best
}
