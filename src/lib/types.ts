import type { Timestamp } from 'firebase/firestore'

/** Palette for member colour chips. Chosen for contrast on both themes. */
export const MEMBER_COLORS = [
  '#e2574c',
  '#e8a33d',
  '#3bb273',
  '#3d8fd1',
  '#8e6bbf',
  '#d4649a',
  '#5bc0be',
  '#a67c52',
] as const

export interface Account {
  name: string
  createdAt: Timestamp | null
  ownerAuthUid: string
}

export interface Member {
  id: string
  name: string
  color: string
  /**
   * Reserved for the v2 member-login upgrade (SPEC §3). v1 members are labels,
   * not logins — always null, never read.
   */
  authUid: string | null
  createdAt: Timestamp | null
}

export const MAX_MEMBER_NAME_LENGTH = 40

/**
 * Returns the first unused palette colour, cycling once the palette is
 * exhausted so member creation never fails on colour assignment.
 */
export function nextMemberColor(usedColors: readonly string[]): string {
  const unused = MEMBER_COLORS.find((color) => !usedColors.includes(color))
  return unused ?? MEMBER_COLORS[usedColors.length % MEMBER_COLORS.length]
}

export type MemberNameResult = { ok: true; name: string } | { ok: false; error: string }

/**
 * Member names are trimmed, non-empty, length-capped, and unique within an
 * account — duplicates make the owner chip on a record meaningless.
 */
export function validateMemberName(
  raw: string,
  existingNames: readonly string[] = [],
): MemberNameResult {
  const name = raw.trim()
  if (name.length === 0) {
    return { ok: false, error: 'Enter a name for this member.' }
  }
  if (name.length > MAX_MEMBER_NAME_LENGTH) {
    return { ok: false, error: `Names are limited to ${MAX_MEMBER_NAME_LENGTH} characters.` }
  }
  const clash = existingNames.some((existing) => existing.toLowerCase() === name.toLowerCase())
  if (clash) {
    return { ok: false, error: `There is already a member called “${name}”.` }
  }
  return { ok: true, name }
}

/**
 * A silent account that is later linked to Google keeps an empty profile name;
 * the real one is only on the Google part of it.
 */
export function personName(user: {
  displayName: string | null
  email: string | null
  providerData?: readonly { displayName: string | null }[]
}): string {
  const linked = user.providerData?.find((p) => p.displayName?.trim())?.displayName ?? null
  return defaultMemberName(user.displayName?.trim() || linked, user.email)
}

/** Falls back through the auth profile so the first member is never "Unnamed". */
export function defaultMemberName(displayName: string | null, email: string | null): string {
  const fromDisplay = displayName?.trim()
  if (fromDisplay) return fromDisplay.slice(0, MAX_MEMBER_NAME_LENGTH)
  const fromEmail = email?.split('@')[0]?.trim()
  if (fromEmail) return fromEmail.slice(0, MAX_MEMBER_NAME_LENGTH)
  return 'Me'
}
