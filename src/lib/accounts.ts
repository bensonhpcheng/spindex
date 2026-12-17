import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import type { CollectionReference, DocumentData } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'
import { reportSyncError } from './syncErrors'
import { MEMBER_COLORS, defaultMemberName, nextMemberColor } from './types'
import { matchKey } from './records'

/**
 * v1 runs one auth user per account, so the account document ID *is* the uid.
 * firestore.rules authorizes on that equality, which costs zero reads — worth
 * doing against the Spark 50k reads/day ceiling. The v2 member-login upgrade
 * swaps this for a get() on the account document.
 */
export function accountIdFor(user: User): string {
  return user.uid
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
    name: user.isAnonymous
      ? 'My collection'
      : `${defaultMemberName(user.displayName, user.email)}'s collection`,
    createdAt: serverTimestamp(),
    ownerAuthUid: user.uid,
  })
  batch.set(doc(membersRef(accountId)), {
    name: defaultMemberName(user.displayName, user.email),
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
  const name = user.displayName?.trim()
  if (!name) return
  const snap = await getDocs(
    query(
      membersRef(accountIdFor(user)),
      where('name', '==', defaultMemberName(null, null)),
      limit(1),
    ),
  )
  if (!snap.empty) await updateDoc(snap.docs[0].ref, { name: defaultMemberName(name, null) })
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

export async function copyIntoAccount(
  accountId: string,
  items: LocalRecord[],
): Promise<number> {
  if (items.length === 0) return 0
  // Skip records the collection already has (e.g. the same sheet imported on
  // both devices), so switching never doubles the shelf.
  const existing = await getDocs(recordsRef(accountId))
  const owned = new Set(
    existing.docs.map((d) => `${matchKey(d.get('artist') ?? '')}\u0000${matchKey(d.get('title') ?? '')}`),
  )
  items = items.filter(
    ({ data }) => !owned.has(`${matchKey(data.artist ?? '')}\u0000${matchKey(data.title ?? '')}`),
  )
  if (items.length === 0) return 0
  const target = await getDocs(membersRef(accountId))
  const byName = new Map(target.docs.map((d) => [String(d.get('name')).toLowerCase(), d.id]))
  const fallback = target.docs[0]?.id ?? ''
  for (let start = 0; start < items.length; start += 450) {
    const batch = writeBatch(db)
    for (const { data, ownerName } of items.slice(start, start + 450)) {
      batch.set(doc(recordsRef(accountId)), {
        ...data,
        ownerMemberId: byName.get(ownerName.toLowerCase()) ?? fallback,
        updatedAt: serverTimestamp(),
      })
    }
    void batch
      .commit()
      .catch((err) =>
        reportSyncError('Some records from this device could not be copied. Please try again.', err),
      )
  }
  return items.length
}
