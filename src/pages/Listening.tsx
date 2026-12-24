import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { unzip } from 'fflate'
import { useAuth } from '../lib/AuthContext'
import { accountIdFor } from '../lib/accounts'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import { dismissInsight, saveListening, useListening } from '../lib/listeningStore'
import {
  buildInsights,
  hours,
  insightKey,
  isWantedFile,
  parseExport,
  summarize,
} from '../lib/listening'
import { spotifySearchUrl } from '../lib/spotify'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'

/** Reads only the wanted files out of the zip; the rest is never decompressed. */
function readZip(file: File): Promise<{ name: string; text: string }[]> {
  return file.arrayBuffer().then(
    (buf) =>
      new Promise((resolve, reject) =>
        unzip(new Uint8Array(buf), { filter: (f) => isWantedFile(f.name) }, (err, out) => {
          if (err) return reject(err)
          const decoder = new TextDecoder()
          resolve(
            Object.entries(out).map(([name, bytes]) => ({ name, text: decoder.decode(bytes) })),
          )
        }),
      ),
  )
}

async function readFiles(list: FileList): Promise<{ name: string; text: string }[]> {
  const out: { name: string; text: string }[] = []
  for (const file of Array.from(list)) {
    if (/\.zip$/i.test(file.name)) out.push(...(await readZip(file)))
    else if (isWantedFile(file.name)) out.push({ name: file.name, text: await file.text() })
  }
  return out
}

const addUrl = (artist: string, title: string) =>
  `/record/new?${new URLSearchParams({ artist, title })}`

