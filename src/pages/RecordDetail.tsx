import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { discogsUrl } from '../lib/discogs'
import DiscogsCredit from '../components/DiscogsCredit'
import { EDITION_LABELS, FORMAT_LABELS, pressingYearLabel } from '../lib/records'
import { timesLabel } from '../lib/spins'
import { deleteRecord, useRecords } from '../lib/recordsStore'
import { spotifySearchUrl } from '../lib/spotify'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'
import Tracklist from '../components/Tracklist'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export default function RecordDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { accountId } = useAuth()
  const { records, loading } = useRecords()
  const { members } = useMembers(accountId)

  if (loading) return null
  const record = records.find((r) => r.id === id)
  if (!record || !accountId) {
    return (
      <section className="not-found">
        <h2>That record isn&rsquo;t on the shelf</h2>
        <p>It may have been deleted on another device.</p>
        <Link to="/collection" className="btn">
          Back to the shelf
        </Link>
      </section>
    )
  }

  const owner = members.find((m) => m.id === record.ownerMemberId)

  function onDelete() {
    if (!window.confirm(`Delete “${record!.title}” by ${record!.artist}? This can’t be undone.`))
      return
    deleteRecord(accountId!, record!.id)
    navigate('/collection', { replace: true })
  }

  return (
    <article className="detail">
      <Link to="/collection" className="back-link">
        <Icon name="back" /> Shelf
      </Link>

      <div className="detail-layout">
        <div className="detail-art">
          <Sleeve
            artist={record.artist}
            title={record.title}
            coverUrl={record.coverUrl}
            format={record.format}
            disc
            describe
            size="lg"
            labelColor={owner?.color}
          />
        </div>

        <div className="detail-body">
          <p className="eyebrow">
            {FORMAT_LABELS[record.format] ?? 'Vinyl'}
            {record.edition &&
              record.edition !== 'standard' &&
              ` · ${EDITION_LABELS[record.edition]}`}
            {pressingYearLabel(record) && ` · ${pressingYearLabel(record)}`}
          </p>
          <h2 className="detail-title">
            {record.title}
            {record.year && <span className="detail-year"> ({record.year})</span>}
          </h2>
          <p className="detail-artist">{record.artist}</p>
          {record.variant && <p className="detail-variant">{record.variant}</p>}

          <dl className="facts">
            <div>
              <dt>Original year</dt>
              <dd>{record.year ?? 'Unknown'}</dd>
            </div>
            {pressingYearLabel(record) && (
              <div>
                <dt>Pressing year</dt>
                <dd>{record.pressYear}</dd>
              </div>
            )}
            {members.length > 1 && (
              <div>
                <dt>Owner</dt>
                <dd>
                  {owner ? (
                    <span className="owner-tag">
                      <span
                        className="chip"
                        style={{ background: owner.color }}
                        aria-hidden="true"
                      />
                      {owner.name}
                    </span>
                  ) : (
                    'Unknown'
                  )}
                </dd>
              </div>
            )}
            {record.condition && (
              <div>
                <dt>Condition</dt>
                <dd>{record.condition}</dd>
              </div>
            )}
            <div>
              <dt>Turntable</dt>
              <dd>
                {timesLabel(record.playCount ?? 0)}
                {record.lastPlayedAt && (
                  <span className="muted">
                    {' '}
                    · last {dateFormat.format(record.lastPlayedAt.toDate())}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Added</dt>
              <dd>
                {record.createdAt ? dateFormat.format(record.createdAt.toDate()) : 'Just now'}
              </dd>
            </div>
          </dl>

          {record.label && <p className="detail-label">{record.label}</p>}
          {record.discogsReleaseId && <DiscogsCredit href={discogsUrl(record.discogsReleaseId)} />}
          {record.notes && <p className="notes">{record.notes}</p>}

          <div className="detail-actions">
            <a
              className="btn btn-spotify"
              href={spotifySearchUrl(record.artist, record.title)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="play" /> Listen on Spotify
            </a>
            <Link to={`/record/${record.id}/edit`} className="btn">
              <Icon name="edit" /> Edit
            </Link>
            <button type="button" className="btn btn-ghost btn-danger" onClick={onDelete}>
              <Icon name="trash" /> Delete
            </button>
          </div>
        </div>
      </div>
      <Tracklist accountId={accountId!} record={record} />
    </article>
  )
}
