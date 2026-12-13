import { useEffect, useState } from 'react'
import { searchItunes } from '../lib/covers'
import type { AlbumMatch } from '../lib/covers'
import { useOnline } from '../lib/useOnline'
import Icon from './Icon'

/**
 * T-21: search a catalogue, tap a result, the form fills in — with the real
 * cover. Offline, it hides itself and the manual form is the whole screen.
 */
export default function AlbumSearch({ onPick }: { onPick: (match: AlbumMatch) => void }) {
  const online = useOnline()
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<AlbumMatch[]>([])
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')

  useEffect(() => {
    const q = term.trim()
    if (q.length < 3) {
      setResults([])
      return
    }
    let stale = false
    const timer = setTimeout(() => {
      setState('loading')
      searchItunes(q, 8)
        .then((r) => !stale && (setResults(r), setState('idle')))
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
          placeholder="Search for the album to fill this in"
          aria-label="Search for an album"
          autoComplete="off"
        />
      </label>
      {state === 'loading' && <p className="muted small">Searching…</p>}
      {state === 'error' && (
        <p className="muted small">Search isn’t responding — type it in below instead.</p>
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
