import type { Timestamp } from 'firebase/firestore'

/** ADR-004: the enum accepts every format from day one. ADR-045: the app offers vinyl and CD. */
export const FORMATS = ['vinyl', 'cd', 'cassette'] as const
export type Format = (typeof FORMATS)[number]
/** The formats the app offers (ADR-045). Cassette stays valid data but is not offered. */
export const OFFERED_FORMATS = ['vinyl', 'cd'] as const
export const FORMAT_LABELS: Record<Format, string> = {
  vinyl: 'Vinyl',
  cd: 'CD',
  cassette: 'Cassette',
}

/** "CD", "compact disc", "2xCD" → cd; "cassette", "tape" → cassette; anything else → vinyl. */
export function parseFormat(raw: string | null | undefined): Format {
  const v = (raw ?? '').toLowerCase()
  if (/\bcd\b|\dxcd|compact ?disc/.test(v)) return 'cd'
  if (/cassette|\btape\b/.test(v)) return 'cassette'
  return 'vinyl'
}

/**
 * ADR-049: which version of the album this copy is. The automatic search
 * suggests one from the title; anything it can't know (a shop exclusive, a
 * colour variant) is picked by hand, with the details in `variant`.
 */
export const EDITIONS = ['standard', 'live', 'exclusive', 'limited', 'reissue'] as const
export type Edition = (typeof EDITIONS)[number]
export const EDITION_LABELS: Record<Edition, string> = {
  standard: 'Standard',
  live: 'Live album',
  exclusive: 'Shop exclusive',
  limited: 'Limited edition',
  reissue: 'Reissue / remaster',
}
export const MAX_VARIANT = 200

/** Suggests an edition from an album title found by search. */
export function detectEdition(title: string): Edition {
  const t = title.toLowerCase()
  if (/\blive\b|unplugged|in concert|\bconcert\b|演唱會|現場/.test(t)) return 'live'
  if (/\bexclusive\b/.test(t)) return 'exclusive'
  if (/\blimited\b|\bltd\b/.test(t)) return 'limited'
  if (/remaster|reissue|anniversary/.test(t)) return 'reissue'
  return 'standard'
}

/**
 * ADR-050: edition for a record saved before editions existed: the title
 * first, then clear phrases in the notes ("Rough Trade exclusive", "numbered").
 */
export function editionFromRecord(title: string, notes: string | null | undefined): Edition {
  const fromTitle = detectEdition(title)
  if (fromTitle !== 'standard') return fromTitle
  const n = (notes ?? '').toLowerCase()
  if (/exclusive|record store day|\brsd\b/.test(n)) return 'exclusive'
  if (/\blimited\b|\bnumbered\b|\bltd\b/.test(n)) return 'limited'
  if (/recorded live|\blive (at|in|from)\b|unplugged/.test(n)) return 'live'
  if (/remaster|reissue|repress/.test(n)) return 'reissue'
  return 'standard'
}

/** Spreadsheet text → edition. Accepts the labels and the usual shorthand; null when unrecognised. */
export function parseEdition(raw: string): Edition | null {
  const v = raw.trim().toLowerCase()
  if (!v || v === 'standard' || v === 'regular' || v === 'normal') return 'standard'
  if (/\blive\b/.test(v)) return 'live'
  if (/\b(exclusive|excl|shop|store|indie|rsd)\b/.test(v)) return 'exclusive'
  if (/\b(limited|ltd|numbered)\b/.test(v)) return 'limited'
  if (/reissue|re-issue|remaster|repress|anniversary/.test(v)) return 'reissue'
  return null
}

export const GOLDMINE_GRADES = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'P'] as const
export type Grade = (typeof GOLDMINE_GRADES)[number]

/**
 * A record as stored at accounts/{accountId}/records/{recordId} (SPEC §3).
 * Named CollectionRecord to avoid shadowing TypeScript's built-in `Record`.
 */
