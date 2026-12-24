import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cachedCover, lookupCover, MISS_RETRY_MS } from './coverLookup'
import { acceptableCover, editionFromRecord, GENERATED_COVER, hasRealCover } from './records'

const hit = (url: string) => vi.fn(async () => ({ coverUrl: url }) as never)

describe('automatic covers (ADR-050)', () => {
  beforeEach(() => localStorage.clear())

  it('searches once, then answers from the cache', async () => {
    const find = hit('https://img/1.jpg')
    expect(await lookupCover('Eagles', 'Desperado', find, 0)).toBe('https://img/1.jpg')
    expect(await lookupCover('eagles', 'DESPERADO', find, 0)).toBe('https://img/1.jpg')
    expect(find).toHaveBeenCalledTimes(1)
  })

  it('remembers a miss for a while, but not a network failure', async () => {
    const miss = vi.fn(async () => null)
    expect(await lookupCover('Nobody', 'Private Press', miss, 0)).toBeNull()
    expect(cachedCover('Nobody', 'Private Press')).toBeNull()
    expect(cachedCover('Nobody', 'Private Press', Date.now() + MISS_RETRY_MS + 1)).toBeUndefined()

    const offline = vi.fn(async () => {
      throw new Error('offline')
    })
    expect(await lookupCover('Somebody', 'Else', offline, 0)).toBeNull()
    expect(cachedCover('Somebody', 'Else')).toBeUndefined()
  })

  it('generated art chosen on purpose is kept, and is not a real cover', () => {
    expect(acceptableCover(GENERATED_COVER)).toBe(GENERATED_COVER)
    expect(hasRealCover(GENERATED_COVER)).toBe(false)
    expect(hasRealCover(null)).toBe(false)
    expect(hasRealCover('https://img/1.jpg')).toBe(true)
  })
})

describe('editions for existing records', () => {
  it('reads the title first, then clear phrases in the notes', () => {
    expect(editionFromRecord('Live at Fillmore East', null)).toBe('live')
    expect(editionFromRecord('Rumours', 'Rough Trade exclusive, clear vinyl')).toBe('exclusive')
    expect(editionFromRecord('Blue', 'Numbered 0412/1000')).toBe('limited')
    expect(editionFromRecord('Blue', 'Found at a stoop sale')).toBe('standard')
  })
})
