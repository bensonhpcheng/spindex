/**
 * Generated sleeve art for records without a cover (every manual entry, and
 * any Discogs cover that fails to load — SPEC §4.6 says coverUrl is refetchable,
 * not permanent). Deterministic: the same artist + title always gets the same
 * sleeve, on every device, with no stored file (no Firebase Storage on Spark).
 */

export const PATTERNS = ['rings', 'stripes', 'split', 'sun', 'grid', 'wave'] as const
export type Pattern = (typeof PATTERNS)[number]

export interface SleeveArt {
  /** Two hues, 0–359. */
  hueA: number
  hueB: number
  pattern: Pattern
  /** Gradient angle in degrees. */
  angle: number
}

/** FNV-1a, 32-bit. Small, fast, and stable across JS engines. */
export function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function sleeveArt(artist: string, title: string): SleeveArt {
  const seed = hash(`${artist.trim().toLowerCase()}\u0000${title.trim().toLowerCase()}`)
  const hueA = seed % 360
  // Second hue 40–180° away: always related, never muddy.
  const hueB = (hueA + 40 + ((seed >>> 9) % 140)) % 360
  return {
    hueA,
    hueB,
    pattern: PATTERNS[(seed >>> 17) % PATTERNS.length],
    angle: ((seed >>> 3) % 8) * 45,
  }
}
