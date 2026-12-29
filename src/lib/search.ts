import { normalize } from './records'
import type { CollectionRecord } from './records'
import { bare } from './releaseLookup'

/**
 * ADR-070: finding a record the way people type it. A wrong "Not on your shelf"
 * buys a second copy, so punctuation, "and"/"&", catalog numbers and small
 * spelling slips must not hide one. A guess is only ever offered as a guess.
 */

type Searchable = Pick<CollectionRecord, 'artist' | 'title'> &
  Partial<Pick<CollectionRecord, 'tracks' | 'label' | 'catalogNo'>>

/** The same word written another way: "Led Zeppelin IV" is also "4". */
const ALSO: Record<string, string> = {
  ii: '2',
  iii: '3',
  iv: '4',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  sgt: 'sergeant',
  vol: 'volume',
  pt: 'part',
}
const FILLER = new Set(['the', 'a', 'an', 'and', 'n'])

const fold = (text: string) =>
  normalize(text)
    .replace(/&/g, ' and ')
    .replace(/['’‘`´.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const words = (text: string) => fold(text).split(' ').filter(Boolean)

/** What a name can be found by: its words, "AC/DC" as "acdc" too, and the ALSO forms. */
function findable(text: string): string {
  const own = fold(text)
  const joined = text
    .split(/\s+/)
    .filter((w) => /[^\s'’.]\p{P}[^\s]/u.test(w))
    .map((w) => fold(w).replace(/ /g, ''))
  return [own, ...joined, ...own.split(' ').flatMap((w) => ALSO[w] ?? [])].join(' ')
}

interface Entry {
  artist: string
  album: string
  tracks: string[]
}
const index = new WeakMap<object, Entry>()

function entry(r: Searchable): Entry {
  let e = index.get(r)
  if (!e) {
    e = {
      artist: findable(r.artist),
      album: findable(`${r.artist} ${r.title}`),
      tracks: (r.tracks ?? []).map((t) => findable(`${t.artist ?? r.artist} ${t.title}`)),
    }
    index.set(r, e)
  }
  return e
}

const hasAll = (text: string, terms: string[]) => terms.every((t) => text.includes(t))

/** "MS 2038" in the catalog number, or at the end of a label such as "Reprise MS 2038". */
function hasNumber(r: Searchable, query: string): boolean {
  const code = bare(query)
  if ((code.match(/\d/g) ?? []).length < 3) return false
  if (r.catalogNo && bare(r.catalogNo) === code) return true
  const label = words(r.label ?? '')
  return label.some((_, i) => bare(label.slice(i).join('')) === code)
}

const matching = <T extends Searchable>(records: readonly T[], terms: string[]) =>
  records.filter((r) => {
    const e = entry(r)
    // ADR-047: "Hendrix" finds the Woodstock compilation he's on.
    return hasAll(e.album, terms) || e.tracks.some((t) => hasAll(t, terms))
  })

/** The words to look for: "guns and roses" falls back to "guns roses" when nothing has all three. */
function termsFor(records: readonly Searchable[], query: string): string[] {
  const all = words(query)
  const main = all.filter((w) => !FILLER.has(w))
  if (main.length === 0 || main.length === all.length) return all
  return matching(records, all).length ? all : main
}

/** Every word typed must appear in the artist and title, or in one track. */
export function filterRecords<T extends Searchable>(records: readonly T[], query: string): T[] {
  if (!query.trim()) return [...records]
  const terms = termsFor(records, query)
  if (terms.length === 0) return []
  const found = new Set(matching(records, terms))
  return records.filter((r) => found.has(r) || hasNumber(r, query))
}

/** The track a search matched inside a record's tracklist, when the album itself didn't match. */
export function matchingTrack(
  record: Searchable,
  query: string,
): NonNullable<CollectionRecord['tracks']>[number] | null {
  const terms = termsFor([record], query)
  const e = entry(record)
  if (terms.length === 0 || hasAll(e.album, terms)) return null
  const at = e.tracks.findIndex((t) => hasAll(t, terms))
  return at < 0 ? null : (record.tracks?.[at] ?? null)
}

/** "joni" names an artist, not an album: finding one of theirs isn't "You own it". */
export function isArtistOnly(record: Searchable, query: string): boolean {
  const terms = termsFor([record], query)
  return hasAll(entry(record).artist, terms) && fold(record.title) !== terms.join(' ')
}

/** One slip in a word of 4 letters, two from 8. Swapped neighbours count as one. */
function isSlip(a: string, b: string): boolean {
  if (a === b) return true
  const allowed = Math.min(a.length, b.length) < 4 ? 0 : Math.min(a.length, b.length) < 8 ? 1 : 2
  if (!allowed || Math.abs(a.length - b.length) > allowed) return false
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)]
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i]
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
    }
  }
  return rows[a.length][b.length] <= allowed
}

/** When nothing matches: records whose name is a spelling slip away, or "CSNY" for its artist. */
export function closeRecords<T extends Searchable>(records: readonly T[], query: string): T[] {
  const terms = words(query).filter((w) => !FILLER.has(w))
  if (terms.length === 0) return []
  return records.filter((r) => {
    const { album, artist } = entry(r)
    const names = album.split(' ')
    const initials = words(r.artist)
      .filter((w) => !FILLER.has(w))
      .map((w) => w[0])
      .join('')
    return terms.every(
      (t) =>
        album.includes(t) ||
        (initials.length > 2 && t === initials) ||
        names.some((n) => isSlip(t, n)) ||
        artist.replace(/ /g, '') === t,
    )
  })
}
