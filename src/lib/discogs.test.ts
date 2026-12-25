import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DiscogsNeeded,
  DiscogsRejected,
  completePressing,
  connectDiscogs,
  disconnectDiscogs,
  discogsLogin,
  fromRelease,
  masterYear,
  searchPressings,
  tracksFromDiscogs,
} from './discogs'
import { readCode } from './releaseLookup'

const json = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response)

const FAKE = 'NotARealTokenJustForTests'
const release = {
  id: 77,
  master_id: 5,
  title: 'Night Garden',
  year: 2016,
  country: 'US',
  artists: [{ name: 'Lanterns, The (2)', anv: 'The Lanterns' }],
  labels: [{ name: 'Porch Light (3)', catno: 'PL 003' }],
  formats: [{ name: 'Vinyl', text: 'Green', descriptions: ['LP', 'Album', 'Limited Edition'] }],
  genres: ['Rock'],
  images: [
    { type: 'secondary', uri: 'https://i.discogs.com/b.jpg' },
    { type: 'primary', uri: 'https://i.discogs.com/a.jpg' },
  ],
  tracklist: [
    { type_: 'heading', title: 'Side One', position: '' },
    { type_: 'track', position: 'A1', title: 'Moths', duration: '3:10', artists: [] },
  ],
}
const hit = (id: number, catno: string, name = 'Vinyl') => ({
  id,
  master_id: 0,
  title: 'The Lanterns - Night Garden - Live',
  year: '2016',
  catno,
  label: ['Porch Light'],
  formats: [{ name, descriptions: ['LP'] }],
  thumb: '',
})

beforeEach(() => localStorage.clear())
afterEach(() => localStorage.clear())
const signIn = () => connectDiscogs(` ${FAKE} `, (() => json({ username: 'sam' })) as never)

describe('connecting (ADR-056)', () => {
  it('keeps a token only after Discogs accepts it', async () => {
    const refuse = vi.fn(() => json({}, 401))
    await expect(connectDiscogs(FAKE, refuse as never)).rejects.toBeInstanceOf(DiscogsRejected)
    await expect(connectDiscogs('nope', refuse as never)).rejects.toBeInstanceOf(DiscogsRejected)
    expect(refuse).toHaveBeenCalledTimes(1)
    expect(discogsLogin()).toBeNull()
    expect(await signIn()).toEqual({ token: FAKE, username: 'sam' })
    expect(discogsLogin()?.username).toBe('sam')
    disconnectDiscogs()
    expect(discogsLogin()).toBeNull()
  })
})

describe('reading a release', () => {
  it('becomes a pressing with its tracks', () => {
    expect(fromRelease(release)).toEqual({
      releaseId: null,
      groupId: null,
      discogsId: 77,
      masterId: 5,
      artist: 'The Lanterns',
      title: 'Night Garden',
      pressYear: 2016,
      year: null,
      format: 'vinyl',
      edition: 'limited',
      variant: 'Green',
      label: 'Porch Light PL 003',
      catalogNo: 'PL 003',
      country: 'US',
      coverUrl: 'https://i.discogs.com/a.jpg',
      genres: ['Rock'],
      tracks: [{ pos: 'A1', title: 'Moths', artist: null, ms: 190000 }],
    })
  })

  it('takes the year as the original when there is only one version', () => {
    expect(fromRelease({ ...release, master_id: null })).toMatchObject({
      year: 2016,
      pressYear: 2016,
    })
  })

  it('credits each track on a compilation, and opens up a medley', () => {
    const list = [
      {
        position: 'A1',
        title: 'Porch',
        artists: [{ name: 'Alice', join: 'Feat.' }, { name: 'Bob (4)' }],
      },
      {
        title: 'Medley',
        type_: 'index',
        position: '',
        sub_tracks: [
          { position: 'A2a', title: 'One' },
          { position: 'A2b', title: 'Two' },
        ],
      },
    ]
    expect(tracksFromDiscogs(list).map((t) => [t.pos, t.title, t.artist])).toEqual([
      ['A1', 'Porch', 'Alice Feat. Bob'],
      ['A2a', 'One', null],
      ['A2b', 'Two', null],
    ])
  })
})