export interface CollectionRecord {
  id: string
  artist: string
  title: string
  /** The album's original release (ADR-055). */
  year: number | null
  /** When this copy was pressed. Absent unless known (ADR-055). */
  pressYear?: number | null
  format: Format
  coverUrl: string | null
  ownerMemberId: string
  notes: string | null
  condition: Grade | null
  conditionMedia: Grade | null
  pricePaid: number | null
  purchaseDate: Timestamp | null
  promotedFromWishlistAt: Timestamp | null
  // Reserved — created null, never written in v1 (T-03 acceptance criteria).
  discogsReleaseId: string | null
  conditionSleeve: Grade | null
  userPhotoUrls: string[] | null
  label: string | null
  catalogNo: string | null
  matrix: string | null
  genres: string[] | null
  styles: string[] | null
  createdAt: Timestamp | null
  updatedAt: Timestamp | null
  /** ADR-046: turntable plays logged from Now Spinning. Absent until the first play. */
  playCount?: number
  lastPlayedAt?: Timestamp | null
  /** ADR-049. Absent on older records, which read as standard. */
  edition?: Edition
  variant?: string | null
  /** ADR-047: tracklist, found automatically or typed in. Absent until set. */
  tracks?: { pos: string; title: string; artist: string | null; ms: number | null }[] | null
}

/** Fields the T-03 form edits. Everything else is set once at creation. */
export interface RecordInput {
  artist: string
  title: string
  year: number | null
  /** ADR-055. Omitted when unknown; null clears it. */
  pressYear?: number | null
  ownerMemberId: string
  notes: string | null
  /** From a search result or "Find covers" (T-21). Null for typed entries. */
  coverUrl: string | null
  /** Physical format (ADR-045). Omitted means vinyl. */
  format?: Format
  /** ADR-049. Omitted means standard. */
  edition?: Edition
  variant?: string | null
}

export const RESERVED_FIELDS = [
  'discogsReleaseId',
  'conditionSleeve',
  'userPhotoUrls',
  'label',
  'catalogNo',
  'matrix',
  'genres',
  'styles',
] as const

/**
 * Full document for a new manual entry. Every reserved field is present and
 * null so v2 enrichment is an update, never a migration. Timestamps are added
 * by the caller (serverTimestamp) to keep this function pure and testable.
 */
/**
 * Extra fields only the sheet import (ADR-040) and a scanned or looked-up
 * pressing (ADR-054) supply. Typed entries never set them, so for those every
 * reserved field stays null.
 */
export interface ImportExtras {
  label?: string | null
  catalogNo?: string | null
  condition?: Grade | null
  genres?: string[] | null
  discogsReleaseId?: string | null
}

export function buildNewRecord(input: RecordInput, extras: ImportExtras = {}) {
  return {
    artist: input.artist,
    title: input.title,
    year: input.year,
    // Written only when known, so other saves work with rules older than ADR-055.
    ...(input.pressYear ? { pressYear: input.pressYear } : {}),
    format: input.format ?? 'vinyl',
    edition: input.edition ?? 'standard',
    variant: input.variant ?? null,
    coverUrl: input.coverUrl,
    ownerMemberId: input.ownerMemberId,
    notes: input.notes,
    condition: extras.condition ?? null,
    // ADR-015: v1 writes the single grade to conditionMedia as well.
    conditionMedia: extras.condition ?? null,
    pricePaid: null,
    purchaseDate: null,
    promotedFromWishlistAt: null,
    discogsReleaseId: extras.discogsReleaseId ?? null,
    conditionSleeve: null,
    userPhotoUrls: null,
    label: extras.label ?? null,
    catalogNo: extras.catalogNo ?? null,
    matrix: null,
    genres: extras.genres ?? null,
    styles: null,
  }
}

/**
 * The only fields an edit may touch. Reserved fields are never written, except
 * the label and catalog number when this edit looked the pressing up (ADR-054).
 */
export function buildRecordUpdate(
  input: RecordInput,
  extras: Omit<ImportExtras, 'condition'> = {},
) {
  return {
    ...(extras.label ? { label: extras.label } : {}),
    ...(extras.catalogNo ? { catalogNo: extras.catalogNo } : {}),
    ...(extras.discogsReleaseId ? { discogsReleaseId: extras.discogsReleaseId } : {}),
    ...(extras.genres?.length ? { genres: extras.genres } : {}),
    artist: input.artist,
    title: input.title,
    year: input.year,
    ...(input.pressYear !== undefined ? { pressYear: input.pressYear } : {}),
    ownerMemberId: input.ownerMemberId,
    notes: input.notes,
    coverUrl: input.coverUrl,
    format: input.format ?? 'vinyl',
    edition: input.edition ?? 'standard',
    variant: input.variant ?? null,
  }
}

