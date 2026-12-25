import { dollars } from '../lib/prices'
import type { Priced } from '../lib/prices'
import { usePrice } from '../lib/usePrice'

/** "From $50 · 7 for sale", linked to the Discogs page it came from. */
export default function PriceTag({ item, ask = true }: { item: Priced; ask?: boolean }) {
  const state = usePrice(item, ask)
  if (state.kind === 'off') return null
  if (state.kind === 'loading') return <span className="price muted">Checking price…</span>
  if (state.kind === 'unlisted') return <span className="price muted">No price found</span>
  if (state.kind === 'failed')
    return (
      <span className="price muted">
        {state.expired ? 'Reconnect Discogs in Settings' : 'Price unavailable now'}
      </span>
    )
  const { from, forSale, scope, url } = state.price
  return (
    <a className="price" href={url} target="_blank" rel="noopener">
      {forSale === 0 ? (
        'None for sale'
      ) : (
        <>
          {from !== null && <strong>From {dollars(from)}</strong>}
          {from !== null && ' · '}
          {forSale} for sale
        </>
      )}
      <span className="muted">{scope === 'album' ? ' · any version' : ' · this pressing'}</span>
    </a>
  )
}

/** Shown once wherever prices are: ADR-028 wants the caveat in plain sight. */
export function PriceNote() {
  return (
    <p className="muted small">
      Asking prices on Discogs, before shipping. Not what copies actually sold for.
    </p>
  )
}
