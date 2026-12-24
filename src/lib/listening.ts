import { coreTitle, matchKey } from './records'
import type { CollectionRecord } from './records'

/**
 * Spotify data export → listening summary → insights (T-19, T-20, ADR-036).
 *
 * Everything here runs on the device. Only the ListeningSummary — totals per
 * album and artist, no timestamps per play — is written to Firestore.
 *
 * Two export kinds exist:
 *  - Account data: StreamingHistory_music_*.json has artist + track but NO
 *    album, covering the last year. Albums are recovered by joining against
 *    the liked songs in YourLibrary.json, which do carry the album.
 *  - Extended streaming history: Streaming_History_Audio_*.json has the album
 *    on every play and covers the whole account lifetime.
 */

/** Spotify's own threshold for a play that counts. */
export const MIN_PLAY_MS = 30_000
export const MAX_ALBUMS = 300
export const MAX_ARTISTS = 1000
export const MAX_SAVED = 500

export interface Play {
  artist: string
  track: string
  album: string | null
  ms: number
  at: string
}

export interface Library {
  tracks: { artist: string; album: string; track: string }[]
  albums: { artist: string; album: string }[]
}

export interface AlbumTotal {
  artist: string
  album: string
  ms: number
  plays: number
  tracks: number
}

export interface ArtistTotal {
  artist: string
  ms: number
  plays: number
}

export interface ListeningSummary {
  source: 'account-data' | 'extended'
  periodStart: string
  periodEnd: string
  totalMs: number
  plays: number
  /** Share of listening time that could be tied to an album (0–1). */
  albumCoverage: number
  albums: AlbumTotal[]
  artists: ArtistTotal[]
  savedAlbums: { artist: string; album: string }[]
}

/** The export files this reads. Everything else in the zip is ignored, unread. */
export function isWantedFile(name: string): boolean {
  const base = name.split('/').pop() ?? ''
  return (
    /^StreamingHistory_music_\d+\.json$/.test(base) ||
    /^Streaming_History_Audio_.*\.json$/.test(base) ||
    base === 'YourLibrary.json'
  )
}

const asArray = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]) : []
const s = (v: unknown) => (typeof v === 'string' ? v : '')
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export interface ParsedExport {
  plays: Play[]
  library: Library
  source: ListeningSummary['source']
}

export function parseExport(files: { name: string; text: string }[]): ParsedExport {
  const plays: Play[] = []
  const library: Library = { tracks: [], albums: [] }
  let extended = false

  for (const file of files) {
    const base = file.name.split('/').pop() ?? ''
    let data: unknown
    try {
      data = JSON.parse(file.text)
    } catch {
      continue // a damaged file costs its own rows, not the import
    }
    if (base === 'YourLibrary.json' && data && typeof data === 'object') {
      const lib = data as Record<string, unknown>
      for (const t of asArray(lib.tracks)) {
        if (s(t.artist) && s(t.album) && s(t.track))
          library.tracks.push({ artist: s(t.artist), album: s(t.album), track: s(t.track) })
      }
      for (const a of asArray(lib.albums)) {
        if (s(a.artist) && s(a.album))
          library.albums.push({ artist: s(a.artist), album: s(a.album) })
      }
    } else if (base.startsWith('Streaming_History_Audio_')) {
      extended = true
      for (const r of asArray(data)) {
        const artist = s(r.master_metadata_album_artist_name)
        const track = s(r.master_metadata_track_name)
        if (!artist || !track) continue // podcasts and audiobooks have no artist
        plays.push({
          artist,
          track,
          album: s(r.master_metadata_album_album_name) || null,
          ms: n(r.ms_played),
          at: s(r.ts),
        })
      }
    } else if (base.startsWith('StreamingHistory_music_')) {
      for (const r of asArray(data)) {
        if (!s(r.artistName) || !s(r.trackName)) continue
        plays.push({
          artist: s(r.artistName),
          track: s(r.trackName),
          album: null,
          ms: n(r.msPlayed),
          at: s(r.endTime),
        })
      }
    }
  }
  return { plays, library, source: extended ? 'extended' : 'account-data' }
}

const trackKey = (artist: string, track: string) => `${matchKey(artist)}\u0000${coreTitle(track)}`
const albumKey = (artist: string, album: string) => `${matchKey(artist)}\u0000${coreTitle(album)}`

