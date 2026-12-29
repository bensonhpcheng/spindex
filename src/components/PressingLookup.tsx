import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { DiscogsNeeded, DiscogsRejected, completePressing, searchPressings } from '../lib/discogs'
import { pressingLine, readCode } from '../lib/releaseLookup'
import type { Pressing, SleeveCode } from '../lib/releaseLookup'
import type { Format } from '../lib/records'
import { useOnline } from '../lib/useOnline'
import BarcodeScanner from './BarcodeScanner'
import DiscogsCredit from './DiscogsCredit'
import Icon from './Icon'
import Sleeve from './Sleeve'

interface PressingLookupProps {
  /** The format chosen on the form: its pressings are listed first. */
  format: Format
  /** With the number that found it. */
  onPick: (pressing: Pressing, code: string) => void
  onManual: () => void
  /** A number to look up straight away: from the Add screen or a scan elsewhere (ADR-057). */
  initialCode?: string
}

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'none'; code: SleeveCode }
  | { kind: 'error'; raw: string }
  | { kind: 'connect'; expired: boolean }
  | { kind: 'choose'; list: Pressing[] }

/**
 * ADR-054: scan the barcode, or type the number from the spine or label. One
 * match fills in the form; several are listed to choose from. Nothing is saved
 * until the form is.
 */
export default function PressingLookup({
  format,
  onPick,
  onManual,
  initialCode = '',
}: PressingLookupProps) {
  const online = useOnline()
  const [scanning, setScanning] = useState(false)
  const [number, setNumber] = useState(initialCode)
  const [state, setState] = useState<State>({ kind: 'idle' })
  const latest = useRef(0)
  const asked = useRef('')

  const [filter, setFilter] = useState('')
  const [rejected, setRejected] = useState(false)

  async function pick(p: Pressing) {
    let full = p
    if (p.discogsId && !p.tracks) {
      const run = ++latest.current
      setState({ kind: 'loading' })
      full = await completePressing(p)
      if (run !== latest.current) return
    }
    setState({ kind: 'idle' })
    setNumber('')
    onPick(full, asked.current)
  }

  async function lookUp(raw: string) {
    const code = readCode(raw)
    if (!code) return
    const run = ++latest.current
    asked.current = raw
    setState({ kind: 'loading' })
    try {
      const { list, rejected } = await searchPressings(code, format)
      if (run !== latest.current) return
      setRejected(rejected)
      setFilter('')
      if (list.length === 1) await pick(list[0])
      else setState(list.length ? { kind: 'choose', list } : { kind: 'none', code })
    } catch (err) {
      if (run !== latest.current) return
      if (err instanceof DiscogsNeeded || err instanceof DiscogsRejected)
        setState({ kind: 'connect', expired: err instanceof DiscogsRejected })
      else setState({ kind: 'error', raw })
    }
  }

  useEffect(() => {
    if (initialCode) void lookUp(initialCode)
    // Once, on arrival. A later search is the person's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
  const shown =
    state.kind === 'choose'
      ? state.list.filter((p) => {
          const text = ` ${p.artist} ${p.title} ${pressingLine(p)}`.toLowerCase()
          return words.every((w) => text.includes(` ${w}`)) // whole words from the start: "us", not "music"
        })
      : []

  if (!online) return null

  return (
    <div className="pressing-lookup">
      <div className="pressing-row">
        <button type="button" className="btn btn-primary" onClick={() => setScanning(true)}>
          <Icon name="barcode" /> Scan barcode
        </button>
        <input
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault() // look it up; don't submit the record
            void lookUp(number)
          }}
          placeholder="Catalog no. or Discogs link"
          aria-label="Catalog number, barcode or Discogs link"
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="search"
        />
        <button
          type="button"
          className="btn"
          disabled={!number.trim() || state.kind === 'loading'}
          onClick={() => void lookUp(number)}
        >
          Look up
        </button>
      </div>

      <div role="status">
        {state.kind === 'idle' && (
          <p className="muted small">
            No barcode? Most records from before about 1980 have none. The catalog number is on the
            spine or the disc&rsquo;s label, like SD 3-500.
          </p>
        )}
        {state.kind === 'loading' && <p className="muted small">Looking it up…</p>}
        {state.kind === 'none' && (
          <p className="search-miss">
            {state.code.kind === 'barcode'
              ? `Barcode ${state.code.value} isn’t listed. Try the catalog number from the spine, search by name below, or `
              : `Nothing listed under “${state.code.value}”. Check it without the label’s name, search by name below, or `}
            <button type="button" className="linklike" onClick={onManual}>
              enter it manually
            </button>
            .
          </p>
        )}
        {state.kind === 'connect' && (
          <p className="search-miss">
            {state.expired
              ? 'Discogs no longer accepts this device’s token. '
              : 'Opening a Discogs link needs a free Discogs token. '}
            <Link to="/members">Connect Discogs in Settings</Link>, or{' '}
            <button type="button" className="linklike" onClick={onManual}>
              enter it manually
            </button>
            .
          </p>
        )}
        {rejected && state.kind !== 'loading' && state.kind !== 'connect' && (
          <p className="search-miss">
            Discogs no longer accepts this device&rsquo;s token, so this used MusicBrainz.{' '}
            <Link to="/members">Reconnect in Settings</Link>.
          </p>
        )}
        {state.kind === 'error' && (
          <p className="search-miss">
            The lookup isn&rsquo;t responding.{' '}
            <button type="button" className="linklike" onClick={() => void lookUp(state.raw)}>
              Try again
            </button>{' '}
            or{' '}
            <button type="button" className="linklike" onClick={onManual}>
              enter it manually
            </button>
            .
          </p>
        )}
        {state.kind === 'choose' && (
          <p className="small">
            <strong>{state.list.length} pressings share this number.</strong> Pick yours, or the
            closest.{' '}
            <button type="button" className="linklike" onClick={() => setState({ kind: 'idle' })}>
              None of these
            </button>
          </p>
        )}
      </div>

      {state.kind === 'choose' && state.list.length > 8 && (
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          placeholder="Narrow it down: US 1970, green…"
          aria-label="Narrow down the pressings"
          autoComplete="off"
        />
      )}
      {state.kind === 'choose' && shown.length === 0 && (
        <p className="muted small">None of the {state.list.length} match that.</p>
      )}
      {shown.length > 0 && (
        <ul className="album-results pressing-results">
          {shown.map((p) => (
            <li key={p.discogsId ?? p.releaseId ?? p.title}>
              <button type="button" onClick={() => void pick(p)}>
                <Sleeve artist={p.artist} title={p.title} coverUrl={p.coverUrl} size="sm" />
                <span className="list-main">
                  <span className="list-title">{p.title}</span>
                  <span className="list-artist">{p.artist}</span>
                  <span className="pressing-line">{pressingLine(p)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {shown.some((p) => p.discogsId) && <DiscogsCredit />}

      {scanning && (
        <BarcodeScanner
          onClose={() => setScanning(false)}
          onCode={(digits) => {
            setScanning(false)
            setNumber(digits)
            void lookUp(digits)
          }}
        />
      )}
    </div>
  )
}