type Years = { year: number | null; pressYear?: number | null }

/** The year to sort, count and list by: the original, or the pressing's if that's all we know. */
export const albumYear = (r: Years): number | null => r.year ?? r.pressYear ?? null

/** "2016 pressing", only when it adds something to the original year (ADR-055). */
export const pressingYearLabel = (r: Years): string | null =>
  r.pressYear && r.pressYear !== r.year ? `${r.pressYear} pressing` : null

export const MAX_TEXT = 200
export const MAX_NOTES = 2000
const FIRST_RECORD_YEAR = 1888

export interface RecordFormValues {
  artist: string
  title: string
  year: string
  pressYear?: string
  ownerMemberId: string
  notes: string
  coverUrl?: string
  format?: Format
  edition?: Edition
  variant?: string
}

export type RecordValidation =
  | { ok: true; input: RecordInput }
  | { ok: false; errors: Partial<Record<keyof RecordFormValues, string>> }

export function validateRecord(
  values: RecordFormValues,
  currentYear = new Date().getFullYear(),
): RecordValidation {
  const errors: Partial<Record<keyof RecordFormValues, string>> = {}
  const artist = values.artist.trim()
  const title = values.title.trim()
  const notes = values.notes.trim()

  if (!artist) errors.artist = 'Who made it?'
  else if (artist.length > MAX_TEXT) errors.artist = `Keep it under ${MAX_TEXT} characters.`

  if (!title) errors.title = 'What is it called?'
  else if (title.length > MAX_TEXT) errors.title = `Keep it under ${MAX_TEXT} characters.`

  const readYear = (key: 'year' | 'pressYear'): number | null => {
    const raw = (values[key] ?? '').trim()
    if (!raw) return null
    const n = Number(raw)
    if (!/^\d{4}$/.test(raw) || n < FIRST_RECORD_YEAR || n > currentYear + 1) {
      errors[key] =
        `Use a year between ${FIRST_RECORD_YEAR} and ${currentYear + 1}, or leave it blank.`
    }
    return n
  }
  const year = readYear('year')
  const pressYear = readYear('pressYear')

  if (!values.ownerMemberId) errors.ownerMemberId = 'Choose who owns it.'
  if (notes.length > MAX_NOTES) errors.notes = `Notes are limited to ${MAX_NOTES} characters.`
  const variant = (values.variant ?? '').trim()
  if (variant.length > MAX_VARIANT) errors.variant = `Keep it under ${MAX_VARIANT} characters.`

  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return {
    ok: true,
    input: {
      artist,
      title,
      year,
      ...(pressYear ? { pressYear } : {}),
      ownerMemberId: values.ownerMemberId,
      notes: notes || null,
      // https links or small uploaded photos; anything else is dropped rather than stored.
      coverUrl: acceptableCover(values.coverUrl),
      format: values.format && FORMATS.includes(values.format) ? values.format : 'vinyl',
      edition: values.edition && EDITIONS.includes(values.edition) ? values.edition : 'standard',
      variant: variant || null,
    },
  }
}

// ── Sort & filter ────────────────────────────────────────────────────────────

export const SORT_KEYS = ['added', 'artist', 'title', 'year', 'plays'] as const
export type SortKey = (typeof SORT_KEYS)[number]

export const SORT_LABELS: Record<SortKey, string> = {
  added: 'Recently added',
  artist: 'Artist',
  title: 'Title',
  year: 'Year',
  plays: 'Most played',
}

