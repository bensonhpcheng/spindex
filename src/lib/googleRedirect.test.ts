import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const load = async () => {
  vi.resetModules()
  return import('./googleRedirect')
}
const firebase = (async () =>
  new Response(
    JSON.stringify({ authUri: 'https://accounts.google.com/o/oauth2/auth?client_id=abc.apps' }),
  )) as typeof fetch
const tokenWith = (nonce: string) => `h.${btoa(JSON.stringify({ nonce }))}.s`
const comeBack = (answer: Record<string, string>) =>
  window.history.replaceState(null, '', `/#${new URLSearchParams(answer)}`)

beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

it('sends iPhones and iPads on a full-page trip, not computers (ADR-060)', async () => {
  const { prefersRedirect } = await load()
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605'
  expect(prefersRedirect({ userAgent: mac, maxTouchPoints: 5 })).toBe(true) // iPadOS
  expect(prefersRedirect({ userAgent: 'iPhone', maxTouchPoints: 5 })).toBe(true)
  expect(prefersRedirect({ userAgent: mac, maxTouchPoints: 0 })).toBe(false)
  expect(prefersRedirect({ userAgent: 'Windows NT 10.0', maxTouchPoints: 10 })).toBe(false)
})

it('spots chat apps, whose browsers Google refuses', async () => {
  const { inAppBrowser } = await load()
  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 '
  expect(inAppBrowser(phone + 'Safari Line/14.1.0')).toBe(true)
  expect(inAppBrowser(phone + '[FBAN/FBIOS]')).toBe(true)
  expect(inAppBrowser(phone + 'Version/18.0 Mobile/15E148 Safari/604.1')).toBe(false)
})

it('brings the answer back to the screen that asked, once', async () => {
  const g = await load()
  const q = new URL(await g.googleUrl({ action: 'join', path: '/join/acc/code' }, firebase))
    .searchParams
  expect(q.get('client_id')).toBe('abc.apps')
  const idToken = tokenWith(q.get('nonce')!)
  comeBack({ state: q.get('state')!, id_token: idToken })
  g.readGoogleReturn()
  expect(window.location.hash).toBe('#/join/acc/code')
  expect(g.takeGoogleReturn('link')).toBeNull()
  expect(g.takeGoogleReturn('join')).toEqual({ action: 'join', idToken })
  expect(g.takeGoogleReturn('join')).toBeNull()
})

it('refuses an answer it did not ask for, or one meant for another trip', async () => {
  const g = await load()
  comeBack({ state: 'spindex-google-forged', id_token: tokenWith('x') })
  g.readGoogleReturn()
  expect(g.takeGoogleReturn('link')).toEqual({ action: 'link', problem: 'failed' })

  const q = new URL(await g.googleUrl({ action: 'link' }, firebase)).searchParams
  comeBack({ state: q.get('state')!, id_token: tokenWith('someone else’s'.slice(0, 7)) })
  g.readGoogleReturn()
  expect(g.takeGoogleReturn('link')).toEqual({ action: 'link', problem: 'failed' })
})

it('notices an answer that arrives without a page load', async () => {
  const g = await load()
  const reload = vi.fn()
  g.watchForGoogleReturn(reload)
  window.history.replaceState(null, '', '/#/members')
  window.dispatchEvent(new Event('hashchange'))
  expect(reload).not.toHaveBeenCalled()
  comeBack({ state: 'spindex-google-1', id_token: 'x' })
  window.dispatchEvent(new Event('hashchange'))
  expect(reload).toHaveBeenCalledOnce()
})

it('returns a newcomer to the welcome screen, not to Settings (ADR-062)', async () => {
  const g = await load()
  const q = new URL(await g.googleUrl({ action: 'welcome' }, firebase)).searchParams
  comeBack({ state: q.get('state')!, id_token: tokenWith(q.get('nonce')!) })
  g.readGoogleReturn()
  expect(window.location.hash).toBe('#/')
  expect(g.takeGoogleReturn('link')).toBeNull()
  expect(g.takeGoogleReturn('welcome')).toHaveProperty('idToken')
})

it('says when it was cancelled, and leaves ordinary pages alone', async () => {
  const g = await load()
  const q = new URL(await g.googleUrl({ action: 'link' }, firebase)).searchParams
  comeBack({ state: q.get('state')!, error: 'access_denied' })
  g.readGoogleReturn()
  expect(g.takeGoogleReturn('link')).toEqual({ action: 'link', problem: 'cancelled' })
  window.history.replaceState(null, '', '/#/buy?tab=wants')
  g.readGoogleReturn()
  expect(window.location.hash).toBe('#/buy?tab=wants')
})
