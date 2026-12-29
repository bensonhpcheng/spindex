import { imageLoads } from './covers'
import { completePressing, firstYear } from './discogs'
import { EDITION_LABELS, MAX_VARIANT } from './records'
import type { CollectionRecord } from './records'
import { bare, readCode } from './releaseLookup'
import type { Pressing } from './releaseLookup'
import { ownedCopies, samePressing } from './shelf'
import { MAX_TRACKS } from './tracklist'

/**
 * ADR-072: scanning a record you already have fills in what its entry lacks.
 * Blanks are filled. A Discogs match by barcode also replaces what differs,
 * unless unticked (the owner's call, 2026-12-29); any other match only offers to.
 * Artist, title, owner, notes, condition, plays and photos are never touched.
 */

/** The facts a scan can add. */
export type Facts = Partial<
  Pick<
    CollectionRecord,
    | 'year'
    | 'pressYear'
    | 'label'
    | 'catalogNo'
    | 'discogsReleaseId'
    | 'genres'
    | 'edition'
    | 'variant'
    | 'tracks'
    | 'coverUrl'
  >
>

export interface UpdatePlan {
  fill: Facts
  replace: Facts
  /** In words, for the person to check: "Original year 1971". */
  fills: string[]
  /** "Pressing year 2016 → 2019". */
  replaces: string[]
}

/** The value all these pressings agree on. With the right one unknown, only that is certain. */
function agreed<T>(list: readonly Pressing[], get: (p: Pressing) => T | null | undefined) {
  const [first] = list
  const value = get(first)
  if (value == null || value === '') return null
  return list.every((p) => bare(String(get(p) ?? '')) === bare(String(value))) ? value : null
}

