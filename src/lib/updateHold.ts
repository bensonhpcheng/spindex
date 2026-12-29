import { useEffect } from 'react'

/**
 * ADR-064: what must not be interrupted by an update's reload. Screens holding
 * something unsaved say so; a field someone is typing in counts by itself.
 */
const holds = new Set<symbol>()

export function holdUpdate(): () => void {
  const hold = Symbol()
  holds.add(hold)
  return () => void holds.delete(hold)
}

export function useHoldUpdate(active = true): void {
  useEffect(() => (active ? holdUpdate() : undefined), [active])
}

const typing = () =>
  document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ?? false

export const canReload = () => holds.size === 0 && !typing()

/**
 * Runs `reload` once nothing has been in the way for `quiet` ms: a save or a tap on
 * the next screen gets to finish first.
 */
export function whenIdle(reload: () => void, quiet = 3000, every = 1000): void {
  let since: number | null = null
  const timer = setInterval(() => {
    if (!canReload()) return void (since = null)
    since ??= Date.now()
    if (Date.now() - since < quiet) return
    clearInterval(timer)
    reload()
  }, every)
}