/** T-19 + T-20: import Spotify listening, then compare it with the shelf. */
export default function Listening() {
  const { user } = useAuth()
  const accountId = user ? accountIdFor(user) : null
  const { members } = useMembers(accountId)
  const { records } = useRecords()
  const { docs, loading } = useListening(accountId)

  const [memberId, setMemberId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [showAllShelf, setShowAllShelf] = useState(false)

  const activeMemberId = memberId ?? docs[0]?.memberId ?? members[0]?.id ?? ''
  const data = docs.find((d) => d.memberId === activeMemberId)
  const insights = useMemo(
    () => (data ? buildInsights(data, records, data.dismissed) : null),
    [data, records],
  )

  if (!accountId || loading) return null

  async function onFiles(list: FileList | null) {
    if (!list?.length) return
    if (!activeMemberId) {
      setMessage('Still loading your collection — try again in a moment.')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const files = await readFiles(list)
      const parsed = parseExport(files)
      if (parsed.plays.length === 0) {
        setMessage(
          'No music history found. Choose the my_spotify_data.zip file from Spotify, or the StreamingHistory_music files inside it.',
        )
        return
      }
      saveListening(accountId!, activeMemberId, summarize(parsed), data?.dismissed ?? [])
    } catch {
      setMessage('That file could not be read. Is it the zip Spotify emailed you?')
    } finally {
      setBusy(false)
    }
  }

  const importer = (
    <label className={`btn ${data ? '' : 'btn-primary btn-lg'} file-btn`}>
      {busy ? 'Reading…' : data ? 'Update with a new export' : 'Choose my_spotify_data.zip'}
      <input
        type="file"
        accept=".zip,.json,application/zip,application/json"
        multiple
        disabled={busy}
        onChange={(e) => void onFiles(e.target.files)}
      />
    </label>
  )

  return (
    <section className="listening">
      <h2>Listening</h2>

      {members.length > 1 && (
        <div className="segmented member-tabs" role="group" aria-label="Whose listening">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={m.id === activeMemberId}
              onClick={() => setMemberId(m.id)}
            >
              <span className="chip chip-sm" style={{ background: m.color }} aria-hidden="true" />
              {m.name}
            </button>
          ))}
        </div>
      )}

      {!data && (
        <div className="import-start">
          <p>
            Bring in your Spotify history to see what you play most but don&rsquo;t own on vinyl —
            and what&rsquo;s on the shelf but never gets played.
          </p>
          <ol className="steps">
            <li>
              Spotify → Account → Privacy → <strong>Download your data</strong> (the email takes a
              few days)
            </li>
            <li>Choose the zip below, as it is — no need to unzip it</li>
          </ol>
          {importer}
          <p className="muted small">
            Read on this device. Only your music history and liked songs are opened; addresses,
            payments and messages in the zip are skipped. Only totals per album and artist are
            saved.
          </p>
          {message && <p className="error">{message}</p>}
        </div>
      )}

      {data && insights && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{Math.round(data.totalMs / 3_600_000)}</span>
              <span className="stat-label">hours of music</span>
            </div>
            <div className="stat">
              <span className="stat-value">{data.plays.toLocaleString()}</span>
              <span className="stat-label">plays</span>
            </div>
            <div className="stat">
              <span className="stat-value">{insights.onRepeat.length}</span>
              <span className="stat-label">albums to consider</span>
            </div>
            <div className="stat stat-wide listening-period">
              <span className="muted small">
                {data.periodStart} → {data.periodEnd}
                {data.source === 'account-data' &&
                  ` · ${Math.round(data.albumCoverage * 100)}% of listening matched to albums through your liked songs. For full album detail, request “Extended streaming history” too.`}
              </span>
              {importer}
            </div>
          </div>
          {message && <p className="error">{message}</p>}

          <div className="section-head">
            <h3>On repeat, not on your shelf</h3>
          </div>
          {insights.onRepeat.length === 0 ? (
            <p className="muted">Everything you play most is already on the shelf.</p>
          ) : (
            <ul className="shelf-grid suggestions">
              {insights.onRepeat.slice(0, 18).map((a, i) => (
                <li key={insightKey(a.artist, a.album)} className="shelf-item">
                  <div className="suggestion">
                    <span className="rank">{i + 1}</span>
                    <Sleeve artist={a.artist} title={a.album} />
                    <span className="shelf-title" title={a.album}>
                      {a.album}
                    </span>
                    <span className="shelf-meta">
                      <span className="shelf-artist">{a.artist}</span>
                    </span>
                    <span className="suggestion-facts">
                      {hours(a.ms)} · {a.tracks} songs
                      {a.artistOnShelf && <span className="badge">Artist on shelf</span>}
                    </span>
                    <span className="suggestion-actions">
                      <a
                        className="icon-btn"
                        href={spotifySearchUrl(a.artist, a.album)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Listen to ${a.album} on Spotify`}
                      >
                        <Icon name="play" size={15} />
                      </a>
                      <Link className="btn btn-sm" to={addUrl(a.artist, a.album)}>
                        I bought it
                      </Link>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Hide ${a.album}`}
                        onClick={() =>
                          dismissInsight(accountId, activeMemberId, insightKey(a.artist, a.album))
                        }
                      >
                        <Icon name="close" size={15} />
                      </button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {insights.savedNotOwned.length > 0 && (
            <>
              <div className="section-head">
                <h3>Saved on Spotify, not on vinyl</h3>
                <span className="muted small">{insights.savedNotOwned.length} albums</span>
              </div>
              <ul className="shelf-list">
                {insights.savedNotOwned.slice(0, 15).map((a) => (
                  <li key={insightKey(a.artist, a.album)}>
                    <div className="list-row">
                      <Sleeve artist={a.artist} title={a.album} size="sm" />
                      <span className="list-main">
                        <span className="list-title">{a.album}</span>
                        <span className="list-artist">
                          {a.artist}
                          {a.ms > 0 && ` · ${hours(a.ms)} this period`}
                        </span>
                      </span>
                      {a.artistOnShelf && <span className="badge">Artist on shelf</span>}
                      <Link className="btn btn-sm" to={addUrl(a.artist, a.album)}>
                        Add
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {insights.shelf.length > 0 && (
            <>
              <div className="section-head">
                <h3>Your shelf, by how much you play it</h3>
              </div>
              <p className="muted small section-note">
                Least played first — records to rediscover, or to let go.
              </p>
              <ul className="shelf-list play-bars">
                {(showAllShelf ? insights.shelf : insights.shelf.slice(0, 10)).map(
                  ({ record, albumMs, artistMs }) => (
                    <li key={record.id}>
                      <Link to={`/record/${record.id}`} className="list-row">
                        <Sleeve
                          artist={record.artist}
                          title={record.title}
                          coverUrl={record.coverUrl}
                          size="sm"
                        />
                        <span className="list-main">
                          <span className="list-title">{record.title}</span>
                          <span className="list-artist">{record.artist}</span>
                          <span className="play-bar" aria-hidden="true">
                            <span
                              style={{
                                width: `${Math.min(100, (artistMs / (insights.topArtists[0]?.ms || 1)) * 100)}%`,
                              }}
                            />
                          </span>
                        </span>
                        <span className="play-figures">
                          {artistMs === 0 ? (
                            <span className="badge badge-quiet">Not played</span>
                          ) : (
                            <>
                              <strong>{hours(artistMs)}</strong>
                              <span className="muted small">
                                artist{albumMs > 0 ? ` · ${hours(albumMs)} this album` : ''}
                              </span>
                            </>
                          )}
                        </span>
                      </Link>
                    </li>
                  ),
                )}
              </ul>
              {insights.shelf.length > 10 && (
                <button
                  type="button"
                  className="btn btn-ghost show-more"
                  onClick={() => setShowAllShelf((v) => !v)}
                >
                  {showAllShelf ? 'Show fewer' : `Show all ${insights.shelf.length}`}
                </button>
              )}
            </>
          )}

          <div className="section-head">
            <h3>Top artists</h3>
          </div>
          <ol className="artist-bars">
            {insights.topArtists.slice(0, 12).map((a) => (
              <li key={a.artist}>
                <span className="artist-name">{a.artist}</span>
                <span className="artist-bar">
                  <span
                    style={{ width: `${(a.ms / (insights.topArtists[0]?.ms || 1)) * 100}%` }}
                    className={a.onShelf ? 'on-shelf' : ''}
                  />
                </span>
                <span className="artist-hours">{hours(a.ms)}</span>
                <span className="artist-shelf">{a.onShelf ? `${a.onShelf} on shelf` : ''}</span>
              </li>
            ))}
          </ol>
          <p className="muted small">
            Orange bars: artists with records on your shelf. Listening data from your Spotify
            export.
          </p>
        </>
      )}
    </section>
  )
}
