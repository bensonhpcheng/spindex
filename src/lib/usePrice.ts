import { useEffect, useState } from 'react'
import { DiscogsRejected, discogsLogin } from './discogs'
import { PRICE_TTL_MS, cachedPrice, findPrice } from './prices'
import type { Price, Priced } from './prices'

export type PriceState =
  | { kind: 'off' }
  | { kind: 'loading' }
  | { kind: 'price'; price: Price }
  | { kind: 'unlisted' }
  | { kind: 'failed'; expired: boolean }

// One question at a time: Discogs allows 60 a minute, and a long wantlist asks at once.
let queue: Promise<unknown> = Promise.resolve()

/** The going rate, looked up when `ask` is true. A price already fetched today shows either way. */
export function usePrice(w: Priced, ask: boolean): PriceState {
  const { artist, title, discogsReleaseId = null, discogsMasterId = null } = w
  const [state, setState] = useState<PriceState>(() => {
    const price = cachedPrice(w)
    return price ? { kind: 'price', price } : { kind: 'off' }
  })
  // A screen left open: when the price is six hours old, ask again.
  const [round, setRound] = useState(0)
  const expires = state.kind === 'price' ? state.price.at + PRICE_TTL_MS : null
  useEffect(() => {
    if (expires === null) return
    const timer = setTimeout(() => setRound((n) => n + 1), Math.max(1000, expires - Date.now()))
    return () => clearTimeout(timer)
  }, [expires])

  useEffect(() => {
    const item = { artist, title, discogsReleaseId, discogsMasterId }
    const known = cachedPrice(item)
    if (known) return setState({ kind: 'price', price: known })
    if (!ask || !discogsLogin()) return setState({ kind: 'off' })
    let live = true
    setState({ kind: 'loading' })
    queue = queue.then(async () => {
      if (!live) return
      try {
        const price = await findPrice(item)
        if (live) setState(price ? { kind: 'price', price } : { kind: 'unlisted' })
      } catch (err) {
        if (live) setState({ kind: 'failed', expired: err instanceof DiscogsRejected })
      }
    })
    return () => {
      live = false
    }
  }, [artist, title, discogsReleaseId, discogsMasterId, ask, round])
  return state
}
