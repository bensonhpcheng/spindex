import { useMemo, useRef, useState } from 'react'
import Sleeve from './Sleeve'
import UpdateCopy from './UpdateCopy'
import AlbumSearch from './AlbumSearch'
import PressingLookup from './PressingLookup'
import { findCover, imageLoads } from '../lib/covers'
import { discogsUrl, firstYear } from '../lib/discogs'
import DiscogsCredit from './DiscogsCredit'
import { pressingLine } from '../lib/releaseLookup'
import type { Pressing } from '../lib/releaseLookup'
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
  albumYear,
  coreTitle,
  detectEdition,
  matchKey,
  pressingYearLabel,
  findDuplicates,
  validateRecord,
} from '../lib/records'
import type { CollectionRecord, RecordFormValues, RecordInput } from '../lib/records'
import type { Member } from '../lib/types'
import { useHoldUpdate } from '../lib/updateHold'

interface RecordFormProps {
  initial: RecordFormValues
  members: Member[]
  /** The rest of the collection, for the "you already own this" warning (T-05). */
  others?: CollectionRecord[]
  /** ADR-072: when adding: the scan updated a copy already on the shelf instead. */
  onUpdated?: (id: string) => void
  submitLabel: string
  /** `pressing` is set when a barcode or catalog number identified this copy (ADR-054). */
  onSubmit: (input: RecordInput, pressing: Pressing | null) => void
  onCancel: () => void
  /** ADR-057: which way in was chosen on the Add screen. Omitted shows every way. */
  mode?: 'search' | 'type'
  /** Looked up straight away. */
  initialCode?: string
  initialTerm?: string
}

