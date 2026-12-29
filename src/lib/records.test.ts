import { describe, expect, it } from 'vitest'
import type { Timestamp } from 'firebase/firestore'
import {
  FORMATS,
  RESERVED_FIELDS,
  albumYear,
  buildNewRecord,
  buildRecordUpdate,
  collectionStats,
  filterRecords,
  parseEdition,
  pressingYearLabel,
  sortRecords,
  sortableName,
  validateRecord,
} from './records'
import { PATTERNS, sleeveArt } from './sleeveArt'
import { spotifySearchUrl } from './spotify'

const ts = (ms: number) => ({ toMillis: () => ms }) as unknown as Timestamp

const rec = (artist: string, title: string, year: number | null, added: number | null) => ({
  artist,
  title,
  year,
  createdAt: added === null ? null : ts(added),
})

const shelf = [
  rec('The Beatles', 'Abbey Road', 1969, 3),
  rec('Björk', 'Homogenic', 1997, 1),
  rec('Aretha Franklin', 'Lady Soul', 1968, 2),
  rec('Beach House', 'Bloom', null, 4),
]

const input = {
  artist: 'Joni Mitchell',
  title: 'Blue',
  year: 1971,
  ownerMemberId: 'm1',
  notes: null,
  coverUrl: null,
}

describe('buildNewRecord', () => {
  it('creates every reserved field as null', () => {
    const doc = buildNewRecord(input) as Record<string, unknown>
    for (const field of RESERVED_FIELDS) {
      expect(doc).toHaveProperty(field)
      expect(doc[field]).toBeNull()
    }
  })

  it('writes vinyl, while the enum accepts cd and cassette', () => {
    expect(buildNewRecord(input).format).toBe('vinyl')
    expect(FORMATS).toEqual(['vinyl', 'cd', 'cassette'])
  })
})

describe('buildRecordUpdate', () => {
  it('never touches reserved fields', () => {
    const update = buildRecordUpdate(input) as Record<string, unknown>
    for (const field of RESERVED_FIELDS) expect(update).not.toHaveProperty(field)
  })
})

describe('validateRecord', () => {
  const ok = {
    artist: ' Joni Mitchell ',
    title: 'Blue',
    year: '1971',
    ownerMemberId: 'm1',
    notes: '',
  }

  it('trims and converts', () => {
    expect(validateRecord(ok, 2026)).toEqual({
      ok: true,
      input: { ...input, format: 'vinyl', edition: 'standard', variant: null },
    })
  })

  it('allows a blank year', () => {
    const result = validateRecord({ ...ok, year: '' }, 2026)
    expect(result.ok && result.input.year).toBeNull()
  })

  it.each(['71', '1700', '2099', '19x1'])('rejects year %s', (year) => {
    const result = validateRecord({ ...ok, year }, 2026)
    expect(result.ok).toBe(false)
  })

  it('requires artist, title and owner', () => {
    const result = validateRecord({ ...ok, artist: ' ', title: '', ownerMemberId: '' })
    expect(result.ok).toBe(false)
    if (!result.ok)
      expect(Object.keys(result.errors).sort()).toEqual(['artist', 'ownerMemberId', 'title'])
  })
})

describe('sortRecords', () => {
  const titles = (key: Parameters<typeof sortRecords>[1]) =>
    sortRecords(shelf, key).map((r) => r.title)

  it('files "The Beatles" under B, like a record shop', () => {
    expect(sortableName('The Beatles')).toBe('beatles')
    expect(titles('artist')).toEqual(['Lady Soul', 'Bloom', 'Abbey Road', 'Homogenic'])
  })

  it('sorts by title', () => {
    expect(titles('title')).toEqual(['Abbey Road', 'Bloom', 'Homogenic', 'Lady Soul'])
  })

  it('sorts by year with unknown years last', () => {
    expect(titles('year')).toEqual(['Lady Soul', 'Abbey Road', 'Homogenic', 'Bloom'])
  })

  it('sorts newest first, with offline (pending) writes at the very top', () => {
    const withPending = [...shelf, rec('Nina Simone', 'Pastel Blues', 1965, null)]
    expect(sortRecords(withPending, 'added').map((r) => r.title)).toEqual([
      'Pastel Blues',
      'Bloom',
      'Abbey Road',
      'Lady Soul',
      'Homogenic',
    ])
  })

  it('does not mutate its input', () => {
    const copy = [...shelf]
    sortRecords(shelf, 'title')
    expect(shelf).toEqual(copy)
  })
})

describe('filterRecords', () => {
  const titles = (q: string) => filterRecords(shelf, q).map((r) => r.title)

  it('returns everything for an empty query', () => {
    expect(filterRecords(shelf, '   ')).toHaveLength(4)
  })

  it('ignores case and accents', () => {
    expect(titles('BJORK')).toEqual(['Homogenic'])
  })

  it('requires every term, across artist and title', () => {
    expect(titles('beatles abbey')).toEqual(['Abbey Road'])
    expect(titles('beatles bloom')).toEqual([])
  })
})

describe('collectionStats', () => {
  it('summarises the shelf', () => {
    const stats = collectionStats([
      { artist: 'The Beatles', year: 1969, ownerMemberId: 'a' },
      { artist: 'Beatles', year: 1965, ownerMemberId: 'a' },
      { artist: 'Björk', year: 1997, ownerMemberId: 'b' },
      { artist: 'Nina Simone', year: null, ownerMemberId: 'a' },
    ])
    expect(stats).toMatchObject({
      total: 4,
      artists: 3,
      earliestYear: 1965,
      latestYear: 1997,
      topDecade: 1960,
      byMember: [
        { memberId: 'a', count: 3 },
        { memberId: 'b', count: 1 },
      ],
    })
  })

  it('handles an empty collection', () => {
    expect(collectionStats([])).toMatchObject({ total: 0, earliestYear: null, topDecade: null })
  })
})

