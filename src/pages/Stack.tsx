import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { addRecord, setTracks, useRecords } from '../lib/recordsStore'
import { completePressing, firstYear, searchPressings } from '../lib/discogs'
import { imageLoads } from '../lib/covers'
import { myMemberId } from '../lib/me'
import { FORMAT_LABELS, OFFERED_FORMATS, validateRecord } from '../lib/records'
import type { Format } from '../lib/records'
import { pressingLine, readCode } from '../lib/releaseLookup'
import { ownedCopies } from '../lib/shelf'
import { MAX_CHOICES, MAX_STACK, loadStack, saveStack } from '../lib/stack'
import type { StackItem } from '../lib/stack'
import { findTracklist, tracksForRelease } from '../lib/tracklist'
import { useOnline } from '../lib/useOnline'
import { fulfilled } from '../lib/wants'
import { removeWant, useWants } from '../lib/wantsStore'
import BarcodeScanner from '../components/BarcodeScanner'
import DiscogsCredit from '../components/DiscogsCredit'
import Icon from '../components/Icon'
import Sleeve from '../components/Sleeve'

/** ADR-057: scan record after record, check the list once, add them together. */
export default function Stack() {
  const navigate = useNavigate()
  const { user, accountId } = useAuth()
  const { members } = useMembers(accountId)
  const { records, loading } = useRecords()
  const { wants, error: wantsError } = useWants(accountId)
  const online = useOnline()
  const [items, setItems] = useState<StackItem[]>(loadStack)
  const [scanning, setScanning] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [format, setFormat] = useState<Format>('vinyl')
  const [saving, setSaving] = useState<{ done: number; of: number } | null>(null)
  // The truth lives here so a scan, a lookup and a save can't overwrite each other.
  const pile = useRef(items)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  // Leaving stops everything: the pile is saved, and a save still running in the
  // background could otherwise add a record the reopened page then adds again.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  function change(fn: (items: StackItem[]) => StackItem[]) {
    if (!alive.current) return
    pile.current = fn(pile.current)
    saveStack(pile.current)
    setItems(pile.current)
  }
  const patch = (code: string, next: Partial<StackItem>) =>
    change((all) => all.map((i) => (i.code === code ? { ...i, ...next } : i)))

  function lookUp(code: string) {
    patch(code, { state: 'waiting' })
    // One at a time: both catalogs limit how fast they may be asked.
    queue.current = queue.current.then(async () => {
      if (!alive.current || !pile.current.some((i) => i.code === code)) return
      const parsed = readCode(code)
      if (!parsed) return patch(code, { state: 'none' })
      try {
        const { list } = await searchPressings(parsed, format)
        const owned = ownedCopies(records, list).copies.length > 0
        patch(code, {
          state: list.length ? 'found' : 'none',
          list: list.slice(0, MAX_CHOICES),
          pick: 0,
          // Already on the shelf: left out unless ticked, so a rescan can't double it.
          include: list.length > 0 && !owned,
        })
        if (list[0]) setStatus(`✓ ${list[0].title}. Next record…`)
        else setStatus('Not listed. It’s in the pile so you can add it by hand. Next record…')
      } catch {
        patch(code, { state: 'failed' })
        setStatus('That lookup failed. You can retry it from the list. Next record…')
      }
    })
  }

  function add(code: string) {
    if (pile.current.some((i) => i.code === code))
      return setStatus('Already in the pile. Next record…')
    if (pile.current.length >= MAX_STACK)
      return setStatus(`That’s ${MAX_STACK} records. Add these first, then carry on.`)
    setStatus('Got it, looking it up…')
    change((all) => [...all, { code, state: 'waiting', list: [], pick: 0, include: false }])
    lookUp(code)
  }

  // Scans still waiting when the page was left pick up where they stopped.
  const resumed = useRef(false)
  useEffect(() => {
    if (loading || resumed.current) return
    resumed.current = true
    for (const i of pile.current) if (i.state === 'waiting') lookUp(i.code)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  if (!accountId || loading) return null
  if (wantsError) {
    return (
      <p className="error" role="alert">
        {wantsError}
      </p>
    )
  }
  const owner = ownerId ?? myMemberId(members, user?.uid, accountId) ?? ''
  const ready = items.filter((i) => i.state === 'found' && i.include)
  const waiting = items.filter((i) => i.state === 'waiting').length

  async function save() {
    const todo = ready
    setSaving({ done: 0, of: todo.length })
    for (const [n, item] of todo.entries()) {
      const p = await completePressing(item.list[item.pick])
      const [year, coverOk] = await Promise.all([
        firstYear(p),
        p.coverUrl ? imageLoads(p.coverUrl) : false,
      ])
      if (!alive.current) return
      const result = validateRecord({
        artist: p.artist.slice(0, 200),
        title: p.title.slice(0, 200),
        year: year ? String(year) : '',
        pressYear: p.pressYear ? String(p.pressYear) : '',
        ownerMemberId: owner,
        notes: '',
        // Without one, AutoCovers finds it later like any other record.
        coverUrl: coverOk ? p.coverUrl! : '',
        format: p.format ?? format,
        edition: p.edition,
        variant: p.variant ?? '',
      })
      if (!result.ok) {
        patch(item.code, { state: 'none' })
      } else {
        const extras = {
          label: p.label,
          catalogNo: p.catalogNo,
          discogsReleaseId: p.discogsId ? String(p.discogsId) : null,
          genres: p.genres,
        }
        const id = addRecord(accountId!, result.input, extras)
        change((all) => all.filter((i) => i.code !== item.code))
        for (const w of fulfilled(wants, { ...result.input, ...extras }))
          removeWant(accountId!, w.id)
        const tracks = p.tracks?.length
          ? p.tracks
          : await (
              p.releaseId
                ? tracksForRelease(p.releaseId)
                : findTracklist(p.artist, p.title, p.format ?? format)
            ).catch(() => null)
        if (tracks) setTracks(accountId!, id, tracks)
      }
      setSaving({ done: n + 1, of: todo.length })
    }
    if (!alive.current) return
    setSaving(null)
    if (pile.current.length === 0) navigate('/collection')
  }

  return (
    <section className="stack-page">
      <Link to="/add" className="back-link">
        <Icon name="back" /> Other ways to add
      </Link>
      <h2>Scan a stack</h2>
      <p className="lede">
        Scan one after another. Check the list, then add them all together. Nothing is saved until
        you do.
      </p>

      <div className="stack-options">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={!online || saving !== null}
          onClick={() => {
            setStatus(null)
            setScanning(true)
          }}
        >
          <Icon name="barcode" size={22} /> {items.length ? 'Keep scanning' : 'Start scanning'}
        </button>
        <div className="segmented" role="group" aria-label="Mostly">
          {OFFERED_FORMATS.map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}>
              {FORMAT_LABELS[f]}
            </button>
          ))}
        </div>
        {members.length > 1 && (
          <div className="segmented" role="group" aria-label="Whose records">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={m.id === owner}
                onClick={() => setOwnerId(m.id)}
              >
                <span className="chip chip-sm" style={{ background: m.color }} aria-hidden="true" />
                {m.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {!online && <p className="muted">Scanning needs a signal.</p>}

      {items.length > 0 && (
        <ul className="stack-list">
          {items.map((i) => (
            <Row
              key={i.code}
              item={i}
              owned={i.list.length > 0 && ownedCopies(records, [i.list[i.pick]]).copies.length > 0}
              disabled={saving !== null}
              onChange={(next) => patch(i.code, next)}
              onRetry={() => lookUp(i.code)}
              onRemove={() => change((all) => all.filter((x) => x.code !== i.code))}
            />
          ))}
        </ul>
      )}
      {items.some((i) => i.list[0]?.discogsId) && <DiscogsCredit />}

      {items.length > 0 && (
        <div className="stack-save">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={ready.length === 0 || saving !== null || waiting > 0 || !owner}
            onClick={() => void save()}
          >
            {saving
              ? `Adding ${Math.min(saving.done + 1, saving.of)} of ${saving.of}…`
              : waiting > 0
                ? `Looking up ${waiting}…`
                : `Add ${ready.length} ${ready.length === 1 ? 'record' : 'records'}`}
          </button>
          {saving && <span className="muted small">Keep this page open until it finishes.</span>}
        </div>
      )}

      {scanning && (
        <BarcodeScanner keepOpen status={status} onCode={add} onClose={() => setScanning(false)} />
      )}
    </section>
  )
}

function Row({
  item,
  owned,
  disabled,
  onChange,
  onRetry,
  onRemove,
}: {
  item: StackItem
  owned: boolean
  disabled: boolean
  onChange: (next: Partial<StackItem>) => void
  onRetry: () => void
  onRemove: () => void
}) {
  const p = item.list[item.pick]
  return (
    <li className="stack-item">
      {item.state === 'found' && p ? (
        <>
          <input
            type="checkbox"
            checked={item.include}
            disabled={disabled}
            aria-label={`Add ${p.title}`}
            onChange={(e) => onChange({ include: e.target.checked })}
          />
          <Sleeve artist={p.artist} title={p.title} coverUrl={p.coverUrl} size="sm" />
          <div className="list-main">
            <span className="list-title">{p.title}</span>
            <span className="list-artist">{p.artist}</span>
            {item.list.length > 1 ? (
              <select
                value={item.pick}
                disabled={disabled}
                aria-label={`Which pressing of ${p.title}`}
                onChange={(e) => onChange({ pick: Number(e.target.value) })}
              >
                {item.list.map((x, i) => (
                  <option key={i} value={i}>
                    {pressingLine(x) || x.title}
                  </option>
                ))}
              </select>
            ) : (
              <span className="pressing-line">{pressingLine(p)}</span>
            )}
            {owned && <span className="badge">Already on your shelf</span>}
          </div>
        </>
      ) : (
        <div className="list-main">
          <span className="list-title">{item.code}</span>
          <span className="list-artist">
            {item.state === 'waiting' && 'Looking it up…'}
            {item.state === 'none' && (
              <>
                Not listed. <Link to="/record/new?mode=type">Type it in</Link>
              </>
            )}
            {item.state === 'failed' && (
              <>
                The lookup didn&rsquo;t answer.{' '}
                <button type="button" className="linklike" onClick={onRetry}>
                  Try again
                </button>
              </>
            )}
          </span>
        </div>
      )}
      <button
        type="button"
        className="icon-btn"
        disabled={disabled}
        aria-label={`Remove ${p?.title ?? item.code} from the pile`}
        onClick={onRemove}
      >
        <Icon name="close" size={15} />
      </button>
    </li>
  )
}
