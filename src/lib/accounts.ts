import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'
import { MEMBER_COLORS, defaultMemberName, nextMemberColor } from './types'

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
