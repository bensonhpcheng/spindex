import { useState } from 'react'
import Sleeve from './Sleeve'
import AlbumSearch from './AlbumSearch'
import { findDuplicates, validateRecord } from '../lib/records'
import type { CollectionRecord, RecordFormValues, RecordInput } from '../lib/records'
import type { Member } from '../lib/types'

interface RecordFormProps {
  initial: RecordFormValues
  members: Member[]
  /** The rest of the collection, for the "you already own this" warning (T-05). */
  others?: CollectionRecord[]
  submitLabel: string
  onSubmit: (input: RecordInput) => void
  onCancel: () => void
}

/** Add and edit share one form, with a live sleeve preview that updates as you type. */
export default function RecordForm({
  initial,
  members,
  others = [],
  submitLabel,
  onSubmit,
  onCancel,
}: RecordFormProps) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Partial<Record<keyof RecordFormValues, string>>>({})

  const set = (key: keyof RecordFormValues) => (value: string) =>
    setValues((v) => ({ ...v, [key]: value }))

  const owner = members.find((m) => m.id === values.ownerMemberId)
  const dupes = findDuplicates(others, values.artist, values.title)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const result = validateRecord(values)
    if (!result.ok) return setErrors(result.errors)
    onSubmit(result.input)
  }

  return (
    <form className="record-form" onSubmit={handleSubmit} noValidate>
      <div className="record-form-preview" aria-hidden="true">
        <Sleeve
          artist={values.artist}
          title={values.title}
          coverUrl={values.coverUrl}
          disc
          size="lg"
          labelColor={owner?.color}
        />
      </div>

      <div className="record-form-fields">
        <AlbumSearch
          onPick={(m) =>
            setValues((v) => ({
              ...v,
              artist: m.artist,
              title: m.title,
              year: m.year ? String(m.year) : v.year,
              coverUrl: m.coverUrl,
            }))
          }
        />
        {values.coverUrl && (
          <p className="cover-chosen">
            Using the found cover.{' '}
            <button
              type="button"
              className="linklike"
              onClick={() => setValues((v) => ({ ...v, coverUrl: '' }))}
            >
              Remove
            </button>
          </p>
        )}

        <Field label="Artist" error={errors.artist}>
          <input
            value={values.artist}
            onChange={(e) => set('artist')(e.target.value)}
            autoComplete="off"
            autoFocus
            placeholder="Joni Mitchell"
          />
        </Field>

        <Field label="Title" error={errors.title}>
          <input
            value={values.title}
            onChange={(e) => set('title')(e.target.value)}
            autoComplete="off"
            placeholder="Blue"
          />
        </Field>

        {dupes.length > 0 && (
          <p className="dup-warning" role="status">
            <strong>You already own this</strong>
            {dupes.length > 1 ? ` (${dupes.length} copies)` : ''}
            {dupes[0].year ? ` — ${dupes[0].year}` : ''}
            {members.length > 1 && members.find((m) => m.id === dupes[0].ownerMemberId)
              ? `, ${members.find((m) => m.id === dupes[0].ownerMemberId)!.name}’s`
              : ''}
            . Save anyway to add another copy.
          </p>
        )}

        <Field label="Year" hint="Optional" error={errors.year}>
          <input
            value={values.year}
            onChange={(e) => set('year')(e.target.value)}
            inputMode="numeric"
            maxLength={4}
            placeholder="1971"
            className="input-year"
          />
        </Field>

        {/* ADR-039: single user — the owner picker appears only once there is a household. */}
        {members.length > 1 && (
          <fieldset className="field">
            <legend className="field-label">Owner</legend>
            <div className="owner-picker">
              {members.map((m) => (
                <label key={m.id} className="owner-option">
                  <input
                    type="radio"
                    name="owner"
                    value={m.id}
                    checked={values.ownerMemberId === m.id}
                    onChange={() => set('ownerMemberId')(m.id)}
                  />
                  <span className="chip" style={{ background: m.color }} aria-hidden="true" />
                  {m.name}
                </label>
              ))}
            </div>
            {errors.ownerMemberId && <p className="field-error">{errors.ownerMemberId}</p>}
          </fieldset>
        )}

        <Field label="Notes" hint="Optional" error={errors.notes}>
          <textarea
            value={values.notes}
            onChange={(e) => set('notes')(e.target.value)}
            rows={3}
            placeholder="Where you found it, who gave it to you…"
          />
        </Field>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary">
            {submitLabel}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  )
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <label className={`field${error ? ' has-error' : ''}`}>
      <span className="field-label">
        {label}
        {hint && <span className="field-hint">{hint}</span>}
      </span>
      {children}
      {error && <span className="field-error">{error}</span>}
    </label>
  )
}
