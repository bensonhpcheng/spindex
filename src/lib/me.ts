import type { Member } from './types'

/**
 * ADR-048: which owner label is "me" on this device. A member signed in by
 * invite has their uid on their label. The owner's label is the first one
 * nobody else has claimed.
 */
export function myMemberId(
  members: readonly Pick<Member, 'id' | 'authUid'>[],
  uid: string | null | undefined,
  accountId: string | null | undefined,
): string | null {
  if (!uid) return members[0]?.id ?? null
  const mine = members.find((m) => m.authUid === uid)
  if (mine) return mine.id
  if (uid === accountId) return (members.find((m) => !m.authUid) ?? members[0])?.id ?? null
  return members[0]?.id ?? null
}
