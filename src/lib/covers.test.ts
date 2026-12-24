import { describe, expect, it, vi } from 'vitest'
import {
  coreTitle,
  findCover,
  pickBest,
  searchItunes,
  upscaleArtwork,
  variantWords,
} from './covers'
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

  it('a refused search is "try later", not "no cover" (ADR-052)', async () => {
    const f = vi.fn(() => json({}, false))
    await expect(findCover('X', 'Y', f as unknown as typeof fetch)).rejects.toThrow()
  })

  it('both sources answering with nothing is a real miss', async () => {
    const f = vi.fn((url: string) =>
      url.includes('itunes') ? json({ results: [] }) : json({ 'release-groups': [] }),
    )
    expect(await findCover('X', 'Y', f as unknown as typeof fetch)).toBeNull()
  })
})

describe('edition-aware covers (ADR-051)', () => {
  const m = (artist: string, title: string, coverUrl = title): AlbumMatch => ({
    artist,
    title,
    year: null,
    coverUrl,
    source: 'itunes',
  })
  const json = (body: unknown) => Promise.resolve({ ok: true, json: async () => body } as Response)

  it('a live record takes the live cover; a studio record never does', () => {
    const c = [m('Eagles', 'Hotel California (Live)'), m('Eagles', 'Hotel California')]
    expect(pickBest(c, 'Eagles', 'Hotel California', 'live')?.coverUrl).toBe(
      'Hotel California (Live)',
    )
    expect(pickBest(c.slice(0, 1), 'Eagles', 'Hotel California')).toBeNull()
  })

  it('a reissue prefers the remastered artwork', () => {
    const c = [m('Eagles', 'Desperado (Remastered)'), m('Eagles', 'Desperado (Deluxe)')]
    expect(pickBest(c, 'Eagles', 'Desperado', 'reissue')?.coverUrl).toBe('Desperado (Remastered)')
  })

  it('a shop exclusive finds its own pressing from the details, else the usual cover', async () => {
    const f = vi.fn((url: string) =>
      url.includes('/release/?')
        ? json({
            releases: [
              { id: 'std', title: 'Rumours', score: 100, disambiguation: '' },
              {
                id: 'rt',
                title: 'Rumours',
                score: 95,
                disambiguation: 'Rough Trade exclusive, green vinyl',
              },
            ],
          })
        : json({
            results: [
              {
                artistName: 'Fleetwood Mac',
                collectionName: 'Rumours',
                artworkUrl100: 'https://a/100x100bb.jpg',
              },
            ],
          }),
    )
    const want = {
      edition: 'exclusive' as const,
      variant: 'Rough Trade, green',
      format: 'vinyl' as const,
    }
    const hit = await findCover('Fleetwood Mac', 'Rumours', f as never, async () => true, want)
    expect(hit?.coverUrl).toBe('https://coverartarchive.org/release/rt/front-500')
    // The pressing has no artwork online: the album's usual cover instead.
    const usual = await findCover('Fleetwood Mac', 'Rumours', f as never, async () => false, want)
    expect(usual?.source).toBe('itunes')
  })

  it('ignores generic words when matching details', () => {
    expect(variantWords('Limited edition exclusive vinyl 180 gram')).toEqual([])
    expect(variantWords('Urban Outfitters exclusive, splatter')).toEqual([
      'urban',
      'outfitters',
      'splatter',
    ])
  })
})
