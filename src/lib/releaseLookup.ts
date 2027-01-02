import { upscaleArtwork } from './covers'
import { MAX_VARIANT, detectEdition, editionFromRecord } from './records'
import type { Edition, Format } from './records'
import type { Track } from './tracklist'

/**
 * ADR-054: from the numbers printed on a sleeve to the pressing itself, with no
 * key and no login. MusicBrainz knows barcodes and catalog numbers; iTunes
 * knows barcodes only, and is the backup.
 */

export interface Pressing {
  /** MusicBrainz release id; null when the match came from iTunes. */
  releaseId: string | null
  artist: string
  title: string
  /** MusicBrainz's id for the album itself, whose first release is the original year. */
  groupId: string | null
  /** The year of this pressing. */
  pressYear: number | null
  /** The album's original year, when the source gives it straight away (iTunes does). */
  year: number | null
  /** Null when the source doesn't say, or it is neither vinyl nor CD. */
  format: Format | null
  edition: Edition
  variant: string | null
  /** "Cotillion SD 3-500": the shape the sheet import stores too. */
  label: string | null
  catalogNo: string | null
  country: string | null
  coverUrl: string | null
  /** Set when the match came from Discogs (ADR-056). */
  discogsId?: number
  /** Discogs' id for the album itself, across versions. */
  masterId?: number | null
  genres?: string[]
  /** "2×Vinyl, LP, Reissue": how many of what, as Discogs describes it. */
  formatLine?: string | null
  /** A larger picture than `coverUrl`, for looking closely. */
  bigCover?: string | null
  /** Present once the full Discogs release has been read. */
  tracks?: Track[]
}

type Fetch = typeof fetch

export type SleeveCode = { kind: 'barcode' | 'catalog' | 'discogs'; value: string }

