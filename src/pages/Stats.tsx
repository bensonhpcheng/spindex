import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import { FORMAT_LABELS, collectionStats, sortRecords } from '../lib/records'
import { shelfCounts, writeFilter } from '../lib/shelf'
import type { ShelfFilter } from '../lib/shelf'
import { playTotals } from '../lib/spins'
import Bars from '../components/Bars'
import EmptyShelf from '../components/EmptyShelf'
import Icon from '../components/Icon'
import Sleeve from '../components/Sleeve'

const shelfUrl = (f: ShelfFilter) => `/collection?${writeFilter(new URLSearchParams(), f)}`

/** ADR-057: what's on the shelf, counted. Every bar opens the shelf filtered to it. */
export default function Stats() {
  const { accountId } = useAuth()
  const { records, loading } = useRecords()
  const { members } = useMembers(accountId)
  if (loading) return null
  if (records.length === 0) return <EmptyShelf />

  const stats = collectionStats(records)
  const counts = shelfCounts(records)
  const plays = playTotals(records)
  const most = sortRecords(records, 'plays')
    .filter((r) => (r.playCount ?? 0) > 0)
    .slice(0, 5)
  const tiles: [string | number, string][] = [
    [stats.total, stats.total === 1 ? 'record' : 'records'],
    ...(stats.byFormat.length > 1
      ? stats.byFormat.map((f): [number, string] => [f.count, FORMAT_LABELS[f.format]])
      : []),
    [stats.artists, stats.artists === 1 ? 'artist' : 'artists'],
    [plays.plays, plays.plays === 1 ? 'play' : 'plays'],
  ]

  return (
    <section className="stats-page">
      <Link to="/collection" className="back-link">
        <Icon name="back" /> Shelf
      </Link>
      <h2>Your shelf in numbers</h2>
      <div className="stats">
        {tiles.map(([value, label]) => (
          <div className="stat" key={label}>
            <span className="stat-value">{value}</span>
            <span className="stat-label">{label}</span>
          </div>
        ))}
        {counts.colored > 0 && (
          <Link className="stat stat-link" to={shelfUrl({ colored: true })}>
            <span className="stat-value">{counts.colored}</span>
            <span className="stat-label">colored →</span>
          </Link>
        )}
      </div>

      <div className="bars-grid">
        {members.length > 1 && (
          <Bars
            title="Whose records"
            bars={members.map((m) => ({
              key: m.id,
              label: m.name,
              count: stats.byMember.find((b) => b.memberId === m.id)?.count ?? 0,
              to: shelfUrl({ owner: m.id }),
            }))}
          />
        )}
        {counts.decades.length > 0 && (
          <Bars
            title="Decades"
            bars={counts.decades.map((d) => ({ ...d, to: shelfUrl({ decade: d.key }) }))}
            note={
              counts.withoutYear > 0
                ? `By original release. ${counts.withoutYear} without a year ${counts.withoutYear === 1 ? 'isn’t' : 'aren’t'} counted.`
                : 'By original release.'
            }
          />
        )}
        {counts.genres.length > 0 && (
          <Bars
            title="Genres"
            bars={counts.genres.slice(0, 10).map((g) => ({ ...g, to: shelfUrl({ genre: g.key }) }))}
            note={`A record can have several.${
              counts.withoutGenre > 0
                ? ` ${counts.withoutGenre} ${counts.withoutGenre === 1 ? 'has' : 'have'} none yet; looking one up on Discogs from Edit fills it in.`
                : ''
            }`}
          />
        )}
        <Bars
          title="Editions"
          bars={counts.editions.map((e) => ({ ...e, to: shelfUrl({ edition: e.key }) }))}
        />
      </div>

      {most.length > 0 && (
        <>
          <h3>Most played</h3>
          <ul className="shelf-list">
            {most.map((r) => (
              <li key={r.id}>
                <Link to={`/record/${r.id}`} className="list-row">
                  <Sleeve artist={r.artist} title={r.title} coverUrl={r.coverUrl} size="sm" />
                  <span className="list-main">
                    <span className="list-title">{r.title}</span>
                    <span className="list-artist">{r.artist}</span>
                  </span>
                  <span className="list-year">{r.playCount}×</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <p>
        <Link to={`/year/${new Date().getFullYear()}`} className="btn">
          <Icon name="disc" /> Your year in vinyl
        </Link>
      </p>
    </section>
  )
}
