import type { Pressing } from './releaseLookup'

/** ADR-057: the pile being scanned in, before any of it is saved. */
export interface StackItem {
  code: string
  state: 'waiting' | 'found' | 'none' | 'failed'
  /** Pressings that share the barcode; `pick` is the chosen one. */
  list: Pressing[]
  pick: number
  include: boolean
}

const STORE = 'spindex.stack'
export const MAX_STACK = 60
/** Barcodes shared by more pressings than this are rare, and each one takes up storage. */
export const MAX_CHOICES = 25

/** A stray tap on another tab shouldn't lose twenty scans, so the pile outlives the page. */
export function loadStack(): StackItem[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) ?? '[]') as StackItem[]
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

export function saveStack(items: readonly StackItem[]): void {
  try {
    if (items.length) sessionStorage.setItem(STORE, JSON.stringify(items))
    else sessionStorage.removeItem(STORE)
  } catch {
    /* storage full or blocked: the pile still works while the page is open */
  }
}
