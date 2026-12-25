import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { insightKey } from './listening'

const ID = 'a'.repeat(32)
const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers })
const album = (id: string, name: string, artist: string, extra = {}) => ({
  id,
  name,
  album_type: 'album',
  artists: [{ name: artist }],
  images: [
    { url: `https://i.scdn.co/${id}-640`, width: 640 },
    { url: `https://i.scdn.co/${id}-300`, width: 300 },
    { url: `https://i.scdn.co/${id}-64`, width: 64 },
  ],
  ...extra,
})
const keep = (over = {}) =>
  localStorage.setItem(
    'spindex.spotify',
    JSON.stringify({
      clientId: ID,
      access: 'old',
      refresh: 'r1',
      expiresAt: Date.now() + 3_600_000,
      name: 'Sam',
      ...over,
    }),
  )
/** Fresh module each time: it holds the login state and the cache. */
const load = async () => {
  vi.resetModules()
  return import('./spotifyApi')
}
const mock = (answer: (url: string, init: RequestInit) => Response) =>
  vi.fn(async (url: string, init: RequestInit) => answer(url, init)) as unknown as typeof fetch &
    ReturnType<typeof vi.fn>

beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

it('logs in with PKCE: sends the challenge out and the verifier back (ADR-059)', async () => {
  const api = await load()
  const url = new URL(await api.loginUrl(` ${ID} `))
  const q = url.searchParams
  expect(q.get('client_id')).toBe(ID)
  expect(q.get('code_challenge_method')).toBe('S256')
  const { verifier } = JSON.parse(localStorage.getItem('spindex.spotify.pending')!)
  expect(verifier.length).toBeGreaterThanOrEqual(43)
  expect(url.href).not.toContain(verifier)

  window.history.replaceState(null, '', `/?code=abc&state=${q.get('state')}`)
  const f = mock((u) =>
    u.includes('/api/token')
      ? json({ access_token: 'a1', expires_in: 3600, refresh_token: 'r1' })
      : json({ display_name: 'Sam' }),
  )
  await api.finishSpotifyLogin(f)
  const sent = f.mock.calls[0][1].body as URLSearchParams
  expect(sent.get('code_verifier')).toBe(verifier)
  expect(sent.get('redirect_uri')).toBe(q.get('redirect_uri'))
  expect(JSON.parse(localStorage.getItem('spindex.spotify')!)).toMatchObject({ name: 'Sam' })
  expect(localStorage.getItem('spindex.spotify.pending')).toBeNull()
  expect(window.location.search).toBe('')
  expect(window.location.hash).toBe('#/members')
})

it('ignores a login it did not start, and other addresses', async () => {
  const api = await load()
  expect(api.finishSpotifyLogin()).toBeNull()
  const f = mock(() => json({}))
  window.history.replaceState(null, '', '/?code=abc&state=spindex-forged')
  expect(api.finishSpotifyLogin(f)).toBeNull()
  expect(f).not.toHaveBeenCalled()
  expect(localStorage.getItem('spindex.spotify')).toBeNull()
})

it('keeps nothing when the account is not on the app’s list', async () => {
  const api = await load()
  const q = new URL(await api.loginUrl(ID)).searchParams
  window.history.replaceState(null, '', `/?code=abc&state=${q.get('state')}`)
  await api.finishSpotifyLogin(
    mock((u) =>
      u.includes('/api/token')
        ? json({ access_token: 'a1', expires_in: 3600, refresh_token: 'r1' })
        : json({}, 403),
    ),
  )
  expect(localStorage.getItem('spindex.spotify')).toBeNull()
})

it('renews once for simultaneous questions and keeps the replacement token', async () => {
  keep({ expiresAt: 0 })
  const api = await load()
  const f = mock((u) =>
    u.includes('/api/token')
      ? json({ access_token: 'new', expires_in: 3600, refresh_token: 'r2' })
      : json({ items: [], next: null }),
  )
  await Promise.all([api.spotifyAlbums('saved', f), api.spotifyAlbums('lately', f)])
  expect(f.mock.calls.filter(([u]) => u.includes('/api/token'))).toHaveLength(1)
  expect(JSON.parse(localStorage.getItem('spindex.spotify')!).refresh).toBe('r2')
})

it('forgets a login Spotify has ended, but not one it merely could not reach', async () => {
  keep({ expiresAt: 0 })
  let api = await load()
  await expect(
    api.spotifyAlbums(
      'saved',
      mock(() => json({}, 503)),
    ),
  ).rejects.toMatchObject({
    problem: 'offline',
  })
  expect(localStorage.getItem('spindex.spotify')).not.toBeNull()
  api = await load()
  await expect(
    api.spotifyAlbums(
      'saved',
      mock(() => json({ error: 'invalid_grant' }, 400)),
    ),
  ).rejects.toMatchObject({ problem: 'expired' })
  expect(localStorage.getItem('spindex.spotify')).toBeNull()
})

it('does not come back to life when disconnected during a renewal', async () => {
  keep({ expiresAt: 0 })
  const api = await load()
  const f = mock(() => {
    api.disconnectSpotify()
    return json({ access_token: 'new', expires_in: 3600 })
  })
  await expect(api.spotifyAlbums('saved', f)).rejects.toBeDefined()
  expect(localStorage.getItem('spindex.spotify')).toBeNull()
})

it('stops asking after Spotify says to wait', async () => {
  keep()
  const api = await load()
  const f = mock(() => json({}, 429, { 'Retry-After': '600' }))
  await expect(api.spotifyAlbums('saved', f)).rejects.toMatchObject({ problem: 'busy' })
  await expect(api.spotifyAlbums('lately', f)).rejects.toMatchObject({ problem: 'busy' })
  expect(f).toHaveBeenCalledTimes(1)
})

it('reads every page of saved albums once, then answers from memory', async () => {
  keep()
  const api = await load()
  const f = mock((u) =>
    u.includes('offset=0')
      ? json({ items: [{ album: album('1', 'Night Garden', 'The Lanterns') }], next: 'more' })
      : json({ items: [{ album: album('2', 'Harbor', 'The Lanterns') }], next: null }),
  )
  expect((await api.spotifyAlbums('saved', f)).map((a) => a.id)).toEqual(['1', '2'])
  await api.spotifyAlbums('saved', f)
  expect(f).toHaveBeenCalledTimes(2)
})

it('keeps Spotify’s order, drops singles and repeats, and leaves out what is owned', async () => {
  const api = await load()
  const all = api.toAlbums([
    album('2', 'Harbor (Remastered)', 'The Lanterns'),
    album('1', 'Night Garden', 'The Lanterns'),
    album('2', 'Harbor (Remastered)', 'The Lanterns'),
    album('3', 'One Song', 'The Lanterns', { album_type: 'single' }),
    null,
    album('4', 'Tides', 'Robin'),
  ])
  expect(all.map((a) => a.id)).toEqual(['2', '1', '4'])
  expect(all[0].image).toBe('https://i.scdn.co/2-300')
  const left = api.notOwned(
    all,
    [{ artist: 'Lanterns', title: 'Harbor' }],
    [insightKey('Robin', 'Tides')],
  )
  expect(left.map((a) => a.id)).toEqual(['1'])
})
