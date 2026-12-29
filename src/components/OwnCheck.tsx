import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { DiscogsNeeded, searchPressings } from '../lib/discogs'
import { addByCodeUrl, addSearchUrl } from '../lib/links'
import { myMemberId } from '../lib/me'
import { FORMAT_LABELS, albumYear, pressingYearLabel, sortRecords } from '../lib/records'
import type { CollectionRecord } from '../lib/records'
import { pressingLine, readCode } from '../lib/releaseLookup'
import type { Pressing } from '../lib/releaseLookup'
import { closeRecords, filterRecords, isArtistOnly, matchingTrack } from '../lib/search'
import { ownedCopies, sameAlbum } from '../lib/shelf'
import type { Member } from '../lib/types'
import { useOnline } from '../lib/useOnline'
import { findWant, wantFromPressing } from '../lib/wants'
import type { Want } from '../lib/wants'
import { addWant } from '../lib/wantsStore'
import BarcodeScanner from './BarcodeScanner'
import DiscogsCredit from './DiscogsCredit'
import Icon from './Icon'
import PriceTag, { PriceNote } from './PriceTag'
import Sleeve from './Sleeve'
import UpdateCopy from './UpdateCopy'

type Scan =
  | { kind: 'loading' }
  | { kind: 'none' | 'error' | 'link' }
  | { kind: 'found'; list: Pressing[] }

/**
 * "Do I own this?" (T-05, ADR-057). Typing answers from this device, with no
 * signal. Scanning asks what the barcode is, then checks the shelf.
 */
export default function OwnCheck({
  records,
  members,
  wants,
  placeholder,
  prices = false,
}: {
  records: CollectionRecord[]
  members: Member[]
  wants: Want[]
  placeholder: string
  prices?: boolean
}) {
  const { user, accountId } = useAuth()
  const online = useOnline()
  const [query, setQuery] = useState('')
  const [scanning, setScanning] = useState(false)
  const [scan, setScan] = useState<(Scan & { code: string }) | null>(null)
  const latest = useRef(0)

  const q = query.trim()
  const matches = q ? sortRecords(filterRecords(records, q), 'artist') : []
  // ADR-070: a near miss is shown before anyone is told they don't own it.
  const close = q && matches.length === 0 ? sortRecords(closeRecords(records, q), 'artist') : []
  // "SD 3-500" typed here is worth looking up; "Blue" is not.
  const looksLikeCode = /\d/.test(q) && readCode(q) !== null

  async function check(raw: string) {
    const code = readCode(raw)
    if (!code) return
    const run = ++latest.current
    setQuery('')
    setScan({ kind: 'loading', code: raw })
    try {
      const { list } = await searchPressings(code)
      if (run === latest.current)
        setScan(list.length ? { kind: 'found', list, code: raw } : { kind: 'none', code: raw })
    } catch (err) {
      if (run === latest.current)
        setScan({ kind: err instanceof DiscogsNeeded ? 'link' : 'error', code: raw })
    }
  }

  function clear() {
    latest.current++
    setScan(null)
  }

  return (
    <div className="own-check">
      <div className="own-row">
        <div className="hero-search" role="search">
          <Icon name="search" size={22} />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              clear()
            }}
            placeholder={placeholder}
            aria-label="Do I own this? Search your shelf"
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          className="btn btn-primary btn-lg own-scan"
          onClick={() => setScanning(true)}
          disabled={!online}
        >
          <Icon name="barcode" size={22} /> Scan
        </button>
      </div>
      {!online && (
        <p className="muted small">No signal: scanning is off, but search still works.</p>
      )}

      {q && (
        <div className="answer" aria-live="polite">
          {matches.length === 0 ? (
            <>
              <p className="answer-no">
                <span className="answer-mark">{close.length ? '?' : '✕'}</span>{' '}
                {close.length ? 'Is it one of these?' : 'Not on your shelf.'}
              </p>
              {close.length > 0 && <Copies records={close.slice(0, 8)} members={members} />}
              <p className="answer-add">
                {close.length > 0 && 'No? Then it’s not on your shelf. '}
                <Link to={addSearchUrl(q)}>Add it</Link>
              </p>
              {looksLikeCode && online && (
                <button type="button" className="linklike" onClick={() => void check(q)}>
                  Look up “{q}” as a catalog number, barcode or Discogs link
                </button>
              )}
            </>
          ) : (
            <>
              <p className="answer-yes">
                <span className="answer-mark">✓</span>{' '}
                {matches.length > 1
                  ? `${matches.length} matches`
                  : isArtistOnly(matches[0], q)
                    ? `You own one by ${matches[0].artist}`
                    : 'You own it'}
              </p>
              <Copies records={matches.slice(0, 8)} members={members} query={q} />
              {matches.length > 8 && (
                <Link to={`/collection?q=${encodeURIComponent(q)}`} className="answer-more">
                  See all {matches.length} →
                </Link>
              )}
            </>
          )}
        </div>
      )}

      {scan && (
        <div className="answer" aria-live="polite">
          {scan.kind === 'loading' && <p className="muted">Looking it up…</p>}
          {scan.kind === 'none' && (
            <p className="search-miss">
              Nothing is listed under {scan.code}. Type the artist or title above to check your
              shelf.
            </p>
          )}
          {scan.kind === 'link' && (
            <p className="search-miss">
              Opening a Discogs link needs a free Discogs token.{' '}
              <Link to="/members">Connect Discogs in Settings</Link>.
            </p>
          )}
          {scan.kind === 'error' && (
            <p className="search-miss">
              The lookup isn&rsquo;t responding.{' '}
              <button type="button" className="linklike" onClick={() => void check(scan.code)}>
                Try again
              </button>
              , or type the title above.
            </p>
          )}
          {scan.kind === 'found' && (
            <Verdict
              key={scan.code}
              code={scan.code}
              list={scan.list}
              records={records}
              members={members}
              wants={wants}
              prices={prices}
              onWant={(p) =>
                accountId &&
                addWant(
                  accountId,
                  wantFromPressing(p, myMemberId(members, user?.uid, accountId) ?? null),
                )
              }
            />
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={clear}>
            Clear
          </button>
        </div>
      )}

      {scanning && (
        <BarcodeScanner
          onClose={() => setScanning(false)}
          onCode={(digits) => {
            setScanning(false)
            void check(digits)
          }}
        />
      )}
    </div>
  )
}