/** Add and edit share one form, with a live sleeve preview that updates as you type. */
export default function RecordForm({
  initial,
  members,
  others = [],
  onUpdated,
  submitLabel,
  onSubmit,
  onCancel,
  mode,
  initialCode,
  initialTerm,
}: RecordFormProps) {
  const [values, setValues] = useState(initial)
  const [coverStatus, setCoverStatus] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof RecordFormValues, string>>>({})

  const set = (key: keyof RecordFormValues) => (value: string) =>
    setValues((v) => ({ ...v, [key]: value }))

  const owner = members.find((m) => m.id === values.ownerMemberId)
  const dupes = findDuplicates(others, values.artist, values.title)

  const [pressing, setPressing] = useState<Pressing | null>(null)
  const scanned = useMemo(() => pressing && [pressing], [pressing])
  const [lookedUp, setLookedUp] = useState('')
  // What the last lookup wrote, so a second scan replaces it but never what was typed.
  const filled = useRef<{ edition?: string; variant?: string }>({})
  const latestPick = useRef(0)
  const [yearLookup, setYearLookup] = useState(false)
  useHoldUpdate()

  async function fillFrom(p: Pressing) {
    const run = ++latestPick.current
    const last = filled.current
    filled.current = { edition: p.edition, variant: p.variant ?? '' }
    setPressing(p)
    setErrors({})
    setCoverStatus(null)
    // Another copy of the same album keeps its original year until a better answer comes.
    const sameAlbum =
      matchKey(p.artist) === matchKey(values.artist) &&
      coreTitle(p.title) === coreTitle(values.title)
    const startYear = p.year ? String(p.year) : sameAlbum ? values.year : ''
    setValues((v) => ({
      ...v,
      artist: p.artist,
      title: p.title,
      year: startYear,
      pressYear: p.pressYear ? String(p.pressYear) : '',
      format: p.format ?? v.format,
      edition:
        (v.edition ?? 'standard') === 'standard' || v.edition === last.edition
          ? p.edition
          : v.edition,
      variant: !v.variant || v.variant === last.variant ? (p.variant ?? '') : v.variant,
      // Your own photo stays; any other cover belonged to whatever was here before.
      coverUrl: isDataCover(v.coverUrl ?? '') ? v.coverUrl : '',
    }))
    // ADR-055: the album's first release, unless a year was typed meanwhile.
    const lookup = !p.year && (p.masterId || p.groupId) ? firstYear(p) : null
    setYearLookup(Boolean(lookup))
    if (lookup) {
      void lookup.then((found) => {
        if (run !== latestPick.current) return
        setYearLookup(false)
        if (found) {
          setValues((v) => (v.year === startYear ? { ...v, year: String(found) } : v))
        }
      })
    }
    // This pressing's own photo, if there is one. Otherwise the cover stays empty
    // and is searched for on save, like any other record (ADR-050).
    if (p.coverUrl && (await imageLoads(p.coverUrl)) && run === latestPick.current) {
      setValues((v) => (v.coverUrl ? v : { ...v, coverUrl: p.coverUrl! }))
    }
  }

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
    onSubmit(result.input, pressing)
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
        {!mode && (
          <PressingLookup
            format={values.format ?? 'vinyl'}
            onPick={(p, code) => {
              setLookedUp(code)
              void fillFrom(p)
            }}
            onManual={() => document.getElementById('field-artist')?.focus()}
            initialCode={initialCode}
          />
        )}
        {pressing && (
          <p className="pressing-found" role="status">
            <span>
              <strong>Filled in from this pressing.</strong> Check it, then save.
              {pressingLine(pressing) && (
                <span className="pressing-line">{pressingLine(pressing)}</span>
              )}
              {pressing.tracks?.length ? (
                <span className="pressing-line">{pressing.tracks.length} tracks included</span>
              ) : null}
            </span>
            <button
              type="button"
              className="linklike"
              onClick={() => {
                setPressing(null)
                setValues((v) => ({ ...v, pressYear: '' }))
              }}
            >
              Not this pressing
            </button>
          </p>
        )}
        {pressing?.discogsId && <DiscogsCredit href={discogsUrl(pressing.discogsId)} />}
        {mode !== 'type' && (
          <AlbumSearch
            autoFocus={mode === 'search'}
            initialTerm={initialTerm}
            onPick={(m) => {
              // Picked by name instead: the scanned label and tracklist no longer apply.
              latestPick.current++
              setPressing(null)
              setYearLookup(false)
              setValues((v) => ({
                ...v,
                pressYear: pressing ? '' : v.pressYear,
                artist: m.artist,
                title: m.title,
                year: m.year ? String(m.year) : v.year,
                coverUrl: m.coverUrl,
                // ADR-049: "Live at…" becomes a live album; a choice already made stays.
                edition:
                  (v.edition ?? 'standard') === 'standard' ? detectEdition(m.title) : v.edition,
              }))
            }}
            onManual={(term) => {
              setValues((v) => (v.title || !term ? v : { ...v, title: term }))
              document.getElementById('field-artist')?.focus()
            }}
          />
        )}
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
            // With a mouse and keyboard only: on a phone it scrolls past the Scan button.
            autoFocus={
              mode === 'type' ||
              (!mode && !initialCode && window.matchMedia?.('(pointer: fine)').matches)
            }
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
            {albumYear(dupes[0]) ? ` — ${albumYear(dupes[0])}` : ''}
            {dupes[0].year && pressingYearLabel(dupes[0]) ? `, ${pressingYearLabel(dupes[0])}` : ''}
            {members.length > 1 && members.find((m) => m.id === dupes[0].ownerMemberId)
              ? `, ${members.find((m) => m.id === dupes[0].ownerMemberId)!.name}’s`
              : ''}
            . Save anyway to add another copy.
          </p>
        )}
        {onUpdated && scanned && (
          <UpdateCopy
            code={lookedUp}
            list={scanned}
            records={others}
            members={members}
            onDone={onUpdated}
          />
        )}

        <div className="year-pair">
          <Field
            label="Original year"
            hint={yearLookup ? 'Looking it up…' : 'Optional'}
            error={errors.year}
          >
            <input
              value={values.year}
              onChange={(e) => set('year')(e.target.value)}
              inputMode="numeric"
              maxLength={4}
              placeholder="1971"
              className="input-year"
            />
          </Field>
          <Field label="Pressing year" hint="Optional" error={errors.pressYear}>
            <input
              value={values.pressYear ?? ''}
              onChange={(e) => set('pressYear')(e.target.value)}
              inputMode="numeric"
              maxLength={4}
              placeholder="2016"
              className="input-year"
            />
          </Field>
        </div>
        <p className="muted small year-help">
          Original: when the album first came out. Pressing: when your copy was made.
        </p>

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