describe('sleeveArt', () => {
  it('is deterministic and case-insensitive', () => {
    expect(sleeveArt('Joni Mitchell', 'Blue')).toEqual(sleeveArt('joni mitchell ', 'BLUE'))
  })

  it('gives different records different sleeves', () => {
    expect(sleeveArt('Joni Mitchell', 'Blue')).not.toEqual(
      sleeveArt('Joni Mitchell', 'Court and Spark'),
    )
  })

  it('stays in range', () => {
    for (const t of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
      const art = sleeveArt('x', t)
      expect(art.hueA).toBeGreaterThanOrEqual(0)
      expect(art.hueB).toBeLessThan(360)
      expect(PATTERNS).toContain(art.pattern)
    }
  })
})

describe('parseEdition', () => {
  it('keeps the usual labels and shorthand', () => {
    expect(parseEdition('')).toBe('standard')
    expect(parseEdition('Live album')).toBe('live')
    expect(parseEdition('Shop exclusive')).toBe('exclusive')
    expect(parseEdition('Limited edition')).toBe('limited')
    expect(parseEdition('Reissue / remaster')).toBe('reissue')
  })

  it('does not match edition words inside unrelated text', () => {
    expect(parseEdition('Olive green')).toBeNull()
    expect(parseEdition('Restored copy')).toBeNull()
    expect(parseEdition('Unlimited')).toBeNull()
  })
})

describe('spotifySearchUrl', () => {
  it('builds an open.spotify.com search link', () => {
    expect(spotifySearchUrl('Joni Mitchell', 'Blue')).toBe(
      'https://open.spotify.com/search/Joni%20Mitchell%20Blue',
    )
  })

  it('strips quotes and encodes special characters', () => {
    expect(spotifySearchUrl('Simon & Garfunkel', '"Bookends"')).toBe(
      'https://open.spotify.com/search/Simon%20%26%20Garfunkel%20Bookends',
    )
  })
})

describe('cover validation', () => {
  it('keeps https links and small uploaded photos, drops anything else', async () => {
    const { validateRecord } = await import('./records')
    const base = { artist: 'A', title: 'B', year: '', ownerMemberId: 'm', notes: '' }
    const check = (coverUrl: string) => {
      const r = validateRecord({ ...base, coverUrl } as never)
      return r.ok ? r.input.coverUrl : 'invalid'
    }
    expect(check('https://example.com/a.jpg')).toBe('https://example.com/a.jpg')
    expect(check('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA')
    expect(check('javascript:alert(1)')).toBeNull()
    expect(check('data:text/html;base64,AAAA')).toBeNull()
    expect(check('data:image/jpeg;base64,' + 'A'.repeat(200_000))).toBeNull()
  })
})

describe('formats (ADR-045)', () => {
  it('reads CD and vinyl from free text', async () => {
    const { parseFormat } = await import('./records')
    expect(parseFormat('CD')).toBe('cd')
    expect(parseFormat('2xCD')).toBe('cd')
    expect(parseFormat('Compact Disc')).toBe('cd')
    expect(parseFormat('LP')).toBe('vinyl')
    expect(parseFormat('Houseparty Double LP')).toBe('vinyl')
    expect(parseFormat('')).toBe('vinyl')
  })

  it('stores the chosen format, and counts and filters by it', async () => {
    const { validateRecord, collectionStats, filterByFormat } = await import('./records')
    const base = { artist: 'A', title: 'B', year: '', ownerMemberId: 'm', notes: '' }
    const r = validateRecord({ ...base, format: 'cd' })
    expect(r.ok && r.input.format).toBe('cd')
    const shelf = [
      { artist: 'A', year: null, ownerMemberId: 'm', format: 'cd' as const },
      { artist: 'B', year: null, ownerMemberId: 'm', format: 'vinyl' as const },
      { artist: 'C', year: null, ownerMemberId: 'm', format: 'vinyl' as const },
    ]
    expect(collectionStats(shelf).byFormat).toEqual([
      { format: 'vinyl', count: 2 },
      { format: 'cd', count: 1 },
    ])
    expect(filterByFormat(shelf, 'cd')).toHaveLength(1)
  })
})

describe('original and pressing year (ADR-055)', () => {
  const values = { artist: 'Bob', title: 'Low Tide', year: '1972', ownerMemberId: 'm', notes: '' }
  const input = (pressYear: string) => {
    const r = validateRecord({ ...values, pressYear }, 2026)
    if (!r.ok) throw new Error('invalid')
    return r.input
  }

  it('saves the pressing year only when there is one', () => {
    expect(buildNewRecord(input('2016'))).toMatchObject({ year: 1972, pressYear: 2016 })
    expect(buildNewRecord(input(''))).not.toHaveProperty('pressYear')
    expect(buildRecordUpdate(input(''))).not.toHaveProperty('pressYear')
    expect(buildRecordUpdate({ ...input(''), pressYear: null })).toMatchObject({ pressYear: null })
    expect(validateRecord({ ...values, pressYear: '16' }, 2026)).toMatchObject({
      ok: false,
      errors: { pressYear: expect.any(String) },
    })
  })

  it('names the pressing only when it differs, and sorts by the original', () => {
    expect(pressingYearLabel({ year: 1972, pressYear: 2016 })).toBe('2016 pressing')
    expect(pressingYearLabel({ year: 1972, pressYear: 1972 })).toBeNull()
    expect(pressingYearLabel({ year: 1972 })).toBeNull()
    expect(albumYear({ year: 1972, pressYear: 2016 })).toBe(1972)
    expect(albumYear({ year: null, pressYear: 2016 })).toBe(2016)
  })
})
