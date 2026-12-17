import { matchKey } from './records'

/**
 * Cover art and album lookup with no API key and no login (ADR-041, T-21).
 * Both sources allow direct browser calls, so no Worker is needed.
 *
 * 1. iTunes Search API — best artwork, broad catalogue incl. Asian releases.
 *    Unofficial limit ~20 requests/minute.
 * 2. MusicBrainz + Cover Art Archive — fallback, strong on older vinyl.
 *    Limit 1 request/second.
 */

export interface AlbumMatch {
  artist: string
  title: string
  year: number | null
  coverUrl: string
  source: 'itunes' | 'musicbrainz'
}

type Fetch = typeof fetch

interface ItunesAlbum {
  artistName?: string
  collectionName?: string
  releaseDate?: string
  artworkUrl100?: string
}

/** iTunes returns 100px art; the same URL serves larger sizes. */
export function upscaleArtwork(url: string, size = 600): string {
  return url.replace(/\/\d+x\d+(bb)?\.(jpg|png)$/, `/${size}x${size}bb.$2`)
}

export async function searchItunes(
  term: string,
  limit = 8,
  f: Fetch = fetch,
): Promise<AlbumMatch[]> {
  const url =
    'https://itunes.apple.com/search?' +
    new URLSearchParams({ term, entity: 'album', media: 'music', limit: String(limit) })
  const res = await f(url)
  if (!res.ok) throw new Error(`iTunes search failed: ${res.status}`)
  const data = (await res.json()) as { results?: ItunesAlbum[] }
  return (data.results ?? [])
    .filter((r) => r.artistName && r.collectionName && r.artworkUrl100)
    .map((r) => ({
      artist: r.artistName!,
      title: r.collectionName!,
      year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) || null : null,
      coverUrl: upscaleArtwork(r.artworkUrl100!),
      source: 'itunes' as const,
    }))
}

interface MbReleaseGroup {
  id: string
  title: string
  'first-release-date'?: string
  'artist-credit'?: { name: string }[]
}

export async function searchMusicBrainz(
  artist: string,
  title: string,
  f: Fetch = fetch,
): Promise<AlbumMatch[]> {
  const q = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`
  const url =
    'https://musicbrainz.org/ws/2/release-group/?' +
    new URLSearchParams({
      query: `artist:${q(artist)} AND releasegroup:${q(title)}`,
      fmt: 'json',
      limit: '5',
    })
  const res = await f(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`MusicBrainz search failed: ${res.status}`)
  const data = (await res.json()) as { 'release-groups'?: MbReleaseGroup[] }
  return (data['release-groups'] ?? []).map((g) => ({
    artist: g['artist-credit']?.map((c) => c.name).join(' & ') ?? artist,
    title: g.title,
    year: Number(g['first-release-date']?.slice(0, 4)) || null,
    // Resolves by redirect; a release group without art 404s and the
    // sleeve falls back to generated art (Sleeve onError).
    coverUrl: `https://coverartarchive.org/release-group/${g.id}/front-500`,
    source: 'musicbrainz' as const,
  }))
}

/** "Abbey Road (Remastered 2019)" → "abbey road". Edition noise is not part of the album's name. */
export function coreTitle(title: string): string {
  return matchKey(
    title
      .replace(/\s*[([].*?[)\]]\s*/g, ' ')
      .replace(/\s+-\s+(single|ep|deluxe.*|remaster.*|\d{4} remaster.*)$/i, ''),
  )
}

/**
 * Best candidate for a record, or null. The artist must match; the title may
 * differ by edition suffixes ("Deluxe", "50th Anniversary", "Remastered").
 */
export function pickBest(
  candidates: AlbumMatch[],
  artist: string,
  title: string,
): AlbumMatch | null {
  const a = matchKey(artist)
  const t = coreTitle(title)
  const exact = matchKey(title)
  // Same artist, or a credited collaboration ("X and Y") — never a looser
  // substring, which would let "Asia Argento" pass for the band Asia.
  const sameArtist = (ca: string) =>
    ca === a || ca.startsWith(`${a} and `) || ca.endsWith(` and ${a}`) || a.startsWith(`${ca} and `)

  let best: AlbumMatch | null = null
  let bestScore = 0
  for (const c of candidates) {
    if (!sameArtist(matchKey(c.artist))) continue
    const ct = coreTitle(c.title)
    const score =
      matchKey(c.title) === exact
        ? 4 // the plain album beats "(Super Deluxe)"
        : ct === t
          ? 3
          : ct.startsWith(t) || t.startsWith(ct)
            ? 2
            : 0
    if (score > bestScore) {
      best = c
      bestScore = score
    }
  }
  return best
}

/** True when the browser can actually load the image (Cover Art Archive 404s for groups without art). */
export function imageLoads(url: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    const timer = setTimeout(() => resolve(false), timeoutMs)
    img.onload = () => (clearTimeout(timer), resolve(true))
    img.onerror = () => (clearTimeout(timer), resolve(false))
    img.src = url
  })
}

export async function findCover(
  artist: string,
  title: string,
  f: Fetch = fetch,
  loads: (url: string) => Promise<boolean> = imageLoads,
): Promise<AlbumMatch | null> {
  try {
    const hit = pickBest(await searchItunes(`${artist} ${title}`, 10, f), artist, title)
    if (hit) return hit
  } catch {
    // fall through to MusicBrainz
  }
  try {
    const hit = pickBest(await searchMusicBrainz(artist, title, f), artist, title)
    // Never offer a cover that would save as a dead link.
    return hit && (await loads(hit.coverUrl)) ? hit : null
  } catch {
    return null
  }
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
