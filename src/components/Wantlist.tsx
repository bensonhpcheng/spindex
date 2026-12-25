import { Link } from 'react-router-dom'
import { discogsLogin } from '../lib/discogs'
import { addByCodeUrl, addUrl } from '../lib/links'
import { FORMAT_LABELS } from '../lib/records'
import type { CollectionRecord } from '../lib/records'
import { ownedCopies } from '../lib/shelf'
import type { Member } from '../lib/types'
import type { Want } from '../lib/wants'
import { removeWant } from '../lib/wantsStore'
import DiscogsCredit from './DiscogsCredit'
import Icon from './Icon'
import PriceTag, { PriceNote } from './PriceTag'
import Sleeve from './Sleeve'

/** ADR-057: the shared wantlist, with today's asking prices when Discogs is connected. */
export default function Wantlist({
  accountId,
  wants,
  records,
  members,
}: {
  accountId: string
  wants: Want[]
  records: CollectionRecord[]
  members: Member[]
}) {
  const connected = discogsLogin() !== null
  if (wants.length === 0)
    return (
      <p className="muted want-empty">
        Nothing here yet. Scan a record, or tap the heart on a suggestion.
      </p>
    )
  return (
    <>
      <ul className="want-list">
        {wants.map((w) => {
          const who = members.length > 1 && members.find((m) => m.id === w.addedBy)
          const owned = ownedCopies(records, [w]).copies.length > 0
          const facts = [w.artist, w.format && FORMAT_LABELS[w.format], w.year, w.label, w.variant]
          return (
            <li key={w.id} className="want">
              <Sleeve
                artist={w.artist}
                title={w.title}
                coverUrl={w.coverUrl}
                size="sm"
                lookup={!w.coverUrl}
              />
              <div className="want-main">
                <span className="rec-title">{w.title}</span>
                <span className="rec-artist">{facts.filter(Boolean).join(' · ')}</span>
                <PriceTag item={w} />
                {(owned || who) && (
                  <span className="want-tags">
                    {owned && <span className="badge">You own a copy</span>}
                    {who && (
                      <span className="owner-tag">
                        <span
                          className="chip chip-sm"
                          style={{ background: who.color }}
                          aria-hidden="true"
                        />
                        {who.name}
                      </span>
                    )}
                  </span>
                )}
              </div>
              <div className="rec-actions">
                <Link
                  className="btn btn-sm"
                  to={
                    w.discogsReleaseId && connected
                      ? addByCodeUrl(`[r${w.discogsReleaseId}]`, w)
                      : addUrl(w.artist, w.title)
                  }
                >
                  Bought it
                </Link>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${w.title} from the wantlist`}
                  title="Remove"
                  onClick={() => removeWant(accountId, w.id)}
                >
                  <Icon name="close" size={15} />
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {connected ? (
        <>
          <PriceNote />
          <DiscogsCredit />
        </>
      ) : (
        <p className="muted small">
          <Link to="/members">Connect Discogs in Settings</Link> to see prices here.
        </p>
      )}
    </>
  )
}
