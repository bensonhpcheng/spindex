import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { CollectionRecord } from '../lib/records'
import { addUrl } from '../lib/links'
import { notOwned, problemOf, spotifyAlbums, spotifyMessage, useSpotify } from '../lib/spotifyApi'
import type { SpotifyAlbum, SpotifyList, SpotifyProblem } from '../lib/spotifyApi'
import Icon from './Icon'
import SpotifyMark from './SpotifyMark'

const PAGE = 20

/**
 * ADR-059: what Spotify says right now, in its own order. Kept apart from the
 * ranked list: Spotify's policy doesn't allow scores made from this data.
 */
export default function FromSpotify({
  records,
  dismissed,
  heart,
}: {
  records: readonly CollectionRecord[]
  dismissed: readonly string[]
  heart: (artist: string, title: string) => ReactNode
}) {
  const { name, problem: lost } = useSpotify()
  const [list, setList] = useState<SpotifyList>('saved')
  const [got, setGot] = useState<{ list: SpotifyList; albums: SpotifyAlbum[] } | null>(null)
  const [problem, setProblem] = useState<SpotifyProblem | null>(null)
  const [round, setRound] = useState(0)
  const [shown, setShown] = useState(PAGE)

  useEffect(() => {
    if (!name) return
    let live = true
    setProblem(null)
    spotifyAlbums(list).then(
      (albums) => live && setGot({ list, albums }),
      (err) => live && setProblem(problemOf(err)),
    )
    return () => {
      live = false
    }
  }, [name, list, round])

  const albums = useMemo(
    () => (got?.list === list ? notOwned(got.albums, records, dismissed) : null),
    [got, list, records, dismissed],
  )

  if (!name) {
    return (
      <div className="import-start">
        <p>{lost ? spotifyMessage[lost] : 'Spotify isn’t connected on this device.'}</p>
        <Link to="/members" className="btn btn-primary">
          Open Settings
        </Link>
      </div>
    )
  }

  return (
    <>
      <div className="spotify-head">
        <SpotifyMark />
        <div className="segmented" role="group" aria-label="From Spotify">
          {(['saved', 'lately'] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={list === l}
              onClick={() => {
                setList(l)
                setShown(PAGE)
              }}
            >
              {l === 'saved' ? 'Saved albums' : 'Playing lately'}
            </button>
          ))}
        </div>
      </div>
      <p className="muted small">
        {list === 'saved'
          ? `Albums ${name} saved on Spotify that aren’t on the shelf.`
          : `Albums behind ${name}’s top songs of the last 4 weeks that aren’t on the shelf, in Spotify’s order.`}
      </p>

      {problem ? (
        <p className="error" role="alert">
          {spotifyMessage[problem]}{' '}
          {(problem === 'offline' || problem === 'busy') && (
            <button type="button" className="linklike" onClick={() => setRound((n) => n + 1)}>
              Try again
            </button>
          )}
        </p>
      ) : !albums ? (
        <p className="muted" role="status">
          Asking Spotify…
        </p>
      ) : albums.length === 0 ? (
        <p className="muted">
          {got!.albums.length === 0
            ? 'Spotify has nothing here yet.'
            : 'Everything here is already on your shelf.'}
        </p>
      ) : (
        <ul className="rec-list">
          {albums.slice(0, shown).map((a) => (
            <li key={a.id} className="rec from-spotify">
              <a href={a.url} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden>
                {a.image ? (
                  <img src={a.image} alt="" loading="lazy" />
                ) : (
                  <span className="no-art" />
                )}
              </a>
              <div className="rec-main">
                <a
                  className="rec-title"
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={a.title}
                >
                  {a.title}
                </a>
                <span className="rec-artist">{a.credit}</span>
              </div>
              <div className="rec-actions">
                {heart(a.artist, a.title)}
                <a
                  className="btn btn-sm"
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${a.title} on Spotify`}
                >
                  <Icon name="play" size={13} /> Listen
                </a>
                <Link className="btn btn-sm" to={addUrl(a.artist, a.title)}>
                  Bought it
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {albums && !problem && albums.length > shown && (
        <button
          type="button"
          className="btn btn-ghost show-more"
          onClick={() => setShown(albums.length)}
        >
          Show {albums.length - shown} more
        </button>
      )}
    </>
  )
}
