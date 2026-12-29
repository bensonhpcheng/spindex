import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useRecords } from '../lib/recordsStore'
import { useAuth } from '../lib/AuthContext'
import { undoPlay } from '../lib/recordsStore'
import { REPEAT_WINDOW_MS, isPutAway, lastPlayedMillis, sidesOf, trackAt } from '../lib/spins'
import { SIDE_KEY, lastLogged, rememberLogged, useFollowPlays, useStation } from '../lib/station'
import { duration, totalMs } from '../lib/tracklist'
import { useWakeLock } from '../lib/useWakeLock'
import Icon from '../components/Icon'
import Sleeve from '../components/Sleeve'

const UNDO_MS = 15_000

/** An update may reload the page mid-record: carry on with the side that was on. */
function kept(id: string | undefined): { side: number; startedAt: number } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(SIDE_KEY) ?? 'null') as {
      id: string
      side: number
      startedAt: number
    } | null
    return v && v.id === id && Date.now() - v.startedAt < 60 * 60_000 ? v : null
  } catch {
    return null
  }
}

/** Another record starts afresh: its own side, clock and place in the list. */
export default function NowPlaying() {
  const { id } = useParams()
  return <Playing key={id} id={id} />
}

/**
 * ADR-057, 073: the full-screen view beside the turntable: the cover, the side
 * and track that's playing, and a reminder when it's about to run out.
 */
function Playing({ id }: { id: string | undefined }) {
  const { accountId } = useAuth()
  const navigate = useNavigate()
  const { records, loading } = useRecords()
  const record = records.find((r) => r.id === id)
  const [side, setSide] = useState(() => kept(id)?.side ?? 0)
  const [startedAt, setStartedAt] = useState<number | null>(() => kept(id)?.startedAt ?? null)
  const [now, setNow] = useState(Date.now)
  const [station] = useStation()
  const [play, setPlay] = useState(() => {
    const last = lastLogged()
    return last && last.recordId === id ? last : null
  })
  const list = useRef<HTMLOListElement>(null)
  useWakeLock()
  useFollowPlays(records, !loading, id ?? null)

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

  const sides = record ? sidesOf(record) : []
  const current = sides[side] ?? sides[0]
  const next = sides[side + 1]
  const tracks = current?.tracks ?? record?.tracks ?? []
  // A CD plays through; a record whose sides aren't known can't be timed.
  const length = current
    ? current.ms
    : record?.format === 'cd' && tracks.length && tracks.every((t) => t.ms)
      ? totalMs(tracks)
      : null
  const elapsed = now - start
  const left = length != null ? length - elapsed : null
  const over = left !== null && left <= 0
  const playing = length != null ? trackAt(tracks, elapsed) : -1
  const putAway = station && isPutAway(left, elapsed, Boolean(next))

  useEffect(() => {
    if (putAway) navigate('/spin', { replace: true })
  }, [putAway, navigate])

  // Keep the track that's on in view, moving only the list.
  useEffect(() => {
    const ol = list.current
    const li = ol?.children[playing] as HTMLElement | undefined
    if (ol && li) ol.scrollTop = li.offsetTop - ol.clientHeight / 3
  }, [playing, side])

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

  function flipTo(n: number) {
    setSide(n)
    setStartedAt(Date.now())
    setNow(Date.now())
    try {
      sessionStorage.setItem(SIDE_KEY, JSON.stringify({ id, side: n, startedAt: Date.now() }))
    } catch {
      /* not kept: a reload starts from side A */
    }
  }

  function undo() {
    if (!play || !accountId) return
    undoPlay(accountId, play.recordId, play.playId, play.previous ?? null)
    rememberLogged(null)
    setPlay(null)
    navigate('/spin', { replace: true })
  }

  // A few pixels every minute, so a still picture doesn't burn into the screen.
  const minute = Math.floor(now / 60_000)
  const drift = station
    ? {
        transform: `translate(${(minute % 5) * 2 - 4}px, ${(Math.floor(minute / 5) % 5) * 2 - 4}px)`,
      }
    : undefined

  return (
    <section className="np" style={drift}>
      <div className="np-close">
        {play && now - play.at < UNDO_MS && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={undo}>
            Undo play
          </button>
        )}
        <Link to="/spin" className="btn btn-sm">
          {station ? (
            'Change record'
          ) : (
            <>
              <Icon name="close" size={15} /> Done
            </>
          )}
        </Link>
      </div>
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

        <div className="np-status">
          {left !== null &&
            (over && next ? (
              <button type="button" className="np-flip is-over" onClick={() => flipTo(side + 1)}>
                Time to flip. Tap when {next.label} is on
              </button>
            ) : (
              <p className={`np-flip${over ? ' is-over' : ''}`} role={over ? 'status' : undefined}>
                {over
                  ? current
                    ? 'That’s the last side'
                    : 'That’s the end'
                  : `About ${Math.ceil(left / 60_000)} min left${current ? ` on ${current.label}` : ''}`}
              </p>
            ))}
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
        </div>

        {tracks.length > 0 ? (
          <ol className="np-tracks" ref={list}>
            {tracks.map((t, i) => (
              <li key={`${t.pos}-${i}`} aria-current={i === playing || undefined}>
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
