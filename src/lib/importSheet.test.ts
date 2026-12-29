import { describe, expect, it } from 'vitest'
import { buildImportRows, mapHeaders, parseDelimited, suggestOwner } from './importSheet'
import { findDuplicates, matchKey } from './records'
import type { Member } from './types'

const member = (id: string, name: string): Member => ({
  id,
  name,
  color: '#000',
  authUid: null,
  createdAt: null,
})
const me = member('me', 'Benson')
const sam = member('sam', 'Sam')

// Same header layout as the owner's real sheet; rows are invented.
const SHEET = `ID,Artist/Band,Album Title,Release Year,Label / Catalog #,Country/Pressing Info,Format,Genre/Sub-Genre,Condition,Cleaned/Serviced,Personal Notes,Estimated Value (USD),Discogs URL
3,Nina Simone,Pastel Blues,1965,"Philips PHS 600-187",USA,,Jazz / Soul,VG+,,Sam Dad,,https://www.discogs.com/release/123456-Nina-Simone-Pastel-Blues
12,Talking Heads,Remain in Light,1980,Sire  ,,,,,,Record store,,
13,The Jimi Hendrix Experience,Are You Experienced,1967,Legacy 2014 Rerelease,,,,,,Sams parents gift,,
22,The Jimi Hendrix Experience,Are You Experienced,1967,Original Reprise 6261,,,,,,,,
7,,Missing Artist,1999,,,,,,,,,
`

