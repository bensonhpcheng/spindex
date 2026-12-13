import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { accountIdFor } from '../lib/accounts'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import { sortRecords } from '../lib/records'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'
import EmptyShelf from '../components/EmptyShelf'

export default function Home() {
  const { user } = useAuth()
  const accountId = user ? accountIdFor(user) : null
  const { records, loading } = useRecords(accountId)
  const { members } = useMembers(accountId)
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  if (loading) return null
  if (records.length === 0) return <EmptyShelf />

  const recent = sortRecords(records, 'added').slice(0, 10)
  const colorOf = (memberId: string) => members.find((m) => m.id === memberId)?.color

  return (
    <section className="home">
      <div className="hero">
        <h2 className="hero-title">What do I own?</h2>
        <form
          className="hero-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(`/collection?q=${encodeURIComponent(query.trim())}`)
          }}
        >
          <Icon name="search" size={22} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${records.length} records`}
            aria-label="Search your collection"
          />
        </form>
      </div>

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
                labelColor={colorOf(r.ownerMemberId)}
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
