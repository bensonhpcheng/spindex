import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { CollectionRecord } from './records'
import { REPEAT_WINDOW_MS, lastPlayedMillis } from './spins'

/** ADR-073: an iPhone or iPad that lives beside the turntable. Set per device. */
const KEY = 'spindex.station'

export const isStation = (): boolean => localStorage.getItem(KEY) === '1'

export function useStation(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(isStation)
  useEffect(() => {
    document.body.classList.toggle('station', on)
    return () => document.body.classList.remove('station')
  }, [on])
  return [
    on,
    (next) => {
      localStorage.setItem(KEY, next ? '1' : '0')
      setOn(next)
    },
  ]
}

/** Opening the app on the station goes straight to the records. Runs before drawing. */
export function openStation(): void {
  if (isStation() && ['', '#', '#/'].includes(window.location.hash))
    window.history.replaceState(null, '', `${window.location.pathname}#/spin`)
}

export interface LoggedPlay {
  recordId: string
  playId: string
  previous: CollectionRecord['lastPlayedAt'] | null
  at: number
}

/** The play logged here last, so the full-screen view can still undo it. */
let logged: LoggedPlay | null = null
export const lastLogged = (): LoggedPlay | null => logged
export function rememberLogged(play: LoggedPlay | null): void {
  logged = play
  forgetSide()
}

/** The side that was flipped to, kept so an update's reload carries on with it. */
export const SIDE_KEY = 'spindex.nowPlaying'
/** A new play starts from side A again. */
const forgetSide = () => sessionStorage.removeItem(SIDE_KEY)

/** The play the cloud confirmed most recently, if it is recent enough to still be on. */
export function newestPlay<T extends Pick<CollectionRecord, 'id' | 'lastPlayedAt'>>(
  records: readonly T[],
  now = Date.now(),
): { id: string; at: number } | null {
  let best: { id: string; at: number } | null = null
  for (const r of records) {
    const at = r.lastPlayedAt?.toMillis() ?? 0
    if (at > (best?.at ?? 0)) best = { id: r.id, at }
  }
  return best && now - best.at < REPEAT_WINDOW_MS ? best : null
}

/** A record tapped on your own phone shows up on the station by itself. */
export function useFollowPlays(
  records: readonly CollectionRecord[],
  ready: boolean,
  showing: string | null,
): void {
  const navigate = useNavigate()
  const seen = useRef<number | null>(null)
  useEffect(() => {
    if (!ready || !isStation()) return
    const newest = newestPlay(records)
    // What was already playing when this screen opened isn't news.
    seen.current ??= records.reduce((max, r) => Math.max(max, lastPlayedMillis(r) ?? 0), 0)
    if (!newest || newest.at <= seen.current) return
    seen.current = newest.at
    const own = lastLogged()
    // Our own tap, confirmed late. The same record hours later is a new play.
    if (own?.recordId === newest.id && Math.abs(newest.at - own.at) < REPEAT_WINDOW_MS) return
    if (newest.id === showing) return
    forgetSide()
    navigate(`/spin/${newest.id}`, { replace: showing !== null })
  }, [records, ready, showing, navigate])
}
