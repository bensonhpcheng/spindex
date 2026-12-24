import { registerSW } from 'virtual:pwa-register'

declare const __APP_VERSION__: string
declare const __BUILT_AT__: string
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'
export const BUILT_AT = typeof __BUILT_AT__ === 'string' ? __BUILT_AT__ : ''

let registration: ServiceWorkerRegistration | undefined

/**
 * ADR-052: a new version installs itself and the page reloads into it
 * (autoUpdate). The browser only looks for one on a full page load, which a
 * Home Screen app or a long-open PC tab rarely does, so look whenever the app
 * comes back to the foreground, and hourly while it stays open.
 */
export function startUpdates(): void {
  if (!('serviceWorker' in navigator)) return
  registerSW({
    immediate: true,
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

/** Settings → "Check for update": looks now; a newer version reloads the page by itself. */
export async function checkForUpdate(): Promise<'checked' | 'unsupported'> {
  if (!registration) return 'unsupported'
  await registration.update().catch(() => undefined)
  return 'checked'
}
