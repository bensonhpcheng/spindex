import { askDiscogs, discogsUrl, splitTitle } from './discogs'
import { sameAlbum } from './shelf'
import { VARIOUS } from './tracklist'

/**
 * ADR-057: what a record costs on Discogs right now. Their terms allow showing
 * a price for six hours at most, so older ones are dropped, never shown.
 */

export const PRICE_TTL_MS = 6 * 3_600_000
const STORE = 'spindex.prices'

export interface Price {
  /** Cheapest asking price in US dollars; null when nothing is for sale. */
  from: number | null
  forSale: number
  /** One exact pressing, or any version of the album. */
  scope: 'pressing' | 'album'
  url: string
  at: number
}

export interface Priced {
  artist: string
  title: string
  discogsReleaseId?: string | null
  discogsMasterId?: string | null
}

export const priceKey = (w: Priced) =>
  w.discogsReleaseId
    ? `r${w.discogsReleaseId}`
    : `${w.artist}\u0000${w.title}`.normalize('NFC').toLowerCase()

function read(now: number): Record<string, Price | null> {
  try {
    const all = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, Price>
    return Object.fromEntries(
      Object.entries(all).filter(([, p]) => p && now - p.at < PRICE_TTL_MS && p.at <= now),
    )
  } catch {
    return {}
  }
}

export const cachedPrice = (w: Priced, now = Date.now()): Price | null =>
  read(now)[priceKey(w)] ?? null

interface Market {
  id: number
  lowest_price?: number | null
  num_for_sale?: number | null
}

/** Null: Discogs doesn't list the album. Throws when it can't be asked. */
export async function findPrice(
  w: Priced,
  f: typeof fetch = fetch,
  now = Date.now(),
): Promise<Price | null> {
  const known = cachedPrice(w, now)
  if (known) return known
  const save = (m: Market, scope: Price['scope'], url: string): Price => {
    const forSale = m.num_for_sale ?? 0
    const price = { from: forSale ? (m.lowest_price ?? null) : null, forSale, scope, url, at: now }
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...read(now), [priceKey(w)]: price }))
    } catch {
      /* full or blocked storage: the price still shows, it just isn't kept */
    }
    return price
  }

  if (w.discogsReleaseId) {
    const id = encodeURIComponent(w.discogsReleaseId)
    const r = await askDiscogs<Market>(`/releases/${id}?curr_abbr=USD`, f)
    return save(r, 'pressing', discogsUrl(id))
  }
  let id = Number(w.discogsMasterId) || null
  if (!id) {
    const query = new URLSearchParams({
      type: 'master',
      artist: w.artist === VARIOUS ? 'Various' : w.artist,
      release_title: w.title.replace(/\s*[([].*?[)\]]/g, '').trim() || w.title,
      per_page: '10',
    })
    const { results } = await askDiscogs<{ results?: { id: number; title: string }[] }>(
      `/database/search?${query}`,
      f,
    )
    id = results?.find((r) => sameAlbum(splitTitle(r.title), w))?.id ?? null
  }
  if (!id) return null
  const m = await askDiscogs<Market>(`/masters/${id}?curr_abbr=USD`, f)
  return save(m, 'album', `https://www.discogs.com/master/${id}`)
}

export const dollars = (n: number) =>
  n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
  })
