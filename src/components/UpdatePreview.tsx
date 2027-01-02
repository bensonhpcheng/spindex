import type { UpdatePlan } from '../lib/enrich'
import type { CollectionRecord } from '../lib/records'
import Sleeve from './Sleeve'

/** ADR-072, 075: what a scan would change on a record, before anything is saved. */
export default function UpdatePreview({
  record,
  plan,
  replace,
  disabled = false,
  onReplace,
}: {
  record: CollectionRecord
  plan: UpdatePlan
  replace: boolean
  disabled?: boolean
  onReplace: (on: boolean) => void
}) {
  const cover = plan.replace.coverUrl
  return (
    <div className="update-preview">
      {plan.fills.length > 0 && (
        <>
          <p className="small">
            <strong>Adds:</strong>
          </p>
          <ul className="small">
            {plan.fills.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </>
      )}
      {plan.replaces.length > 0 && (
        <>
          <label className="check small">
            <input
              type="checkbox"
              checked={replace}
              disabled={disabled}
              onChange={(e) => onReplace(e.target.checked)}
            />
            <strong>Replaces what you have:</strong>
          </label>
          <ul className={`small${replace ? '' : ' is-off'}`}>
            {plan.replaces.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {cover && record.coverUrl && (
            <div className={`cover-swap${replace ? '' : ' is-off'}`}>
              <figure>
                <Sleeve artist={record.artist} title={record.title} coverUrl={record.coverUrl} />
                <figcaption>Yours now</figcaption>
              </figure>
              <span aria-hidden="true">→</span>
              <figure>
                <Sleeve artist={record.artist} title={record.title} coverUrl={cover} />
                <figcaption>New</figcaption>
              </figure>
            </div>
          )}
        </>
      )}
      {plan.fills.length + plan.replaces.length === 0 && (
        <p className="muted small">Nothing new to add.</p>
      )}
    </div>
  )
}
