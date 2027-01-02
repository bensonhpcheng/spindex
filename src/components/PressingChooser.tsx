import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { detailsKept, discogsLogin, discogsUrl, readDetails } from '../lib/discogs'
import type { PressingDetails } from '../lib/discogs'
import {
  FACTS,
  FACT_KEYS,
  differInWords,
  differing,
  factsOf,
  fitsEntry,
  narrowBy,
  oneAlbum,
  passes,
  runoutMatches,
} from '../lib/pressingFacts'
import type { Narrowing } from '../lib/pressingFacts'
import { albumYear, pressingYearLabel } from '../lib/records'
import type { CollectionRecord } from '../lib/records'
import { pressingLine } from '../lib/releaseLookup'
import type { Pressing } from '../lib/releaseLookup'
import { useHoldUpdate } from '../lib/updateHold'
import DiscogsCredit from './DiscogsCredit'
import Icon from './Icon'
import Sleeve from './Sleeve'

/** Discogs allows 60 questions a minute, and scanning asks some too. */
const PAUSE_MS = 1200
const QUICK = 4

/** What was chosen, or the way to choose, for the page behind. */
export function PressingChoice({
  list,
  pick,
  unsure,
  disabled,
  onOpen,
}: {
  list: Pressing[]
  pick: number | null
  unsure?: boolean
  disabled?: boolean
  onOpen: () => void
}) {
  if (pick !== null || unsure)
    return (
      <span className="pressing-line">
        {pick !== null ? pressingLine(list[pick]) : 'Exact pressing not known'}{' '}
        <button type="button" className="linklike" disabled={disabled} onClick={onOpen}>
          Change
        </button>
      </span>
    )
  return (
    <div className="pressing-choice">
      <button type="button" className="btn btn-sm" disabled={disabled} onClick={onOpen}>
        Pick yours from {list.length} pressings
      </button>
      <span className="muted small">{differInWords(list)}</span>
    </div>
  )
}

/**
 * ADR-075: several pressings share a barcode. Big pictures, what sets each one
 * apart, and the letters by the label, which settle it when nothing else does.
 */
