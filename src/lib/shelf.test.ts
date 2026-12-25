import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectDiscogs } from './discogs'
import { PRICE_TTL_MS, cachedPrice, dollars, findPrice } from './prices'
import {
  filterShelf,
  isColored,
  ownedCopies,
  readFilter,
  recordOfTheDay,
  shelfCounts,
  writeFilter,
} from './shelf'
import { pickCandidates, pickOne, sidesOf, yearRecap } from './spins'
import { fulfilled, findWant, wantAlbum, wantFromPressing } from './wants'
import type { Want } from './wants'
import { groupLabel } from './tracklist'
import { loadStack, saveStack } from './stack'

const rec = (id: string, over: object = {}) => ({
  id,
  artist: 'The Lanterns',
  title: 'Night Garden',
  year: 1972 as number | null,
  ownerMemberId: 'sam',
  createdAt: null,
  ...over,
})

describe('shelf filters (ADR-057)', () => {
  const shelf = [
    rec('a', { genres: ['Rock'], edition: 'limited', variant: 'Green' }),
    rec('b', { year: null, pressYear: 1994, ownerMemberId: 'robin', genres: ['Jazz', 'Rock'] }),
    rec('c', { year: null }),
  ]
  const ids = (f: Parameters<typeof filterShelf>[1]) => filterShelf(shelf, f).map((r) => r.id)

  it('narrows by each, and by all together', () => {
    expect(ids({})).toEqual(['a', 'b', 'c'])
    expect(ids({ owner: 'robin' })).toEqual(['b'])
    expect(ids({ decade: 1990 })).toEqual(['b'])
    expect(ids({ genre: 'Rock' })).toEqual(['a', 'b'])
    expect(ids({ edition: 'standard' })).toEqual(['b', 'c'])
    expect(ids({ colored: true })).toEqual(['a'])
    expect(ids({ genre: 'Rock', owner: 'sam', decade: 1970 })).toEqual(['a'])
  })

  it('survives the trip through the address, keeping the search', () => {
    const f = { owner: 'sam', decade: 1970, genre: 'Funk / Soul', edition: 'live', colored: true }
    const params = writeFilter(new URLSearchParams('q=blue'), f as never)
    expect(params.get('q')).toBe('blue')
    expect(readFilter(new URLSearchParams(params.toString()))).toEqual(f)
    expect(writeFilter(params, {}).toString()).toBe('q=blue')
    expect(readFilter(new URLSearchParams('decade=1975&edition=nope'))).toEqual({})
  })

  it('counts, with the empty decades between', () => {
    const c = shelfCounts(shelf)
    expect(c.decades.map((d) => [d.label, d.count])).toEqual([
      ['1970s', 1],
      ['1980s', 0],
      ['1990s', 1],
    ])
    expect(c.genres.map((g) => [g.key, g.count])).toEqual([
      ['Rock', 2],
      ['Jazz', 1],
    ])
    expect([c.colored, c.withoutYear, c.withoutGenre]).toEqual([1, 1, 1])
  })

  it('tells colored vinyl from words that only sound like it', () => {
    expect(isColored({ variant: 'Orange Opaque' })).toBe(true)
    expect(isColored({ variant: 'Splatter, numbered' })).toBe(true)
    expect(isColored({ variant: 'White label promo' })).toBe(false)
    expect(isColored({ variant: 'Blue Note Classic Vinyl' })).toBe(false)
    expect(isColored({ variant: '180 g' })).toBe(false)
    expect(isColored({ variant: 'Gold disc', format: 'cd' })).toBe(false)
    expect(isColored({})).toBe(false)
  })
})

