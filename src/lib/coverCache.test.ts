import { describe, expect, it } from 'vitest'
import {
  COVER_CACHE_MAX_ENTRIES,
  COVER_CACHE_STATUSES,
  isSpotifyArtworkHost,
  shouldCacheCover,
} from './coverCache'

describe('cover cache policy', () => {
  it('does not store opaque responses that inflate origin quota', () => {
    expect(COVER_CACHE_STATUSES).toEqual([200])
    expect(COVER_CACHE_STATUSES).not.toContain(0)
  })

  it('keeps the cache small enough to leave room for Firestore', () => {
    expect(COVER_CACHE_MAX_ENTRIES).toBeLessThanOrEqual(40)
  })

  it('still skips Spotify artwork, including other Spotify CDN hosts', () => {
    expect(isSpotifyArtworkHost('i.scdn.co')).toBe(true)
    expect(isSpotifyArtworkHost('mosaic.scdn.co')).toBe(true)
    expect(isSpotifyArtworkHost('image-cdn-ak.spotifycdn.com')).toBe(true)
    expect(shouldCacheCover('image', 'i.discogs.com')).toBe(true)
    expect(shouldCacheCover('image', 'i.scdn.co')).toBe(false)
    expect(shouldCacheCover('script', 'i.discogs.com')).toBe(false)
  })
})
