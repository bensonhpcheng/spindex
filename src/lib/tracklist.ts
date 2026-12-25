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

/** "A1", "A2b" and "A2.1" → "Side A", "2-4" → "Disc 2", "5" → null. */
export function groupLabel(pos: string): string | null {
  const side = pos.match(/^([A-Z])(?:\d+(?:\.?[a-z\d]+)?)?$/i)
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

/** "Artist – Title": any spaced dash, or Discogs' "Artist– Title" (en/em dash, space after). */
const ARTIST_DASH = /\s*[–—]\s+|\s+-\s+/
/** Only the typographic dash: strong enough evidence of "Artist – Title" on its own. */
const STRONG_DASH = /\s*[–—]\s+/

/**
 * Strips quotes around a title, even an unclosed one ("“Help Me"). Single
 * quotes go only when they wrap the whole thing, so Roc 'C' and L'Trimm stay.
 */
const unquote = (s: string) => {
  let t = s.trim()
  const single = /^['‘’]/.test(t) && /['‘’]$/.test(t)
  t = t.replace(/^["“”„«»]+|["“”„«»]+$/g, '').trim()
  if (single) t = t.slice(1, -1).trim()
  return t
}

/** Discogs marks name variants with * and same-name artists with (2), (12)… */
export const cleanArtist = (s: string) =>
  unquote(s.replace(/[–—-]\s*$/, ''))
    .replace(/\*+/g, '')
    .replace(/\s*\(\d+\)/g, '')
    .trim()

const WORD_NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']

/** "Side One", "\"Side 2\"", "Side C:", "B:", "Disc 2", "CD 1" → where the next tracks are. */
export function readHeader(line: string): { side: string } | { disc: number } | null {
  const l = unquote(line.replace(/:$/, '').trim()).replace(/:$/, '').trim()
  const bare = line.trim().match(/^([A-H])\s*:$/i)
  if (bare) return { side: bare[1].toUpperCase() }
  const m = l.match(
    /^(side|disc|disk|cd|record|lp)\s+([a-h]|\d{1,2}|one|two|three|four|five|six|seven|eight)$/i,
  )
  if (!m) return null
  const raw = m[2].toLowerCase()
  const num = /^\d+$/.test(raw) ? Number(raw) : WORD_NUMBERS.indexOf(raw) + 1 || null
  if (/^side$/i.test(m[1])) {
    if (num) return num <= 8 ? { side: String.fromCharCode(64 + num) } : null
    return { side: raw.toUpperCase() }
  }
  return num ? { disc: num } : { disc: raw.charCodeAt(0) - 96 }
}

/** Musician and production credits that Discogs prints under a track. */
const CREDIT =
  /^(written[- ]by|lyrics by|music by|composed by|arranged by|producer|co-producer|produced by|engineer|mixed by|mastered by|remix|edited by|recorded by|featuring|vocals|lead vocals|backing vocals|guitar|bass|drums|keyboards|piano|organ|percussion|saxophone|trumpet|strings|performer)\b[^–—]*[–—]/i

/** A position printed on its own (one Discogs table cell per line). */
const POS_ONLY = /^([A-H]\d{1,2}[a-z]?|\d{1,2}-\d{1,3}|CD\d+-\d+|\d{1,3})\.?$/i
const TIME_ONLY = /^\(?\d{1,2}:[0-5]\d\)?$/

/**
 * Tidies pasted text into one line per track or header: editor line numbers,
 * tabs, credit lines and Discogs' one-cell-per-line copies are all undone.
 */
export function normalizeTracklistLines(text: string): string[] {
  let lines = text
    // Copied as rich text, Discogs names arrive as links: "[Eamon](https://…)" or
    // "Eamon <https://…>". Keep the name, drop the address.
    .replace(/\[([^\]\n]*)\]\((?:https?:)?[^)\s]*\)/g, '$1')
    .replace(/\s*<https?:[^>\s]*>/g, '')
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/\t+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim(),
    )
    .filter(Boolean)

  // Line numbers added by an editor ("1 \"Side One\"", "2 Jefferson Airplane – …"):
  // every line numbered 1, 2, 3… and at least one numbered line is a side header.
  const numbered = lines.map((l) => l.match(/^(\d{1,4})[.)]?\s+(.*)$/))
  if (
    numbered.every((m, i) => m && Number(m[1]) === i + 1) &&
    numbered.some((m) => m && readHeader(m[2]))
  ) {
    lines = numbered.map((m) => m![2])
  }

  lines = lines.filter((l) => !CREDIT.test(l))

  // Discogs copies each cell on its own line: join a position with what follows it.
  if (lines.filter((l) => POS_ONLY.test(l)).length >= 2) {
    const out: string[] = []
    let group: string[] | null = null
    for (const l of lines) {
      if (POS_ONLY.test(l) || readHeader(l)) {
        if (group) out.push(group.join(' '))
        group = readHeader(l) && !POS_ONLY.test(l) ? null : [l.replace(/\.$/, '')]
        if (!group) out.push(l)
      } else if (group) {
        group.push(l)
      } else {
        out.push(l)
      }
    }
    if (group) out.push(group.join(' '))
    lines = out
  }
  return lines
}

