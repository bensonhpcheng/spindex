import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { addByCodeUrl } from '../lib/links'
import { readCode } from '../lib/releaseLookup'
import { useOnline } from '../lib/useOnline'
import BarcodeScanner from '../components/BarcodeScanner'
import Icon from '../components/Icon'

/** ADR-057: four ways in, one tap each, all ending at the same form. */
export default function Add() {
  const navigate = useNavigate()
  const online = useOnline()
  const [scanning, setScanning] = useState(false)
  const [linking, setLinking] = useState(false)
  const [code, setCode] = useState('')

  function go(event: React.FormEvent) {
    event.preventDefault()
    if (readCode(code)) navigate(addByCodeUrl(code.trim()))
  }

  return (
    <section className="add-page">
      <h2>Add to the shelf</h2>
      {!online && (
        <p className="muted">No signal: type it in, and the cover and tracks fill in later.</p>
      )}
      <div className="add-grid">
        <button
          type="button"
          className="add-way"
          disabled={!online}
          onClick={() => setScanning(true)}
        >
          <Icon name="barcode" size={34} />
          <strong>Scan</strong>
          <span>The barcode on the back</span>
        </button>
        <button
          type="button"
          className="add-way"
          disabled={!online}
          aria-expanded={linking}
          onClick={() => setLinking((v) => !v)}
        >
          <Icon name="link" size={34} />
          <strong>Link or number</strong>
          <span>Discogs link or catalog no.</span>
        </button>
        <Link
          className="add-way"
          to="/record/new?mode=search"
          aria-disabled={!online}
          onClick={(e) => !online && e.preventDefault()}
        >
          <Icon name="search" size={34} />
          <strong>Search</strong>
          <span>By artist or album</span>
        </Link>
        <Link className="add-way" to="/record/new?mode=type">
          <Icon name="edit" size={34} />
          <strong>Type it in</strong>
          <span>Bootlegs, rarities, gifts</span>
        </Link>
      </div>

      {linking && online && (
        <form className="add-link" onSubmit={go}>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="discogs.com/release/… or SD 3-500"
            aria-label="Discogs link, catalog number or barcode"
            autoComplete="off"
            autoFocus
            enterKeyHint="search"
          />
          <button type="submit" disabled={!readCode(code)}>
            Look up
          </button>
        </form>
      )}

      <ul className="add-more">
        <li>
          <Link to="/add/stack" className="list-row">
            <Icon name="stack" size={24} />
            <span className="list-main">
              <span className="list-title">Scan a stack</span>
              <span className="list-artist">Several records in a row, then add them together</span>
            </span>
          </Link>
        </li>
        <li>
          <Link to="/import" className="list-row">
            <Icon name="list" size={24} />
            <span className="list-main">
              <span className="list-title">Import a spreadsheet</span>
              <span className="list-artist">Excel or Google Sheets</span>
            </span>
          </Link>
        </li>
      </ul>

      {scanning && (
        <BarcodeScanner
          onClose={() => setScanning(false)}
          onCode={(digits) => navigate(addByCodeUrl(digits))}
        />
      )}
    </section>
  )
}
