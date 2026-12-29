import type { UpdatePlan } from '../lib/enrich'

/** ADR-072: what a scan would change on a record, before anything is saved. */
export default function UpdatePreview({
  plan,
  replace,
  disabled = false,
  onReplace,
}: {
  plan: UpdatePlan
  replace: boolean
  disabled?: boolean
  onReplace: (on: boolean) => void
}) {
  return (
    <div className="update-preview">
      {plan.fills.length > 0 && (
        <p className="small">
          <strong>Adds:</strong> {plan.fills.join(' · ')}
        </p>
      )}
      {plan.replaces.length > 0 && (
        <label className="check small">
          <input
            type="checkbox"
            checked={replace}
            disabled={disabled}
            onChange={(e) => onReplace(e.target.checked)}
          />
          <span>
            <strong>Replaces:</strong> {plan.replaces.join(' · ')}
          </span>
        </label>
      )}
      {plan.fills.length + plan.replaces.length === 0 && (
        <p className="muted small">Nothing new to add.</p>
      )}
    </div>
  )
}
