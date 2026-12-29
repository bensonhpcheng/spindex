import { useSyncExternalStore } from 'react'
import { insightKey } from './listening'
import { ownsIt } from './shelf'

/**
 * ADR-059: optional Spotify connection. Authorization Code with PKCE, entirely
 * in the browser: there is no Client Secret, and the Client ID is not one (it
 * is in the address bar of every login).
 *
 * Spotify's policy shapes this file. What it returns is shown as it comes, in
 * Spotify's order: no scores or statistics are made from it, it never reaches
 * Firestore, and only the login itself is kept on the device.
 */

/** Set once the owner has made the app, so other devices need no setup. */
const CLIENT_ID = ''

const LOGIN = 'spindex.spotify'
const PENDING = 'spindex.spotify.pending'
const APP = 'spindex.spotify.app'
const SCOPES = 'user-library-read user-top-read'
const ACCOUNTS = 'https://accounts.spotify.com'
const API = 'https://api.spotify.com/v1'
const PENDING_MS = 15 * 60_000
const CACHE_MS = 60 * 60_000
/** 50 saved albums a page. */
const MAX_PAGES = 4

interface Login {
  clientId: string
  access: string
  refresh: string
  expiresAt: number
  name: string
}

export type SpotifyProblem =
  /** The login ran out (180 days) or was removed on Spotify's side. */
  | 'expired'
  /** Not on the app's list of users, or the app owner's Premium lapsed. */
  | 'denied'
  /** The Client ID or redirect address doesn't match the app. */
  | 'setup'
  | 'cancelled'
  /** Came back to a browser that didn't start the login. */
  | 'elsewhere'
  | 'busy'
  | 'offline'

export class SpotifyError extends Error {
  constructor(readonly problem: SpotifyProblem) {
    super(`Spotify: ${problem}`)
  }
}

export const spotifyMessage: Record<SpotifyProblem, string> = {
  expired: 'Your Spotify login ran out. Connect again in Settings.',
  denied:
    'Spotify said no for this account. Whoever runs this Spindex has to add its email under User Management in their Spotify app, and needs Premium.',
  setup:
    'Spotify didn’t recognize the app. Check the Client ID and that the redirect address matches exactly.',
  cancelled: 'Spotify wasn’t connected. You can try again any time.',
  elsewhere:
    'That login came back to a different browser, or took too long. Try again from here, in the same app.',
  busy: 'Spotify is limiting requests right now. Try again later.',
  offline: 'Couldn’t reach Spotify. Check your connection and try again.',
}

export const problemOf = (err: unknown): SpotifyProblem =>
  err instanceof SpotifyError ? err.problem : 'offline'

// ── What this device knows ───────────────────────────────────────────────────

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

const login = (): Login | null => {
  const v = read<Login>(LOGIN)
  return v?.refresh && v.clientId ? v : null
}

export const spotifyClientId = (): string => CLIENT_ID || (read<string>(APP) ?? '')

/** ADR-071: set up on another device, so here it only takes a tap. */
export function keepClientId(id: string): void {
  localStorage.setItem(APP, JSON.stringify(id))
  set({})
}

/** Must match the address registered with Spotify, to the letter. */
export const redirectUri = (): string => `${window.location.origin}${import.meta.env.BASE_URL}`

export interface SpotifyState {
  name: string | null
  finishing: boolean
  problem: SpotifyProblem | null
}

let state: SpotifyState = { name: login()?.name ?? null, finishing: false, problem: null }
const listeners = new Set<() => void>()

function set(next: Partial<SpotifyState>) {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

export const useSpotify = (): SpotifyState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => state,
  )

function save(next: Login) {
  localStorage.setItem(LOGIN, JSON.stringify(next))
  set({ name: next.name })
}

/** Forgets everything that came from Spotify on this device. */
export function disconnectSpotify(problem: SpotifyProblem | null = null): void {
  localStorage.removeItem(LOGIN)
  localStorage.removeItem(PENDING)
  cache.clear()
  set({ name: null, problem })
}

// ── Logging in ───────────────────────────────────────────────────────────────

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

const random = () => base64url(crypto.getRandomValues(new Uint8Array(48)))

export const isClientId = (raw: string) => /^[0-9a-f]{32}$/i.test(raw.trim())

