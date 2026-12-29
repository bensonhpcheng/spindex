import { useState } from 'react'
import { useHoldUpdate } from '../lib/updateHold'
import { setTracks } from '../lib/recordsStore'
import {
  duration,
  findTracklist,
  groupTracks,
  isVarious,
  parseTracklist,
  totalMs,
  tracklistText,
} from '../lib/tracklist'
import type { CollectionRecord } from '../lib/records'

type Mode = { kind: 'view' } | { kind: 'edit'; text: string } | { kind: 'searching' }

/** ADR-047: the record's tracklist, with "Find automatically" and a plain-text editor. */
export default function Tracklist({
  accountId,
  record,
}: {
  accountId: string
  record: CollectionRecord
}) {
  const tracks = record.tracks ?? []
  const various = isVarious(record.artist) || tracks.some((t) => t.artist)
  const [mode, setMode] = useState<Mode>({ kind: 'view' })
  const [note, setNote] = useState<string | null>(null)
  useHoldUpdate(mode.kind === 'edit')

  async function find() {
    setMode({ kind: 'searching' })
    setNote(null)
    const found = await findTracklist(record.artist, record.title, record.format)
    if (found) {
      setTracks(accountId, record.id, found)
      setMode({ kind: 'view' })
    } else {
      setNote('No tracklist found online. Type it in instead.')
      setMode({ kind: 'edit', text: '' })
    }
  }

  function save(text: string) {
    const parsed = parseTracklist(text, various || isVarious(record.artist))
    setTracks(accountId, record.id, parsed.length ? parsed : null)
    setMode({ kind: 'view' })
    setNote(null)
  }

  const total = totalMs(tracks)

  return (
    <section className="tracklist">
      <div className="section-head">
        <h3>Tracklist</h3>
        {tracks.length > 0 && (
          <span className="muted small">
            {tracks.length} tracks{total ? ` · ${Math.round(total / 60_000)} min` : ''}
          </span>
        )}
      </div>

      {mode.kind === 'searching' && <p className="muted">Looking it up…</p>}

      {mode.kind === 'edit' && (
        <div className="tracklist-edit">
          {note && <p className="muted small">{note}</p>}
          <textarea
            value={mode.text}
            onChange={(e) => setMode({ kind: 'edit', text: e.target.value })}
            rows={Math.min(24, Math.max(8, mode.text.split('\n').length + 2))}
            placeholder={
              isVarious(record.artist)
                ? 'Side A\n1. Jimi Hendrix – Purple Haze 2:51\n2. Santana – Soul Sacrifice\nSide B\n…'
                : 'Side A\n1. First song 3:45\n2. Second song\nSide B\n…'
            }
            aria-label="Tracklist, one track per line"
          />
          <p className="muted small">
            One track per line. &ldquo;Side A&rdquo;, &ldquo;Side One&rdquo; or &ldquo;Disc 2&rdquo;
            lines start a side
            {isVarious(record.artist) || various ? '; write “Artist – Title” for each track' : ''}.
            Times like 3:45 are optional. You can also paste a tracklist copied from Discogs as it
            is.
          </p>
          <div className="tracklist-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => save(mode.text)}
            >
              Save tracklist
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setMode({ kind: 'view' })}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {mode.kind === 'view' && tracks.length === 0 && (
        <div className="tracklist-actions">
          <button type="button" className="btn btn-sm" onClick={() => void find()}>
            Find automatically
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setMode({ kind: 'edit', text: '' })}
          >
            Type it in
          </button>
          {note && <p className="muted small">{note}</p>}
        </div>
      )}

      {mode.kind === 'view' && tracks.length > 0 && (
        <>
          {groupTracks(tracks).map((group, i) => (
            <div key={`${group.label}-${i}`} className="track-group">
              {group.label && <h4 className="track-side">{group.label}</h4>}
              <ol className="tracks">
                {group.tracks.map((t, j) => (
                  <li key={`${t.pos}-${j}`}>
                    <span className="track-pos">{t.pos}</span>
                    <span className="track-main">
                      <span className="track-title">{t.title}</span>
                      {t.artist && <span className="track-artist">{t.artist}</span>}
                    </span>
                    <span className="track-time">{duration(t.ms)}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
          <div className="tracklist-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setMode({ kind: 'edit', text: tracklistText(tracks, various) })}
            >
              Edit tracklist
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void find()}>
              Look up again
            </button>
          </div>
        </>
      )}
    </section>
  )
}