describe('parseDelimited', () => {
  it('handles quotes, escaped quotes, commas inside quotes and CRLF', () => {
    expect(parseDelimited('a,"b, c","say ""hi"""\r\n1,2,3\r\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ])
  })

  it('detects tab-separated text pasted from Google Sheets', () => {
    expect(parseDelimited('Artist\tAlbum\nSade\tDiamond Life')).toEqual([
      ['Artist', 'Album'],
      ['Sade', 'Diamond Life'],
    ])
  })

  it('drops blank rows and a BOM', () => {
    expect(parseDelimited('﻿a,b\n,\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })
})

describe('mapHeaders', () => {
  it('maps the real sheet’s headers', () => {
    expect(mapHeaders(parseDelimited(SHEET)[0])).toMatchObject({
      artist: 1,
      title: 2,
      year: 3,
      label: 4,
      pressing: 5,
      genre: 7,
      condition: 8,
      notes: 10,
      discogs: 12,
    })
  })
})

describe('suggestOwner', () => {
  it('gives a record to the member its note names', () => {
    expect(suggestOwner('Sam Dad', [me, sam], 'me')).toBe('sam')
    expect(suggestOwner('Sams parents gift', [me, sam], 'me')).toBe('sam')
  })

  it('defaults to the first member otherwise', () => {
    expect(suggestOwner('Record store', [me, sam], 'me')).toBe('me')
    expect(suggestOwner('Samurai soundtrack', [me, member('x', 'Ura')], 'me')).toBe('me')
  })

  it('does not treat a short name as a prefix of a longer word', () => {
    expect(suggestOwner('Samurai soundtrack', [me, sam], 'me')).toBe('me')
    expect(suggestOwner('Anniversary gift', [me, member('ann', 'Ann')], 'me')).toBe('me')
    expect(suggestOwner('Sam.', [me, sam], 'me')).toBe('sam')
  })
})

describe('buildImportRows', () => {
  const { rows, error } = buildImportRows(SHEET, [], [me, sam], 'me')

  it('reads every row and maps the fields', () => {
    expect(error).toBeNull()
    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatchObject({
      input: {
        artist: 'Nina Simone',
        title: 'Pastel Blues',
        year: 1965,
        ownerMemberId: 'sam',
        notes: 'Sam Dad · Pressing: USA',
      },
      extras: {
        label: 'Philips PHS 600-187',
        condition: 'VG+',
        genres: ['Jazz', 'Soul'],
        discogsReleaseId: '123456',
      },
    })
    expect(rows[1].extras.label).toBe('Sire')
  })

  it('keeps two copies of the same album from one sheet', () => {
    expect(rows[2].duplicate).toBe(false)
    expect(rows[3].duplicate).toBe(false)
  })

  it('flags a row with no artist instead of importing it', () => {
    expect(rows[4]).toMatchObject({ line: 6, input: null })
    expect(rows[4].error).toBeTruthy()
  })

  it('marks records already in the collection, so re-importing is safe', () => {
    const again = buildImportRows(
      SHEET,
      [{ artist: 'Talking Heads', title: 'Remain In Light' }],
      [me],
      'me',
    )
    expect(again.rows[1].duplicate).toBe(true)
    expect(again.rows[0].duplicate).toBe(false)
  })

  it('explains a sheet without the needed columns', () => {
    expect(buildImportRows('Name,Price\nx,1', [], [me], 'me').error).toMatch(/Artist/)
  })
})

describe('findDuplicates', () => {
  const shelf = [
    { artist: 'The Beatles', title: "Sgt. Pepper's Lonely Hearts Club Band" },
    { artist: 'Simon & Garfunkel', title: 'Bookends' },
  ]

  it('ignores case, articles and punctuation', () => {
    expect(findDuplicates(shelf, 'beatles', 'Sgt Peppers Lonely Hearts Club Band')).toHaveLength(1)
    expect(findDuplicates(shelf, 'Simon and Garfunkel', 'bookends')).toHaveLength(1)
  })

  it('needs both artist and title to match', () => {
    expect(findDuplicates(shelf, 'The Beatles', 'Abbey Road')).toHaveLength(0)
    expect(findDuplicates(shelf, '', '')).toHaveLength(0)
  })

  it('normalises CJK titles without stripping them', () => {
    expect(matchKey('伍佰 & China Blue')).toBe('伍佰 and china blue')
  })
})

describe('format column (ADR-045)', () => {
  it('reads a Format column and treats vinyl and CD of one album as different records', () => {
    const csv = 'Artist,Album,Format\nEagles,Hotel California,CD\nEagles,Desperado,LP\n'
    const existing = [{ artist: 'Eagles', title: 'Hotel California', format: 'vinyl' as const }]
    const { rows } = buildImportRows(
      csv,
      existing,
      [{ id: 'm', name: 'Me', color: '', authUid: null, createdAt: null }] as never,
      'm',
    )
    expect(rows.map((r) => r.input?.format)).toEqual(['cd', 'vinyl'])
    expect(rows[0].duplicate).toBe(false)
  })
})

describe('owner column (ADR-048)', () => {
  it('an Owner column naming a member assigns the record to them', () => {
    const members = [
      { id: 'a', name: 'Sam', color: '', authUid: null, createdAt: null },
      { id: 'b', name: 'Robin', color: '', authUid: null, createdAt: null },
    ] as never
    const { rows } = buildImportRows(
      'Artist,Album Title,Owner\nEagles,Desperado,robin\nAsia,Asia,\n',
      [],
      members,
      'a',
    )
    expect(rows.map((r) => r.input?.ownerMemberId)).toEqual(['b', 'a'])
  })
})

describe('edition parsing', () => {
  it('does not read colour or unrelated words as an edition', () => {
    const { rows } = buildImportRows(
      'Artist,Album Title,Edition,Edition Details\nEagles,Hotel California,,Olive green\nEagles,Desperado,,Restored copy\nEagles,On the Border,,Unlimited\n',
      [],
      [me],
      'me',
    )
    expect(rows.map((r) => r.input?.edition)).toEqual(['standard', 'standard', 'standard'])
  })

  it('warns when a blank Edition cell is inferred from the details', () => {
    const { rows } = buildImportRows(
      'Artist,Album Title,Edition,Edition Details\nEagles,Hotel California,,Rough Trade exclusive\n',
      [],
      [me],
      'me',
    )
    expect(rows[0].input?.edition).toBe('exclusive')
    expect(rows[0].warnings.some((w) => /edition details/i.test(w))).toBe(true)
  })
})
