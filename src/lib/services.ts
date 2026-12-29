import { useEffect } from 'react'
import {
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'
import { disconnectDiscogs, discogsLogin, keepDiscogs } from './discogs'
import type { DiscogsLogin } from './discogs'
import { isClientId, keepClientId, spotifyClientId, useSpotify } from './spotifyApi'

/**
 * ADR-071: connect a service once, use it on every device signed in to the same
 * Google account. Kept under the person's own login, never on the shelf, so
 * someone they share the shelf with can't read it. A guest's stays in the browser.
 *
 * Spotify's login itself can't travel: renewing it on one device retires the
 * copy on the other. Its Client ID can, which leaves one tap to connect.
 */
const servicesRef = (uid: string) => doc(db, 'users', uid, 'private', 'services')

interface Services {
  discogsToken?: string
  discogsUsername?: string
  spotifyClientId?: string
}

/** Brings this device in line with what the cloud holds. */
export function applyServices(cloud: Services): void {
  const here = discogsLogin()
  if (cloud.discogsToken) {
    if (here?.token !== cloud.discogsToken || !here.everywhere)
      keepDiscogs({
        token: cloud.discogsToken,
        username: cloud.discogsUsername ?? 'your account',
        everywhere: true,
      })
  } else if (here?.everywhere) disconnectDiscogs() // disconnected on another device
  if (cloud.spotifyClientId && isClientId(cloud.spotifyClientId) && !spotifyClientId())
    keepClientId(cloud.spotifyClientId)
}

export function useServiceSync(user: User | null): void {
  const uid = user && !user.isAnonymous ? user.uid : null
  const { name: spotify } = useSpotify()
  useEffect(() => {
    if (!uid) return
    return onSnapshot(
      servicesRef(uid),
      { includeMetadataChanges: true },
      (snap) => {
        // Only the server's word counts: an old offline copy could bring back a
        // login that was disconnected elsewhere.
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
        const cloud = (snap.data() ?? {}) as Services
        applyServices(cloud)
        const id = spotifyClientId()
        if (spotify && !cloud.spotifyClientId && isClientId(id))
          void setDoc(
            servicesRef(uid),
            { spotifyClientId: id, updatedAt: serverTimestamp() },
            { merge: true },
          ).catch(() => undefined)
      },
      // Older database rules refuse this. Each device then connects by itself, as before.
      () => undefined,
    )
  }, [uid, spotify])
}

/** Resolves false when the cloud wouldn't take it; it then stays on this device only. */
export async function shareDiscogs(uid: string, login: DiscogsLogin): Promise<boolean> {
  try {
    await setDoc(
      servicesRef(uid),
      {
        discogsToken: login.token,
        discogsUsername: login.username.slice(0, 100),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  } catch {
    return false
  }
  // Disconnected meanwhile: leave it that way.
  if (discogsLogin()?.token === login.token) keepDiscogs({ ...login, everywhere: true })
  return true
}

/** Signs Discogs out here, and on every other device if it was connected for all of them. */
export function forgetDiscogs(uid: string | null): Promise<void> {
  const everywhere = discogsLogin()?.everywhere
  disconnectDiscogs()
  if (!everywhere || !uid) return Promise.resolve()
  return setDoc(
    servicesRef(uid),
    { discogsToken: deleteField(), discogsUsername: deleteField(), updatedAt: serverTimestamp() },
    { merge: true },
  )
}

/** For Delete my account. Rules from before this existed refuse, and then nothing is there. */
export const deleteServices = (uid: string): Promise<void> =>
  deleteDoc(servicesRef(uid)).catch((err: { code?: string }) => {
    if (err.code !== 'permission-denied') throw err
  })