/** Lowercase, strip accents — "Björk" matches "bjork", "Sigur Rós" matches "ros". */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Record-shop convention: "The Beatles" files under B. */
export function sortableName(name: string): string {
  return normalize(name).replace(/^(the|a|an)\s+/, '')
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

type Sortable = Pick<CollectionRecord, 'artist' | 'title' | 'year' | 'createdAt'> & {
  playCount?: number
}

function addedMillis(r: Sortable): number {
  // A record written offline has a pending serverTimestamp (null). It is the
  // newest thing in the collection, so it sorts first.
  return r.createdAt ? r.createdAt.toMillis() : Number.POSITIVE_INFINITY
}

export function sortRecords<T extends Sortable>(records: readonly T[], key: SortKey): T[] {
  const byArtistThenYear = (a: T, b: T) =>
    collator.compare(sortableName(a.artist), sortableName(b.artist)) ||
    (albumYear(a) ?? 9999) - (albumYear(b) ?? 9999) ||
    collator.compare(a.title, b.title)

  const compare: Record<SortKey, (a: T, b: T) => number> = {
    added: (a, b) => addedMillis(b) - addedMillis(a),
    plays: (a, b) => (b.playCount ?? 0) - (a.playCount ?? 0) || byArtistThenYear(a, b),
    artist: byArtistThenYear,
    title: (a, b) => collator.compare(sortableName(a.title), sortableName(b.title)),
    // Unknown years go last rather than pretending to be year 0.
    year: (a, b) =>
      (albumYear(a) ?? Number.POSITIVE_INFINITY) - (albumYear(b) ?? Number.POSITIVE_INFINITY) ||
      byArtistThenYear(a, b),
  }
  return [...records].sort(compare[key])
}

export type FormatFilter = 'all' | Format

export function filterByFormat<T extends { format?: Format }>(
  records: readonly T[],
  format: FormatFilter,
): T[] {
  return format === 'all' ? [...records] : records.filter((r) => (r.format ?? 'vinyl') === format)
}

/** Every whitespace-separated term must appear in artist or title. */
export function filterRecords<
  T extends Pick<CollectionRecord, 'artist' | 'title'> & Pick<Partial<CollectionRecord>, 'tracks'>,
>(records: readonly T[], query: string): T[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return [...records]
  return records.filter((r) => {
    const haystack = normalize(`${r.artist} ${r.title}`)
    if (terms.every((term) => haystack.includes(term))) return true
    // ADR-047: "Hendrix" finds the Woodstock compilation he's on.
    return (r.tracks ?? []).some((t) => {
      const track = normalize(`${t.artist ?? r.artist} ${t.title}`)
      return terms.every((term) => track.includes(term))
    })
  })
}

/** The track a search matched inside a record's tracklist, when the album itself didn't match. */
export function matchingTrack<
  T extends Pick<CollectionRecord, 'artist' | 'title'> & Pick<Partial<CollectionRecord>, 'tracks'>,
>(record: T, query: string): NonNullable<CollectionRecord['tracks']>[number] | null {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return null
  const albumText = normalize(`${record.artist} ${record.title}`)
  if (terms.every((term) => albumText.includes(term))) return null
  return (
    (record.tracks ?? []).find((t) => {
      const track = normalize(`${t.artist ?? record.artist} ${t.title}`)
      return terms.every((term) => track.includes(term))
    }) ?? null
  )
}

// ── Collection stats ─────────────────────────────────────────────────────────

export interface CollectionStats {
  total: number
  artists: number
  earliestYear: number | null
  latestYear: number | null
  byMember: { memberId: string; count: number }[]
  byFormat: { format: Format; count: number }[]
  topDecade: number | null
}

export function collectionStats(
  records: readonly (Pick<CollectionRecord, 'artist' | 'year' | 'ownerMemberId'> & {
    format?: Format
  })[],
): CollectionStats {
  const formatCounts = new Map<Format, number>()
  for (const r of records) {
    const f = r.format ?? 'vinyl'
    formatCounts.set(f, (formatCounts.get(f) ?? 0) + 1)
  }
  const artists = new Set(records.map((r) => sortableName(r.artist)))
  const years = records.map(albumYear).filter((y): y is number => y !== null)
  const memberCounts = new Map<string, number>()
  const decadeCounts = new Map<number, number>()
  for (const r of records) {
    memberCounts.set(r.ownerMemberId, (memberCounts.get(r.ownerMemberId) ?? 0) + 1)
    const year = albumYear(r)
    if (year !== null) {
      const decade = Math.floor(year / 10) * 10
      decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1)
    }
  }
  let topDecade: number | null = null
  for (const [decade, count] of decadeCounts) {
    if (topDecade === null || count > (decadeCounts.get(topDecade) ?? 0)) topDecade = decade
  }
  return {
    total: records.length,
    artists: artists.size,
    earliestYear: years.length ? Math.min(...years) : null,
    latestYear: years.length ? Math.max(...years) : null,
    byMember: [...memberCounts]
      .map(([memberId, count]) => ({ memberId, count }))
      .sort((a, b) => b.count - a.count),
    byFormat: [...formatCounts]
      .map(([format, count]) => ({ format, count }))
      .sort((a, b) => b.count - a.count),
    topDecade,
  }
}