describe('do I own this? (ADR-057)', () => {
  const mine = rec('a', { discogsReleaseId: '77', catalogNo: 'PL 003' })
  const other = rec('b', { title: 'Porch Songs', catalogNo: 'PL-003' })
  const scanned = { artist: 'Lanterns', title: 'Night Garden (Remastered)', discogsId: 77 }

  it('names the exact pressing only when the number means one', () => {
    expect(ownedCopies([mine, other], [scanned])).toEqual({ copies: [mine], exact: mine })
    const two = ownedCopies([mine], [scanned, { ...scanned, discogsId: 78 }])
    expect(two.copies).toEqual([mine])
    expect(two.exact).toBeNull()
  })

  it('another pressing is owned but not exact; a shared number on another album is neither', () => {
    const found = ownedCopies([mine], [{ ...scanned, discogsId: 99 }])
    expect(found.copies).toEqual([mine])
    expect(found.exact).toBeNull()
    expect(
      ownedCopies([other], [{ ...scanned, discogsId: null, catalogNo: 'PL 003' }]).copies,
    ).toEqual([])
    expect(ownedCopies([mine], [{ artist: 'Bob', title: 'Night Garden' }]).copies).toEqual([])
  })
})

it('the record of the day holds all day and changes with the date', () => {
  const shelf = Array.from({ length: 40 }, (_, i) => rec(`r${i}`))
  expect(recordOfTheDay(shelf, '2026-12-25')).toBe(
    recordOfTheDay([...shelf].reverse(), '2026-12-25'),
  )
  const days = Array.from({ length: 28 }, (_, d) => recordOfTheDay(shelf, `2026-2-${d + 1}`)!.id)
  expect(new Set(days).size).toBeGreaterThan(12)
  expect(recordOfTheDay([], '2026-1-1')).toBeNull()
})

describe('picking and sides (ADR-057)', () => {
  const at = (ms: number) => ({ toMillis: () => ms })
  const track = (pos: string, min: number | null) => ({
    pos,
    title: pos,
    artist: null,
    ms: min && min * 60_000,
  })

  it('reads the sides, and only promises a time it knows', () => {
    const tracks = [track('A1', 8), track('A2a', 9), track('B1', 10), track('B2', null)]
    expect(sidesOf({ tracks }).map((s) => [s.label, s.ms])).toEqual([
      ['Side A', 17 * 60_000],
      ['Side B', null],
    ])
    expect(sidesOf({ tracks, format: 'cd' })).toEqual([])
    expect(sidesOf({ tracks: [track('1', 3)] })).toEqual([])
    expect(['A', 'A1', 'B2b', 'A2.1', 'AB', '2-4', '5'].map(groupLabel)).toEqual([
      'Side A',
      'Side A',
      'Side B',
      'Side A',
      null,
      'Disc 2',
      null,
    ])
  })

  it('offers what fits, forgotten records first', () => {
    const shelf = [
      rec('new', { lastPlayedAt: at(9e11), genres: ['Rock'], tracks: [track('A1', 12)] }),
      rec('never', { genres: ['Jazz'], tracks: [track('A1', 25)] }),
    ]
    const ids = (m: Parameters<typeof pickCandidates>[1]) =>
      pickCandidates(shelf, m).map((r) => r.id)
    expect(ids('forgotten')).toEqual(['never'])
    expect(ids('mellow')).toEqual(['never'])
    expect(ids('lively')).toEqual(['new'])
    expect(ids('short')).toEqual(['new'])
    expect(pickOne(shelf, 'new', () => 0.99)?.id).toBe('never')
    expect(pickOne([shelf[0]], 'new')?.id).toBe('new')
    expect(pickOne([])).toBeNull()
  })

  it('sums up a year, ignoring other years and deleted records', () => {
    const play = (recordId: string, date: string, memberId = 'sam') => ({
      recordId,
      memberId,
      at: new Date(date),
    })
    const shelf = [
      rec('a', { createdAt: at(new Date(2026, 5, 1).getTime()) }),
      rec('b', { artist: 'Bob', createdAt: at(new Date(2025, 5, 1).getTime()) }),
    ]
    const recap = yearRecap(
      [
        play('a', '2026-03-05T12:00'),
        play('a', '2026-03-06T12:00', 'robin'),
        play('b', '2026-07-01T12:00'),
        play('gone', '2026-07-01T12:00'),
        play('b', '2025-07-01T12:00'),
      ],
      shelf,
      2026,
    )
    expect(recap).toMatchObject({ plays: 4, different: 3, topArtist: ['The Lanterns', 2] })
    expect(recap.top.map((t) => [t.record.id, t.plays])).toEqual([
      ['a', 2],
      ['b', 1],
    ])
    expect([recap.months[2], recap.months[6]]).toEqual([2, 2])
    expect(recap.added.map((r) => r.id)).toEqual(['a'])
  })
})

