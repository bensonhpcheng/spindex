import { useMemo, useSyncExternalStore } from 'react'
import { MAX_VARIANT, editionFromRecord } from './records'
import type { Format } from './records'
import { bare, barcodeForms, findPressings, getJson, originalYear, sortFor } from './releaseLookup'
import type { Pressing, SleeveCode } from './releaseLookup'
import { MAX_TRACKS, VARIOUS, cleanArtist } from './tracklist'
import type { Track } from './tracklist'

/**
 * ADR-056: Discogs as the first source for a scanned or typed code. Its API
 * answers a browser directly, but only with a personal access token. The token
 * can act on the owner's Discogs account, so it lives in this browser's storage
 * and, for someone signed in, under their own login (ADR-071): never in the
 * code, never in the shared collection.
 */

const STORE = 'spindex.discogs'
const API = 'https://api.discogs.com'

type Fetch = typeof fetch

export interface DiscogsLogin {
  token: string
  username: string
  /** ADR-071: also kept under the person's own login, for their other devices. */
  everywhere?: boolean
}

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())
const stored = () => localStorage.getItem(STORE)

/** The login as it is now, also when it arrives from another device. */
export function useDiscogs(): DiscogsLogin | null {
  const raw = useSyncExternalStore((l) => {
    listeners.add(l)
    return () => void listeners.delete(l)
  }, stored)
  // `raw` is what discogsLogin reads.
  return useMemo(discogsLogin, [raw])
}

export function keepDiscogs(login: DiscogsLogin): void {
  localStorage.setItem(STORE, JSON.stringify(login))
  changed()
}

export function discogsLogin(): DiscogsLogin | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? 'null') as DiscogsLogin | null
    return v?.token ? v : null
  } catch {
    return null
  }
}

export function disconnectDiscogs(): void {
  localStorage.removeItem(STORE)
  changed()
}

/** Discogs no longer accepts the token (it was replaced or removed). */
export class DiscogsRejected extends Error {}
/** A Discogs link was pasted, but this device has no token to open it with. */
export class DiscogsNeeded extends Error {}

async function ask<T>(path: string, token: string, f: Fetch): Promise<T> {
  try {
    return await getJson<T>(`${API}${path}`, f, { Authorization: `Discogs token=${token}` })
  } catch (err) {
    if ((err as { status?: number }).status === 401) throw new DiscogsRejected('Token refused')
    throw err
  }
}

/** Checks the token with Discogs before keeping it. */
export async function connectDiscogs(raw: string, f: Fetch = fetch): Promise<DiscogsLogin> {
  const token = raw.trim()
  if (!/^[A-Za-z0-9]{20,100}$/.test(token)) throw new DiscogsRejected('Not a token')
  const { username } = await ask<{ username: string }>('/oauth/identity', token, f)
  const login = { token, username }
  keepDiscogs(login)
  return login
}

interface DgArtist {
  name: string
  anv?: string
  join?: string
}
interface DgFormat {
  name?: string
  qty?: string
  text?: string
  descriptions?: string[]
}
interface DgHit {
  id: number
  master_id?: number | null
  title: string
  year?: string | null
  country?: string | null
  catno?: string
  label?: string[]
  formats?: DgFormat[]
  barcode?: string[]
  thumb?: string
  cover_image?: string
}
interface DgTrack {
  position?: string
  type_?: string
  title: string
  duration?: string
  artists?: DgArtist[]
  sub_tracks?: DgTrack[]
}
export interface DgRelease {
  id: number
  master_id?: number | null
  title: string
  year?: number
  country?: string
  artists?: DgArtist[]
  labels?: { name: string; catno?: string }[]
  formats?: DgFormat[]
  genres?: string[]
  images?: { type?: string; uri?: string }[]
  released_formatted?: string
  identifiers?: { type?: string; value?: string; description?: string }[]
  companies?: { name?: string; entity_type_name?: string }[]
  notes?: string
  tracklist?: DgTrack[]
}

/** "Benny Sings, Cola Boyy & Mocky": names as printed on the sleeve, joined as Discogs joins them. */
export function artistLine(artists: readonly DgArtist[] = []): string {
  const line = artists
    .map((a, i) => {
      const name = cleanArtist(a.anv || a.name)
      if (i === artists.length - 1) return name
      const join = a.join?.trim() || ','
      return join === ',' ? `${name}, ` : `${name} ${join} `
    })
    .join('')
    .trim()
  return /^various$/i.test(line) ? VARIOUS : line
}

function formatOf(formats: readonly DgFormat[] = []): Format | null {
  const names = formats.map((f) => f.name ?? '')
  if (names.some((n) => /vinyl|shellac|lathe cut|flexi/i.test(n))) return 'vinyl'
  if (names.some((n) => /^(cd|cdr|sacd|hybrid)/i.test(n))) return 'cd'
  return null
}

/** "2×Vinyl, LP, Album, Reissue". The free text, mostly the color, is in `variant`. */
function formatLine(formats: readonly DgFormat[] = []): string | null {
  const line = formats
    .map((f) =>
      [Number(f.qty) > 1 ? `${f.qty}×${f.name ?? ''}` : f.name, ...(f.descriptions ?? [])]
        .filter(Boolean)
        .join(', '),
    )
    .join(' + ')
  return line.slice(0, 200) || null
}

