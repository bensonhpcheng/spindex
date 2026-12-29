import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import type { CollectionReference, DocumentData } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'
import { reportSyncError } from './syncErrors'
import { MEMBER_COLORS, defaultMemberName, nextMemberColor, personName } from './types'
import { acceptableCover, matchKey } from './records'

/**
 * A user's *own* account ID is their uid; firestore.rules authorizes the owner
 * on that equality at zero read cost. ADR-048: someone invited into another
 * collection has users/{uid}.accountId pointing at it, and an access document
 * there — see resolveAccountId and the AuthContext's `accountId`.
 */
export function accountIdFor(user: User): string {
  return user.uid
}

export const userRef = (uid: string) => doc(db, 'users', uid)
export const accessRef = (accountId: string) => collection(db, 'accounts', accountId, 'access')
export const invitesRef = (accountId: string) => collection(db, 'accounts', accountId, 'invites')

const cacheKey = (uid: string) => `spindex.account.${uid}`

/** Last known account for this uid, for an instant first paint (and offline). */
export function cachedAccountId(uid: string): string {
  return localStorage.getItem(cacheKey(uid)) ?? uid
}

/** The collection this user works in: a shared one they joined, else their own. */
export async function resolveAccountId(user: User): Promise<string> {
  if (user.isAnonymous) return user.uid
  const snap = await getDoc(userRef(user.uid))
  const joined = snap.exists() ? (snap.get('accountId') as string | undefined) : undefined
  let id = joined || user.uid
  if (joined && joined !== user.uid) {
    // Removed by the owner: go back to their own shelf (ADR-066). Any other failure, such as
    // being offline, says nothing about that.
    const removed = await getDoc(doc(accessRef(joined), user.uid)).then(
      (d) => !d.exists() && !d.metadata.fromCache,
      (err: { code?: string }) => err.code === 'permission-denied',
    )
    if (removed) {
      await forgetJoinedAccount(user.uid)
      id = user.uid
    }
  }
  localStorage.setItem(cacheKey(user.uid), id)
  return id
}

// ── Sharing one collection (ADR-048) ─────────────────────────────────────────

export const INVITE_DAYS = 7

/** 24 random characters from a 32-letter alphabet: the invite's only secret. */
export function inviteCode(
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789Z' // 32: no 0/o, 1/l/i look-alikes
  return Array.from(random(24), (b) => alphabet[b % 32]).join('')
}

export function inviteUrl(accountId: string, code: string, base = location.href): string {
  const url = new URL(base)
  url.hash = `#/join/${accountId}/${code}`
  // LINE opens links in its own browser, where Google refuses to sign anyone in.
  // This is LINE's own switch for the real one; everything else ignores it.
  url.search = '?openExternalBrowser=1'
  return url.toString()
}

/** Owner only: a single-use link that lets someone sign in as `memberId`. */
export async function createInvite(
  accountId: string,
  memberId: string,
  memberName: string,
  fromName: string,
): Promise<string> {
  const code = inviteCode()
  await setDoc(doc(invitesRef(accountId), code), {
    memberId,
    memberName: memberName.slice(0, 40),
    fromName: fromName.slice(0, 60),
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_DAYS * 86_400_000),
  })
  return code
}

export interface Invite {
  memberId: string
  memberName: string
  fromName: string
  expiresAt: { toMillis(): number } | null
}

export async function readInvite(accountId: string, code: string): Promise<Invite | null> {
  try {
    const snap = await getDoc(doc(invitesRef(accountId), code))
    return snap.exists() ? (snap.data() as Invite) : null
  } catch {
    return null // used, expired and removed, or never existed: all read as "not found"
  }
}

/**
 * Join with an invite, in one batch: an access document (what the rules
 * check), the user's pointer to this account, and the invite's deletion —
 * so a link works exactly once. Then label the member as this person's.
 */
