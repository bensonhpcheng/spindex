import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { accountIdFor, addMember } from '../lib/accounts'
import { useMembers } from '../lib/useMembers'
import { importRecords, useRecords } from '../lib/recordsStore'
import { buildImportRows } from '../lib/importSheet'
import { validateMemberName } from '../lib/types'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'

/** ADR-040: bring the existing Google Sheet log in, with an owner label per record. */
export default function Import() {
  const { user } = useAuth()
  const accountId = user ? accountIdFor(user) : null
  const { members } = useMembers(accountId)
  const { records, loading: recordsLoading } = useRecords()
  const navigate = useNavigate()

  const [text, setText] = useState('')
  const [ownerOverride, setOwnerOverride] = useState<Record<number, string>>({})
  const [includeOverride, setIncludeOverride] = useState<Record<number, boolean>>({})
  const [newLabel, setNewLabel] = useState('')
  const [labelError, setLabelError] = useState<string | null>(null)

  const defaultMemberId = members[0]?.id ?? ''
  // Records are deliberately not a dependency after the first parse: once the
  // import is written, the rows must not flip to "already owned" mid-screen.
  const parsed = useMemo(
    () => (text ? buildImportRows(text, records, members, defaultMemberId) : null),
    [text, members, defaultMemberId],
  )

  // Wait for the collection, or re-imported rows would not be flagged as owned.
  if (!accountId || recordsLoading) return null
  const rows = parsed?.rows ?? []
  const ownerOf = (line: number, suggested: string) => ownerOverride[line] ?? suggested
  const included = (line: number, duplicate: boolean, ok: boolean) =>
    ok && (includeOverride[line] ?? !duplicate)
  const selected = rows.filter((r) => r.input && included(r.line, r.duplicate, true))
  const duplicates = rows.filter((r) => r.duplicate).length
  const errors = rows.filter((r) => r.error).length

  async function onFile(file: File | undefined) {
    if (!file) return
    setText(await file.text())
    setOwnerOverride({})
    setIncludeOverride({})
  }

  async function onAddLabel(event: React.FormEvent) {
    event.preventDefault()
    const result = validateMemberName(
      newLabel,
      members.map((m) => m.name),
    )
    if (!result.ok) return setLabelError(result.error)
    await addMember(
      accountId!,
      result.name,
      members.map((m) => m.color),
    )
    setNewLabel('')
    setLabelError(null)
  }

  function onImport() {
    importRecords(
      accountId!,
      selected.map((r) => ({
        input: { ...r.input!, ownerMemberId: ownerOf(r.line, r.input!.ownerMemberId) },
        extras: r.extras,
      })),
    )
    navigate('/collection', { replace: true })
  }

  return (
    <section className="import">
      <Link to="/collection" className="back-link">
        <Icon name="back" /> Collection
      </Link>
      <h2>Import from your sheet</h2>

      {!parsed && (
        <div className="import-start">
          <ol className="steps">
            <li>
              In Google Sheets: <strong>File → Download → Comma-separated values (.csv)</strong>
            </li>
            <li>Choose that file below — or select all the cells, copy, and paste them in.</li>
          </ol>
          <label className="btn btn-primary btn-lg file-btn">
            Choose CSV file
            <input
              type="file"
              accept=".csv,.tsv,text/csv,text/plain"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
          <textarea
            className="paste"
            rows={5}
            placeholder="…or paste your sheet here"
            onChange={(e) => setText(e.target.value)}
          />
          <p className="muted small">
            Read on this device only. Columns are matched by name: Artist, Album Title, Release
            Year, Label / Catalog #, Condition, Genre, Personal Notes, Discogs URL.
          </p>
        </div>
      )}

      {parsed?.error && (
        <p className="error" role="alert">
          {parsed.error}{' '}
          <button type="button" className="linklike" onClick={() => setText('')}>
            Try another file
          </button>
        </p>
      )}

      {rows.length > 0 && (
        <>
          <div className="import-summary">
            <div className="stat">
              <span className="stat-value">{selected.length}</span>
              <span className="stat-label">to import</span>
            </div>
            {duplicates > 0 && (
              <div className="stat">
                <span className="stat-value">{duplicates}</span>
                <span className="stat-label">already owned</span>
              </div>
            )}
            {errors > 0 && (
              <div className="stat">
                <span className="stat-value">{errors}</span>
                <span className="stat-label">need fixing</span>
              </div>
            )}

            <form className="labels" onSubmit={onAddLabel}>
              <span className="stat-label">Owner labels</span>
              <div className="labels-row">
                {members.map((m) => (
                  <span key={m.id} className="owner-tag">
                    <span className="chip" style={{ background: m.color }} aria-hidden="true" />
                    {m.name}
                  </span>
                ))}
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Add a name"
                  aria-label="New owner label"
                />
                <button type="submit">Add</button>
              </div>
              {labelError && <span className="field-error">{labelError}</span>}
            </form>
          </div>

          {members.length > 1 && (
            <p className="muted small">
              Owners are suggested from your notes — a note mentioning a label’s name (“Sam’s dad”)
              goes to that label. Tap a name to change it.
            </p>
          )}

          <ul className="import-list">
            {rows.map((r) => {
              const ok = Boolean(r.input)
              const isIn = included(r.line, r.duplicate, ok)
              const owner = r.input ? ownerOf(r.line, r.input.ownerMemberId) : ''
              return (
                <li key={r.line} className={isIn ? '' : 'is-off'}>
                  <input
                    type="checkbox"
                    checked={isIn}
                    disabled={!ok}
                    aria-label={`Import row ${r.line}`}
                    onChange={(e) =>
                      setIncludeOverride((o) => ({ ...o, [r.line]: e.target.checked }))
                    }
                  />
                  <Sleeve artist={r.input?.artist ?? ''} title={r.input?.title ?? ''} size="sm" />
                  <span className="list-main">
                    <span className="list-title">{r.input?.title ?? `Row ${r.line}`}</span>
                    <span className="list-artist">
                      {r.input
                        ? `${r.input.artist}${r.input.year ? ` · ${r.input.year}` : ''}`
                        : ''}
                      {r.note && <span className="import-note"> · {r.note}</span>}
                    </span>
                    {r.error && (
                      <span className="field-error">
                        Row {r.line}: {r.error}
                      </span>
                    )}
                    {r.duplicate && <span className="dup-tag">Already in your collection</span>}
                  </span>
                  {ok && members.length > 1 && (
                    <span className="owner-switch" role="group" aria-label="Owner">
                      {members.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={owner === m.id}
                          style={{ '--chip': m.color } as React.CSSProperties}
                          onClick={() => setOwnerOverride((o) => ({ ...o, [r.line]: m.id }))}
                        >
                          {m.name}
                        </button>
                      ))}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="import-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={selected.length === 0}
              onClick={onImport}
            >
              Import {selected.length} {selected.length === 1 ? 'record' : 'records'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setText('')}>
              Start over
            </button>
          </div>
        </>
      )}
    </section>
  )
}