const songs = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`

/**
 * A cover found by the album's name can be another edition's; this pressing's
 * own is better. Your photo, and generated art chosen on purpose, stay.
 */
export function wantsCover(record: CollectionRecord, p: Pressing): boolean {
  const now = record.coverUrl
  if (now == null) return true
  if (!p.discogsId || !now.startsWith('https://') || now === p.coverUrl) return false
  // Already this release's picture, whatever its address is today.
  return !(
    record.discogsReleaseId === String(p.discogsId) && /^https:\/\/[a-z]+\.discogs\.com\//.test(now)
  )
}

/** Matched on Discogs by the barcode itself, not by a name or catalog number. */
export const isCertain = (code: string, found: readonly Pressing[]): boolean =>
  readCode(code)?.kind === 'barcode' && found.length > 0 && found.every((p) => p.discogsId)

/** What `found` knows that the record doesn't. One pressing, or every one it could be. */
export function planUpdate(record: CollectionRecord, found: readonly Pressing[]): UpdatePlan {
  const plan: UpdatePlan = { fill: {}, replace: {}, fills: [], replaces: [] }
  if (found.length === 0) return plan
  const only = found.length === 1 ? found[0] : null

  const text = (key: 'label' | 'catalogNo' | 'variant', name: string, max: number) => {
    const now = agreed(found, (p) => p[key])?.slice(0, max)
    if (!now) return
    const old = record[key]
    // "Reprise" → "Reprise MS 2038" is the same fact, more complete.
    if (!old || (bare(now) !== bare(old) && bare(now).includes(bare(old)))) {
      plan.fill[key] = now
      if (name) plan.fills.push(`${name} ${now}`)
    } else if (!bare(old).includes(bare(now))) {
      plan.replace[key] = now
      if (name) plan.replaces.push(`${name} ${old} → ${now}`)
    }
  }
  const number = (key: 'year' | 'pressYear', name: string) => {
    const now = agreed(found, (p) => p[key])
    if (!now || now === record[key]) return
    if (!record[key]) {
      plan.fill[key] = now
      plan.fills.push(`${name} ${now}`)
    } else {
      plan.replace[key] = now
      plan.replaces.push(`${name} ${record[key]} → ${now}`)
    }
  }

  number('year', 'Original year')
  number('pressYear', 'Pressing year')
  text('label', 'Label', 300)
  // The label line carries the number already, so it isn't listed twice.
  text('catalogNo', record.label || plan.fill.label ? '' : 'Catalog number', 100)
  text('variant', 'Details', MAX_VARIANT)
  if (!only) return plan

  if ((record.edition ?? 'standard') === 'standard' && only.edition !== 'standard') {
    plan.fill.edition = only.edition
    plan.fills.push(EDITION_LABELS[only.edition])
  }
  if (only.discogsId && String(only.discogsId) !== record.discogsReleaseId) {
    if (!record.discogsReleaseId) {
      plan.fill.discogsReleaseId = String(only.discogsId)
    } else {
      plan.replace.discogsReleaseId = String(only.discogsId)
      plan.replaces.push('Link to this pressing on Discogs')
    }
  }
  if (only.genres?.length && !record.genres?.length) {
    plan.fill.genres = only.genres.slice(0, 20)
    plan.fills.push(`Genre ${only.genres.join(', ')}`)
  }
  const tracks = only.tracks?.slice(0, MAX_TRACKS)
  if (tracks?.length && tracks.length > (record.tracks?.length ?? 0)) {
    if (!record.tracks?.length) {
      plan.fill.tracks = tracks
      plan.fills.push(`Tracklist, ${songs(tracks.length)}`)
    } else {
      plan.replace.tracks = tracks
      plan.replaces.push(`Tracklist ${record.tracks.length} → ${songs(tracks.length)}`)
    }
  }
  if (only.coverUrl && wantsCover(record, only)) {
    if (record.coverUrl == null) {
      plan.fill.coverUrl = only.coverUrl
      plan.fills.push('Cover')
    } else {
      plan.replace.coverUrl = only.coverUrl
      plan.replaces.push('Cover, with this pressing’s own')
    }
  }
  if (plan.fill.discogsReleaseId && !plan.fills.length)
    plan.fills.push('Link to this pressing on Discogs')
  // The entry is for another pressing: mixing the two would describe neither. All or nothing.
  if (plan.replace.discogsReleaseId) {
    plan.replace = { ...plan.fill, ...plan.replace }
    plan.replaces = [...plan.fills, ...plan.replaces]
    plan.fill = {}
    plan.fills = []
  }
  return plan
}

export type Target =
  | { kind: 'new'; other: CollectionRecord | null }
  | { kind: 'copy'; record: CollectionRecord; different: boolean }
  | { kind: 'which'; copies: CollectionRecord[] }

/** Which record on the shelf is the one in your hand? */
export function findTarget(
  records: readonly CollectionRecord[],
  list: readonly Pressing[],
  owner?: string,
  chosenCopy?: string,
): Target {
  const { copies } = ownedCopies(records, list)
  // The CD doesn't make the LP in your hand a copy you own.
  const same = copies.filter((r) =>
    list.some((p) => !p.format || p.format === (r.format ?? 'vinyl')),
  )
  if (same.length === 0) return { kind: 'new', other: copies[0] ?? null }
  const isThis = (r: CollectionRecord) => list.some((p) => samePressing(r, p))
  const copy = (record: CollectionRecord): Target => ({
    kind: 'copy',
    record,
    different:
      Boolean(record.discogsReleaseId) && list.every((p) => p.discogsId) && !isThis(record),
  })
  const chosen = same.find((r) => r.id === chosenCopy)
  if (chosen) return copy(chosen)
  const exact = same.filter(isThis)
  let pool = exact.length ? exact : same
  const mine = pool.filter((r) => r.ownerMemberId === owner)
  if (mine.length) pool = mine
  return pool.length === 1 ? copy(pool[0]) : { kind: 'which', copies: pool }
}

/** The pressing already recorded for this copy, when the number alone doesn't say. */
export const knownPick = (record: CollectionRecord, list: readonly Pressing[]): number =>
  record.discogsReleaseId
    ? list.findIndex((p) => String(p.discogsId) === record.discogsReleaseId)
    : -1

/**
 * Everything the sources know, before showing what would change. With `pick`
 * null the pressing is unknown: then only the album's own first year is asked.
 * A cover is only offered when the record could use it, and only if it loads.
 */
export async function readFully(
  list: readonly Pressing[],
  pick: number | null,
  record?: CollectionRecord,
): Promise<Pressing[]> {
  const year = (p: Pressing) => firstYear(p).catch(() => null)
  if (pick !== null || list.length === 1) {
    const full = await completePressing(list[pick ?? 0])
    const [first, loads] = await Promise.all([
      year(full),
      record && full.coverUrl && wantsCover(record, full) ? imageLoads(full.coverUrl) : false,
    ])
    return [{ ...full, year: first, coverUrl: loads ? full.coverUrl : null }]
  }
  const album = (p: Pressing) => p.masterId ?? p.groupId ?? null
  if (!album(list[0]) || list.some((p) => album(p) !== album(list[0]))) return [...list]
  const first = await year(list[0])
  return list.map((p) => ({ ...p, year: first }))
}
