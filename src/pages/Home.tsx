import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import { sortRecords } from '../lib/records'
import type { CollectionRecord } from '../lib/records'
import { recordOfTheDay } from '../lib/shelf'
import { timesLabel } from '../lib/spins'
import { useWants } from '../lib/wantsStore'
import EmptyShelf from '../components/EmptyShelf'
import Icon from '../components/Icon'
import OwnCheck from '../components/OwnCheck'
import Sleeve from '../components/Sleeve'

/**
 * ADR-057: Home answers one question, "Do I own this?", then offers one record
 * to play today. Suggestions live in Buy, browsing in Shelf.
 */
export default function Home() {
  const { accountId } = useAuth()
  const { records, loading } = useRecords()
  const { members } = useMembers(accountId)
  const { wants, error: wantsError } = useWants(accountId)

  if (loading) {
    return (
      <p className="muted" role="status">
        Loading your shelf…
      </p>
    )
  }
  if (records.length === 0) return <EmptyShelf />

  const recent = sortRecords(records, 'added').slice(0, 10)
  const today = recordOfTheDay(records)
  const now = new Date()
  const recapYear = now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1

  return (
    <section className="home">
      {wantsError && (
        <p className="error" role="alert">
          {wantsError}
        </p>
      )}
      <div className="hero">
        <h2 className="hero-title">Do I own this?</h2>
        <OwnCheck
          records={records}
          members={members}
          wants={wants}
          placeholder={`Search ${records.length} records`}
        />
        <Link to="/store" className="store-link">
          <Icon name="bag" /> In a record shop? Open store mode
        </Link>
      </div>

      {(now.getMonth() === 11 || now.getMonth() === 0) && (
        <Link to={`/year/${recapYear}`} className="covers-nudge">
          <span>
            <strong>Your {recapYear} in vinyl</strong> is ready.
          </span>
          <span className="covers-nudge-cta">See it →</span>
        </Link>
      )}

      {today && <TodaysRecord record={today} />}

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
                labelColor={members.find((m) => m.id === r.ownerMemberId)?.color}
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

function TodaysRecord({ record }: { record: CollectionRecord }) {
  return (
    <Link to={`/record/${record.id}`} className="today">
      <Sleeve
        artist={record.artist}
        title={record.title}
        coverUrl={record.coverUrl}
        format={record.format}
      />
      <span className="today-text">
        <span className="eyebrow">Record of the day</span>
        <span className="today-title">{record.title}</span>
        <span className="muted">{record.artist}</span>
        <span className="muted small">{timesLabel(record.playCount ?? 0)}</span>
      </span>
    </Link>
  )
}
