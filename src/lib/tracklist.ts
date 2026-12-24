import { matchKey } from './records'
import type { Format } from './records'

/**
 * Tracklists (ADR-047). Stored on the record as `tracks`. Found automatically
 * (MusicBrainz first: it knows vinyl side numbering like A1/B2, then iTunes)
 * or typed in, one track per line.
 */

export interface Track {
  /** Position as printed: "A1", "B3", "1", "2-4" (disc 2, track 4). */
  pos: string
  title: string
  /** Only when it differs from the record's artist: compilations, guest credits. */
  artist: string | null
  ms: number | null
}

export const MAX_TRACKS = 150
export const VARIOUS = 'Various Artists'

export function isVarious(artist: string): boolean {
  return ['various artists', 'various', 'va', 'v a', 'verschiedene', 'vários artistas'].includes(
    matchKey(artist),
  )
}

// ── Display ──────────────────────────────────────────────────────────────────

export function duration(ms: number | null): string {
  if (!ms || ms < 0) return ''
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "A1" → "Side A", "2-4" → "Disc 2", "5" → null. */
export function groupLabel(pos: string): string | null {
  const side = pos.match(/^([A-Z])\d*$/i)
  if (side) return `Side ${side[1].toUpperCase()}`
  const disc = pos.match(/^(\d+)-\d+$/)
  if (disc) return `Disc ${disc[1]}`
  return null
}

/** Consecutive tracks grouped by side or disc, in order. */
export function groupTracks(tracks: readonly Track[]): { label: string | null; tracks: Track[] }[] {
  const groups: { label: string | null; tracks: Track[] }[] = []
  for (const t of tracks) {
    const label = groupLabel(t.pos)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.tracks.push(t)
    else groups.push({ label, tracks: [t] })
  }
  return groups
}

export function totalMs(tracks: readonly Track[]): number {
  return tracks.reduce((sum, t) => sum + (t.ms ?? 0), 0)
}

// ── Typing a tracklist ───────────────────────────────────────────────────────

const DASH = /\s+[–—-]\s+/

/**
 * One track per line. Understands, in any mix:
 *   "Side B" / "B:"            → the next tracks are B1, B2…
 *   "A1 Purple Haze"           → position from the line
 *   "1. Purple Haze"           → numbered
 *   "Jimi Hendrix – Purple Haze" (compilations) → per-track artist
 *   "… 3:45" or "… (3:45)"     → duration
 */
export function parseTracklist(text: string, various: boolean): Track[] {
  const tracks: Track[] = []
  let side: string | null = null
  let n = 0
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (!line) continue
    const sideHeader = line.match(/^(?:side\s+)?([A-Z])\s*:?$/i)
    if (sideHeader && (/^side/i.test(line) || line.endsWith(':'))) {
      side = sideHeader[1].toUpperCase()
      n = 0
      continue
    }

    let ms: number | null = null
    const time = line.match(/\s*\(?(\d{1,2}):([0-5]\d)\)?$/)
    if (time) {
      ms = (Number(time[1]) * 60 + Number(time[2])) * 1000
      line = line.slice(0, time.index).trim()
    }

    let pos: string
    // "U2 – One" is an artist, not side U track 2: a position is never followed by a dash.
    const printedRaw = line.match(/^([A-Z]\d{1,2}|\d{1,2}-\d{1,2})[.):]?\s+/i)
    const printed =
      printedRaw && !/^[–—-]/.test(line.slice(printedRaw[0].length)) ? printedRaw : null
    const numbered = line.match(/^(\d{1,3})[.):]?\s+/)
    if (printed) {
      pos = printed[1].toUpperCase()
      line = line.slice(printed[0].length)
      const s = pos.match(/^([A-Z])(\d+)$/)
      if (s) {
        side = s[1]
        n = Number(s[2])
      }
    } else if (numbered) {
      n = Number(numbered[1])
      pos = side ? `${side}${n}` : String(n)
      line = line.slice(numbered[0].length)
    } else {
      n++
      pos = side ? `${side}${n}` : String(tracks.length + 1)
    }

    let artist: string | null = null
    let title = line
    if (various) {
      const parts = line.split(DASH)
      if (parts.length >= 2) {
        artist = parts[0].trim()
        title = parts.slice(1).join(' - ').trim()
      }
    }
    if (!title) continue
    tracks.push({ pos, title: title.slice(0, 300), artist: artist?.slice(0, 200) ?? null, ms })
    if (tracks.length >= MAX_TRACKS) break
  }
  return tracks
}

/** The editable text for a stored tracklist; parseTracklist reads it back unchanged. */
export function tracklistText(tracks: readonly Track[], various: boolean): string {
  const lines: string[] = []
  for (const t of tracks) {
    const who = various && t.artist ? `${t.artist} – ` : ''
    const time = t.ms ? ` ${duration(t.ms)}` : ''
    lines.push(`${t.pos} ${who}${t.title}${time}`)
  }
  return lines.join('\n')
}

// ── Finding a tracklist ──────────────────────────────────────────────────────

type Fetch = typeof fetch

interface MbCredit {
  name: string
  joinphrase?: string
}
interface MbTrack {
  number?: string
  position?: number
  title: string
  length?: number | null
  'artist-credit'?: MbCredit[]
}
interface MbMedium {
  position?: number
  format?: string
  tracks?: MbTrack[]
}
interface MbRelease {
  id: string
  title: string
  score?: number
  'artist-credit'?: MbCredit[]
  media?: MbMedium[]
}

const creditName = (c: MbCredit[] | undefined) =>
  c
    ? c
        .map((x) => `${x.name}${x.joinphrase ?? ''}`)
        .join('')
        .trim()
    : ''

