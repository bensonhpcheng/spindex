import { expect, it } from 'vitest'
import { detailsOf } from './discogs'
import {
  differInWords,
  differing,
  fitsEntry,
  inCommon,
  narrowBy,
  oneAlbum,
  passes,
  runoutMatches,
} from './pressingFacts'
import type { CollectionRecord } from './records'
import type { Pressing } from './releaseLookup'

const p = (over: Partial<Pressing> = {}): Pressing => ({
  releaseId: null,
  groupId: null,
  discogsId: 1,
  masterId: 9,
  artist: 'The Lanterns',
  title: 'Night Garden',
  pressYear: 2016,
  year: null,
  format: 'vinyl',
  edition: 'standard',
  variant: null,
  label: 'Harbor HB 1',
  catalogNo: 'HB 1',
  country: 'US',
  coverUrl: 'https://i.discogs.com/a.jpg',
  ...over,
})

it('names only what differs', () => {
  const list = [p({ variant: 'Blue' }), p({ discogsId: 2, variant: 'Green', country: 'Europe' })]
  expect(differing(list)).toEqual(['country', 'variant'])
  expect(differInWords(list)).toBe('They differ in country and color or edition.')
  expect(differInWords([p(), p()])).toBe('')
})

it('narrows by a fact, with the unstated ones reachable too', () => {
  const list = [p({ variant: 'Blue' }), p({ variant: 'Blue' }), p({ variant: 'Green' }), p()]
  expect(narrowBy(list)).toEqual([{ key: 'variant', values: ['Blue', 'Green', 'Not stated'] }])
  expect(list.filter((x) => passes(x, { variant: 'Blue' }))).toHaveLength(2)
  expect(list.filter((x) => passes(x, { variant: 'Not stated' }))).toHaveLength(1)
  expect(list.filter((x) => passes(x, { variant: undefined }))).toHaveLength(4)
})

it('"I can’t tell" keeps what they share and claims no pressing', () => {
  const common = inCommon([p({ variant: 'Blue' }), p({ discogsId: 2, pressYear: 2018 })])
  expect(common).toMatchObject({ label: 'Harbor HB 1', country: 'US', masterId: 9 })
  expect(common).toMatchObject({ variant: null, pressYear: null, coverUrl: null })
  expect(common.discogsId).toBeUndefined()
  expect(oneAlbum([p(), p({ masterId: 8 })])).toBe(false)
})

it('reads run-out codes however they are typed', () => {
  const d = detailsOf({
    id: 1,
    title: 'x',
    identifiers: [
      { type: 'Barcode', value: '123' },
      { type: 'Matrix / Runout', value: 'HB-1-A RE2', description: 'Side A, etched' },
    ],
    companies: [
      { name: 'Quay Pressing (2)', entity_type_name: 'Pressed By' },
      { name: 'Someone', entity_type_name: 'Distributed By' },
    ],
    images: [{ uri: 'https://i.discogs.com/a.jpg' }, { uri: '' }],
  })
  expect(d.runouts).toEqual(['Side A, etched: HB-1-A RE2'])
  expect(d.pressedBy).toBe('Quay Pressing')
  expect(d.photos).toHaveLength(1)
  expect(runoutMatches(d, 'hb1a re2')).toBe(true)
  expect(runoutMatches(d, '123')).toBe(false)
  expect(runoutMatches(d, ' - ')).toBe(false)
})

it('points to the pressing that fits what was entered, and never one that conflicts', () => {
  const mine = { pressYear: 2016, variant: 'blue' } as CollectionRecord
  expect(fitsEntry(p({ variant: 'Blue Marbled' }), mine)).toBe(true)
  expect(fitsEntry(p({ variant: 'Green' }), mine)).toBe(false)
  expect(fitsEntry(p(), {} as CollectionRecord)).toBe(false)
})