export default function PressingChooser({
  list,
  entry,
  progress,
  onPick,
  onUnsure,
  onClose,
}: {
  list: Pressing[]
  /** What you have entered for the copy being matched. */
  entry?: CollectionRecord
  /** "1 of 3", when going through several. */
  progress?: string
  onPick: (index: number) => void
  onUnsure: () => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDivElement>(null)
  const [by, setBy] = useState<Narrowing>({})
  const [words, setWords] = useState('')
  const [runout, setRunout] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [details, setDetails] = useState<Record<number, PressingDetails | 'failed'>>(() =>
    Object.fromEntries(
      list.flatMap((p, i) => {
        const d = detailsKept(p)
        return d ? [[i, d]] : []
      }),
    ),
  )
  useHoldUpdate()
  const close = useRef(onClose)
  close.current = () => (open !== null ? setOpen(null) : onClose())

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const page = document.getElementById('root')
    page?.setAttribute('inert', '')
    dialog.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    return () => {
      page?.removeAttribute('inert')
      window.removeEventListener('keydown', onKey)
      before?.focus?.()
    }
  }, [])

  const asked = list.some((p) => p.discogsId) && discogsLogin() !== null
  const detail = (i: number) => {
    const d = details[i]
    return d && d !== 'failed' ? d : null
  }
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean)
  const narrowed = list
    .map((_, i) => i)
    .filter((i) => {
      const text = ` ${Object.values(factsOf(list[i])).join(' ')}`.toLowerCase()
      return passes(list[i], by) && wanted.every((w) => text.includes(` ${w}`))
    })
  const typed = runout.trim().length >= 3
  const fits = (i: number) => Boolean(entry && fitsEntry(list[i], entry))
  const someFit = list.some((_, i) => fits(i)) && !list.every((_, i) => fits(i))
  const shown = narrowed
    .filter((i) => !typed || runoutMatches(detail(i), runout))
    .sort((a, b) => (someFit ? Number(fits(b)) - Number(fits(a)) : 0))
  const unread = narrowed.filter((i) => list[i].discogsId && !details[i]).length

  // The open one first, then what's on screen. Starts over when that changes.
  const order = [...(open !== null ? [open] : []), ...narrowed].join()
  useEffect(() => {
    if (!asked || !order) return
    let live = true
    void (async () => {
      let n = 0
      for (const i of new Set(order.split(',').map(Number))) {
        if (!live) return
        if (!list[i].discogsId || detailsKept(list[i])) {
          const kept = detailsKept(list[i])
          if (kept) setDetails((all) => (all[i] ? all : { ...all, [i]: kept }))
          continue
        }
        const d = await readDetails(list[i]).catch(() => null)
        if (!live) return
        setDetails((all) => ({ ...all, [i]: d ?? 'failed' }))
        // Likely asked too fast: give it room.
        await new Promise((r) => setTimeout(r, !d ? 5000 : ++n < QUICK ? 0 : PAUSE_MS))
      }
    })()
    return () => {
      live = false
    }
  }, [order, asked, list])

  const differs = differing(list)
  const shared = FACT_KEYS.filter((k) => !differs.includes(k) && k !== 'title')
    .map((k) => factsOf(list[0])[k])
    .filter(Boolean)
  const at = open === null ? -1 : shown.indexOf(open)

  const go = (i: number | null) => {
    setOpen(i)
    dialog.current?.scrollTo?.(0, 0)
  }

  return createPortal(
    <div
      className="chooser"
      role="dialog"
      aria-modal="true"
      aria-label={`Which pressing of ${list[0].title}`}
      tabIndex={-1}
      ref={dialog}
    >
      <header className="chooser-bar">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => (open !== null ? go(null) : onClose())}
        >
          <Icon name={open !== null ? 'back' : 'close'} size={15} />{' '}
          {open !== null ? 'All pressings' : 'Close'}
        </button>
        {open !== null && shown.length > 1 && at >= 0 ? (
          <span className="chooser-steps">
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Previous pressing"
              disabled={at === 0}
              onClick={() => go(shown[at - 1])}
            >
              ‹
            </button>
            {at + 1} of {shown.length}
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Next pressing"
              disabled={at === shown.length - 1}
              onClick={() => go(shown[at + 1])}
            >
              ›
            </button>
          </span>
        ) : (
          progress && <span className="muted small">Record {progress}</span>
        )}
      </header>

      {open !== null ? (
        <Closer
          key={open}
          p={list[open]}
          d={details[open]}
          loading={asked && Boolean(list[open].discogsId) && !details[open]}
          differs={differs}
          onPick={() => onPick(open)}
        />
      ) : (
        <div className="chooser-body">
          <h2>Which one is yours?</h2>
          <p className="chooser-album">
            <strong>{list[0].title}</strong> by {list[0].artist}
          </p>
          {shared.length > 0 && <p className="muted small">All of them: {shared.join(' · ')}</p>}
          {entry && (
            <p className="muted small">
              You entered:{' '}
              {[pressingYearLabel(entry) ?? albumYear(entry), entry.label, entry.variant]
                .filter(Boolean)
                .join(' · ') || 'no pressing details yet'}
            </p>
          )}

          {narrowBy(list).map(({ key, values }) => (
            <div key={key} className="chooser-narrow" role="group" aria-label={FACTS[key]}>
              <span className="small">{FACTS[key]}</span>
              {values.map((v) => (
                <button
                  key={v}
                  type="button"
                  className="choice"
                  aria-pressed={by[key] === v}
                  onClick={() => setBy((b) => ({ ...b, [key]: b[key] === v ? undefined : v }))}
                >
                  {v}
                </button>
              ))}
            </div>
          ))}
          {list.length > 8 && (
            <input
              value={words}
              onChange={(e) => setWords(e.target.value)}
              placeholder="Narrow it down: US 1970, green…"
              aria-label="Narrow down the pressings"
              autoComplete="off"
            />
          )}
          {asked && (
            <label className="chooser-runout">
              <span>
                <strong>Surest way:</strong> type some of the letters scratched into the vinyl next
                to the label
              </span>
              <input
                value={runout}
                onChange={(e) => setRunout(e.target.value)}
                placeholder="Like MS 2038 A-RE1"
                autoComplete="off"
                autoCapitalize="characters"
              />
            </label>
          )}
          <p className="small" role="status">
            {typed
              ? `${shown.length} of ${list.length} match${unread ? `. Still reading ${unread}…` : ''}`
              : shown.length < list.length
                ? `Showing ${shown.length} of ${list.length}`
                : ''}
          </p>
          {typed && !unread && !shown.length && (
            <p className="muted small">
              No match. Try fewer letters, or compare the photos: not every entry lists them.
            </p>
          )}

          <ul className="chooser-list">
            {shown.map((i) => {
              const f = factsOf(list[i], detail(i))
              const main = differs.filter((k) => f[k])
              return (
                <li key={i} className="chooser-card">
                  <button type="button" className="chooser-look" onClick={() => go(i)}>
                    <Photo p={list[i]} url={list[i].bigCover ?? list[i].coverUrl} />
                    <span className="chooser-facts">
                      {someFit && fits(i) && <span className="badge">Fits what you entered</span>}
                      {(main.length ? main : (['label'] as const)).map((k) => (
                        <span key={k}>
                          <span className="chooser-key">{FACTS[k]}</span>
                          {f[k]}
                        </span>
                      ))}
                      <span className="chooser-more">
                        Look closer
                        {(detail(i)?.photos.length ?? 0) > 1 &&
                          ` · ${detail(i)!.photos.length} photos`}
                      </span>
                    </span>
                  </button>
                  <button type="button" className="btn" onClick={() => onPick(i)}>
                    This is mine
                  </button>
                </li>
              )
            })}
          </ul>

          {oneAlbum(list) && (
            <div className="chooser-unsure">
              <button type="button" className="btn" onClick={onUnsure}>
                I can&rsquo;t tell
              </button>
              <span className="muted small">Saves only what all {list.length} have in common.</span>
            </div>
          )}
          {list.some((p) => p.discogsId) && <DiscogsCredit />}
        </div>
      )}
    </div>,
    document.body,
  )
}

