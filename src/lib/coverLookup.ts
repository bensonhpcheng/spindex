import { useEffect, useState } from 'react'
import { findCover } from './covers'
import type { CoverWanted } from './covers'
import { matchKey } from './records'

/**
 * ADR-050: real covers by default, generated art only as the fallback.
 * One shared queue for every automatic lookup (shelf records and Buy next
 * suggestions), spaced to stay under iTunes' ~20 searches a minute, with
 * answers remembered on this device so each album is searched once.
 */

// v2: v1 could hold misses that were really iTunes refusing a burst (ADR-052).
const STORE = 'spindex.coverCache2'
const GAP_MS = 4000 // 15 a minute: safely under iTunes' ~20
/** A miss is retried after this long: catalogues grow. */
export const MISS_RETRY_MS = 30 * 86_400_000
const MAX_ENTRIES = 3000

interface Entry {
  url: string | null
  at: number
}

export const coverKey = (artist: string, title: string, w: CoverWanted = {}) => {
  const base = `${matchKey(artist)}|${matchKey(title)}`
  // ADR-051: a live or exclusive copy is a different search than the plain album.
  const edition = w.edition && w.edition !== 'standard' ? w.edition : ''
  const variant = matchKey(w.variant ?? '')
  return edition || variant ? `${base}|${edition}|${variant}|${w.format ?? ''}` : base
}

function readCache(): Record<string, Entry> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, Entry>
  } catch {
    return {}
  }
}

function writeCache(cache: Record<string, Entry>) {
  const keys = Object.keys(cache)
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => cache[a].at - cache[b].at)
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((k) => delete cache[k])
  }
  try {
    localStorage.setItem(STORE, JSON.stringify(cache))
  } catch {
    // Storage full or blocked: lookups still work, just not remembered.
  }
}

/** What this device already knows: a URL, null for a recent miss, undefined if never asked. */
export function cachedCover(
  artist: string,
  title: string,
  now = Date.now(),
  wanted: CoverWanted = {},
): string | null | undefined {
  const e = readCache()[coverKey(artist, title, wanted)]
  if (!e) return undefined
  if (e.url) return e.url
  return now - e.at < MISS_RETRY_MS ? null : undefined
}

let chain: Promise<unknown> = Promise.resolve()
let lastNetwork = 0
const inflight = new Map<string, Promise<string | null>>()

/** Finds a cover, from the cache or (queued, one at a time) online. Never throws. */
export function lookupCover(
  artist: string,
  title: string,
  find: typeof findCover = findCover,
  gapMs = GAP_MS,
  wanted: CoverWanted = {},
): Promise<string | null> {
  const known = cachedCover(artist, title, Date.now(), wanted)
  if (known !== undefined) return Promise.resolve(known)
  const key = coverKey(artist, title, wanted)
  const pending = inflight.get(key)
  if (pending) return pending

  const job = chain.then(async () => {
    const again = cachedCover(artist, title, Date.now(), wanted)
    if (again !== undefined) return again
    const wait = lastNetwork + gapMs - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastNetwork = Date.now()
    let url: string | null = null
    let ok = true
    try {
      url = (await find(artist, title, undefined, undefined, wanted))?.coverUrl ?? null
    } catch {
      ok = false // offline or blocked: don't remember it as a miss
    }
    if (ok) {
      const cache = readCache()
      cache[key] = { url, at: Date.now() }
      writeCache(cache)
    }
    return url
  })
  chain = job.catch(() => undefined)
  const done = job.finally(() => inflight.delete(key))
  inflight.set(key, done)
  return done
}

/** A cover for an album that isn't on the shelf (Buy next). Null until found, or if none. */
export function useLookedUpCover(artist: string, title: string, enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(() =>
    enabled ? (cachedCover(artist, title) ?? null) : null,
  )
  useEffect(() => {
    if (!enabled || !artist || !title) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = (n: number) =>
      void lookupCover(artist, title).then((u) => {
        if (!live) return
        setUrl(u)
        // ADR-052: a search that failed (not "no cover") is retried, a minute apart.
        if (!u && cachedCover(artist, title) === undefined && n < 3) {
          timer = setTimeout(() => attempt(n + 1), 60_000)
        }
      })
    attempt(0)
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [artist, title, enabled])
  return url
}

/** The edition fields of a record, as a cover search wants them. */
export const wantedFor = (r: CoverWanted): CoverWanted => ({
  edition: r.edition,
  variant: r.variant,
  format: r.format,
})

/** Shelf and editor lookups go through here, so a record's edition always shapes its cover. */
export const lookupRecordCover = (r: { artist: string; title: string } & CoverWanted) =>
  lookupCover(r.artist, r.title, findCover, GAP_MS, wantedFor(r))
