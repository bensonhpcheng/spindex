import { describe, expect, it, vi } from 'vitest'
import {
  barcodeForms,
  findPressings,
  originalYear,
  pressingLine,
  readCode,
  validBarcode,
} from './releaseLookup'
import { buildNewRecord, buildRecordUpdate } from './records'

const json = (body: unknown, ok = true) =>
  Promise.resolve({ ok, status: ok ? 200 : 503, json: async () => body } as Response)

const release = (id: string, over: object = {}) => ({
  id,
  title: 'Night Garden',
  date: '1974-03-01',
  country: 'US',
  'artist-credit': [{ name: 'The Lanterns', joinphrase: ' & ' }, { name: 'Alice' }],
  'label-info': [{ 'catalog-number': 'SD 3-500', label: { name: 'Harbor' } }],
  media: [{ format: '12" Vinyl' }],
  ...over,
})

describe('reading a code', () => {
  it('checks the last digit, so a misread is not looked up', () => {
    expect(validBarcode('036000291452')).toBe(true)
    expect(validBarcode('4006381333931')).toBe(true)
    expect(validBarcode('4006381333932')).toBe(false)
    expect(validBarcode('500')).toBe(false)
  })

  it('tells barcodes from catalog numbers', () => {
    expect(readCode(' 0 36000 29145 2 ')).toEqual({ kind: 'barcode', value: '036000291452' })
    expect(readCode('SD  3-500')).toEqual({ kind: 'catalog', value: 'SD 3-500' })
    expect(readCode(' - ')).toBeNull()
  })

  it('US and international spellings of one barcode are both searched', () => {
    expect(barcodeForms('036000291452')).toEqual(['036000291452', '0036000291452'])
    expect(barcodeForms('0036000291452')).toEqual(['036000291452', '0036000291452'])
    expect(barcodeForms('4006381333931')).toEqual(['4006381333931'])
  })
})

describe('finding the pressing (ADR-054)', () => {
  const barcode = { kind: 'barcode', value: '036000291452' } as const

  it('a barcode fills in the exact pressing', async () => {
    const f = vi.fn((_url: string) =>
      json({ releases: [release('r1', { disambiguation: 'Shop exclusive, green vinyl' })] }),
    )
    const [p] = await findPressings(barcode, 'vinyl', f as never)
    expect(p).toEqual({
      releaseId: 'r1',
      artist: 'The Lanterns & Alice',
      title: 'Night Garden',
      groupId: null,
      pressYear: 1974,
      year: null,
      format: 'vinyl',
      edition: 'exclusive',
      variant: 'Shop exclusive, green vinyl',
      label: 'Harbor SD 3-500',
      catalogNo: 'SD 3-500',
      country: 'US',
      coverUrl: 'https://coverartarchive.org/release/r1/front-500',
    })
    expect(f).toHaveBeenCalledTimes(1)
    expect(pressingLine(p)).toBe(
      'Vinyl · US · 1974 · Harbor SD 3-500 · Shop exclusive, green vinyl',
    )
  })

  it('knows a live album even when the title does not say so', async () => {
    const live = release('r1', { 'release-group': { 'secondary-types': ['Live'] } })
    const [p] = await findPressings(barcode, 'vinyl', (() => json({ releases: [live] })) as never)
    expect(p.edition).toBe('live')
  })

  it('a catalog number matches however it is spaced, and nothing that merely contains it', async () => {
    const f = () =>
      json({
        releases: [
          release('cd', { media: [{ format: 'CD' }] }),
          release('lp', { 'label-info': [{ 'catalog-number': 'SD3-500', label: null }] }),
          release('other', { 'label-info': [{ 'catalog-number': 'SD 3-5001' }] }),
          release('bare', { 'label-info': undefined, media: undefined }),
        ],
      })
    const code = readCode('sd 3 500')!
    const ids = async (format: 'vinyl' | 'cd') =>
      (await findPressings(code, format, f as never)).map((p) => p.releaseId)
    expect(await ids('vinyl')).toEqual(['lp', 'cd'])
    expect(await ids('cd')).toEqual(['cd', 'lp'])
  })

  it('asks iTunes when MusicBrainz has nothing or refuses', async () => {
    const itunes = {
      results: [
        { artistName: 'Bob', collectionName: 'Low Tide (Live)', releaseDate: '1999-01-01' },
      ],
    }
    for (const refused of [true, false]) {
      const f = (url: string) =>
        url.includes('itunes') ? json(itunes) : json({ releases: [] }, !refused)
      const [p] = await findPressings(barcode, 'vinyl', f as never)
      expect(p).toMatchObject({ artist: 'Bob', year: 1999, format: null, edition: 'live' })
    }
  })

  it('"not listed" only when the sources answered; a refusal throws', async () => {
    expect(await findPressings(barcode, 'vinyl', (() => json({})) as never)).toEqual([])
    const refused = (url: string) => (url.includes('itunes') ? json({}) : json({}, false))
    await expect(findPressings(barcode, 'vinyl', refused as never)).rejects.toThrow()
    await expect(
      findPressings({ kind: 'catalog', value: 'X 1' }, 'vinyl', refused as never),
    ).rejects.toThrow()
  })
})

describe('the album’s original year (ADR-055)', () => {
  it('reads the first release, and shrugs when it cannot', async () => {
    const f = vi.fn((_url: string) => json({ 'first-release-date': '1972-02-12' }))
    expect(await originalYear('g1', f as never, 0)).toBe(1972)
    expect(f.mock.calls[0][0]).toContain('/release-group/g1')
    expect(await originalYear('g1', (() => json({})) as never, 0)).toBeNull()
    expect(await originalYear('g1', (() => json({}, false)) as never, 0)).toBeNull()
  })
})

describe('saving a looked-up pressing', () => {
  const input = {
    artist: 'Bob',
    title: 'Low Tide',
    year: null,
    ownerMemberId: 'm',
    notes: null,
    coverUrl: null,
  }
  it('stores the label and number, and an ordinary edit leaves them alone', () => {
    const extras = { label: 'Harbor H 1', catalogNo: 'H 1' }
    expect(buildNewRecord(input, extras)).toMatchObject(extras)
    expect(buildRecordUpdate(input, extras)).toMatchObject(extras)
    expect(buildRecordUpdate(input)).not.toHaveProperty('label')
    expect(buildRecordUpdate(input)).not.toHaveProperty('catalogNo')
  })
})
