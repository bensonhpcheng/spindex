import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { unzip } from 'fflate'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import { dismissInsight, saveListening, useListening } from '../lib/listeningStore'
import {
  artistDismissKey,
  artistsToStart,
  hours,
  insightKey,
  isWantedFile,
  parseExport,
  recommend,
  summarize,
} from '../lib/listening'
import { addUrl } from '../lib/links'
import { matchKey } from '../lib/records'
import { discogsLogin } from '../lib/discogs'
import { sameAlbum } from '../lib/shelf'
import { wantAlbum } from '../lib/wants'
import { addWant, removeWant, useWants } from '../lib/wantsStore'
import { useEnsureAccount } from '../lib/accountBootstrap'
import { spotifySearchUrl } from '../lib/spotify'
import { useSpotify } from '../lib/spotifyApi'
import { myMemberId } from '../lib/me'
import Sleeve from '../components/Sleeve'
import Icon from '../components/Icon'
import DiscogsCredit from '../components/DiscogsCredit'
import PriceTag, { PriceNote } from '../components/PriceTag'
import Wantlist from '../components/Wantlist'
import FromSpotify from '../components/FromSpotify'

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

const PAGE = 18
const NONE: string[] = []

/**
 * ADR-045: the app's second job. Physical copies worth buying, ranked from the
 * Spotify export, with the reasons shown. Anything owned in any format is out.
 */
