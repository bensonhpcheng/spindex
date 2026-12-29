import { registerSW } from 'virtual:pwa-register'
import { canReload, whenIdle } from './updateHold'

declare const __APP_VERSION__: string
declare const __BUILT_AT__: string
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'
export const BUILT_AT = typeof __BUILT_AT__ === 'string' ? __BUILT_AT__ : ''

const reload = () => window.location.reload()

let registration: ServiceWorkerRegistration | undefined

/**
 * ADR-052, ADR-064: a new version downloads in the background, waits until
 * nothing would be lost, then takes over and the page reloads into it. The
 * browser only looks for one on a full page load, which a Home Screen app or a
 * long-open PC tab rarely does, so look whenever the app comes back to the
 * foreground, and hourly while it stays open.
 */
export function startUpdates(): void {
  if (!('serviceWorker' in navigator)) return
  // Tells sw-takeover.js that this copy applies updates itself.
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    if ((event.data as { type?: string } | null)?.type === 'WHO_UPDATES')
      event.ports[0]?.postMessage('me')
  })
  // Listening this way leaves messages queued until told to start.
  navigator.serviceWorker.startMessages()
  const takeOver = registerSW({
    immediate: true,
    onNeedRefresh: () => whenIdle(() => void takeOver()),
    // Another tab may have started it while this one has a form open.
    onNeedReload: () => (canReload() ? reload() : whenIdle(reload)),
    onRegisteredSW(_url, reg) {
      registration = reg
      if (!reg) return
      const check = () => void reg.update().catch(() => undefined)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
      setInterval(check, 60 * 60 * 1000)
    },
  })
}

/**
 * Settings → "Check for update": compares this copy with the published one.
 * When they differ, the update starts here and the page reloads itself into it.
 */
export async function checkForUpdate(
  f: typeof fetch = fetch,
  mine = APP_VERSION,
): Promise<{ kind: 'latest' | 'unknown' } | { kind: 'newer'; version: string }> {
  try {
    const res = await f(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return { kind: 'unknown' }
    const { version } = (await res.json()) as { version?: unknown }
    if (typeof version !== 'string' || !version) return { kind: 'unknown' }
    if (version === mine) return { kind: 'latest' }
    void registration?.update().catch(() => undefined)
    return { kind: 'newer', version }
  } catch {
    return { kind: 'unknown' }
  }
}
