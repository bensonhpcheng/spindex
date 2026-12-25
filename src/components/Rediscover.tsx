import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { buildInsights, hours } from '../lib/listening'
import type { ListeningDoc } from '../lib/listeningStore'
import type { CollectionRecord } from '../lib/records'
import Sleeve from './Sleeve'

/** Owned records, least played on Spotify first. Moved here from Buy (ADR-057). */
export default function Rediscover({
  data,
  records,
}: {
  data: ListeningDoc
  records: CollectionRecord[]
}) {
  const [all, setAll] = useState(false)
  const shelf = useMemo(() => buildInsights(data, records, data.dismissed).shelf, [data, records])
  if (shelf.length === 0) return null
  return (
    <details className="rediscover">
      <summary>
        <h3>Rediscover your shelf</h3>
        <span className="muted small">Owned records, least played on Spotify first</span>
      </summary>
      <ul className="shelf-list">
        {(all ? shelf : shelf.slice(0, 10)).map(({ record, albumMs, artistMs }) => (
          <li key={record.id}>
            <Link to={`/record/${record.id}`} className="list-row">
              <Sleeve
                artist={record.artist}
                title={record.title}
                coverUrl={record.coverUrl}
                size="sm"
              />
              <span className="list-main">
                <span className="list-title">{record.title}</span>
                <span className="list-artist">{record.artist}</span>
              </span>
              {artistMs === 0 ? (
                <span className="badge badge-quiet">Not played</span>
              ) : (
                <span className="play-figures">
                  <strong>{hours(artistMs)}</strong>
                  <span className="muted small">
                    artist{albumMs > 0 ? ` · ${hours(albumMs)} album` : ''}
                  </span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {shelf.length > 10 && (
        <button type="button" className="btn btn-ghost show-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${shelf.length}`}
        </button>
      )}
    </details>
  )
}