export function summarize({ plays, library, source }: ParsedExport): ListeningSummary {
  const albumOf = new Map<string, { artist: string; album: string }>()
  for (const t of library.tracks) albumOf.set(trackKey(t.artist, t.track), t)

  const albums = new Map<string, AlbumTotal & { trackSet: Set<string> }>()
  const artists = new Map<string, ArtistTotal>()
  let totalMs = 0
  let counted = 0
  let linkedMs = 0
  let start = ''
  let end = ''

  for (const p of plays) {
    if (p.ms < MIN_PLAY_MS) continue
    counted++
    totalMs += p.ms
    if (p.at && (!start || p.at < start)) start = p.at
    if (p.at && p.at > end) end = p.at

    const ak = matchKey(p.artist)
    const artist = artists.get(ak) ?? { artist: p.artist, ms: 0, plays: 0 }
    artist.ms += p.ms
    artist.plays++
    artists.set(ak, artist)

    const album = p.album
      ? { artist: p.artist, album: p.album }
      : albumOf.get(trackKey(p.artist, p.track))
    if (!album) continue
    linkedMs += p.ms
    const key = albumKey(album.artist, album.album)
    const total = albums.get(key) ?? {
      artist: album.artist,
      album: album.album,
      ms: 0,
      plays: 0,
      tracks: 0,
      trackSet: new Set<string>(),
    }
    total.ms += p.ms
    total.plays++
    total.trackSet.add(coreTitle(p.track))
    albums.set(key, total)
  }

  return {
    source,
    periodStart: start.slice(0, 10),
    periodEnd: end.slice(0, 10),
    totalMs,
    plays: counted,
    albumCoverage: totalMs ? Math.round((linkedMs / totalMs) * 100) / 100 : 0,
    albums: [...albums.values()]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, MAX_ALBUMS)
      .map(({ trackSet, ...a }) => ({ ...a, tracks: trackSet.size })),
    artists: [...artists.values()].sort((a, b) => b.ms - a.ms).slice(0, MAX_ARTISTS),
    savedAlbums: library.albums.slice(0, MAX_SAVED),
  }
}

// ── Insights (T-20) ──────────────────────────────────────────────────────────

type Owned = Pick<
  CollectionRecord,
  'id' | 'artist' | 'title' | 'year' | 'coverUrl' | 'ownerMemberId'
>

