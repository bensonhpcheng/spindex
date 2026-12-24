import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { setCover, useRecords } from '../lib/recordsStore'
import { findCover, sleep } from '../lib/covers'
import type { AlbumMatch } from '../lib/covers'
import { useOnline } from '../lib/useOnline'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'

type Status =
  | { state: 'waiting' }
  | { state: 'found'; match: AlbumMatch }
  | { state: 'none' }
  | { state: 'done' }

/** iTunes allows ~20 searches a minute; stay under it. */
const GAP_MS = 3200

/**
 * T-21: find real covers for records that only have generated sleeves.
 * Nothing is saved without a yes (per record, or "Use all").
 */
export default function Covers() {
  const { accountId } = useAuth()
  const { records, loading } = useRecords()
  const online = useOnline()

  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState<Record<string, Status>>({})
  // The work list is fixed when the run starts, so accepting a cover (which
  // removes it from "missing") does not reshuffle the screen mid-run.
  const [queue, setQueue] = useState<string[]>([])
  const cancelled = useRef(false)

  useEffect(() => () => void (cancelled.current = true), [])

  if (!accountId || loading) return null
  const missing = records.filter((r) => !r.coverUrl)
  const byId = new Map(records.map((r) => [r.id, r]))
  const list = (queue.length ? queue : missing.map((r) => r.id))
    .map((id) => byId.get(id))
    .filter((r) => r !== undefined)

  async function run() {
    const ids = missing.map((r) => r.id)
    setQueue(ids)
    setRunning(true)
    cancelled.current = false
    for (const [i, id] of ids.entries()) {
      if (cancelled.current) break
      const r = byId.get(id)!
      const match = await findCover(r.artist, r.title, undefined, undefined, {
        edition: r.edition,
        variant: r.variant,
        format: r.format,
      }).catch(() => null) // busy or offline: shown as not found, the background pass retries
      setStatus((s) => ({ ...s, [id]: match ? { state: 'found', match } : { state: 'none' } }))
      if (i < ids.length - 1) await sleep(GAP_MS)
    }
    setRunning(false)
  }

  function accept(id: string, match: AlbumMatch) {
    setCover(accountId!, id, match.coverUrl)
    setStatus((s) => ({ ...s, [id]: { state: 'done' } }))
  }

  const found = Object.entries(status).filter(
    (e): e is [string, { state: 'found'; match: AlbumMatch }] => e[1].state === 'found',
  )
  const checked = Object.keys(status).length

  return (
    <section className="covers">
      <Link to="/collection" className="back-link">
        <Icon name="back" /> Collection
      </Link>
      <h2>Find covers</h2>

      {list.length === 0 ? (
        <p className="muted">Every record has a cover. 🎉</p>
      ) : (
        <>
          <div className="covers-bar">
            <p className="muted">
              {running
                ? `Looking up ${checked + 1} of ${list.length}… (about ${Math.ceil(((list.length - checked) * GAP_MS) / 60000)} min left)`
                : checked
                  ? `Checked ${checked} of ${list.length}. ${found.length} waiting for a yes.`
                  : `${list.length} records use a generated sleeve. Spindex can look up the real covers — you approve each one.`}
            </p>
            {!running && checked === 0 && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!online}
                onClick={() => void run()}
              >
                {online ? 'Find covers' : 'Needs a connection'}
              </button>
            )}
            {found.length > 1 && (
              <button
                type="button"
                className="btn"
                onClick={() => found.forEach(([id, s]) => accept(id, s.match))}
              >
                Use all {found.length}
              </button>
            )}
          </div>

          <ul className="covers-grid">
            {list.map((r) => {
              const s = status[r.id] ?? { state: 'waiting' }
              return (
                <li key={r.id} className={`cover-card is-${s.state}`}>
                  <div className="cover-pair">
                    <Sleeve
                      artist={r.artist}
                      title={r.title}
                      coverUrl={s.state === 'found' ? s.match.coverUrl : r.coverUrl}
                    />
                  </div>
                  <span className="shelf-title">{r.title}</span>
                  <span className="shelf-meta">
                    <span className="shelf-artist">{r.artist}</span>
                  </span>
                  {s.state === 'found' && (
                    <span className="cover-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => accept(r.id, s.match)}
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setStatus((st) => ({ ...st, [r.id]: { state: 'none' } }))}
                      >
                        Skip
                      </button>
                    </span>
                  )}
                  {s.state === 'none' && (
                    <span className="cover-note">No match — keeps its sleeve</span>
                  )}
                  {s.state === 'done' && <span className="cover-note cover-ok">✓ Saved</span>}
                </li>
              )
            })}
          </ul>
          <p className="muted small">Covers from Apple Music and the Cover Art Archive.</p>
        </>
      )}
    </section>
  )
}
