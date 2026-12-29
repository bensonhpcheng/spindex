import { FORMAT_LABELS, albumYear, pressingYearLabel } from '../lib/records'
import type { CollectionRecord } from '../lib/records'
import { pressingLine } from '../lib/releaseLookup'
import type { Pressing } from '../lib/releaseLookup'
import type { Member } from '../lib/types'

/** ADR-072: two copies of one album: which of them is in your hand? */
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
    <select
      value=""
      disabled={disabled}
      aria-label="Which of your copies"
      onChange={(e) => onPick(e.target.value)}
    >
      <option value="" disabled>
        You have {copies.length}. Which one is this?
      </option>
      {copies.map((r, i) => (
        <option key={r.id} value={r.id}>
          {[
            `${i + 1}. ${r.title}`,
            FORMAT_LABELS[r.format ?? 'vinyl'],
            pressingYearLabel(r) ?? albumYear(r),
            r.variant,
            members.length > 1 && members.find((m) => m.id === r.ownerMemberId)?.name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </option>
      ))}
    </select>
  )
}

/** Several pressings share a number. Unsaid is fine: then only what they all agree on is used. */
export function PressingPicker({
  list,
  pick,
  disabled,
  onPick,
}: {
  list: Pressing[]
  pick: number | null
  disabled?: boolean
  onPick: (pick: number) => void
}) {
  return (
    <select
      value={pick ?? ''}
      disabled={disabled}
      aria-label={`Which pressing of ${list[0].title}`}
      onChange={(e) => onPick(Number(e.target.value))}
    >
      <option value="" disabled>
        {list.length} pressings share this barcode. Pick yours for more
      </option>
      {list.map((x, i) => (
        <option key={i} value={i}>
          {pressingLine(x) || x.title}
        </option>
      ))}
    </select>
  )
}