/** Descriptions worth keeping as edition details; "LP", "Album", "Stereo" say nothing new. */
const TELLING =
  /^(numbered|record store day|club edition|promo|mono|quadraphonic|picture disc|test pressing|unofficial release|etched)$/i

function editionOf(title: string, formats: readonly DgFormat[] = []) {
  const texts = formats.map((f) => f.text?.trim() ?? '').filter(Boolean)
  const words = formats.flatMap((f) => f.descriptions ?? [])
  const variant = [...new Set([...texts, ...words.filter((w) => TELLING.test(w))])].join(', ')
  return {
    edition: editionFromRecord(title, [...texts, ...words].join(' ')),
    variant: variant.slice(0, MAX_VARIANT) || null,
  }
}

const numbers = (catno: string | undefined) => (catno ?? '').split(',').map((c) => c.trim())

function labelLine(name: string | undefined, catno: string | null): string | null {
  const parts = [name && cleanArtist(name), catno].filter(Boolean)
  return parts.join(' ').slice(0, 300) || null
}

/** "The Lanterns (2) - Night Garden" → its two halves, artist tidied. */
export function splitTitle(line: string): { artist: string; title: string } {
  const cut = line.indexOf(' - ')
  if (cut < 0) return { artist: '', title: line }
  return { artist: artistLine([{ name: line.slice(0, cut) }]), title: line.slice(cut + 3) }
}

function fromHit(h: DgHit, wanted?: string): Pressing {
  // A search result has one line, "Artist - Title"; the full release has them apart.
  const { artist, title } = splitTitle(h.title)
  const all = numbers(h.catno)
  const found = (wanted && all.find((c) => bare(c) === bare(wanted))) || all[0]
  const catalogNo = found && !/^none$/i.test(found) ? found.slice(0, 100) : null
  return {
    releaseId: null,
    groupId: null,
    discogsId: h.id,
    masterId: h.master_id || null,
    artist,
    title,
    pressYear: Number(h.year) || null,
    year: null,
    format: formatOf(h.formats),
    ...editionOf(title, h.formats),
    label: labelLine(h.label?.[0], catalogNo),
    catalogNo,
    country: h.country || null,
    coverUrl: h.thumb || null,
    bigCover: h.cover_image || null,
    formatLine: formatLine(h.formats),
  }
}

const millis = (d: string | undefined) => {
  const parts = (d ?? '').split(':').map(Number)
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null
  return parts.reduce((t, n) => t * 60 + n, 0) * 1000 || null
}

export function tracksFromDiscogs(list: readonly DgTrack[] = [], albumArtist = ''): Track[] {
  const out: Track[] = []
  const add = (t: DgTrack) => {
    if (t.type_ === 'heading' || !t.title?.trim()) return
    // A medley or suite: its parts, when they have positions of their own.
    if (t.sub_tracks?.length && !t.position) return t.sub_tracks.forEach(add)
    const artist = artistLine(t.artists)
    out.push({
      pos: t.position?.trim().replace(/^CD(?=\d+-)/i, '') || String(out.length + 1),
      title: t.title.trim().slice(0, 300),
      artist: artist && artist !== albumArtist ? artist.slice(0, 200) : null,
      ms: millis(t.duration),
    })
  }
  list.forEach(add)
  return out.slice(0, MAX_TRACKS)
}

export function fromRelease(r: DgRelease, wanted?: string): Pressing {
  const artist = artistLine(r.artists)
  const label =
    r.labels?.find((l) => wanted && bare(l.catno ?? '') === bare(wanted)) ?? r.labels?.[0]
  const catalogNo =
    label?.catno && !/^none$/i.test(label.catno) ? label.catno.trim().slice(0, 100) : null
  const pressYear = r.year || null
  const image = r.images?.find((i) => i.type === 'primary') ?? r.images?.[0]
  return {
    releaseId: null,
    groupId: null,
    discogsId: r.id,
    masterId: r.master_id || null,
    artist,
    title: r.title,
    pressYear,
    // No "master" means this is the only version there is: its year is the album's.
    year: r.master_id ? null : pressYear,
    format: formatOf(r.formats),
    ...editionOf(r.title, r.formats),
    label: labelLine(label?.name, catalogNo),
    catalogNo,
    country: r.country || null,
    coverUrl: image?.uri || null,
    genres: r.genres?.slice(0, 20),
    tracks: tracksFromDiscogs(r.tracklist, artist),
  }
}

