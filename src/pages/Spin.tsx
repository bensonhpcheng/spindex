import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Timestamp } from 'firebase/firestore'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { logPlay, undoPlay, useRecords } from '../lib/recordsStore'
import { playTotals, recentRepeat, recentlyPlayed, spinRack } from '../lib/spins'
import type { CollectionRecord } from '../lib/records'
import { myMemberId } from '../lib/me'
import { useListening } from '../lib/listeningStore'
import { useWakeLock } from '../lib/useWakeLock'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'
import PickForMe from '../components/PickForMe'
import Rediscover from '../components/Rediscover'

type Toast =
  | {
      kind: 'logged'
      record: CollectionRecord
      playId: string
      previous: Timestamp | null
      n: number
    }
  | { kind: 'repeat'; record: CollectionRecord; minutes: number }

const UNDO_MS = 10_000

/** Station mode hides the app's header and footer so the rack fills the screen. */
function useStationMode(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem('spindex.station') === '1')
  useEffect(() => {
    document.body.classList.toggle('station', on)
    return () => document.body.classList.remove('station')
  }, [on])
  return [
    on,
    (next: boolean) => {
      localStorage.setItem('spindex.station', next ? '1' : '0')
      setOn(next)
    },
  ]
}

/**
 * ADR-046: Now Spinning. Built for an iPad left at the turntable: big covers,
 * one tap logs a play, Undo for ten seconds, double taps caught.
 */
export default function Spin() {
  const { user, accountId } = useAuth()
  const { members } = useMembers(accountId)
  const { records, loading } = useRecords()
  const { docs: listening, error: listeningError } = useListening(accountId)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<Toast | null>(null)
  const [memberId, setMemberIdState] = useState(() => localStorage.getItem('spindex.spinMember'))
  const [station, setStation] = useStationMode()
  const timer = useRef<number | undefined>(undefined)
  useWakeLock()

  const listener =
    members.find((m) => m.id === memberId) ??
    members.find((m) => m.id === myMemberId(members, user?.uid, accountId)) ??
    members[0]
  const setMember = (id: string) => {
    localStorage.setItem('spindex.spinMember', id)
    setMemberIdState(id)
  }

  const heard = listening.find((d) => d.memberId === listener?.id)

  const recent = useMemo(() => recentlyPlayed(records, 8), [records])
  const rack = useMemo(() => spinRack(records, query), [records, query])
  const totals = useMemo(() => playTotals(records), [records])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function show(next: Toast) {
    window.clearTimeout(timer.current)
    setToast(next)
    timer.current = window.setTimeout(() => setToast(null), UNDO_MS)
  }

  function play(record: CollectionRecord, force = false) {
    if (!accountId || !listener) return
    const minutes = recentRepeat(record)
    if (!force && minutes !== null) return show({ kind: 'repeat', record, minutes })
    const { playId, previous } = logPlay(accountId, record, listener.id)
    show({ kind: 'logged', record, playId, previous, n: (record.playCount ?? 0) + 1 })
    setQuery('')
  }

  function undo() {
    if (toast?.kind !== 'logged' || !accountId) return
    undoPlay(accountId, toast.record.id, toast.playId, toast.previous)
    window.clearTimeout(timer.current)
    setToast(null)
  }

  if (!accountId || loading) return null
  if (listeningError) {
    return (
      <p className="error" role="alert">
        {listeningError}
      </p>
    )
  }

  const tile = (r: CollectionRecord) => (
    <li key={r.id}>
      <button
        type="button"
        className="spin-tile"
        onClick={() => play(r)}
        aria-label={`Log a play of ${r.title} by ${r.artist}`}
      >
        <Sleeve artist={r.artist} title={r.title} coverUrl={r.coverUrl} format={r.format} />
        <span className="spin-title">{r.title}</span>
        <span className="spin-artist">{r.artist}</span>
        {(r.playCount ?? 0) > 0 && <span className="spin-count">{r.playCount}×</span>}
      </button>
    </li>
  )

  return (
    <section className="spin">
      <div className="spin-head">
        <div>
          <h2>What should we play?</h2>
          <p className="muted small">
            Tap what&rsquo;s on the turntable.{' '}
            {totals.plays > 0 &&
              `${totals.plays} ${totals.plays === 1 ? 'play' : 'plays'} logged · ${totals.neverPlayed} not played yet`}
          </p>
        </div>
        <div className="spin-controls">
          {members.length > 1 && (
            <div className="segmented" role="group" aria-label="Who's listening">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={m.id === listener?.id}
                  onClick={() => setMember(m.id)}
                >
                  <span
                    className="chip chip-sm"
                    style={{ background: m.color }}
                    aria-hidden="true"
                  />
                  {m.name}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setStation(!station)}
            aria-pressed={station}
          >
            {station ? 'Exit station mode' : 'Station mode'}
          </button>
        </div>
      </div>

      <label className="search spin-search">
        <Icon name="search" />
        <input
          type="search"
          placeholder="Find a record"
          aria-label="Find a record"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      {records.length === 0 && <p className="muted">Add records to your collection first.</p>}

      {!query && records.length > 1 && <PickForMe records={records} onPlay={(r) => play(r)} />}

      {!query && recent.length > 0 && (
        <>
          <h3 className="spin-section">Played recently</h3>
          <ul className="spin-grid spin-recent">{recent.map(tile)}</ul>
        </>
      )}

      {records.length > 0 && (
        <>
          <h3 className="spin-section">
            {query ? `${rack.length} ${rack.length === 1 ? 'match' : 'matches'}` : 'The rack, A–Z'}
          </h3>
          <ul className="spin-grid">{rack.map(tile)}</ul>
        </>
      )}

      {!query && heard && <Rediscover data={heard} records={records} />}

      {toast && (
        <div className="spin-toast" role="status" aria-live="polite">
          <Sleeve
            artist={toast.record.artist}
            title={toast.record.title}
            coverUrl={toast.record.coverUrl}
            size="sm"
          />
          {toast.kind === 'logged' ? (
            <>
              <span className="spin-toast-text">
                <strong>✓ {toast.record.title}</strong>
                <span>
                  Play #{toast.n}
                  {members.length > 1 && listener ? ` · ${listener.name}` : ''}
                </span>
              </span>
              <button type="button" className="btn btn-sm btn-ghost" onClick={undo}>
                Undo
              </button>
              <Link to={`/spin/${toast.record.id}`} className="btn btn-sm btn-primary">
                Full screen
              </Link>
            </>
          ) : (
            <>
              <span className="spin-toast-text">
                <strong>Already logged</strong>
                <span>
                  {toast.minutes === 0 ? 'just now' : `${toast.minutes} min ago`} — flipped to side
                  B?
                </span>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => play(toast.record, true)}
              >
                Log again
              </button>
              <Link to={`/spin/${toast.record.id}`} className="btn btn-sm btn-primary">
                Full screen
              </Link>
            </>
          )}
        </div>
      )}
    </section>
  )
}