export async function loginUrl(rawClientId: string): Promise<string> {
  const clientId = rawClientId.trim()
  const verifier = random()
  const state = `spindex-${random()}`
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  localStorage.setItem(APP, JSON.stringify(clientId))
  localStorage.setItem(PENDING, JSON.stringify({ clientId, verifier, state, at: Date.now() }))
  return `${ACCOUNTS}/authorize?${new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    state,
    scope: SCOPES,
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(digest)),
  })}`
}

async function timed(f: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    return await f(url, { ...init, signal: AbortSignal.timeout(12_000) })
  } catch {
    throw new SpotifyError('offline')
  }
}

interface TokenReply {
  access_token: string
  expires_in: number
  refresh_token?: string
}

async function token(body: Record<string, string>, f: typeof fetch): Promise<TokenReply> {
  const res = await timed(f, `${ACCOUNTS}/api/token`, {
    method: 'POST',
    body: new URLSearchParams(body),
  })
  if (res.ok) return (await res.json()) as TokenReply
  if (res.status === 429) throw new SpotifyError('busy')
  if (res.status >= 500) throw new SpotifyError('offline')
  const { error } = (await res.json().catch(() => ({}))) as { error?: string }
  throw new SpotifyError(error === 'invalid_grant' ? 'expired' : 'setup')
}

/**
 * Runs before the app draws. If this page load is Spotify sending the user
 * back, takes the code out of the address and finishes the login.
 */
export function finishSpotifyLogin(f: typeof fetch = fetch): Promise<void> | null {
  const query = new URLSearchParams(window.location.search)
  const returned = query.get('state')
  if (!returned?.startsWith('spindex-')) return null
  window.history.replaceState(null, '', `${window.location.pathname}#/members`)

  const pending = read<{ clientId: string; verifier: string; state: string; at: number }>(PENDING)
  localStorage.removeItem(PENDING)
  if (!pending || pending.state !== returned || Date.now() - pending.at > PENDING_MS) {
    set({ problem: 'elsewhere' })
    return null
  }
  const code = query.get('code')
  if (!code) {
    set({ problem: query.get('error') === 'access_denied' ? 'cancelled' : 'setup' })
    return null
  }
  set({ finishing: true, problem: null })
  return (async () => {
    try {
      const { clientId, verifier } = pending
      const t = await token(
        {
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri(),
          client_id: clientId,
          code_verifier: verifier,
        },
        f,
      )
      if (!t.refresh_token) throw new SpotifyError('setup')
      // Asked before saving: this is where an account that isn't on the list is refused.
      const me = await get<{ display_name?: string | null }>('/me', t.access_token, f)
      cache.clear()
      save({
        clientId,
        access: t.access_token,
        refresh: t.refresh_token,
        expiresAt: Date.now() + t.expires_in * 1000,
        name: me.display_name || 'your Spotify account',
      })
    } catch (err) {
      const problem = problemOf(err)
      // A used or stale code, not a login that ran out.
      set({ problem: problem === 'expired' ? 'elsewhere' : problem })
    } finally {
      set({ finishing: false })
    }
  })()
}

// ── Asking Spotify ───────────────────────────────────────────────────────────

let blockedUntil = 0
let refreshing: Promise<string> | null = null

class Unauthorized extends Error {}

async function get<T>(path: string, access: string, f: typeof fetch): Promise<T> {
  if (Date.now() < blockedUntil) throw new SpotifyError('busy')
  const res = await timed(f, `${API}${path}`, { headers: { Authorization: `Bearer ${access}` } })
  if (res.ok) return (await res.json()) as T
  if (res.status === 401) throw new Unauthorized()
  if (res.status === 403) throw new SpotifyError('denied')
  if (res.status === 429) {
    // Their rule: don't retry before this has passed.
    blockedUntil = Date.now() + (Number(res.headers.get('Retry-After')) || 60) * 1000
    throw new SpotifyError('busy')
  }
  throw new SpotifyError('offline')
}

async function renew(f: typeof fetch): Promise<string> {
  const before = login()
  if (!before) throw new SpotifyError('expired')
  try {
    const t = await token(
      { grant_type: 'refresh_token', refresh_token: before.refresh, client_id: before.clientId },
      f,
    )
    // Disconnected, or connected afresh, while Spotify was answering: leave that alone.
    if (login()?.refresh !== before.refresh) throw new SpotifyError('expired')
    save({
      ...before,
      access: t.access_token,
      refresh: t.refresh_token ?? before.refresh,
      expiresAt: Date.now() + t.expires_in * 1000,
    })
    return t.access_token
  } catch (err) {
    const now = login()
    // Another tab renewed first, which retires the token this one held.
    if (now && now.refresh !== before.refresh) return now.access
    if (now && problemOf(err) === 'expired') disconnectSpotify('expired')
    throw err
  }
}