async function searchDiscogs(
  code: SleeveCode,
  format: Format,
  token: string,
  f: Fetch,
): Promise<Pressing[]> {
  if (code.kind === 'discogs') {
    return [fromRelease(await ask<DgRelease>(`/releases/${code.value}`, token, f))]
  }
  const search = async (params: Record<string, string>) =>
    (
      await ask<{ results?: DgHit[] }>(
        `/database/search?${new URLSearchParams({ ...params, type: 'release', per_page: '100' })}`,
        token,
        f,
      )
    ).results ?? []

  if (code.kind === 'catalog') {
    // Discogs matches loosely ("SD-35003" for "SD 3-500"); keep the real ones.
    const hits = (await search({ catno: code.value })).filter((h) =>
      numbers(h.catno).some((c) => bare(c) === bare(code.value)),
    )
    return sortFor(
      hits.map((h) => fromHit(h, code.value)),
      format,
    )
  }
  for (const barcode of barcodeForms(code.value)) {
    const hits = await search({ barcode })
    if (hits.length)
      return sortFor(
        hits.map((h) => fromHit(h)),
        format,
      )
  }
  return []
}

/**
 * Discogs first when this device is connected, then MusicBrainz and iTunes. As
 * before, an empty list means the sources answered; a failed search throws.
 */
export async function searchPressings(
  code: SleeveCode,
  format: Format = 'vinyl',
  f: Fetch = fetch,
): Promise<{ list: Pressing[]; rejected: boolean }> {
  const login = discogsLogin()
  if (code.kind === 'discogs' && !login) throw new DiscogsNeeded()
  let failed: unknown = null
  if (login) {
    try {
      const list = await searchDiscogs(code, format, login.token, f)
      if (list.length) return { list, rejected: false }
    } catch (err) {
      if (code.kind === 'discogs') throw err
      failed = err
    }
  }
  const list = await findPressings(code, format, f)
  const rejected = failed instanceof DiscogsRejected
  if (!list.length && failed && !rejected) throw failed
  return { list, rejected }
}

/** ADR-075: what tells one pressing from the next, beyond what a search shows. */
export interface PressingDetails {
  photos: string[]
  /** "12 Mar 2016", when more than the year is known. */
  released: string | null
  pressedBy: string | null
  /** What's scratched or stamped in by the label, with the side when given. */
  runouts: string[]
  notes: string | null
}

/** Read while choosing, so the one chosen isn't asked for again. Gone when the app closes. */
const releases = new Map<number, DgRelease>()
const MAX_KEPT = 100

export function detailsOf(r: DgRelease): PressingDetails {
  const plant = (r.companies ?? []).filter((c) =>
    /^pressed (by|at)$/i.test(c.entity_type_name ?? ''),
  )
  return {
    photos: (r.images ?? []).flatMap((i) => (i.uri ? [i.uri] : [])).slice(0, 12),
    released: r.released_formatted?.trim() || null,
    pressedBy: [...new Set(plant.map((c) => cleanArtist(c.name ?? '')))].join(', ') || null,
    runouts: (r.identifiers ?? [])
      .filter((i) => /matrix|runout/i.test(i.type ?? '') && i.value)
      .map((i) => (i.description ? `${i.description}: ${i.value}` : i.value!))
      .slice(0, 12),
    notes: r.notes?.trim().slice(0, 1500) || null,
  }
}

export const detailsKept = (p: Pressing): PressingDetails | null => {
  const r = p.discogsId ? releases.get(p.discogsId) : undefined
  return r ? detailsOf(r) : null
}

/** Null when there is nowhere to ask: not a Discogs match, or not connected. */
export async function readDetails(p: Pressing, f: Fetch = fetch): Promise<PressingDetails | null> {
  const login = discogsLogin()
  if (!p.discogsId || !login) return null
  const kept = detailsKept(p)
  if (kept) return kept
  const release = await ask<DgRelease>(`/releases/${p.discogsId}`, login.token, f)
  if (releases.size >= MAX_KEPT) releases.delete(releases.keys().next().value!)
  releases.set(p.discogsId, release)
  return detailsOf(release)
}

/** The chosen search result in full: tracklist, genres and large cover. Falls back to what we had. */
export async function completePressing(p: Pressing, f: Fetch = fetch): Promise<Pressing> {
  const login = discogsLogin()
  if (!p.discogsId || p.tracks || !login) return p
  try {
    const release =
      releases.get(p.discogsId) ??
      (await ask<DgRelease>(`/releases/${p.discogsId}`, login.token, f))
    return fromRelease(release, p.catalogNo ?? undefined)
  } catch {
    return p
  }
}

/** One question to Discogs with this device's token. */
export async function askDiscogs<T>(path: string, f: Fetch = fetch): Promise<T> {
  const login = discogsLogin()
  if (!login) throw new DiscogsNeeded()
  return ask<T>(path, login.token, f)
}

/** The album's first release, from whichever source the match came from (ADR-055). */
export async function firstYear(p: Pressing): Promise<number | null> {
  if (p.year) return p.year
  if (p.masterId) return masterYear(p.masterId)
  return p.groupId ? originalYear(p.groupId) : null
}

/** The year on Discogs' "master": the album itself, across all its versions. */
export async function masterYear(id: number, f: Fetch = fetch): Promise<number | null> {
  const login = discogsLogin()
  if (!login) return null
  try {
    return (await ask<{ year?: number }>(`/masters/${id}`, login.token, f)).year || null
  } catch {
    return null
  }
}

export const discogsUrl = (id: number | string) => `https://www.discogs.com/release/${id}`
