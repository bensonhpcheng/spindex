import { registerSW } from 'virtual:pwa-register'
import { formIsBusy, onUpdateHoldChange } from './updateHold'

declare const __APP_VERSION__: string
declare const __BUILT_AT__: string
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'
export const BUILT_AT = typeof __BUILT_AT__ === 'string' ? __BUILT_AT__ : ''

let registration: ServiceWorkerRegistration | undefined
let pendingReload = false
let watching = false

/**
 * ADR-052 / ADR-064: a new version installs itself. The worker skipWaiting
 * and claims clients, so copies already installed (whose autoUpdate client
 * never sends SKIP_WAITING) are not left on the old version. The page reloads
 * into the new version only when no form is being filled in (L1).
 *
 * The browser only looks for an update on a full page load, which a Home
 * Screen app or a long-open PC tab rarely does, so look whenever the app
 * comes back to the foreground, and hourly while it stays open.
 */
export function startUpdates(): void {
  if (!('serviceWorker' in navigator)) return
  watchForSafeReload()
  registerSW({
    immediate: true,
    onNeedReload: reloadWhenSafe,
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

/** Reload now, or wait until the form is no longer dirty. */
export function reloadWhenSafe(reload: () => void = () => window.location.reload()): void {
  watchForSafeReload()
  if (formIsBusy()) {
    pendingReload = true
    pendingReloadFn = reload
    return
  }
  pendingReload = false
  reload()
}

let pendingReloadFn: () => void = () => window.location.reload()

function flushPendingReload(): void {
  if (!pendingReload || formIsBusy()) return
  const reload = pendingReloadFn
  pendingReload = false
  reload()
}

function watchForSafeReload(): void {
  if (watching) return
  watching = true
  const flush = () => flushPendingReload()
  document.addEventListener('focusout', flush)
  document.addEventListener('input', flush)
  document.addEventListener('change', flush)
  onUpdateHoldChange(flush)
}

/** Test helper. */
export function resetUpdateReload(): void {
  pendingReload = false
  pendingReloadFn = () => window.location.reload()
}

/**
 * Settings → "Check for update": compares this copy with the published one.
 * When they differ, the update starts here and the page reloads itself into it
 * once no form is being filled in.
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
