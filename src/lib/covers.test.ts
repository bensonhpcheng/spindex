import { describe, expect, it, vi } from 'vitest'
import { coreTitle, findCover, pickBest, searchItunes, upscaleArtwork } from './covers'
import type { AlbumMatch } from './covers'

const json = (body: unknown, ok = true) =>
  Promise.resolve({ ok, status: ok ? 200 : 503, json: () => Promise.resolve(body) } as Response)

const m = (artist: string, title: string): AlbumMatch => ({
  artist,
  title,
  year: null,
  coverUrl: `https://img/${title}`,
  source: 'itunes',
})

describe('upscaleArtwork', () => {
  it('asks for 600px art', () => {
    expect(upscaleArtwork('https://is1.mzstatic.com/a/b/100x100bb.jpg')).toBe(
      'https://is1.mzstatic.com/a/b/600x600bb.jpg',
    )
  })
})

describe('coreTitle', () => {
  it('drops edition noise', () => {
    expect(coreTitle('Abbey Road (Remastered 2019)')).toBe('abbey road')
    expect(coreTitle('Back to Black [Deluxe Edition]')).toBe('back to black')
  })
})

describe('pickBest', () => {
  it('prefers an exact title from the right artist', () => {
    const best = pickBest(
      [
        m('The Beatles', 'Abbey Road (Super Deluxe)'),
        m('Beatles Tribute Band', 'Abbey Road'),
        m('The Beatles', 'Abbey Road'),
      ],
      'The Beatles',
      'Abbey Road',
    )
    expect(best?.coverUrl).toBe('https://img/Abbey Road')
  })

  it('accepts an anniversary edition when the sheet names one', () => {
    const best = pickBest(
      [m('George Harrison', 'All Things Must Pass (50th Anniversary)')],
      'George Harrison',
      'All Things Must Pass 50th Anniversary',
    )
    expect(best).not.toBeNull()
  })

  it('rejects a different artist', () => {
    expect(pickBest([m('Asia Argento', 'Asia')], 'Asia', 'Asia')).toBeNull()
  })
})

describe('searchItunes', () => {
  it('maps results and skips incomplete ones', async () => {
    const f = vi.fn(() =>
      json({
        results: [
          {
            artistName: 'Laufey',
            collectionName: 'Bewitched',
            releaseDate: '2023-09-08T07:00:00Z',
            artworkUrl100: 'https://x/100x100bb.jpg',
          },
          { artistName: 'No Art', collectionName: 'Missing' },
        ],
      }),
    )
    const results = await searchItunes('laufey bewitched', 5, f as unknown as typeof fetch)
    expect(results).toEqual([
      {
        artist: 'Laufey',
        title: 'Bewitched',
        year: 2023,
        coverUrl: 'https://x/600x600bb.jpg',
        source: 'itunes',
      },
    ])
    expect(String((f.mock.calls[0] as unknown[])[0])).toContain('entity=album')
  })
})

describe('findCover', () => {
  it('falls back to MusicBrainz when iTunes has no match', async () => {
    const f = vi.fn((url: string) =>
      url.includes('itunes')
        ? json({ results: [] })
        : json({
            'release-groups': [
              {
                id: 'abc',
                title: 'Bridge of Sighs',
                'first-release-date': '1974-04',
                'artist-credit': [{ name: 'Robin Trower' }],
              },
            ],
          }),
    )
    const hit = await findCover(
      'Robin Trower',
      'Bridge of Sighs',
      f as unknown as typeof fetch,
      async () => true,
    )
    expect(hit).toMatchObject({
      source: 'musicbrainz',
      year: 1974,
      coverUrl: 'https://coverartarchive.org/release-group/abc/front-500',
    })
  })

  it('does not offer a Cover Art Archive link that fails to load', async () => {
    const f = vi.fn((url: string) =>
      url.includes('itunes')
        ? json({ results: [] })
        : json({
            'release-groups': [
              { id: 'noart', title: 'Rare LP', 'artist-credit': [{ name: 'Obscure Band' }] },
            ],
          }),
    )
    const hit = await findCover(
      'Obscure Band',
      'Rare LP',
      f as unknown as typeof fetch,
      async () => false,
    )
    expect(hit).toBeNull()
  })

  it('returns null rather than throwing when both sources fail', async () => {
    const f = vi.fn(() => json({}, false))
    expect(await findCover('X', 'Y', f as unknown as typeof fetch)).toBeNull()
  })
})