// ── Duplicates ("Do I own this?") ────────────────────────────────────────────

/** Comparison key: accent-, case- and leading-article-insensitive, punctuation ignored. */
export function matchKey(text: string): string {
  return sortableName(text)
    .replace(/&/g, 'and')
    .replace(/['’`.]/g, '') // "Sgt. Pepper's" ≡ "Sgt Peppers"
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Records with the same artist and title, ignoring case, accents and punctuation. */
export function findDuplicates<T extends Pick<CollectionRecord, 'artist' | 'title'>>(
  records: readonly T[],
  artist: string,
  title: string,
): T[] {
  const a = matchKey(artist)
  const t = matchKey(title)
  if (!a || !t) return []
  return records.filter((r) => matchKey(r.artist) === a && matchKey(r.title) === t)
}

/** "Abbey Road (Remastered 2019)" → "abbey road". Edition noise is not part of the album's name. */
export function coreTitle(title: string): string {
  return matchKey(
    title
      .replace(/\s*[([].*?[)\]]\s*/g, ' ')
      .replace(/\s+-\s+(single|ep|deluxe.*|remaster.*|\d{4} remaster.*)$/i, ''),
  )
}

/** Largest stored data URL, in characters. Mirrors firestore.rules. */
export const MAX_COVER_DATA = 180_000

export const isDataCover = (url: string) => /^data:image\/(jpeg|png|webp);base64,/.test(url)

/** https links (found covers) or small inline images (uploaded photos). Anything else is dropped. */
/**
 * ADR-050: stored as coverUrl when the owner chose generated art on purpose,
 * so automatic lookup leaves the record alone. null means "find one".
 */
export const GENERATED_COVER = 'generated'
export const hasRealCover = (url: string | null | undefined): url is string =>
  Boolean(url) && url !== GENERATED_COVER

export function acceptableCover(url: string | null | undefined): string | null {
  const u = (url ?? '').trim()
  if (u === GENERATED_COVER) return u
  if (/^https:\/\//.test(u) && u.length <= 2048) return u
  if (isDataCover(u) && u.length <= MAX_COVER_DATA) return u
  return null
}

/** Words that name an edition, not a different album. */
const EDITION =
  /^(deluxe|remaster(ed)?|\d+(st|nd|rd|th)? anniversary|anniversary|expanded|super deluxe|special|edition|legacy|collector s|double lp|lp|box set)\b/

/**
 * "All Things Must Pass 50th Anniversary" is All Things Must Pass, but
 * "Led Zeppelin II" is not Led Zeppelin: a longer title only matches when the
 * extra words name an edition.
 */
export function sameAlbumTitle(a: string, b: string): boolean {
  if (a === b) return true
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  if (!short || !long.startsWith(`${short} `)) return false
  return EDITION.test(long.slice(short.length + 1))
}

/** Words that start a different album: "II", "Vol. 2", "1967-1970", "Live at…". */
const ANOTHER =
  /^(\d|[ivx]+\b|vol(ume)?\b|part\b|pt\b|two\b|three\b|live\b|remix|dis[ck]\b|sessions?\b|demos?\b|outtakes?\b)/

/**
 * How well a catalogue's title fits the one on the record: 3 the same, 2 another
 * edition of it, 1 the title typed in short ("Sgt. Pepper's"), 0 another album.
 * A single word is never read as shorthand: "Bad" is not "Bad Animals". Nor is
 * a catalogue title shorter than the typed one: those extra words mean something.
 */
export function titleFit(catalogue: string, typed: string): number {
  const x = coreTitle(catalogue)
  const y = coreTitle(typed)
  if (x === y) return 3
  if (sameAlbumTitle(x, y)) return 2
  if (!y.includes(' ') || !x.startsWith(`${y} `)) return 0
  return ANOTHER.test(x.slice(y.length + 1)) ? 0 : 1
}

/** The best-fitting candidate, the catalogue's own order deciding ties. */
export function bestTitle<T>(list: readonly T[], title: string, of: (t: T) => string): T | null {
  let best: T | null = null
  let top = 0
  for (const item of list) {
    const fit = titleFit(of(item), title)
    if (fit > top) [best, top] = [item, fit]
  }
  return best
}
