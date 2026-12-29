import { describe, expect, it } from 'vitest'
import { snapshotLoadError } from './snapshotErrors'

describe('snapshotLoadError', () => {
  it('explains a permission-denied listener the same way record writes do', () => {
    expect(snapshotLoadError('wantlist', { code: 'permission-denied' })).toMatch(/rules are likely out of date/)
    expect(snapshotLoadError('listening data', { code: 'permission-denied' })).toMatch(
      /listening data/,
    )
  })

  it('does not pretend a failed listener is an empty list', () => {
    expect(snapshotLoadError('wantlist', new Error('offline'))).toBe('Could not load your wantlist.')
    expect(snapshotLoadError('listening data', null)).toBe('Could not load your listening data.')
  })
})
