import { describe, expect, it } from 'vitest'
import {
  MAX_MEMBER_NAME_LENGTH,
  MEMBER_COLORS,
  defaultMemberName,
  personName,
  nextMemberColor,
  validateMemberName,
} from './types'

describe('nextMemberColor', () => {
  it('returns the first palette colour for a fresh account', () => {
    expect(nextMemberColor([])).toBe(MEMBER_COLORS[0])
  })

  it('skips colours already in use', () => {
    expect(nextMemberColor([MEMBER_COLORS[0], MEMBER_COLORS[1]])).toBe(MEMBER_COLORS[2])
  })

  it('cycles rather than failing once the palette is exhausted', () => {
    const all = [...MEMBER_COLORS]
    expect(MEMBER_COLORS).toContain(nextMemberColor(all))
  })
})

describe('validateMemberName', () => {
  it('trims surrounding whitespace', () => {
    expect(validateMemberName('  Sarah  ')).toEqual({ ok: true, name: 'Sarah' })
  })

  it('rejects an empty or whitespace-only name', () => {
    expect(validateMemberName('   ').ok).toBe(false)
  })

  it('rejects names over the length cap', () => {
    expect(validateMemberName('x'.repeat(MAX_MEMBER_NAME_LENGTH + 1)).ok).toBe(false)
  })

  it('rejects a duplicate name regardless of case', () => {
    const result = validateMemberName('sarah', ['Sarah'])
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('already a member')
  })

  it('allows a name that clashes with nothing', () => {
    expect(validateMemberName('Ben', ['Sarah']).ok).toBe(true)
  })
})

describe('defaultMemberName', () => {
  it('prefers the auth display name', () => {
    expect(defaultMemberName('Benson Cheng', 'benson@example.com')).toBe('Benson Cheng')
  })

  it('falls back to the email local part', () => {
    expect(defaultMemberName(null, 'benson@example.com')).toBe('benson')
  })

  it('falls back to "Me" when the profile is empty', () => {
    expect(defaultMemberName(null, null)).toBe('Me')
  })

  it('truncates to the length cap', () => {
    expect(defaultMemberName('y'.repeat(80), null)).toHaveLength(MAX_MEMBER_NAME_LENGTH)
  })
})

it('uses the Google name of a silent account that was linked later (ADR-061)', () => {
  const linked = { displayName: null, email: 'sam.lee99@example.com' }
  expect(personName({ ...linked, providerData: [{ displayName: 'Sam Lee' }] })).toBe('Sam Lee')
  expect(personName(linked)).toBe('sam.lee99')
  expect(personName({ displayName: null, email: null })).toBe('Me')
})
