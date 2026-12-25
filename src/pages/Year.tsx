import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { loadPlays, useRecords } from '../lib/recordsStore'
import { yearRecap } from '../lib/spins'
import type { PlayDoc } from '../lib/spins'
import Bars from '../components/Bars'
import Icon from '../components/Icon'
import Sleeve from '../components/Sleeve'

const MONTHS = Array.from({ length: 12 }, (_, m) =>
  new Date(2026, m, 1).toLocaleString('en-US', { month: 'short' }),
)

/** ADR-057: a year of the turntable, counted from the play log. */
export default function Year() {
  const { year: param } = useParams()
  const thisYear = new Date().getFullYear()
  const asked = Number(param)
  const year = asked >= 2000 && asked <= thisYear ? asked : thisYear
  const { accountId } = useAuth()
  const { records, loading } = useRecords()
  const { members } = useMembers(accountId)
  const [log, setLog] = useState<{ year: number; plays: PlayDoc[] | null } | null>(null)

  useEffect(() => {
    if (!accountId) return
    let live = true
    loadPlays(accountId, year)
      .then((plays) => live && setLog({ year, plays }))
      .catch(() => live && setLog({ year, plays: null }))
    return () => {
      live = false
    }
  }, [accountId, year])

  const recap = useMemo(
    () => (log?.plays && log.year === year ? yearRecap(log.plays, records, year) : null),
    [log, records, year],
  )
  if (!accountId || loading) return null
  const failed = log?.year === year && log.plays === null

  return (
    <section className="year-page">
      <Link to="/stats" className="back-link">
        <Icon name="back" /> Stats
      </Link>
      <p className="eyebrow">Your year in vinyl</p>
      <h2 className="year-title">{year}</h2>
      <div className="segmented" role="group" aria-label="Year">
        {[thisYear - 2, thisYear - 1, thisYear].map((y) => (
          <Link key={y} to={`/year/${y}`} replace aria-current={y === year ? 'page' : undefined}>
            {y}
          </Link>
        ))}
      </div>

      {!recap && !failed && <p className="muted">Counting plays…</p>}
      {failed && <p className="error">Couldn’t load the play log. Try again with a signal.</p>}
      {recap && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{recap.plays}</span>
              <span className="stat-label">{recap.plays === 1 ? 'play' : 'plays'}</span>
            </div>
            <div className="stat">
              <span className="stat-value">{recap.different}</span>
              <span className="stat-label">different records</span>
            </div>
            <div className="stat">
              <span className="stat-value">{recap.added.length}</span>
              <span className="stat-label">added to Spindex</span>
            </div>
            {recap.topArtist && (
              <div className="stat">
                <span className="stat-value stat-name">{recap.topArtist[0]}</span>
                <span className="stat-label">most-played artist</span>
              </div>
            )}
          </div>

          {recap.plays === 0 ? (
            <p className="muted">
              No plays logged in {year}. Tap a record in <Link to="/spin">Spin</Link> each time you
              play one, and it shows up here.
            </p>
          ) : (
            <>
              {recap.top.length > 0 && (
                <>
                  <h3>Most played</h3>
                  <ol className="year-top">
                    {recap.top.map(({ record, plays }, i) => (
                      <li key={record.id}>
                        <Link to={`/record/${record.id}`} className="shelf-link">
                          <Sleeve
                            artist={record.artist}
                            title={record.title}
                            coverUrl={record.coverUrl}
                            format={record.format}
                          />
                          <span className="shelf-title">
                            {i + 1}. {record.title}
                          </span>
                          <span className="shelf-meta">
                            <span className="shelf-artist">{record.artist}</span>
                            <span className="shelf-year">{plays}×</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </>
              )}
              <div className="bars-grid">
                <Bars
                  title="Plays by month"
                  bars={recap.months.map((count, m) => ({ key: m, label: MONTHS[m], count }))}
                />
                {members.length > 1 && (
                  <Bars
                    title="Who was listening"
                    bars={members.map((m) => ({
                      key: m.id,
                      label: m.name,
                      count: recap.byMember.find((b) => b.memberId === m.id)?.plays ?? 0,
                    }))}
                  />
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