/** MusicBrainz format names for a search. */
const MB_FORMAT: Partial<Record<Format, string>> = { vinyl: 'vinyl', cd: 'cd' }

/** Turns one MusicBrainz release into a tracklist. Vinyl numbers ("A1") are kept as printed. */
export function tracksFromMusicBrainz(release: MbRelease): Track[] {
  const albumArtist = matchKey(creditName(release['artist-credit']))
  const media = release.media ?? []
  const multiDisc = media.length > 1
  const out: Track[] = []
  for (const medium of media) {
    for (const t of medium.tracks ?? []) {
      const printed = t.number?.trim() ?? ''
      const pos = /^[A-Z]\d+$/i.test(printed)
        ? printed.toUpperCase()
        : multiDisc
          ? `${medium.position ?? 1}-${t.position ?? (Number(printed) || out.length + 1)}`
          : String(t.position ?? (Number(printed) || out.length + 1))
      const credit = creditName(t['artist-credit'])
      out.push({
        pos,
        title: t.title,
        artist: credit && matchKey(credit) !== albumArtist ? credit : null,
        ms: t.length ?? null,
      })
    }
  }
  return out.slice(0, MAX_TRACKS)
}

const sameAlbum = (a: string, b: string) => {
  const x = matchKey(a)
  const y = matchKey(b)
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `)
}

export async function fromMusicBrainz(
  artist: string,
  title: string,
  format: Format,
  f: Fetch = fetch,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<Track[] | null> {
  const q = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`
  const terms = [`release:${q(title)}`, `artist:${q(isVarious(artist) ? VARIOUS : artist)}`]
  if (MB_FORMAT[format]) terms.push(`format:${MB_FORMAT[format]}`)
  const search = await f(
    'https://musicbrainz.org/ws/2/release/?' +
      new URLSearchParams({ query: terms.join(' AND '), fmt: 'json', limit: '5' }),
    { headers: { Accept: 'application/json' } },
  )
  if (!search.ok) throw new Error(`MusicBrainz search failed: ${search.status}`)
  const found = ((await search.json()) as { releases?: MbRelease[] }).releases ?? []
  const hit = found.find((r) => (r.score ?? 100) >= 80 && sameAlbum(r.title, title))
  if (!hit) return null
  await wait(1100) // MusicBrainz asks for at most one request a second
  const res = await f(
    `https://musicbrainz.org/ws/2/release/${hit.id}?` +
      new URLSearchParams({ inc: 'recordings artist-credits', fmt: 'json' }),
    { headers: { Accept: 'application/json' } },
  )
  if (!res.ok) throw new Error(`MusicBrainz lookup failed: ${res.status}`)
  const tracks = tracksFromMusicBrainz((await res.json()) as MbRelease)
  return tracks.length ? tracks : null
}

interface ItunesItem {
  wrapperType?: string
  kind?: string
  collectionId?: number
  collectionName?: string
  artistName?: string
  trackName?: string
  trackNumber?: number
  discNumber?: number
  discCount?: number
  trackTimeMillis?: number
}

export async function fromItunes(
  artist: string,
  title: string,
  f: Fetch = fetch,
): Promise<Track[] | null> {
  const term = isVarious(artist) ? title : `${artist} ${title}`
  const search = await f(
    'https://itunes.apple.com/search?' +
      new URLSearchParams({ term, entity: 'album', media: 'music', limit: '10' }),
  )
  if (!search.ok) throw new Error(`iTunes search failed: ${search.status}`)
  const albums = ((await search.json()) as { results?: ItunesItem[] }).results ?? []
  const hit = albums.find(
    (a) =>
      a.collectionId &&
      a.collectionName &&
      sameAlbum(a.collectionName.replace(/\s*[([].*?[)\]]/g, ''), title) &&
      (isVarious(artist) ? true : matchKey(a.artistName ?? '') === matchKey(artist)),
  )
  if (!hit) return null
  const res = await f(
    'https://itunes.apple.com/lookup?' +
      new URLSearchParams({ id: String(hit.collectionId), entity: 'song', limit: '200' }),
  )
  if (!res.ok) throw new Error(`iTunes lookup failed: ${res.status}`)
  const items = ((await res.json()) as { results?: ItunesItem[] }).results ?? []
  const songs = items
    .filter((i) => i.wrapperType === 'track' && i.trackName)
    .sort(
      (a, b) =>
        (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.trackNumber ?? 0) - (b.trackNumber ?? 0),
    )
  const multiDisc = songs.some((s) => (s.discNumber ?? 1) > 1)
  const albumArtist = matchKey(hit.artistName ?? artist)
  const tracks = songs.map((s, i) => ({
    pos: multiDisc
      ? `${s.discNumber ?? 1}-${s.trackNumber ?? i + 1}`
      : String(s.trackNumber ?? i + 1),
    title: s.trackName!,
    artist: s.artistName && matchKey(s.artistName) !== albumArtist ? s.artistName : null,
    ms: s.trackTimeMillis ?? null,
  }))
  return tracks.length ? tracks.slice(0, MAX_TRACKS) : null
}

/** MusicBrainz (vinyl side numbers), then iTunes. Null when neither knows the album. */
export async function findTracklist(
  artist: string,
  title: string,
  format: Format,
  f: Fetch = fetch,
  wait?: (ms: number) => Promise<void>,
): Promise<Track[] | null> {
  try {
    const mb = await fromMusicBrainz(artist, title, format, f, wait)
    if (mb) return mb
  } catch {
    // fall through to iTunes
  }
  try {
    return await fromItunes(artist, title, f)
  } catch {
    return null
  }
}
