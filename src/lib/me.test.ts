import { describe, expect, it } from 'vitest'
import { myMemberId } from './me'

const members = [
  { id: 'a', authUid: null },
  { id: 'b', authUid: 'bob' },
]

describe('myMemberId', () => {
  it('finds the invited member by uid, and the owner as the unclaimed label', () => {
    expect(myMemberId(members, 'bob', 'alice')).toBe('b')
    expect(myMemberId(members, 'alice', 'alice')).toBe('a')
    expect(
      myMemberId(
        [
          { id: 'b', authUid: 'bob' },
          { id: 'a', authUid: null },
        ],
        'alice',
        'alice',
      ),
    ).toBe('a')
  })
})