/** Same artist, and the same album give or take an edition suffix. */
export function ownsAlbum(
  records: readonly Owned[],
  artist: string,
  album: string,
): Owned | undefined {
  const a = matchKey(artist)
  const t = coreTitle(album)
  if (!t) return undefined
  return records.find((r) => {
    if (matchKey(r.artist) !== a) return false
    return sameAlbumTitle(coreTitle(r.title), t)
  })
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

export const insightKey = (artist: string, album: string) => albumKey(artist, album)

export interface Insights {
  /** Played a lot, owned by nobody in the account. */
  onRepeat: (AlbumTotal & { artistOnShelf: boolean })[]
  /** Saved as an album on Spotify, not on the shelf. */
  savedNotOwned: { artist: string; album: string; ms: number; artistOnShelf: boolean }[]
  /** On the shelf; album and artist hours, least played first. */
  shelf: { record: Owned; albumMs: number; artistMs: number }[]
  /** Top artists, marked when something of theirs is on the shelf. */
  topArtists: (ArtistTotal & { onShelf: number })[]
}

export function buildInsights(
  summary: ListeningSummary,
  records: readonly Owned[],
  dismissed: readonly string[] = [],
): Insights {
  const hidden = new Set(dismissed)
  const shelfArtists = new Map<string, number>()
  for (const r of records)
    shelfArtists.set(matchKey(r.artist), (shelfArtists.get(matchKey(r.artist)) ?? 0) + 1)
  const artistMs = new Map(summary.artists.map((a) => [matchKey(a.artist), a.ms]))
  const albumMs = (artist: string, title: string) =>
    summary.albums
      .filter((a) => matchKey(a.artist) === matchKey(artist))
      .filter((a) => sameAlbumTitle(coreTitle(a.album), coreTitle(title)))
      .reduce((sum, a) => sum + a.ms, 0)

  const onRepeat = summary.albums
    .filter(
      (a) => !ownsAlbum(records, a.artist, a.album) && !hidden.has(insightKey(a.artist, a.album)),
    )
    // At least two different songs: one viral single is not an album you love.
    .filter((a) => a.tracks >= 2)
    .slice(0, 30)
    .map((a) => ({ ...a, artistOnShelf: shelfArtists.has(matchKey(a.artist)) }))

  const savedNotOwned = summary.savedAlbums
    .filter(
      (a) => !ownsAlbum(records, a.artist, a.album) && !hidden.has(insightKey(a.artist, a.album)),
    )
    .map((a) => ({
      ...a,
      ms: albumMs(a.artist, a.album),
      artistOnShelf: shelfArtists.has(matchKey(a.artist)),
    }))
    .sort((a, b) => b.ms - a.ms)

  const shelf = records
    .map((record) => ({
      record,
      albumMs: albumMs(record.artist, record.title),
      artistMs: artistMs.get(matchKey(record.artist)) ?? 0,
    }))
    .sort((a, b) => a.artistMs - b.artistMs || a.albumMs - b.albumMs)

  const topArtists = summary.artists
    .slice(0, 20)
    .map((a) => ({ ...a, onShelf: shelfArtists.get(matchKey(a.artist)) ?? 0 }))

  return { onRepeat, savedNotOwned, shelf, topArtists }
}

// ── Buy next (ADR-045) ───────────────────────────────────────────────────────

export interface Recommendation {
  artist: string
  album: string
  score: number
  ms: number
  tracks: number
  saved: boolean
  /** Records already owned by this artist, any format. */
  ownedByArtist: number
  /** Plain-language reasons, strongest first. */
  reasons: string[]
}

export interface ArtistToStart {
  artist: string
  ms: number
  /** Their album you play most, or saved — the natural first purchase. */
  album: string | null
}

/**
 * One ranked list of physical copies worth buying. An album earns its place by
 * hours played, how many different songs (a whole-album habit, not one hit),
 * and being saved on Spotify. Anything owned in any format is left out.
 */
export function recommend(
  summary: ListeningSummary,
  records: readonly Owned[],
  dismissed: readonly string[] = [],
  limit = 40,
): Recommendation[] {
  const hidden = new Set(dismissed)
  const byArtist = new Map<string, number>()
  for (const r of records)
    byArtist.set(matchKey(r.artist), (byArtist.get(matchKey(r.artist)) ?? 0) + 1)
  const saved = new Set(summary.savedAlbums.map((a) => insightKey(a.artist, a.album)))

  const candidates = new Map<string, Omit<Recommendation, 'score' | 'reasons' | 'ownedByArtist'>>()
  for (const a of summary.albums) {
    const key = insightKey(a.artist, a.album)
    if (a.tracks < 2 && !saved.has(key)) continue // one song on repeat is a single, not an album
    candidates.set(key, {
      artist: a.artist,
      album: a.album,
      ms: a.ms,
      tracks: a.tracks,
      saved: saved.has(key),
    })
  }
  for (const a of summary.savedAlbums) {
    const key = insightKey(a.artist, a.album)
    const existing = candidates.get(key)
    if (existing) existing.saved = true
    else candidates.set(key, { artist: a.artist, album: a.album, ms: 0, tracks: 0, saved: true })
  }

  const out: Recommendation[] = []
  for (const [key, c] of candidates) {
    if (hidden.has(key) || ownsAlbum(records, c.artist, c.album)) continue
    const ownedByArtist = byArtist.get(matchKey(c.artist)) ?? 0
    const h = c.ms / 3_600_000
    // Listening time leads. Saving an album multiplies it (an explicit "I like
    // this") and gives an unplayed saved album a small floor.
    const score =
      h * (c.saved ? 1.5 : 1) +
      (c.saved ? 0.5 : 0) +
      Math.min(c.tracks, 8) * 0.1 +
      (ownedByArtist ? 0.3 : 0)
    const reasons: string[] = []
    if (c.ms > 0) reasons.push(`${hours(c.ms)} played`)
    if (c.tracks >= 3) reasons.push(`${c.tracks} different songs`)
    if (c.saved) reasons.push('Saved on Spotify')
    if (ownedByArtist) reasons.push(`You own ${ownedByArtist} by ${c.artist}`)
    out.push({ ...c, score, ownedByArtist, reasons })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}

/** Artists you play a lot with nothing of theirs on the shelf, in any format. */
export function artistsToStart(
  summary: ListeningSummary,
  records: readonly Owned[],
  dismissed: readonly string[] = [],
  minMs = 2 * 3_600_000,
  limit = 12,
): ArtistToStart[] {
  const owned = new Set(records.map((r) => matchKey(r.artist)))
  const hidden = new Set(dismissed)
  return summary.artists
    .filter(
      (a) =>
        a.ms >= minMs &&
        !owned.has(matchKey(a.artist)) &&
        !hidden.has(`artist\u0000${matchKey(a.artist)}`),
    )
    .slice(0, limit)
    .map((a) => {
      const k = matchKey(a.artist)
      const top =
        summary.albums.find((x) => matchKey(x.artist) === k) ??
        summary.savedAlbums.find((x) => matchKey(x.artist) === k)
      return { artist: a.artist, ms: a.ms, album: top?.album ?? null }
    })
}

export const artistDismissKey = (artist: string) => `artist\u0000${matchKey(artist)}`

export function hours(ms: number): string {
  const h = ms / 3_600_000
  if (h >= 10) return `${Math.round(h)} h`
  if (h >= 1) return `${h.toFixed(1)} h`
  return `${Math.max(1, Math.round(ms / 60_000))} min`
}