export async function joinAccount(user: User, accountId: string, code: string, invite: Invite) {
  const batch = writeBatch(db)
  batch.set(doc(accessRef(accountId), user.uid), {
    inviteCode: code,
    memberId: invite.memberId,
    name: personName(user).slice(0, 60),
    joinedAt: serverTimestamp(),
  })
  batch.set(userRef(user.uid), { accountId, joinedAt: serverTimestamp() })
  batch.delete(doc(invitesRef(accountId), code))
  await batch.commit()
  localStorage.setItem(cacheKey(user.uid), accountId)
  await updateDoc(doc(membersRef(accountId), invite.memberId), { authUid: user.uid }).catch(
    () => undefined,
  )
}

/** Leave a shared collection (or, as its owner, remove someone from it). */
export async function removeAccess(accountId: string, uid: string, memberId: string | null) {
  if (memberId) {
    await updateDoc(doc(membersRef(accountId), memberId), { authUid: null }).catch(() => undefined)
  }
  await deleteDoc(doc(accessRef(accountId), uid))
  // Refused if they already moved on to another shelf, which is fine.
  await deleteDoc(userRef(uid)).catch(() => undefined)
}

export async function forgetJoinedAccount(uid: string) {
  await deleteDoc(userRef(uid)).catch(() => undefined)
  localStorage.removeItem(cacheKey(uid))
}

export const accountRef = (accountId: string) => doc(db, 'accounts', accountId)
export const membersRef = (accountId: string) => collection(db, 'accounts', accountId, 'members')
export const recordsRef = (accountId: string) => collection(db, 'accounts', accountId, 'records')

/**
 * Creates the account and its first member on first sign-in. Idempotent — safe
 * to call on every auth state change. The batch means a crash cannot leave an
 * account with zero members.
 */
export async function ensureAccount(user: User): Promise<void> {
  const accountId = accountIdFor(user)
  const ref = accountRef(accountId)
  const snap = await getDoc(ref)
  if (snap.exists()) return

  const batch = writeBatch(db)
  batch.set(ref, {
    name: user.isAnonymous ? 'My collection' : `${personName(user)}'s collection`,
    createdAt: serverTimestamp(),
    ownerAuthUid: user.uid,
  })
  batch.set(doc(membersRef(accountId)), {
    name: personName(user),
    color: MEMBER_COLORS[0],
    authUid: null, // reserved for v2; never read in v1
    createdAt: serverTimestamp(),
  })
  await batch.commit()
}

/**
 * After a silent account is upgraded to Google (ADR-042), its first member is
 * still the placeholder "Me". Give it the real name; leave any name the user
 * already chose alone.
 */
export async function renameDefaultMember(user: User): Promise<void> {
  const name = personName(user)
  const snap = await getDocs(
    query(
      membersRef(accountIdFor(user)),
      where('name', '==', defaultMemberName(null, null)),
      limit(1),
    ),
  )
  if (!snap.empty) await updateDoc(snap.docs[0].ref, { name })
}

export async function addMember(
  accountId: string,
  name: string,
  usedColors: readonly string[],
): Promise<void> {
  const batch = writeBatch(db)
  batch.set(doc(membersRef(accountId)), {
    name,
    color: nextMemberColor(usedColors),
    authUid: null,
    createdAt: serverTimestamp(),
  })
  await batch.commit()
}

export async function renameMember(
  accountId: string,
  memberId: string,
  name: string,
): Promise<void> {
  await updateDoc(doc(membersRef(accountId), memberId), { name })
}

export async function recolorMember(
  accountId: string,
  memberId: string,
  color: string,
): Promise<void> {
  await updateDoc(doc(membersRef(accountId), memberId), { color })
}

export class MemberInUseError extends Error {
  constructor(memberName: string) {
    super(`${memberName} owns records in this collection. Reassign or delete those records first.`)
    this.name = 'MemberInUseError'
  }
}

export class LastMemberError extends Error {
  constructor() {
    super('An account needs at least one member. Add another before deleting this one.')
    this.name = 'LastMemberError'
  }
}

/**
 * Deleting a member that owns records would orphan every one of them — records
 * carry ownerMemberId as a hard FK (SPEC §3). The records collection does not
 * exist until T-03; the query simply returns empty until then.
 */