describe('looking up', () => {
  it('reads a pasted Discogs link', () => {
    const code = { kind: 'discogs', value: '77' }
    expect(readCode('https://www.discogs.com/release/77-The-Lanterns-Night-Garden')).toEqual(code)
    expect(readCode('https://www.discogs.com/de/release/77')).toEqual(code)
    expect(readCode('[r77]')).toEqual(code)
    expect(readCode('PL 003')).toEqual({ kind: 'catalog', value: 'PL 003' })
  })

  it('needs a token for a link, and leaves Discogs alone without one', async () => {
    const f = vi.fn((_url: string) => json({ releases: [] }))
    await expect(
      searchPressings({ kind: 'discogs', value: '77' }, 'vinyl', f as never),
    ).rejects.toBeInstanceOf(DiscogsNeeded)
    await searchPressings({ kind: 'catalog', value: 'PL 003' }, 'vinyl', f as never)
    expect(f.mock.calls.some(([url]) => url.includes('discogs'))).toBe(false)
  })

  it('drops near-miss catalog numbers and lists the chosen format first', async () => {
    await signIn()
    const f = vi.fn((_url: string, _init?: RequestInit) =>
      json({ results: [hit(1, 'PL-0035'), hit(2, 'pl003', 'CD'), hit(3, 'PL 003, PL 004')] }),
    )
    const { list } = await searchPressings(
      { kind: 'catalog', value: 'PL 003' },
      'vinyl',
      f as never,
    )
    expect(list.map((p) => p.discogsId)).toEqual([3, 2])
    expect(list[0]).toMatchObject({
      artist: 'The Lanterns',
      title: 'Night Garden - Live',
      catalogNo: 'PL 003',
    })
    // The token travels in a header, never in the address.
    expect(f.mock.calls[0][0]).not.toContain(FAKE)
    expect(f.mock.calls[0][1]?.headers).toMatchObject({ Authorization: `Discogs token=${FAKE}` })
  })

  it('never sends the token to the backup, and says when Discogs refused it', async () => {
    await signIn()
    const f = vi.fn((url: string, _init?: RequestInit) =>
      url.includes('discogs')
        ? json({}, 401)
        : json({ releases: [{ id: 'm', title: 'Night Garden', 'artist-credit': [] }] }),
    )
    const code = { kind: 'catalog', value: 'PL 003' } as const
    const found = await searchPressings(code, 'vinyl', f as never)
    expect(found.rejected).toBe(true)
    const others = f.mock.calls.filter(([url]) => !url.includes('discogs'))
    expect(others.length).toBeGreaterThan(0)
    expect(JSON.stringify(others)).not.toContain(FAKE)
  })

  it('a busy Discogs and an empty backup is "try again", not "not found"', async () => {
    await signIn()
    const f = (url: string) => (url.includes('discogs') ? json({}, 429) : json({ releases: [] }))
    await expect(
      searchPressings({ kind: 'catalog', value: 'PL 003' }, 'vinyl', f as never),
    ).rejects.toThrow('429')
  })

  it('completes the chosen result, or keeps what it had', async () => {
    await signIn()
    const { list } = await searchPressings({ kind: 'catalog', value: 'PL 003' }, 'vinyl', (() =>
      json({ results: [hit(77, 'PL 003')] })) as never)
    expect((await completePressing(list[0], (() => json(release)) as never)).tracks).toHaveLength(1)
    expect(await completePressing(list[0], (() => json({}, 500)) as never)).toBe(list[0])
    expect(await masterYear(5, (() => json({ year: 1972 })) as never)).toBe(1972)
    expect(await masterYear(5, (() => json({}, 500)) as never)).toBeNull()
  })
})
