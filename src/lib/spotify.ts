/**
 * "Listen on Spotify" (ADR-037, T-16). A plain link to Spotify's own search
 * page: no API call, no token, no rate limit, works for every member whether
 * or not they have linked Spotify. On phones with the app installed,
 * open.spotify.com hands off to the app.
 *
 * Quotes are stripped because Spotify search treats them as phrase operators
 * and an unbalanced one returns nothing.
 */
export function spotifySearchUrl(artist: string, title: string): string {
  const query = `${artist} ${title}`.replace(/["“”]/g, '').replace(/\s+/g, ' ').trim()
  return `https://open.spotify.com/search/${encodeURIComponent(query)}`
}