export default function BuyNext() {
  const { user, accountId } = useAuth()
  const { members } = useMembers(accountId)
  const { records } = useRecords()
  const { docs, loading, error: listeningError } = useListening(accountId)

  const { wants, loading: wantsLoading, error: wantsError } = useWants(accountId)
  useEnsureAccount()
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const tab = asked === 'wants' || asked === 'spotify' ? asked : 'ideas'
  const spotify = useSpotify()
  // A price costs up to two lookups, so each suggestion's is fetched when asked for.
  const [priced, setPriced] = useState<ReadonlySet<string>>(new Set())
  const connected = discogsLogin() !== null

  const [memberId, setMemberId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)

  // ADR-048: each person lands on their own listening; their upload goes there too.
  const mine = myMemberId(members, user?.uid, accountId) ?? ''
  const activeMemberId = memberId ?? mine
  const data = docs.find((d) => d.memberId === activeMemberId)
  const recs = useMemo(
    () => (data ? recommend(data, records, data.dismissed) : []),
    [data, records],
  )
  const starters = useMemo(() => {
    if (!data) return []
    // Artists already near the top of the list don't need a second mention.
    const listed = new Set(recs.slice(0, shown).map((r) => matchKey(r.artist)))
    return artistsToStart(data, records, data.dismissed).filter(
      (a) => !listed.has(matchKey(a.artist)),
    )
  }, [data, records, recs, shown])
  const myDismissed = docs.find((d) => d.memberId === mine)?.dismissed ?? NONE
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
      const parsed = parseExport(await readFiles(list))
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

  // A tap on the heart adds the album, and a second tap takes it off again.
  const wantsFor = (artist: string, title: string) =>
    wants.filter((w) => sameAlbum(w, { artist, title }))
  const toggleWant = (artist: string, title: string) => {
    const on = wantsFor(artist, title)
    if (on.length) for (const w of on) removeWant(accountId, w.id)
    else
      addWant(
        accountId,
        wantAlbum(artist, title, (tab === 'spotify' ? mine : activeMemberId) || null),
      )
  }
  const heart = (artist: string, title: string) => {
    const on = wantsFor(artist, title).length > 0
    return (
      <button
        type="button"
        className={`icon-btn heart${on ? ' is-on' : ''}`}
        aria-pressed={on}
        aria-label={`Wantlist: ${title}`}
        title={on ? 'On your wantlist' : 'Add to wantlist'}
        onClick={() => toggleWant(artist, title)}
      >
        <Icon name="heart" size={15} />
      </button>
    )
  }

  const hide = (key: string) => dismissInsight(accountId, activeMemberId, key)

  const importer = (
    <label className={`btn ${data ? 'btn-sm' : 'btn-primary btn-lg'} file-btn`}>
      {busy ? 'Reading…' : data ? 'Update' : 'Choose my_spotify_data.zip'}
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
    <section className="buy-next">
      <h2>What should I get next?</h2>
      <div className="buy-tabs">
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={tab === 'ideas'} onClick={() => setParams({})}>
            For you
          </button>
          {(spotify.name || tab === 'spotify') && (
            <button
              type="button"
              aria-pressed={tab === 'spotify'}
              onClick={() => setParams({ tab: 'spotify' })}
            >
              Spotify
            </button>
          )}
          <button
            type="button"
            aria-pressed={tab === 'wants'}
            onClick={() => setParams({ tab: 'wants' })}
          >
            Wantlist{wants.length > 0 ? ` · ${wants.length}` : ''}
          </button>
        </div>
        <Link to="/store" className="btn btn-sm">
          <Icon name="bag" size={16} /> Store mode
        </Link>
      </div>
      {(tab === 'wants' ? wantsError : tab === 'ideas' && listeningError) && (
        <p className="error" role="alert">
          {tab === 'wants' ? wantsError : listeningError}
        </p>
      )}
      {tab === 'wants' ? (
        !wantsLoading &&
        !(wantsError && wants.length === 0) && (
          <Wantlist accountId={accountId} wants={wants} records={records} members={members} />
        )
      ) : tab === 'spotify' ? (
        <FromSpotify records={records} dismissed={myDismissed} heart={heart} />
      ) : (
        <>
          <p className="lede">Vinyl and CDs worth owning, ranked from what you actually play.</p>

          {members.length > 1 && (
            <div className="segmented member-tabs" role="group" aria-label="Whose listening">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={m.id === activeMemberId}
                  onClick={() => setMemberId(m.id)}
                >
                  <span
                    className="chip chip-sm"
                    style={{ background: m.color }}
                    aria-hidden="true"
                  />
                  {m.name}
                </button>
              ))}
            </div>
          )}

          {!data && !listeningError && (
            <div className="import-start">
              <p>
                Upload your Spotify data and Spindex ranks the albums you play most that
                aren&rsquo;t on your shelf yet — on vinyl or CD.
              </p>
              <ol className="steps">
                <li>
                  Spotify → Account → Privacy → <strong>Download your data</strong> (the email takes
                  a few days)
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

          {data && (
            <>
              <div className="source-line">
                <span className="muted small">
                  From {Math.round(data.totalMs / 3_600_000)} h of Spotify · {data.periodStart} →{' '}
                  {data.periodEnd}
                  {data.source === 'account-data' && data.albumCoverage < 0.6 && (
                    <>
                      {' '}
                      · {Math.round(data.albumCoverage * 100)}% matched to albums.{' '}
                      <span title="Spotify → Privacy → Download your data → Extended streaming history. The same upload reads it.">
                        Extended history gives more.
                      </span>
                    </>
                  )}
                </span>
                {importer}
              </div>
              {message && <p className="error">{message}</p>}

              {recs.length === 0 ? (
                <p className="muted">Everything you play most is already on your shelf.</p>
              ) : (
                <ol className="rec-list">
                  {recs.slice(0, shown).map((r, i) => {
                    const key = insightKey(r.artist, r.album)
                    return (
                      <li key={key} className="rec">
                        <span className="rank">{i + 1}</span>
                        <Sleeve artist={r.artist} title={r.album} size="sm" lookup />
                        <div className="rec-main">
                          <span className="rec-title">{r.album}</span>
                          <span className="rec-artist">{r.artist}</span>
                          <span className="rec-reasons">
                            {r.reasons.map((reason) => (
                              <span
                                key={reason}
                                className={reason.startsWith('You own') ? 'badge' : 'reason'}
                              >
                                {reason}
                              </span>
                            ))}
                          </span>
                          {connected &&
                            (priced.has(key) ? (
                              <PriceTag item={{ artist: r.artist, title: r.album }} />
                            ) : (
                              <button
                                type="button"
                                className="linklike small price-ask"
                                onClick={() => setPriced((s) => new Set(s).add(key))}
                              >
                                See price
                              </button>
                            ))}
                        </div>
                        <div className="rec-actions">
                          {heart(r.artist, r.album)}
                          <a
                            className="icon-btn"
                            href={spotifySearchUrl(r.artist, r.album)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Listen to ${r.album} on Spotify`}
                          >
                            <Icon name="play" size={15} />
                          </a>
                          <Link className="btn btn-sm" to={addUrl(r.artist, r.album)}>
                            Bought it
                          </Link>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Not interested in ${r.album}`}
                            title="Not interested"
                            onClick={() => hide(key)}
                          >
                            <Icon name="close" size={15} />
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}
              {priced.size > 0 && (
                <>
                  <PriceNote />
                  <DiscogsCredit />
                </>
              )}
              {recs.length > shown && (
                <button
                  type="button"
                  className="btn btn-ghost show-more"
                  onClick={() => setShown(recs.length)}
                >
                  Show {recs.length - shown} more
                </button>
              )}

              {starters.length > 0 && (
                <>
                  <div className="section-head">
                    <h3>Artists you play, nothing on the shelf</h3>
                  </div>
                  <ul className="shelf-list">
                    {starters.map((a) => (
                      <li key={a.artist}>
                        <div className="list-row">
                          <span className="list-main">
                            <span className="list-title">{a.artist}</span>
                            <span className="list-artist">
                              {hours(a.ms)} played
                              {a.album && ` · start with ${a.album}`}
                            </span>
                          </span>
                          {a.album && heart(a.artist, a.album)}
                          <a
                            className="icon-btn"
                            href={spotifySearchUrl(a.artist, a.album ?? '')}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Listen to ${a.artist} on Spotify`}
                          >
                            <Icon name="play" size={15} />
                          </a>
                          {a.album && (
                            <Link className="btn btn-sm" to={addUrl(a.artist, a.album)}>
                              Bought it
                            </Link>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Not interested in ${a.artist}`}
                            title="Not interested"
                            onClick={() => hide(artistDismissKey(a.artist))}
                          >
                            <Icon name="close" size={15} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