/** A broken picture falls back to drawn art. Not kept for offline: see vite.config.ts. */
function Photo({ p, url }: { p: Pressing; url: string | null }) {
  const [failed, setFailed] = useState(false)
  if (!url || failed) return <Sleeve artist={p.artist} title={p.title} />
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

function Closer({
  p,
  d,
  loading,
  differs,
  onPick,
}: {
  p: Pressing
  d: PressingDetails | 'failed' | undefined
  loading: boolean
  differs: string[]
  onPick: () => void
}) {
  const more = d && d !== 'failed' ? d : null
  const cover = p.bigCover ?? p.coverUrl
  const photos = more?.photos.length ? more.photos : cover ? [cover] : []
  const [broken, setBroken] = useState<string[]>([])
  const [zoomed, setZoomed] = useState<string | null>(null)
  const good = photos.filter((u) => !broken.includes(u))
  const facts = factsOf(p, more)

  return (
    <div className="chooser-body">
      {good.length > 0 ? (
        <>
          <div className="chooser-photos" role="group" aria-label="Photos of this pressing">
            {good.map((u, i) => (
              // The box scrolls, not the button: iPhones don't scroll inside a button.
              <div key={u} className={`chooser-photo${zoomed === u ? ' is-zoomed' : ''}`}>
                <button
                  type="button"
                  aria-label={`Photo ${i + 1} of ${good.length}, ${zoomed === u ? 'zoom out' : 'zoom in'}`}
                  onClick={() => setZoomed(zoomed === u ? null : u)}
                >
                  <img
                    src={u}
                    alt=""
                    loading={i > 1 ? 'lazy' : undefined}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setBroken((b) => [...b, u])}
                  />
                </button>
              </div>
            ))}
          </div>
          <p className="muted small">
            {good.length > 1 && `${good.length} photos: swipe to see them. `}
            {zoomed ? 'Drag to look around, tap to zoom out.' : 'Tap one to zoom.'}
          </p>
        </>
      ) : (
        <div className="chooser-art">
          <Sleeve artist={p.artist} title={p.title} />
        </div>
      )}

      <dl className="chooser-dl">
        {FACT_KEYS.filter((k) => facts[k]).map((k) => (
          <div key={k} className={differs.includes(k) ? 'differs' : undefined}>
            <dt>{FACTS[k]}</dt>
            <dd>{facts[k]}</dd>
          </div>
        ))}
        {more && more.runouts.length > 0 && (
          <div className="differs">
            <dt>Scratched in by the label</dt>
            <dd>
              {more.runouts.map((r) => (
                <code key={r}>{r}</code>
              ))}
            </dd>
          </div>
        )}
        {more?.notes && (
          <div>
            <dt>Notes</dt>
            <dd className="chooser-notes">{more.notes}</dd>
          </div>
        )}
      </dl>
      {differs.length > 0 && (
        <p className="muted small">Marked lines are where the pressings differ.</p>
      )}
      {loading && (
        <p className="muted small" role="status">
          Getting more photos and details…
        </p>
      )}
      {d === 'failed' && (
        <p className="muted small">Discogs didn&rsquo;t send more about this one just now.</p>
      )}
      {p.discogsId && (
        <p className="small">
          <a href={discogsUrl(p.discogsId)} target="_blank" rel="noreferrer">
            See it on Discogs
          </a>
        </p>
      )}
      <div className="chooser-pick">
        <button type="button" className="btn btn-primary btn-lg" onClick={onPick}>
          This is mine
        </button>
      </div>
    </div>
  )
}
