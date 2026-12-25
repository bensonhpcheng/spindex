import { useRef, useState } from 'react'
import { findPressings, pressingLine, readCode } from '../lib/releaseLookup'
import type { Pressing, SleeveCode } from '../lib/releaseLookup'
import type { Format } from '../lib/records'
import { useOnline } from '../lib/useOnline'
import BarcodeScanner from './BarcodeScanner'
import Icon from './Icon'
import Sleeve from './Sleeve'

interface PressingLookupProps {
  /** The format chosen on the form: its pressings are listed first. */
  format: Format
  onPick: (pressing: Pressing) => void
  onManual: () => void
}

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'none'; code: SleeveCode }
  | { kind: 'error'; raw: string }
  | { kind: 'choose'; list: Pressing[] }

/**
 * ADR-054: scan the barcode, or type the number from the spine or label. One
 * match fills in the form; several are listed to choose from. Nothing is saved
 * until the form is.
 */
export default function PressingLookup({ format, onPick, onManual }: PressingLookupProps) {
  const online = useOnline()
  const [scanning, setScanning] = useState(false)
  const [number, setNumber] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })
  const latest = useRef(0)

  function pick(p: Pressing) {
    setState({ kind: 'idle' })
    setNumber('')
    onPick(p)
  }

  async function lookUp(raw: string) {
    const code = readCode(raw)
    if (!code) return
    const run = ++latest.current
    setState({ kind: 'loading' })
    try {
      const list = await findPressings(code, format)
      if (run !== latest.current) return
      if (list.length === 1) pick(list[0])
      else setState(list.length ? { kind: 'choose', list } : { kind: 'none', code })
    } catch {
      if (run === latest.current) setState({ kind: 'error', raw })
    }
  }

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
          placeholder="or catalog no."
          aria-label="Catalog number or barcode"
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

      {state.kind === 'choose' && (
        <ul className="album-results pressing-results">
          {state.list.map((p) => (
            <li key={p.releaseId ?? p.title}>
              <button type="button" onClick={() => pick(p)}>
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