/** One renewal at a time: each may retire the token before it. */
const renewOnce = (f: typeof fetch) =>
  (refreshing ??= renew(f).finally(() => {
    refreshing = null
  }))

async function ask<T>(path: string, f: typeof fetch): Promise<T> {
  const l = login()
  if (!l) throw new SpotifyError('expired')
  const access = l.expiresAt - Date.now() > 60_000 ? l.access : await renewOnce(f)
  try {
    return await get<T>(path, access, f)
  } catch (err) {
    if (!(err instanceof Unauthorized)) throw err
  }
  try {
    return await get<T>(path, await renewOnce(f), f)
  } catch (err) {
    if (!(err instanceof Unauthorized)) throw err
    disconnectSpotify('expired')
    throw new SpotifyError('expired')
  }
}

// ── Albums ───────────────────────────────────────────────────────────────────

export interface SpotifyAlbum {
  id: string
  title: string
  /** The first artist: what the shelf files it under. */
  artist: string
  /** All of them, as Spotify credits it. */
  credit: string
  url: string
  image: string | null
}

export type SpotifyList = 'saved' | 'lately'

interface ApiAlbum {
  id?: string
  name?: string
  album_type?: string
  artists?: { name: string }[]
  images?: { url: string; width: number | null }[]
}
interface Page<T> {
  items?: (T | null)[]
  next?: string | null
}

/** Whole albums only, each once, in the order Spotify gave them. */
export function toAlbums(raw: readonly (ApiAlbum | null | undefined)[]): SpotifyAlbum[] {
  const seen = new Set<string>()
  const out: SpotifyAlbum[] = []
  for (const a of raw) {
    const artist = a?.artists?.[0]?.name
    if (!a?.id || !a.name || !artist || a.album_type === 'single' || seen.has(a.id)) continue
    seen.add(a.id)
    // Widest first; the smallest that is still sharp at list size.
    const image = a.images?.filter((i) => (i.width ?? 300) >= 150).at(-1) ?? a.images?.[0]
    out.push({
      id: a.id,
      title: a.name,
      artist,
      credit: a.artists!.map((x) => x.name).join(', '),
      url: `https://open.spotify.com/album/${encodeURIComponent(a.id)}`,
      image: image?.url.startsWith('https://') ? image.url : null,
    })
  }
  return out
}

/** Leaves out what is on the shelf, in any format, and what was dismissed in Buy. */
export function notOwned(
  albums: readonly SpotifyAlbum[],
  records: readonly { artist: string; title: string }[],
  dismissed: readonly string[] = [],
): SpotifyAlbum[] {
  const hidden = new Set(dismissed)
  return albums.filter(
    (a) =>
      !hidden.has(insightKey(a.artist, a.title)) &&
      !records.some((r) => ownsIt(r, a) || ownsIt(r, { artist: a.credit, title: a.title })),
  )
}

/** In memory only, so nothing from Spotify outlives the page. */
const cache = new Map<SpotifyList, { at: number; albums: SpotifyAlbum[] }>()

export async function spotifyAlbums(
  list: SpotifyList,
  f: typeof fetch = fetch,
): Promise<SpotifyAlbum[]> {
  const kept = cache.get(list)
  if (kept && Date.now() - kept.at < CACHE_MS) return kept.albums
  const who = login()?.name
  const raw: (ApiAlbum | null | undefined)[] = []
  if (list === 'lately') {
    const page = await ask<Page<{ album?: ApiAlbum }>>(
      '/me/top/tracks?time_range=short_term&limit=50',
      f,
    )
    raw.push(...(page.items ?? []).map((t) => t?.album))
  } else {
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await ask<Page<{ album?: ApiAlbum }>>(`/me/albums?limit=50&offset=${i * 50}`, f)
      raw.push(...(page.items ?? []).map((s) => s?.album))
      if (!page.next) break
    }
  }
  const albums = toAlbums(raw)
  // Disconnected meanwhile: don't put it back.
  if (who && login()?.name === who) cache.set(list, { at: Date.now(), albums })
  return albums
}
