/**
 * Service-worker cover cache. Opaque cross-origin responses (`status 0`) are
 * charged at about 7 MB each in Chrome, and that quota is shared with
 * Firestore's offline IndexedDB copy. Caching only readable 200s, and fewer of
 * them, keeps “Do I own this?” from being evicted.
 */
export const COVER_CACHE_NAME = 'covers'
export const COVER_CACHE_MAX_ENTRIES = 40
export const COVER_CACHE_MAX_AGE_SECONDS = 60 * 60 * 24 * 90
export const COVER_CACHE_STATUSES = [200] as const

export function isSpotifyArtworkHost(hostname: string): boolean {
  return (
    hostname === 'scdn.co' ||
    hostname.endsWith('.scdn.co') ||
    hostname === 'spotifycdn.com' ||
    hostname.endsWith('.spotifycdn.com')
  )
}

export function shouldCacheCover(destination: string, hostname: string): boolean {
  return destination === 'image' && !isSpotifyArtworkHost(hostname)
}
