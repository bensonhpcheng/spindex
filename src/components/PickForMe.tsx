import { useState } from 'react'
import type { CollectionRecord } from '../lib/records'
import { PICK_LABELS, PICK_MODES, pickCandidates, pickOne, timesLabel } from '../lib/spins'
import type { PickMode } from '../lib/spins'
import Icon from './Icon'
import Sleeve from './Sleeve'

/** ADR-057: one record chosen for you. Moods and side lengths appear once records have the data. */
export default function PickForMe({
  records,
  onPlay,
}: {
  records: CollectionRecord[]
  onPlay: (r: CollectionRecord) => void
}) {
  const [choice, setChoice] = useState<{ mode: PickMode; id: string } | null>(null)
  const pick = (mode: PickMode) => {
    const r = pickOne(pickCandidates(records, mode), choice?.id)
    if (r) setChoice({ mode, id: r.id })
  }
  const record = records.find((r) => r.id === choice?.id)

  return (
    <div className="pick">
      <div className="pick-modes" role="group" aria-label="Pick for me">
        <strong>Pick for me</strong>
        {PICK_MODES.filter((m) => pickCandidates(records, m).length > 0).map((m) => (
          <button key={m} type="button" className="choice" onClick={() => pick(m)}>
            {PICK_LABELS[m]}
          </button>
        ))}
      </div>
      {record && choice && (
        <div className="pick-card" aria-live="polite">
          <Sleeve
            artist={record.artist}
            title={record.title}
            coverUrl={record.coverUrl}
            format={record.format}
          />
          <div className="pick-text">
            <span className="eyebrow">{PICK_LABELS[choice.mode]}</span>
            <span className="today-title">{record.title}</span>
            <span className="muted">{record.artist}</span>
            <span className="muted small">{timesLabel(record.playCount ?? 0)}</span>
            <div className="own-actions">
              <button type="button" className="btn btn-primary" onClick={() => onPlay(record)}>
                <Icon name="play" size={15} /> Play it
              </button>
              <button type="button" className="btn" onClick={() => pick(choice.mode)}>
                Another
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
