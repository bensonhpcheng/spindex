import { bare } from './releaseLookup'
import type { Pressing } from './releaseLookup'
import type { PressingDetails } from './discogs'
import type { CollectionRecord } from './records'

/** ADR-075: telling pressings with the same barcode apart. */

export const FACTS = {
  title: 'Title',
  country: 'Country',
  year: 'Pressed',
  variant: 'Color or edition',
  format: 'Format',
  label: 'Label and number',
  plant: 'Pressed by',
} as const
export type FactKey = keyof typeof FACTS
export const FACT_KEYS = Object.keys(FACTS) as FactKey[]

export function factsOf(p: Pressing, d?: PressingDetails | null): Record<FactKey, string | null> {
  return {
    title: p.title || null,
    country: p.country,
    year: d?.released || (p.pressYear ? String(p.pressYear) : null),
    variant: p.variant,
    format: p.formatLine ?? (p.format === 'vinyl' ? 'Vinyl' : p.format === 'cd' ? 'CD' : null),
    label: p.label,
    plant: d?.pressedBy ?? null,
  }
}

const same = (a: string | null, b: string | null) => bare(a ?? '') === bare(b ?? '')

/** The facts on which these pressings are not all alike: the ones worth reading. */
export function differing(list: readonly Pressing[]): FactKey[] {
  const all = list.map((p) => factsOf(p))
  return FACT_KEYS.filter((k) => all.some((f) => !same(f[k], all[0][k])))
}

const IN_WORDS: Record<FactKey, string> = {
  title: 'title',
  country: 'country',
  year: 'year',
  variant: 'color or edition',
  format: 'format',
  label: 'label',
  plant: 'plant',
}
export function differInWords(list: readonly Pressing[]): string {
  const words = differing(list).map((k) => IN_WORDS[k])
  if (!words.length) return ''
  const last = words.pop()!
  return `They differ in ${words.length ? `${words.join(', ')} and ${last}` : last}.`
}

export const NOT_STATED = 'Not stated'
export type Narrowing = Partial<Record<FactKey, string>>

/** Buttons to narrow a long list: the few values a fact takes, most common first. */
export function narrowBy(list: readonly Pressing[]): { key: FactKey; values: string[] }[] {
  if (list.length < 4) return []
  return (['country', 'year', 'variant'] as const).flatMap((key) => {
    const count = new Map<string, number>()
    for (const p of list) {
      const v = factsOf(p)[key] ?? NOT_STATED
      count.set(v, (count.get(v) ?? 0) + 1)
    }
    if (count.size < 2 || count.size > 8) return []
    return [{ key, values: [...count].sort((a, b) => b[1] - a[1]).map(([v]) => v) }]
  })
}

export const passes = (p: Pressing, by: Narrowing): boolean =>
  Object.entries(by).every(([k, v]) => !v || (factsOf(p)[k as FactKey] ?? NOT_STATED) === v)

/** What's scratched in by the label, typed loosely: spaces, dashes and case don't matter. */
export function runoutMatches(d: PressingDetails | null | undefined, typed: string): boolean {
  const q = bare(typed)
  return q.length > 0 && (d?.runouts ?? []).some((r) => bare(r).includes(q))
}

/** Nothing you entered speaks against this pressing, and something speaks for it. */
export function fitsEntry(p: Pressing, r: CollectionRecord): boolean {
  let agree = 0
  const check = (mine: string, theirs: string) => {
    if (!mine || !theirs) return true
    const ok = theirs.includes(mine) || mine.includes(theirs)
    if (ok) agree++
    return ok
  }
  return (
    check(String(r.pressYear ?? ''), String(p.pressYear ?? '')) &&
    check(bare(r.catalogNo ?? ''), bare(p.catalogNo ?? '')) &&
    check(bare(r.variant ?? ''), bare(p.variant ?? '')) &&
    agree > 0
  )
}

/** One album in several pressings, not several albums that share a number. */
export function oneAlbum(list: readonly Pressing[]): boolean {
  const album = (p: Pressing) => p.masterId ?? p.groupId ?? `${bare(p.artist)}|${bare(p.title)}`
  return list.every((p) => album(p) === album(list[0]))
}

/** "I can't tell": only what every one of them agrees on, tied to none of them. */
export function inCommon(list: readonly Pressing[]): Pressing {
  const [first] = list
  const shared = <K extends keyof Pressing>(key: K): Pressing[K] | null =>
    list.every((p) => same(String(p[key] ?? ''), String(first[key] ?? '')))
      ? (first[key] ?? null)
      : null
  return {
    artist: first.artist,
    title: first.title,
    releaseId: null,
    groupId: shared('groupId'),
    masterId: shared('masterId') ?? null,
    pressYear: shared('pressYear'),
    year: shared('year'),
    format: shared('format'),
    edition: shared('edition') ?? 'standard',
    variant: shared('variant'),
    label: shared('label'),
    catalogNo: shared('catalogNo'),
    country: shared('country'),
    coverUrl: null,
  }
}
