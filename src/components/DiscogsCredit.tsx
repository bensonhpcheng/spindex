/** ADR-033: Discogs' terms ask for this next to anything that came from their API. */
export default function DiscogsCredit({ href = 'https://www.discogs.com' }: { href?: string }) {
  return (
    <p className="muted small discogs-credit">
      <a href={href} target="_blank" rel="noopener">
        Data provided by Discogs
      </a>
    </p>
  )
}
