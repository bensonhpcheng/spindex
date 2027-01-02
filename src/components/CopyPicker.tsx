import { FORMAT_LABELS, albumYear, pressingYearLabel } from '../lib/records'
import type { CollectionRecord } from '../lib/records'
import type { Member } from '../lib/types'
import Sleeve from './Sleeve'

/** ADR-072, 075: two copies of one album: which of them is in your hand? */
export default function CopyPicker({
  copies,
  members,
  disabled,
  onPick,
}: {
  copies: CollectionRecord[]
  members: Member[]
  disabled?: boolean
  onPick: (id: string) => void
}) {
  return (
    <div className="copy-picker" role="group" aria-label="Which of your copies">
      <p className="small">
        <strong>You have {copies.length} copies. Which one is this?</strong>
      </p>
      {copies.map((r, i) => (
        <button key={r.id} type="button" disabled={disabled} onClick={() => onPick(r.id)}>
          <Sleeve artist={r.artist} title={r.title} coverUrl={r.coverUrl} size="sm" />
          <span>
            <strong>
              {[
                `${i + 1}. ${FORMAT_LABELS[r.format ?? 'vinyl']}`,
                pressingYearLabel(r) ?? albumYear(r),
                r.variant,
              ]
                .filter(Boolean)
                .join(' · ')}
            </strong>
            <span className="muted small">
              {[
                r.label,
                members.length > 1 && members.find((m) => m.id === r.ownerMemberId)?.name,
                r.notes && `“${r.notes.slice(0, 80)}”`,
              ]
                .filter(Boolean)
                .join(' · ') || 'No pressing details yet'}
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}