/** True when the last digit agrees with the rest, so a misread is caught here. */
export function validBarcode(digits: string): boolean {
  if (!/^(\d{12}|\d{13})$/.test(digits)) return false
  const d = digits.padStart(13, '0').split('').map(Number)
  const sum = d.slice(0, 12).reduce((t, n, i) => t + n * (i % 2 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === d[12]
}

/** A Discogs release link or [r123] code, a barcode if its check digit works, else a catalog number. */
export function readCode(raw: string): SleeveCode | null {
  const text = raw.trim().replace(/\s+/g, ' ')
  if (!/[a-z0-9]/i.test(text)) return null
  const link =
    text.match(/discogs\.com\/(?:[a-z-]+\/)*release\/(\d+)/i) ?? text.match(/^\[r(\d+)\]$/i)
  if (link) return { kind: 'discogs', value: link[1] }
  const digits = text.replace(/[\s-]/g, '')
  if (validBarcode(digits)) return { kind: 'barcode', value: digits }
  return { kind: 'catalog', value: text.slice(0, 100) }
}

/** The same barcode as printed in the US (12 digits) and elsewhere (13, with a leading 0). */
export function barcodeForms(code: string): string[] {
  if (code.length === 12) return [code, `0${code}`]
  return code.startsWith('0') ? [code.slice(1), code] : [code]
}

export const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

interface MbHit {
  id: string
  title: string
  date?: string
  country?: string
  disambiguation?: string
  'artist-credit'?: { name: string; joinphrase?: string }[]
  'label-info'?: { 'catalog-number'?: string | null; label?: { name?: string } | null }[]
  'release-group'?: { id?: string; 'secondary-types'?: string[] }
  media?: { format?: string | null }[]
}

function formatOf(media: MbHit['media']): Format | null {
  const names = (media ?? []).map((m) => m.format ?? '')
  if (names.some((n) => /vinyl|shellac/i.test(n))) return 'vinyl'
  if (names.some((n) => /cd/i.test(n))) return 'cd'
  return null
}

function toPressing(r: MbHit, wantedCatalogNo?: string): Pressing {
  const infos = r['label-info'] ?? []
  // A release can carry several numbers; show the one that was asked for.
  const info =
    infos.find(
      (i) => wantedCatalogNo && bare(i['catalog-number'] ?? '') === bare(wantedCatalogNo),
    ) ?? infos[0]
  const catalogNo = info?.['catalog-number']?.trim() || null
  const label = [info?.label?.name, catalogNo].filter(Boolean).join(' ').slice(0, 300) || null
  const live = r['release-group']?.['secondary-types']?.includes('Live')
  return {
    releaseId: r.id,
    artist: (r['artist-credit'] ?? [])
      .map((c) => `${c.name}${c.joinphrase ?? ''}`)
      .join('')
      .trim(),
    title: r.title,
    groupId: r['release-group']?.id ?? null,
    pressYear: Number(r.date?.slice(0, 4)) || null,
    year: null,
    format: formatOf(r.media),
    edition: live ? 'live' : editionFromRecord(r.title, r.disambiguation),
    variant: r.disambiguation?.trim().slice(0, MAX_VARIANT) || null,
    label,
    catalogNo: catalogNo?.slice(0, 100) ?? null,
    country: r.country ?? null,
    // Not every pressing has a photo; Sleeve and the form both cope with a dead link.
    coverUrl: `https://coverartarchive.org/release/${r.id}/front-500`,
  }
}

/** A search that hangs on weak signal should end in a message, not a spinner. */
export async function getJson<T>(
  url: string,
  f: Fetch,
  headers: Record<string, string> = {},
): Promise<T> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 12_000)
  try {
    const res = await f(url, {
      headers: { Accept: 'application/json', ...headers },
      signal: abort.signal,
    })
    if (!res.ok)
      throw Object.assign(new Error(`Lookup failed: ${res.status}`), { status: res.status })
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

async function musicBrainz(query: string, f: Fetch): Promise<MbHit[]> {
  const url =
    'https://musicbrainz.org/ws/2/release/?' +
    new URLSearchParams({ query, fmt: 'json', limit: '50' })
  return (await getJson<{ releases?: MbHit[] }>(url, f)).releases ?? []
}

/**
 * The year the album first came out (ADR-055). A search result carries only its
 * own pressing's date, so this is one more question, a second after the search
 * (MusicBrainz allows one a second). Null when unknown or unreachable.
 */
export async function originalYear(
  groupId: string,
  f: Fetch = fetch,
  waitMs = 1100,
): Promise<number | null> {
  await new Promise((r) => setTimeout(r, waitMs))
  try {
    const group = await getJson<{ 'first-release-date'?: string }>(
      `https://musicbrainz.org/ws/2/release-group/${encodeURIComponent(groupId)}?fmt=json`,
      f,
    )
    return Number(group['first-release-date']?.slice(0, 4)) || null
  } catch {
    return null
  }
}

async function itunesByBarcode(code: string, f: Fetch): Promise<Pressing[]> {
  const url = 'https://itunes.apple.com/lookup?' + new URLSearchParams({ upc: code })
  const data = await getJson<{
    results?: {
      artistName?: string
      collectionName?: string
      releaseDate?: string
      artworkUrl100?: string
    }[]
  }>(url, f)
  return (data.results ?? [])
    .filter((r) => r.artistName && r.collectionName)
    .slice(0, 1)
    .map((r) => ({
      releaseId: null,
      artist: r.artistName!,
      title: r.collectionName!,
      groupId: null,
      pressYear: null,
      year: Number(r.releaseDate?.slice(0, 4)) || null,
      format: null,
      edition: detectEdition(r.collectionName!),
      variant: null,
      label: null,
      catalogNo: null,
      country: null,
      coverUrl: r.artworkUrl100 ? upscaleArtwork(r.artworkUrl100) : null,
    }))
}

/** The format already chosen on the form comes first; otherwise the source's order stands. */
export function sortFor(list: Pressing[], format: Format): Pressing[] {
  const rank = (p: Pressing) => (p.format === format ? 0 : p.format ? 1 : 2)
  return [...list].sort((a, b) => rank(a) - rank(b))
}

/**
 * Every pressing that carries this number. An empty list means a source
 * answered and has nothing; it throws when the search itself failed, so the
 * screen can say "try again" instead of "not found" (the ADR-052 lesson).
 */
export async function findPressings(
  code: SleeveCode,
  format: Format = 'vinyl',
  f: Fetch = fetch,
): Promise<Pressing[]> {
  if (code.kind === 'discogs') return []
  if (code.kind === 'catalog') {
    const clean = code.value.replace(/["\\]/g, ' ').trim()
    // Printed "SD 3-500", catalogued "SD3-500" or "SD 3500": ask for the usual spellings…
    const spellings = [
      ...new Set([
        clean,
        clean.replace(/\s+/g, ''),
        clean.replace(/[\s-]+/g, ''),
        clean.replace(/[\s-]+/g, ' '),
      ]),
    ]
    const hits = await musicBrainz(spellings.map((s) => `catno:"${s}"`).join(' OR '), f)
    // …and keep only the ones that really are that number.
    const exact = hits.filter((r) =>
      (r['label-info'] ?? []).some((i) => bare(i['catalog-number'] ?? '') === bare(clean)),
    )
    return sortFor(
      exact.map((r) => toPressing(r, clean)),
      format,
    )
  }

  let failed: unknown = null
  try {
    const query = barcodeForms(code.value)
      .map((c) => `barcode:${c}`)
      .join(' OR ')
    const hits = await musicBrainz(query, f)
    if (hits.length) {
      return sortFor(
        hits.map((r) => toPressing(r)),
        format,
      )
    }
  } catch (err) {
    failed = err
  }
  const backup = await itunesByBarcode(code.value, f)
  if (!backup.length && failed) throw failed
  return backup
}

/** "Vinyl · US · 1970 · Cotillion SD 3-500": how one pressing differs from the next. */
export function pressingLine(p: Pressing): string {
  const format = p.format === 'vinyl' ? 'Vinyl' : p.format === 'cd' ? 'CD' : null
  return [format, p.country, p.pressYear ?? p.year, p.label, p.variant].filter(Boolean).join(' · ')
}