function Verdict({
  code,
  list,
  records,
  members,
  wants,
  prices,
  onWant,
}: {
  code: string
  list: Pressing[]
  records: CollectionRecord[]
  members: Member[]
  wants: Want[]
  prices: boolean
  onWant: (p: Pressing) => void
}) {
  const { copies, exact } = ownedCopies(records, list)
  const [first] = list
  // Several pressings share the number: the wish is for the album, not a guess at one of them.
  const wish: Pressing =
    list.length === 1
      ? first
      : {
          ...first,
          discogsId: undefined,
          pressYear: null,
          variant: null,
          label: null,
          catalogNo: null,
        }
  const listed = wants.filter((w) => sameAlbum(w, first))
  // Wanted in any version, or this very one: nothing to add.
  const wanted =
    listed.some((w) => !w.discogsReleaseId) ||
    Boolean(findWant(wants, wantFromPressing(wish, null)))
  return (
    <>
      <p className={copies.length ? 'answer-yes' : 'answer-no'}>
        <span className="answer-mark">{copies.length ? '✓' : '✕'}</span>{' '}
        {exact
          ? 'You own this pressing'
          : copies.length
            ? 'You own this album'
            : 'Not on your shelf'}
      </p>
      {listed.length > 0 && (
        <p className="on-list">
          <Icon name="heart" />{' '}
          {wanted ? 'It’s on your wantlist' : 'Another pressing of it is on your wantlist'}
        </p>
      )}
      <div className="list-row scanned">
        <Sleeve artist={first.artist} title={first.title} coverUrl={first.coverUrl} size="sm" />
        <span className="list-main">
          <span className="list-title">{first.title}</span>
          <span className="list-artist">{first.artist}</span>
          <span className="pressing-line">
            {list.length === 1 ? pressingLine(first) : `${list.length} pressings share this number`}
          </span>
          {prices && (
            <PriceTag
              item={{
                artist: first.artist,
                title: first.title,
                discogsReleaseId: wish.discogsId ? String(wish.discogsId) : null,
                discogsMasterId: first.masterId ? String(first.masterId) : null,
              }}
            />
          )}
        </span>
      </div>
      {prices && <PriceNote />}
      {copies.length > 0 && (
        <>
          <p className="small own-label">On your shelf</p>
          <Copies records={copies} members={members} />
          {!prices && <UpdateCopy code={code} list={list} records={records} members={members} />}
        </>
      )}
      <div className="own-actions">
        <Link to={addByCodeUrl(code)} className="btn btn-primary">
          <Icon name="plus" /> {copies.length ? 'Add another copy' : 'Add to shelf'}
        </Link>
        <button type="button" className="btn" disabled={wanted} onClick={() => onWant(wish)}>
          <Icon name="heart" /> {wanted ? 'On your wantlist' : 'Want it'}
        </button>
      </div>
      {first.discogsId && <DiscogsCredit />}
    </>
  )
}

function Copies({
  records,
  members,
  query = '',
}: {
  records: CollectionRecord[]
  members: Member[]
  query?: string
}) {
  return (
    <ul className="answer-list">
      {records.map((r) => {
        const track = query ? matchingTrack(r, query) : null
        const owner = members.length > 1 && members.find((m) => m.id === r.ownerMemberId)
        const facts = [
          r.artist,
          albumYear(r),
          r.year && pressingYearLabel(r),
          r.format !== 'vinyl' && FORMAT_LABELS[r.format],
        ].filter(Boolean)
        return (
          <li key={r.id}>
            <Link to={`/record/${r.id}`} className="list-row">
              <Sleeve artist={r.artist} title={r.title} coverUrl={r.coverUrl} size="sm" />
              <span className="list-main">
                <span className="list-title">{r.title}</span>
                <span className="list-artist">{facts.join(' · ')}</span>
                {track && (
                  <span className="list-track">
                    ♪ {track.pos} {track.artist ?? r.artist} – {track.title}
                  </span>
                )}
              </span>
              {owner && (
                <span className="owner-tag">
                  <span
                    className="chip chip-sm"
                    style={{ background: owner.color }}
                    aria-hidden="true"
                  />
                  {owner.name}
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