describe('wantlist (ADR-057)', () => {
  const pressing = {
    artist: 'The Lanterns',
    title: 'Night Garden',
    pressYear: 2016,
    year: 1972,
    discogsId: 77,
    coverUrl: 'blob:nope',
  }
  const exact: Want = { id: '1', ...wantFromPressing(pressing as never, 'sam') }
  const any: Want = { id: '2', ...wantAlbum('Lanterns', 'Night Garden', null) }

  it('spots the same wish', () => {
    expect(exact.coverUrl).toBeNull()
    expect(findWant([exact], wantFromPressing(pressing as never, null))).toBe(exact)
    expect(findWant([exact], wantAlbum('The Lanterns', 'Night Garden', null))).toBeUndefined()
    expect(findWant([any], wantAlbum('The Lanterns', 'night garden', null))).toBe(any)
  })

  it('buying clears the album wish, but a wish for one pressing waits for it', () => {
    const bought = { artist: 'The Lanterns', title: 'Night Garden' }
    expect(fulfilled([exact, any], bought)).toEqual([any])
    expect(fulfilled([exact, any], { ...bought, discogsReleaseId: '77' })).toEqual([exact, any])
    expect(fulfilled([exact, any], { artist: 'Bob', title: 'Night Garden' })).toEqual([])
  })
})

describe('prices (ADR-057)', () => {
  beforeEach(async () => {
    localStorage.clear()
    await connectDiscogs('NotARealTokenJustForTests', (() => json({ username: 'sam' })) as never)
  })
  afterEach(() => localStorage.clear())
  const json = (body: unknown, status = 200) =>
    Promise.resolve({ ok: status < 400, status, json: async () => body } as Response)
  const NOW = 1_800_000_000_000
  const album = { artist: 'The Lanterns', title: 'Night Garden' }

  it('asks about one pressing directly, then not again for six hours', async () => {
    const f = vi.fn((_url: string) => json({ id: 77, lowest_price: 50, num_for_sale: 7 }))
    const w = { ...album, discogsReleaseId: '77' }
    const price = await findPrice(w, f as never, NOW)
    expect(price).toMatchObject({ from: 50, forSale: 7, scope: 'pressing' })
    await findPrice(w, f as never, NOW + PRICE_TTL_MS - 1)
    expect(f).toHaveBeenCalledTimes(1)
    expect(cachedPrice(w, NOW + PRICE_TTL_MS)).toBeNull()
  })

  it('finds an album by name, skipping look-alikes', async () => {
    const f = vi.fn((url: string) =>
      url.includes('/masters/5')
        ? json({ id: 5, lowest_price: null, num_for_sale: 0 })
        : json({
            results: [
              { id: 4, title: 'The Lanterns - Night Garden II' },
              { id: 5, title: 'Lanterns, The - Night Garden' },
              { id: 5, title: 'The Lanterns (2) - Night Garden' },
            ],
          }),
    )
    expect(await findPrice(album, f as never, NOW)).toMatchObject({
      from: null,
      forSale: 0,
      scope: 'album',
    })
  })

  it('not listed is null; a busy Discogs is an error, and neither is remembered', async () => {
    expect(await findPrice(album, (() => json({ results: [] })) as never, NOW)).toBeNull()
    await expect(findPrice(album, (() => json({}, 429)) as never, NOW)).rejects.toThrow('429')
    expect(cachedPrice(album, NOW)).toBeNull()
  })

  it('writes dollars plainly', () => {
    expect([dollars(50), dollars(12.5), dollars(1200)]).toEqual(['$50', '$12.50', '$1,200'])
  })
})

it('a scanned pile survives leaving the page', () => {
  const item = { code: '1', state: 'none' as const, list: [], pick: 0, include: false }
  saveStack([item])
  expect(loadStack()).toEqual([item])
  saveStack([])
  expect(loadStack()).toEqual([])
})
