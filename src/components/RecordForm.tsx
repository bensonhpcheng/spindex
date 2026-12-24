import { useState } from 'react'
import Sleeve from './Sleeve'
import AlbumSearch from './AlbumSearch'
import { findCover } from '../lib/covers'
import { VARIOUS, isVarious } from '../lib/tracklist'
import { isDataCover, photoToCover } from '../lib/coverImage'
import {
  EDITIONS,
  EDITION_LABELS,
  GENERATED_COVER,
  hasRealCover,
  FORMAT_LABELS,
  MAX_VARIANT,
  OFFERED_FORMATS,
  detectEdition,
  findDuplicates,
  validateRecord,
} from '../lib/records'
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
  const [coverStatus, setCoverStatus] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof RecordFormValues, string>>>({})

  const set = (key: keyof RecordFormValues) => (value: string) =>
    setValues((v) => ({ ...v, [key]: value }))

  const owner = members.find((m) => m.id === values.ownerMemberId)
  const dupes = findDuplicates(others, values.artist, values.title)

  async function autoCover() {
    if (!values.artist.trim() || !values.title.trim()) {
      return setCoverStatus('Fill in artist and title first.')
    }
    setCoverStatus('Searching…')
    // ADR-051: the edition and its details steer the search to this copy's cover.
    const match = await findCover(values.artist, values.title, undefined, undefined, {
      edition: values.edition,
      variant: values.variant,
      format: values.format,
    }).catch(() => undefined)
    if (match === undefined)
      return setCoverStatus('Cover search is busy or offline. Try again in a minute.')
    if (!match) return setCoverStatus('No cover found. Try uploading a photo.')
    setValues((v) => ({ ...v, coverUrl: match.coverUrl }))
    setCoverStatus(null)
  }

  async function uploadCover(file: File | undefined) {
    if (!file) return
    setCoverStatus('Preparing photo…')
    try {
      const coverUrl = await photoToCover(file)
      setValues((v) => ({ ...v, coverUrl }))
      setCoverStatus(null)
    } catch {
      setCoverStatus('That photo could not be used. Try a JPEG or PNG.')
    }
  }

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
          format={values.format}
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
              // ADR-049: "Live at…" becomes a live album; a choice already made stays.
              edition:
                (v.edition ?? 'standard') === 'standard' ? detectEdition(m.title) : v.edition,
            }))
          }
          onManual={(term) => {
            setValues((v) => (v.title || !term ? v : { ...v, title: term }))
            document.getElementById('field-artist')?.focus()
          }}
        />
        <div className="cover-picker">
          <span className="cover-picker-label">
            Cover:{' '}
            {hasRealCover(values.coverUrl)
              ? isDataCover(values.coverUrl)
                ? 'your photo'
                : 'found online'
              : values.coverUrl === GENERATED_COVER
                ? 'generated art (kept)'
                : 'searched for automatically when you save'}
          </span>
          <div className="cover-picker-actions">
            <button type="button" className="btn btn-sm" onClick={() => void autoCover()}>
              Find automatically
            </button>
            <label className="btn btn-sm file-btn">
              Upload photo
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  void uploadCover(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            {values.coverUrl !== GENERATED_COVER && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setValues((v) => ({ ...v, coverUrl: GENERATED_COVER }))}
              >
                Use generated art
              </button>
            )}
          </div>
          {coverStatus && (
            <p className="muted small" role="status">
              {coverStatus}
            </p>
          )}
        </div>

        <div className="field">
          <span className="field-label">Format</span>
          <div className="segmented format-picker" role="group" aria-label="Format">
            {OFFERED_FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={(values.format ?? 'vinyl') === f}
                onClick={() => setValues((v) => ({ ...v, format: f }))}
              >
                {FORMAT_LABELS[f]}
              </button>
            ))}
          </div>
        </div>

        <Field label="Artist" error={errors.artist}>
          <input
            value={values.artist}
            onChange={(e) => set('artist')(e.target.value)}
            autoComplete="off"
            autoFocus
            placeholder="Joni Mitchell"
            id="field-artist"
            disabled={isVarious(values.artist)}
          />
        </Field>
        <label className="check">
          <input
            type="checkbox"
            checked={isVarious(values.artist)}
            onChange={(e) => set('artist')(e.target.checked ? VARIOUS : '')}
          />
          Various artists (a compilation or soundtrack)
        </label>

        <Field label="Title" error={errors.title}>
          <input
            value={values.title}
            onChange={(e) => set('title')(e.target.value)}
            autoComplete="off"
            placeholder="Blue"
          />
        </Field>

        <div className="field">
          <span className="field-label">Edition</span>
          <div className="edition-picker" role="radiogroup" aria-label="Edition">
            {EDITIONS.map((e) => (
              <button
                key={e}
                type="button"
                role="radio"
                aria-checked={(values.edition ?? 'standard') === e}
                className="choice"
                onClick={() => setValues((v) => ({ ...v, edition: e }))}
              >
                {EDITION_LABELS[e]}
              </button>
            ))}
          </div>
        </div>

        <Field label="Edition details" hint="Optional" error={errors.variant}>
          <input
            value={values.variant ?? ''}
            onChange={(e) => set('variant')(e.target.value)}
            maxLength={MAX_VARIANT}
            autoComplete="off"
            placeholder={
              (values.edition ?? 'standard') === 'exclusive'
                ? 'e.g. Rough Trade exclusive, green vinyl'
                : (values.edition ?? 'standard') === 'live'
                  ? 'e.g. Recorded at the Fillmore East, 1971'
                  : 'e.g. 180 g, numbered 0412/1000, RSD 2025'
            }
          />
        </Field>

        {dupes.length > 0 && (
          <p className="dup-warning" role="status">
            <strong>
              You already own this
              {dupes.some((d) => d.format !== (values.format ?? 'vinyl'))
                ? ` on ${[...new Set(dupes.map((d) => FORMAT_LABELS[d.format]))].join(' and ')}`
                : ''}
            </strong>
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
