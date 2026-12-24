import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { accountIdFor } from '../lib/accounts'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import { FORMAT_LABELS, filterRecords, matchingTrack, sortRecords } from '../lib/records'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'
import EmptyShelf from '../components/EmptyShelf'
import { useListening } from '../lib/listeningStore'
import { recommend } from '../lib/listening'

/**
 * T-05's core scenario: standing in a record store, one bar of signal. The
 * answer appears as you type, from the local cache — no submit, no network.
 */
export default function Home() {
  const { user } = useAuth()
  const accountId = user ? accountIdFor(user) : null
  const { records, loading } = useRecords()
  const { members } = useMembers(accountId)
  const [query, setQuery] = useState('')
  const { docs: listening } = useListening(accountId)

  if (loading) return null
  if (records.length === 0) return <EmptyShelf />

  const recent = sortRecords(records, 'added').slice(0, 10)
  const member = (id: string) => members.find((m) => m.id === id)
  const showOwners = members.length > 1
  const q = query.trim()
  const matches = q ? sortRecords(filterRecords(records, q), 'artist') : []

  return (
    <section className="home">
      <div className="hero">
        <h2 className="hero-title">What do I own?</h2>
        <div className="hero-search" role="search">
          <Icon name="search" size={22} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${records.length} records`}
            aria-label="Do I own this? Search your collection"
            autoComplete="off"
          />
        </div>

        {q && (
          <div className="answer" aria-live="polite">
            {matches.length === 0 ? (
              <p className="answer-no">
                <span className="answer-mark">✕</span> Not in your collection.{' '}
                <Link to="/record/new">Add it</Link>
              </p>
            ) : (
              <>
                <p className="answer-yes">
                  <span className="answer-mark">✓</span>{' '}
                  {matches.length === 1 ? 'You own it' : `${matches.length} matches`}
                </p>
                <ul className="answer-list">
                  {matches.slice(0, 8).map((r) => (
                    <li key={r.id}>
                      <Link to={`/record/${r.id}`} className="list-row">
                        <Sleeve artist={r.artist} title={r.title} coverUrl={r.coverUrl} size="sm" />
                        <span className="list-main">
                          <span className="list-title">{r.title}</span>
                          <span className="list-artist">
                            {r.artist}
                            {r.year ? ` · ${r.year}` : ''}
                            {r.format !== 'vinyl' ? ` · ${FORMAT_LABELS[r.format]}` : ''}
                          </span>
                          {matchingTrack(r, q) && (
                            <span className="list-track">
                              ♪ {matchingTrack(r, q)!.pos} {matchingTrack(r, q)!.artist ?? r.artist}{' '}
                              – {matchingTrack(r, q)!.title}
                            </span>
                          )}
                        </span>
                        {showOwners && member(r.ownerMemberId) && (
                          <span className="owner-tag">
                            <span
                              className="chip chip-sm"
                              style={{ background: member(r.ownerMemberId)!.color }}
                              aria-hidden="true"
                            />
                            {member(r.ownerMemberId)!.name}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
                {matches.length > 8 && (
                  <Link to={`/collection?q=${encodeURIComponent(q)}`} className="answer-more">
                    See all {matches.length} →
                  </Link>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {listening[0] ? (
        <BuyNextTeaser records={records} data={listening[0]} />
      ) : (
        <Link to="/buy" className="covers-nudge">
          <span>
            <strong>What should you buy next?</strong> Upload your Spotify data for suggestions.
          </span>
          <span className="covers-nudge-cta">Buy next →</span>
        </Link>
      )}

      <div className="section-head">
        <h3>Recently added</h3>
        <Link to="/collection">See all {records.length} →</Link>
      </div>
      <ul className="shelf-row">
        {recent.map((r) => (
          <li key={r.id}>
            <Link to={`/record/${r.id}`} className="shelf-link">
              <Sleeve
                artist={r.artist}
                title={r.title}
                coverUrl={r.coverUrl}
                disc
                labelColor={member(r.ownerMemberId)?.color}
              />
              <span className="shelf-title">{r.title}</span>
              <span className="shelf-meta">
                <span className="shelf-artist">{r.artist}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** ADR-045: the top of the Buy next list, so the answer is one glance away. */
function BuyNextTeaser({
  records,
  data,
}: {
  records: Parameters<typeof recommend>[1]
  data: Parameters<typeof recommend>[0] & { dismissed: string[] }
}) {
  const top = recommend(data, records, data.dismissed, 8)
  if (top.length === 0) return null
  return (
    <>
      <div className="section-head">
        <h3>Buy next</h3>
        <Link to="/buy">See all →</Link>
      </div>
      <ul className="shelf-row">
        {top.map((r) => (
          <li key={`${r.artist}-${r.album}`}>
            <Link to="/buy" className="shelf-link">
              <Sleeve artist={r.artist} title={r.album} />
              <span className="shelf-title">{r.album}</span>
              <span className="shelf-meta">
                <span className="shelf-artist">
                  {r.artist}
                  {r.reasons[0] ? ` · ${r.reasons[0]}` : ''}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
