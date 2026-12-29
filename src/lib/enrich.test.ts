import { describe, expect, it, vi } from 'vitest'
import { findTarget, isCertain, knownPick, planUpdate, readFully } from './enrich'
import type { CollectionRecord } from './records'
import type { Pressing } from './releaseLookup'

vi.mock('./covers', () => ({ imageLoads: () => Promise.resolve(true) }))
const discogs = vi.hoisted(() => ({ completePressing: vi.fn(), firstYear: vi.fn() }))
vi.mock('./discogs', () => discogs)

const record = (more: Partial<CollectionRecord> = {}) =>
  ({
    id: 'r1',
    artist: 'The Lanterns',
    title: 'Night Garden',
    year: null,
    format: 'vinyl',
    edition: 'standard',
    ownerMemberId: 'm1',
    notes: 'From Dad',
    coverUrl: null,
    discogsReleaseId: null,
    label: null,
    catalogNo: null,
    genres: null,
    ...more,
  }) as CollectionRecord

const pressing = (more: Partial<Pressing> = {}): Pressing => ({
  releaseId: null,
  groupId: null,
  artist: 'The Lanterns',
  title: 'Night Garden',
  pressYear: 2016,
  year: 1971,
  format: 'vinyl',
  edition: 'reissue',
  variant: 'Orange Opaque',
  label: 'Harbor HB 100',
  catalogNo: 'HB 100',
  country: 'US',
  coverUrl: 'https://img.example/1.jpg',
  discogsId: 11,
  masterId: 5,
  genres: ['Rock'],
  tracks: [
    { pos: 'A1', title: 'One', artist: null, ms: null },
    { pos: 'A2', title: 'Two', artist: null, ms: null },
  ],
  ...more,
})

describe('planUpdate', () => {
  it('fills every blank and touches nothing personal', () => {
    const plan = planUpdate(record(), [pressing()])
    expect(Object.keys(plan.fill).sort()).toEqual(
      'catalogNo coverUrl discogsReleaseId edition genres label pressYear tracks variant year'.split(
        ' ',
      ),
    )
    expect(plan.replace).toEqual({})
  })

  it('only offers to replace what was entered', () => {
    const plan = planUpdate(
      record({ year: 1970, label: 'Other X 1', edition: 'limited', coverUrl: 'generated' }),
      [pressing()],
    )
    expect(plan.replaces).toEqual(['Original year 1970 → 1971', 'Label Other X 1 → Harbor HB 100'])
    expect(plan.fill).not.toHaveProperty('year')
    expect(plan.fill).not.toHaveProperty('edition')
    expect(plan.fill).not.toHaveProperty('coverUrl')
  })

  it('treats a fuller version of the same fact as filling in, and a shorter one as nothing', () => {
    expect(planUpdate(record({ label: 'Harbor' }), [pressing()]).fill.label).toBe('Harbor HB 100')
    const fuller = planUpdate(record({ variant: 'Orange opaque, 180 g' }), [pressing()])
    expect([fuller.fill.variant, fuller.replace.variant]).toEqual([undefined, undefined])
  })

  it('prefers this pressing’s own cover to one found by name, never to your photo', () => {
    const cover = (coverUrl: string, more = {}) =>
      planUpdate(record({ coverUrl, ...more }), [pressing()]).replace.coverUrl
    expect(cover('https://is1.mzstatic.com/a.jpg')).toBe('https://img.example/1.jpg')
    expect(cover('data:image/jpeg;base64,AAAA')).toBeUndefined()
    expect(cover('generated')).toBeUndefined()
    expect(cover('https://i.discogs.com/old.jpg', { discogsReleaseId: '11' })).toBeUndefined()
  })

  it('is certain only about a barcode found on Discogs', () => {
    expect(isCertain('075678263927', [pressing()])).toBe(true)
    expect(isCertain('SD 3-500', [pressing()])).toBe(false)
    expect(isCertain('075678263927', [pressing({ discogsId: undefined })])).toBe(false)
  })

  it('a second scan finds nothing new', () => {
    const plan = planUpdate(record(), [pressing()])
    expect(planUpdate({ ...record(), ...plan.fill } as CollectionRecord, [pressing()])).toEqual({
      fill: {},
      replace: {},
      fills: [],
      replaces: [],
    })
  })

  it('uses only what all pressings agree on when it isn’t known which one it is', () => {
    const plan = planUpdate(record(), [
      pressing(),
      pressing({ discogsId: 12, pressYear: 2019, variant: 'Black' }),
    ])
    expect(plan.fill).toEqual({ year: 1971, label: 'Harbor HB 100', catalogNo: 'HB 100' })
  })

  it('never mixes two pressings', () => {
    const plan = planUpdate(record({ discogsReleaseId: '99', pressYear: 1971 }), [pressing()])
    expect(plan.fill).toEqual({})
    expect(plan.replace).toMatchObject({ discogsReleaseId: '11', pressYear: 2016, year: 1971 })
  })
})

describe('findTarget', () => {
  it('a CD is not a copy of the LP in your hand', () => {
    expect(findTarget([record({ format: 'cd' })], [pressing()])).toMatchObject({
      kind: 'new',
      other: { id: 'r1' },
    })
  })
  it('prefers the same pressing, then your own copy, and asks when it can’t tell', () => {
    const a = record({ id: 'a' })
    const b = record({ id: 'b', discogsReleaseId: '11' })
    const c = record({ id: 'c', ownerMemberId: 'm2' })
    expect(findTarget([a, b], [pressing()])).toMatchObject({ kind: 'copy', record: { id: 'b' } })
    expect(findTarget([a, c], [pressing()], 'm2')).toMatchObject({ record: { id: 'c' } })
    expect(findTarget([a, c], [pressing()])).toMatchObject({ kind: 'which' })
    expect(findTarget([a, c], [pressing()], 'm2', 'a')).toMatchObject({ record: { id: 'a' } })
  })
  it('says when the entry is for another pressing', () => {
    expect(findTarget([record({ discogsReleaseId: '99' })], [pressing()])).toMatchObject({
      kind: 'copy',
      different: true,
    })
    expect(
      knownPick(record({ discogsReleaseId: '12' }), [pressing(), pressing({ discogsId: 12 })]),
    ).toBe(1)
  })
})

it('asks for the album’s year once when the pressing is unknown', async () => {
  discogs.firstYear.mockResolvedValue(1971)
  const all = await readFully(
    [pressing({ year: null }), pressing({ year: null, discogsId: 12 })],
    null,
  )
  expect(all.map((p) => p.year)).toEqual([1971, 1971])
  expect(discogs.firstYear).toHaveBeenCalledTimes(1)
  expect(discogs.completePressing).not.toHaveBeenCalled()
})
