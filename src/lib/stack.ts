import type { Pressing } from './releaseLookup'

/** ADR-057: the pile being scanned in, before any of it is saved. */
export interface StackItem {
  code: string
  state: 'waiting' | 'found' | 'none' | 'failed'
  /** Pressings that share the barcode; `pick` is the chosen one. */
  list: Pressing[]
  pick: number
  /** Ticked: added, or if it's already on the shelf, updated. */
  include: boolean
  /** Someone said which of the pressings it is; until then `pick` is a guess. */
  picked?: boolean
  /** "I can't tell": save only what all the pressings share. */
  unsure?: boolean
  /** ADR-072: for one already on the shelf, everything the sources know about it. */
  known?: Pressing[]
  /** Which of several copies it is. */
  copy?: string
  /** Add it as another copy instead. */
  asNew?: boolean
  /** Also replace what was entered before. */
  replace?: boolean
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
