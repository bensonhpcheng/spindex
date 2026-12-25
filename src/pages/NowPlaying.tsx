import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useRecords } from '../lib/recordsStore'
import { REPEAT_WINDOW_MS, lastPlayedMillis, sidesOf } from '../lib/spins'
import { duration } from '../lib/tracklist'
import { useWakeLock } from '../lib/useWakeLock'
import Icon from '../components/Icon'
import Sleeve from '../components/Sleeve'

/**
 * ADR-057: the full-screen view for the iPad beside the turntable: the cover,
 * the side that's playing, and a reminder when it's about to run out.
 */
export default function NowPlaying() {
  const { id } = useParams()
  const { records, loading } = useRecords()
  const record = records.find((r) => r.id === id)
  const [side, setSide] = useState(0)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now)
  useWakeLock()

  useEffect(() => {
    document.body.classList.add('now-playing')
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => {
      document.body.classList.remove('now-playing')
      window.clearInterval(timer)
    }
  }, [])

  // Opened a few minutes after logging the play: the side started then, not now.
  const opened = useState(Date.now)[0]
  const logged = record ? lastPlayedMillis(record) : null
  const start =
    startedAt ??
    (logged !== null && opened - logged < REPEAT_WINDOW_MS ? Math.min(logged, opened) : opened)

  if (loading) return null
  if (!record)
    return (
      <section className="not-found">
        <h2>That record isn&rsquo;t on the shelf</h2>
        <Link to="/spin" className="btn">
          Back to Spin
        </Link>
      </section>
    )

  const sides = sidesOf(record)
  const current = sides[side]
  const next = sides[side + 1]
  const left = current?.ms != null ? current.ms - (now - start) : null
  const over = left !== null && left <= 0
  const tracks = current?.tracks ?? record.tracks ?? []

  function flipTo(n: number) {
    setSide(n)
    setStartedAt(Date.now())
    setNow(Date.now())
  }

  return (
    <section className="np">
      <Link to="/spin" className="btn btn-sm np-close">
        <Icon name="close" size={15} /> Done
      </Link>
      <div className="np-art">
        <Sleeve
          artist={record.artist}
          title={record.title}
          coverUrl={record.coverUrl}
          format={record.format}
        />
      </div>
      <div className="np-body">
        <p className="eyebrow">{current ? `Now playing · ${current.label}` : 'Now playing'}</p>
        <h2>{record.title}</h2>
        <p className="np-artist">{record.artist}</p>

        {left !== null && (
          <p className={`np-flip${over ? ' is-over' : ''}`} role={over ? 'alert' : undefined}>
            {over
              ? next
                ? `Time to flip to ${next.label}`
                : 'That’s the last side'
              : `About ${Math.ceil(left / 60_000)} min left on ${current.label}`}
          </p>
        )}
        {sides.length > 1 && (
          <div className="segmented np-sides" role="group" aria-label="Side">
            {sides.map((s, n) => (
              <button
                key={s.label + n}
                type="button"
                aria-pressed={n === side}
                onClick={() => flipTo(n)}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {tracks.length > 0 ? (
          <ol className="np-tracks">
            {tracks.map((t, i) => (
              <li key={`${t.pos}-${i}`}>
                <span className="track-pos">{t.pos}</span>
                <span className="track-main">
                  {t.title}
                  {t.artist && <span className="muted">{t.artist}</span>}
                </span>
                <span className="track-time">{duration(t.ms)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">
            No tracklist yet. <Link to={`/record/${record.id}`}>Add one</Link> to see the sides and
            get a flip reminder.
          </p>
        )}
      </div>
    </section>
  )
}
