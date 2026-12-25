import { redirectUri } from './spotifyApi'

/**
 * ADR-060: Google sign-in as a full-page trip, for iPhone and iPad. A Home
 * Screen app there can't get an answer back from Firebase's pop-up, and
 * Firebase's own redirect needs its helper page on this site's domain, which
 * GitHub Pages can't host. So: go to Google, come back with an ID token, and
 * give that to Firebase, which checks its signature and that it is for us.
 *
 * Needs this site's address on the project's Google client, once (SETUP §2.6).
 */

const PENDING = 'spindex.google.pending'
const PENDING_MS = 15 * 60_000

export type GoogleTrip =
  | { action: 'link' | 'welcome' | 'signin' }
  | { action: 'join'; path: string }
export type GoogleReturn =
  | { action: GoogleTrip['action']; idToken: string }
  | { action: GoogleTrip['action']; problem: 'cancelled' | 'failed' }

/** iPadOS says it is a Mac; no Mac has a touch screen. */
export function prefersRedirect(
  n: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator,
): boolean {
  return (
    /iPhone|iPad|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1)
  )
}

/** Chat and social apps open links in a browser of their own, where Google won't sign anyone in. */
export const inAppBrowser = (ua = navigator.userAgent): boolean =>
  /\bLine\/|FBAN|FBAV|FB_IAB|Instagram|MicroMessenger|; wv\)/.test(ua)

const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')

/** Firebase made the Google client, so Firebase is asked which one it is. */
async function clientId(f: typeof fetch): Promise<string> {
  const res = await f(
    `https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${import.meta.env.VITE_FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId: 'google.com', continueUri: redirectUri() }),
      signal: AbortSignal.timeout(12_000),
    },
  )
  const { authUri } = (await res.json()) as { authUri?: string }
  const id = authUri && new URL(authUri).searchParams.get('client_id')
  if (!id) throw new Error('No Google client')
  return id
}

export async function googleUrl(trip: GoogleTrip, f: typeof fetch = fetch): Promise<string> {
  const id = await clientId(f)
  const state = `spindex-google-${random()}`
  const nonce = random()
  localStorage.setItem(PENDING, JSON.stringify({ ...trip, state, nonce, at: Date.now() }))
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri(),
    response_type: 'id_token',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
    nonce,
  })}`
}

function nonceOf(idToken: string): string | undefined {
  try {
    const part = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(part)) as { nonce?: string }).nonce
  } catch {
    return undefined
  }
}

const isAnswer = () => /[#&]state=spindex-google-/.test(window.location.hash)

/**
 * iOS can show Google on top of a Home Screen app that is still running. The
 * answer then only changes the part after the #, which loads nothing by itself.
 */
export function watchForGoogleReturn(reload = () => window.location.reload()): void {
  window.addEventListener('hashchange', () => {
    if (isAnswer()) reload()
  })
}

/** Long enough for the page to leave. Still here means the trip was called off. */
export const LEAVING_MS = 6000

let returned: GoogleReturn | null = null

/**
 * Runs before the app draws: Google answers after the #, where the router
 * keeps its page. Takes the answer out and puts the page back.
 */
export function readGoogleReturn(): void {
  const answer = new URLSearchParams(window.location.hash.slice(1))
  const state = answer.get('state')
  if (!state?.startsWith('spindex-google-')) return
  let pending: (GoogleTrip & { state: string; nonce: string; at: number }) | null = null
  try {
    pending = JSON.parse(localStorage.getItem(PENDING) ?? 'null')
  } catch {
    // Treated as missing.
  }
  localStorage.removeItem(PENDING)
  const page =
    pending?.action === 'join'
      ? pending.path
      : pending?.action === 'signin' || pending?.action === 'welcome'
        ? '/'
        : '/members'
  window.history.replaceState(null, '', `${window.location.pathname}#${page}`)

  const action = pending?.action ?? 'link'
  const idToken = answer.get('id_token')
  if (answer.get('error') === 'access_denied') returned = { action, problem: 'cancelled' }
  else if (
    !pending ||
    pending.state !== state ||
    Date.now() - pending.at > PENDING_MS ||
    !idToken ||
    nonceOf(idToken) !== pending.nonce
  )
    returned = { action, problem: 'failed' }
  else returned = { action, idToken }
}

/** The answer, once, for the screen that asked. */
export function takeGoogleReturn(action: GoogleTrip['action']): GoogleReturn | null {
  if (returned?.action !== action) return null
  const r = returned
  returned = null
  return r
}

export const googleProblem = {
  cancelled: 'Google sign-in was cancelled. You can try again any time.',
  failed:
    'Google sign-in didn’t come back properly. Please try again, staying in the same app until it finishes.',
  inApp:
    'Google won’t sign you in inside this app. Open this page in Safari or Chrome first (look for ••• or the share button).',
  start: 'Couldn’t reach Google. Check your connection and try again.',
}
