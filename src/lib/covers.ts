import { coreTitle, detectEdition, matchKey } from './records'
import type { Edition, Format } from './records'

export { coreTitle }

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

/**
 * Best candidate for a record, or null. The artist must match; the title may
 * differ by edition suffixes ("Deluxe", "50th Anniversary", "Remastered").
 */
export function pickBest(
  candidates: AlbumMatch[],
  artist: string,
  title: string,
  /** ADR-051: a live record takes a live album's cover, a studio one never does. */
  want: Edition = 'standard',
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
    const isExact = matchKey(c.title) === exact
    const isLive = detectEdition(c.title) === 'live'
    const wrongKind = (want === 'live') !== isLive
    if (wrongKind && !isExact) continue
    const base = wrongKind
      ? 1 // same title, wrong kind (studio for a live record): only if nothing better
      : isExact
        ? 4 // the plain album beats "(Super Deluxe)"
        : ct === t
          ? 3
          : ct.startsWith(t) || t.startsWith(ct)
            ? 2
            : 0
    // A reissue prefers the remastered/deluxe artwork when the catalogue has it.
    const score =
      base && want === 'reissue' && detectEdition(c.title) === 'reissue' ? base + 0.5 : base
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

/** Which copy the cover is for (ADR-051). */
export interface CoverWanted {
  edition?: Edition
  variant?: string | null
  format?: Format
}

/** Words that say nothing about which pressing it is. */
const GENERIC = new Set(
  'the and with for edition exclusive limited vinyl record records press pressing lp cd album copy only version numbered gram colour color variant store shop indie'.split(
    ' ',
  ),
)

export const variantWords = (variant: string | null | undefined) =>
  matchKey(variant ?? '')
    .split(' ')
    .filter((w) => w.length >= 3 && !GENERIC.has(w) && !/^\d+$/.test(w))

interface MbReleaseHit {
  id: string
  title: string
  score?: number
  disambiguation?: string
  date?: string
  country?: string
  packaging?: string
  'artist-credit'?: { name: string }[]
  'label-info'?: { label?: { name?: string } }[]
}

/**
 * ADR-051: a shop exclusive or limited pressing often has its own artwork
 * (or at least its own photo) on MusicBrainz. Find the release whose notes or
 * label share words with the edition details ("Rough Trade", "green").
 */
export async function searchVariantRelease(
  artist: string,
  title: string,
  variant: string,
  format: Format = 'vinyl',
  f: Fetch = fetch,
): Promise<AlbumMatch | null> {
  const words = variantWords(variant)
  if (!words.length) return null
  const q = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`
  const terms = [
    `release:${q(title)}`,
    `artist:${q(artist)}`,
    `format:${format === 'cd' ? 'cd' : 'vinyl'}`,
  ]
  const res = await f(
    'https://musicbrainz.org/ws/2/release/?' +
      new URLSearchParams({ query: terms.join(' AND '), fmt: 'json', limit: '50' }),
    { headers: { Accept: 'application/json' } },
  )
  if (!res.ok) throw new Error(`MusicBrainz search failed: ${res.status}`)
  const releases = ((await res.json()) as { releases?: MbReleaseHit[] }).releases ?? []
  let best: MbReleaseHit | null = null
  let bestHits = 0
  for (const r of releases) {
    if ((r.score ?? 100) < 70 || coreTitle(r.title) !== coreTitle(title)) continue
    const about = matchKey(
      [r.disambiguation, r.packaging, ...(r['label-info'] ?? []).map((l) => l.label?.name)].join(
        ' ',
      ),
    )
    const hits = words.filter((w) => about.includes(w)).length
    if (hits > bestHits) {
      best = r
      bestHits = hits
    }
  }
  if (!best) return null
  return {
    artist: best['artist-credit']?.map((c) => c.name).join(' & ') ?? artist,
    title: best.title,
    year: Number(best.date?.slice(0, 4)) || null,
    coverUrl: `https://coverartarchive.org/release/${best.id}/front-500`,
    source: 'musicbrainz',
  }
}

export async function findCover(
  artist: string,
  title: string,
  f: Fetch = fetch,
  loads: (url: string) => Promise<boolean> = imageLoads,
  wanted: CoverWanted = {},
): Promise<AlbumMatch | null> {
  const want = wanted.edition ?? 'standard'
  // 1. The exact pressing, when the details name it (shop, colour, label).
  if (wanted.variant && want !== 'live') {
    try {
      const hit = await searchVariantRelease(artist, title, wanted.variant, wanted.format, f)
      if (hit && (await loads(hit.coverUrl))) return hit
    } catch {
      // fall back to the album's usual cover
    }
  }
  // 2. The album, in the right edition: live for live, never live for studio.
  let itunesFailed = false
  try {
    const hit = pickBest(await searchItunes(`${artist} ${title}`, 10, f), artist, title, want)
    if (hit) return hit
  } catch {
    itunesFailed = true // rate-limited or offline: fall through to MusicBrainz
  }
  let mbFailed = false
  try {
    const hit = pickBest(await searchMusicBrainz(artist, title, f), artist, title, want)
    // Never offer a cover that would save as a dead link.
    if (hit && (await loads(hit.coverUrl))) return hit
  } catch {
    mbFailed = true
  }
  // ADR-052: "nothing found" only when a source actually answered. If iTunes
  // refused (it rate-limits bursts) the answer is "try again later", which
  // callers must not remember as a miss.
  if (itunesFailed && (mbFailed || !navigator.onLine)) throw new Error('Cover search unavailable')
  if (itunesFailed) throw new Error('iTunes unavailable; MusicBrainz had nothing')
  return null
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