/**
 * One track per line. Understands, in any mix:
 *   "Side B" / "B:" / "\"Side Two\"" / "Disc 2" → the next tracks are B1, B2… (or 2-1…)
 *   "A1 Purple Haze"           → position from the line (also A1a, 1-3, CD2-4)
 *   "1. Purple Haze"           → numbered
 *   "Jimi Hendrix – “Purple Haze”" (compilations) → per-track artist, quotes removed
 *   "… 3:45" or "… (3:45)"     → duration
 *   A Discogs copy (one cell per line, "Artist*– Title", "(12)" name numbers,
 *   credit lines) and editor line numbers in front of everything.
 * A single-artist record still keeps a per-track artist when most lines are
 * clearly "Artist – Title" by different artists.
 */
export function parseTracklist(text: string, various: boolean): Track[] {
  const rows: { pos: string; body: string; ms: number | null }[] = []
  let side: string | null = null
  let disc: number | null = null
  let n = 0
  for (let line of normalizeTracklistLines(text)) {
    const header = readHeader(line)
    if (header) {
      if ('side' in header) side = header.side
      else {
        disc = header.disc
        side = null
      }
      n = 0
      continue
    }

    if (TIME_ONLY.test(line)) {
      const last = rows[rows.length - 1]
      const [m, sec] = line.replace(/[()]/g, '').split(':').map(Number)
      if (last && last.ms === null) last.ms = (m * 60 + sec) * 1000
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
    const printedRaw = line.match(/^([A-H]\d{1,2}[a-z]?|CD\d+-\d+|\d{1,2}-\d{1,3})[.):]?\s+/i)
    const printed =
      printedRaw && !/^[–—-]/.test(line.slice(printedRaw[0].length)) ? printedRaw : null
    const numberedRow = line.match(/^(\d{1,3})[.):]?\s+/)
    if (printed) {
      const p = printed[1].replace(/^CD/i, '')
      pos = /^[a-h]/i.test(p) ? p[0].toUpperCase() + p.slice(1) : p
      line = line.slice(printed[0].length)
      const s = pos.match(/^([A-Z])(\d+)/)
      if (s) {
        side = s[1]
        n = Number(s[2])
      }
    } else if (numberedRow) {
      n = Number(numberedRow[1])
      pos = side ? `${side}${n}` : disc ? `${disc}-${n}` : String(n)
      line = line.slice(numberedRow[0].length)
    } else {
      n++
      pos = side ? `${side}${n}` : disc ? `${disc}-${n}` : String(rows.length + 1)
    }
    if (line.trim()) rows.push({ pos, body: line.trim(), ms })
    if (rows.length >= MAX_TRACKS) break
  }

  // Per-track artists: always on a compilation; on any other record only when
  // the paste is plainly "Artist – Title" by several artists (a Discogs copy).
  const strong = rows.filter((r) => STRONG_DASH.test(r.body))
  const lefts = new Set(strong.map((r) => cleanArtist(r.body.split(STRONG_DASH)[0]).toLowerCase()))
  const splitArtists =
    various || (rows.length >= 2 && strong.length >= rows.length * 0.75 && lefts.size >= 2)

  return rows.map(({ pos, body, ms }) => {
    let artist: string | null = null
    let title = body
    const dash = splitArtists ? body.match(various ? ARTIST_DASH : STRONG_DASH) : null
    if (dash && dash.index! > 0) {
      artist = cleanArtist(body.slice(0, dash.index))
      title = body.slice(dash.index! + dash[0].length)
    }
    return {
      pos,
      title: unquote(title).slice(0, 300) || title.slice(0, 300),
      artist: artist ? artist.slice(0, 200) : null,
      ms,
    }
  })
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

/** The tracklist of one exact pressing (ADR-054: the one that was scanned). */
export async function tracksForRelease(id: string, f: Fetch = fetch): Promise<Track[] | null> {
  const res = await f(
    `https://musicbrainz.org/ws/2/release/${encodeURIComponent(id)}?` +
      new URLSearchParams({ inc: 'recordings artist-credits', fmt: 'json' }),
    { headers: { Accept: 'application/json' } },
  )
  if (!res.ok) throw new Error(`MusicBrainz lookup failed: ${res.status}`)
  const tracks = tracksFromMusicBrainz((await res.json()) as MbRelease)
  return tracks.length ? tracks : null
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
  return tracksForRelease(hit.id, f)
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
