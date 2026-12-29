import { useEffect } from 'react'

/** Pages with unsaved React state that is not a dirty HTML field (import preview, stack scan). */
let holds = 0
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

export function holdUpdate(): () => void {
  holds += 1
  notify()
  return () => {
    holds = Math.max(0, holds - 1)
    notify()
  }
}

export function onUpdateHoldChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Hold the pending app reload while `active` is true. */
export function useHoldUpdate(active: boolean): void {
  useEffect(() => {
    if (!active) return
    return holdUpdate()
  }, [active])
}

const FIELD =
  'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]), textarea, select, [contenteditable="true"]'

function isEditable(el: Element | null): boolean {
  return el instanceof HTMLElement && el.matches(FIELD)
}

function fieldIsDirty(el: Element): boolean {
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked
    if (el.type === 'file') return Boolean(el.files?.length)
    if (el.type === 'button' || el.type === 'submit' || el.type === 'reset' || el.type === 'hidden')
      return false
    return el.value !== el.defaultValue
  }
  if (el instanceof HTMLTextAreaElement) return el.value !== el.defaultValue
  if (el instanceof HTMLSelectElement) {
    return Array.from(el.options).some((option) => option.selected !== option.defaultSelected)
  }
  return false
}

/**
 * True while a form is being filled in: a field is focused, a control differs
 * from its default, or a page has asked to hold the reload.
 */
export function formIsBusy(root: ParentNode = document): boolean {
  if (holds > 0) return true
  if (root.querySelector('[data-hold-update]')) return true
  if (isEditable(document.activeElement)) return true
  for (const el of root.querySelectorAll(FIELD)) {
    if (fieldIsDirty(el)) return true
  }
  return false
}

/** Test helper: drop every hold. */
export function resetUpdateHolds(): void {
  holds = 0
}
