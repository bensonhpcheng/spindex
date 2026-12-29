import { describe, expect, it } from 'vitest'
import { bootstrapOnAuth } from './bootstrapOnAuth'

describe('bootstrapOnAuth', () => {
  it('does not write an account for a silent anonymous visit', () => {
    expect(bootstrapOnAuth({ isAnonymous: true })).toBe(false)
    expect(bootstrapOnAuth(null)).toBe(false)
  })

  it('still bootstraps a Google or email session immediately', () => {
    expect(bootstrapOnAuth({ isAnonymous: false })).toBe(true)
  })
})
