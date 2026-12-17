import { useSyncExternalStore } from 'react'

/**
 * Writes are fire-and-forget (see recordsStore). When the server rejects one,
 * Firestore quietly rolls the local change back, so the record just vanishes.
 * This tiny store lets that failure reach the screen instead of the console.
 */
let current: string | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

export function reportSyncError(message: string, err?: unknown): void {
  if (err !== undefined) console.error(`Spindex: ${message}`, err)
  current = message
  emit()
}

export function clearSyncError(): void {
  current = null
  emit()
}

export function useSyncError(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => current,
    () => null,
  )
}