export async function deleteMember(
  accountId: string,
  memberId: string,
  memberName: string,
  totalMembers: number,
): Promise<void> {
  if (totalMembers <= 1) throw new LastMemberError()

  const owned = await getDocs(
    query(recordsRef(accountId), where('ownerMemberId', '==', memberId), limit(1)),
  )
  if (!owned.empty) throw new MemberInUseError(memberName)

  await deleteDoc(doc(membersRef(accountId), memberId))
}

/**
 * ADR-042 second-device path. Before switching from this device's silent
 * account to an existing Google collection, copy this device's records across
 * so nothing is left behind. Read from the local cache (works with one bar),
 * mapping owner labels by name and falling back to the target's first label.
 */
export interface LocalRecord {
  data: DocumentData
  ownerName: string
}

export async function snapshotLocalCollection(accountId: string): Promise<LocalRecord[]> {
  const read = (ref: CollectionReference) => getDocsFromCache(ref).catch(() => getDocs(ref))
  const [records, members] = await Promise.all([
    read(recordsRef(accountId)),
    read(membersRef(accountId)),
  ])
  const memberName = new Map(members.docs.map((d) => [d.id, String(d.get('name') ?? '')]))
  return records.docs.map((d) => ({
    data: d.data(),
    ownerName: memberName.get(d.get('ownerMemberId')) ?? '',
  }))
}

/** Vinyl and CD of one album are two copies, as everywhere else in the app. */
const copyKey = (r: DocumentData) =>
  [matchKey(r.artist ?? ''), matchKey(r.title ?? ''), r.format ?? 'vinyl'].join('\u0000')

/** Refused is an error. No answer yet is not: the write is queued on this device and will go. */
function saved(commit: Promise<void>, ms = 10_000): Promise<void> {
  return new Promise((resolve, reject) => {
    let waited = false
    const timer = setTimeout(() => {
      waited = true
      resolve()
    }, ms)
    commit.then(resolve, (err) => {
      clearTimeout(timer)
      if (waited) reportSyncError('Some records from this device could not be copied.', err)
      else reject(err)
    })
  })
}

export async function copyIntoAccount(accountId: string, items: LocalRecord[]): Promise<number> {
  if (items.length === 0) return 0
  // Skip records the collection already has (e.g. the same sheet imported on
  // both devices), so switching never doubles the shelf.
  const existing = await getDocs(recordsRef(accountId))
  const owned = new Set(existing.docs.map((d) => copyKey(d.data())))
  items = items.filter(({ data }) => !owned.has(copyKey(data)))
  if (items.length === 0) return 0
  const target = await getDocs(membersRef(accountId))
  const byName = new Map(target.docs.map((d) => [String(d.get('name')).toLowerCase(), d.id]))
  const fallback = target.docs[0]?.id ?? ''
  const write = async (some: readonly LocalRecord[]) => {
    const batch = writeBatch(db)
    for (const { data, ownerName } of some) {
      batch.set(doc(recordsRef(accountId)), {
        ...data,
        // The rules refuse other kinds of cover; losing one beats losing the record.
        ...('coverUrl' in data ? { coverUrl: acceptableCover(data.coverUrl) } : {}),
        ownerMemberId: byName.get(ownerName.toLowerCase()) ?? fallback,
        updatedAt: serverTimestamp(),
      })
    }
    await saved(batch.commit())
  }
  // This device's old shelf is out of reach after the switch, so count what arrived. A batch
  // is all or nothing: if one is refused, try its records singly so one can't sink the rest.
  let copied = 0
  let refusal: unknown = null
  for (let start = 0; start < items.length; start += 450) {
    const some = items.slice(start, start + 450)
    try {
      await write(some)
      copied += some.length
    } catch {
      for (const result of await Promise.allSettled(some.map((item) => write([item])))) {
        if (result.status === 'fulfilled') copied++
        else refusal = result.reason
      }
    }
  }
  if (copied < items.length) {
    reportSyncError(
      `${items.length - copied} of ${items.length} records from this device could not be copied.`,
      refusal,
    )
  }
  return copied
}
