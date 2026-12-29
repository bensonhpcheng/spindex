import { useEffect, useState } from 'react'
import { searchItunes } from '../lib/covers'
import type { AlbumMatch } from '../lib/covers'
import { useOnline } from '../lib/useOnline'
import Icon from './Icon'
import { EDITION_LABELS, detectEdition } from '../lib/records'

/**
 * T-21: search a catalogue, tap a result, the form fills in — with the real
 * cover. Offline, it hides itself and the manual form is the whole screen.
 */
export default function AlbumSearch({
  onPick,
  onManual,
  autoFocus = false,
  initialTerm = '',
}: {
  onPick: (match: AlbumMatch) => void
  /** ADR-049: search came up empty (or the user prefers typing): move to the manual fields. */
  onManual: (term: string) => void
  autoFocus?: boolean
  /** Typed on another screen already: search for it straight away. */
  initialTerm?: string
}) {
  const online = useOnline()
  const [term, setTerm] = useState(initialTerm)
  const [results, setResults] = useState<AlbumMatch[]>([])
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle')

  useEffect(() => {
    const q = term.trim()
    if (q.length < 3) {
      setResults([])
      setState('idle')
      return
    }
    let stale = false
    const timer = setTimeout(() => {
      setState('loading')
      searchItunes(q, 8)
        .then((r) => !stale && (setResults(r), setState(r.length ? 'idle' : 'empty')))
        .catch(() => !stale && setState('error'))
    }, 450) // debounce: respect the ~20/min limit while typing
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [term])

  if (!online) return null

  return (
    <div className="album-search">
      <label className="search">
        <Icon name="search" />
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Artist or album"
          aria-label="Search for an album"
          autoComplete="off"
          autoFocus={autoFocus}
        />
      </label>
      {state === 'loading' && <p className="muted small">Searching…</p>}
      {(state === 'error' || state === 'empty') && (
        <p className="search-miss">
          {state === 'error' ? 'Search isn’t responding.' : `Nothing found for “${term.trim()}”.`}{' '}
          <button type="button" className="linklike" onClick={() => onManual(term.trim())}>
            Enter it manually
          </button>{' '}
          — shop exclusives, private pressings and bootlegs often aren&rsquo;t listed.
        </p>
      )}
      {state === 'idle' && term.trim().length === 0 && (
        <p className="muted small search-tip">
          Tip: add &ldquo;live&rdquo; to find live albums. For a shop exclusive or colour variant,
          pick the regular album, then set <strong>Edition</strong> below.{' '}
          <button type="button" className="linklike" onClick={() => onManual('')}>
            Or type everything in
          </button>
        </p>
      )}
      {results.length > 0 && (
        <ul className="album-results">
          {results.map((r) => (
            <li key={`${r.artist}-${r.title}-${r.coverUrl}`}>
              <button
                type="button"
                onClick={() => {
                  onPick(r)
                  setTerm('')
                  setResults([])
                }}
              >
                <img src={r.coverUrl} alt="" loading="lazy" />
                <span className="list-main">
                  <span className="list-title">{r.title}</span>
                  <span className="list-artist">
                    {r.artist}
                    {r.year ? ` · ${r.year}` : ''}
                    {detectEdition(r.title) !== 'standard' &&
                      ` · ${EDITION_LABELS[detectEdition(r.title)]}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
