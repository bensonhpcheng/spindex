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

/** Something on screen could not be read. Shown in its place, never as an empty list. */
export function loadProblem(what: string, err: unknown): string {
  console.error(`Spindex: could not load ${what}`, err)
  if ((err as { code?: string } | null)?.code === 'permission-denied') {
    return `Couldn’t load your ${what}: the database refused it. Nothing has been deleted; its rules are likely out of date and need publishing again in the Firebase console.`
  }
  return `Couldn’t load your ${what}. Nothing has been deleted; close and reopen Spindex to try again.`
}
