import { describe, expect, it, vi } from 'vitest'
import {
  findTracklist,
  groupTracks,
  isVarious,
  parseTracklist,
  tracklistText,
  tracksFromMusicBrainz,
} from './tracklist'
import { filterRecords, matchingTrack } from './records'

const json = (body: unknown, ok = true) =>
  ({ ok, status: ok ? 200 : 503, json: async () => body }) as Response

describe('parseTracklist (typing it in)', () => {
  it('reads sides, numbering, durations and per-track artists on a compilation', () => {
    const text = `Side A
1. Jimi Hendrix – Purple Haze 2:51
Janis Joplin - Piece of My Heart (4:15)
Side B
B1 U2 – One`
    expect(parseTracklist(text, true)).toEqual([
      { pos: 'A1', title: 'Purple Haze', artist: 'Jimi Hendrix', ms: 171_000 },
      { pos: 'A2', title: 'Piece of My Heart', artist: 'Janis Joplin', ms: 255_000 },
      { pos: 'B1', title: 'One', artist: 'U2', ms: null },
    ])
  })

  it('keeps dashes in titles on a single-artist album', () => {
    expect(parseTracklist('1 Hotel California - 2013 Remaster', false)[0]).toEqual({
      pos: '1',
      title: 'Hotel California - 2013 Remaster',
      artist: null,
      ms: null,
    })
  })

  it('reads back what it writes', () => {
    const tracks = parseTracklist(
      'A1 Jimi Hendrix – Purple Haze 2:51\nB1 Santana – Soul Sacrifice',
      true,
    )
    expect(parseTracklist(tracklistText(tracks, true), true)).toEqual(tracks)
  })

  it('groups by side', () => {
    const groups = groupTracks(parseTracklist('A1 x\nA2 y\nB1 z', false))
    expect(groups.map((g) => [g.label, g.tracks.length])).toEqual([
      ['Side A', 2],
      ['Side B', 1],
    ])
  })
})

describe('various artists', () => {
  it('recognises the usual spellings', () => {
    expect(isVarious('Various Artists')).toBe(true)
    expect(isVarious('V.A.')).toBe(true)
    expect(isVarious('Various')).toBe(true)
    expect(isVarious('Eagles')).toBe(false)
  })

  it('search finds a compilation by an artist on one of its tracks', () => {
    const records = [
      {
        artist: 'Various Artists',
        title: 'Woodstock Mixtape',
        tracks: [{ pos: 'A1', title: 'Purple Haze', artist: 'Jimi Hendrix', ms: null }],
      },
      { artist: 'Eagles', title: 'Hotel California', tracks: null },
    ]
    expect(filterRecords(records, 'hendrix').map((r) => r.title)).toEqual(['Woodstock Mixtape'])
    expect(matchingTrack(records[0], 'purple haze')?.title).toBe('Purple Haze')
    expect(matchingTrack(records[0], 'woodstock')).toBeNull()
  })
})

describe('finding a tracklist', () => {
  const mbRelease = {
    id: 'rel-1',
    title: 'Woodstock Mixtape',
    'artist-credit': [{ name: 'Various Artists' }],
    media: [
      {
        position: 1,
        format: '12" Vinyl',
        tracks: [
          {
            number: 'A1',
            position: 1,
            title: 'Purple Haze',
            length: 171000,
            'artist-credit': [{ name: 'Jimi Hendrix' }],
          },
          {
            number: 'B1',
            position: 2,
            title: 'Soul Sacrifice',
            length: null,
            'artist-credit': [{ name: 'Santana' }],
          },
        ],
      },
    ],
  }

  it('keeps vinyl side numbers and per-track credits from MusicBrainz', () => {
    expect(tracksFromMusicBrainz(mbRelease)).toEqual([
      { pos: 'A1', title: 'Purple Haze', artist: 'Jimi Hendrix', ms: 171000 },
      { pos: 'B1', title: 'Soul Sacrifice', artist: 'Santana', ms: null },
    ])
  })

  it('drops the credit when it is the album artist, and numbers multi-disc CDs', () => {
    const tracks = tracksFromMusicBrainz({
      id: 'x',
      title: 'Live',
      'artist-credit': [{ name: 'Eagles' }],
      media: [
        {
          position: 1,
          tracks: [
            {
              number: '1',
              position: 1,
              title: 'Take It Easy',
              'artist-credit': [{ name: 'Eagles' }],
            },
          ],
        },
        { position: 2, tracks: [{ number: '1', position: 1, title: 'Desperado' }] },
      ],
    })
    expect(tracks.map((t) => [t.pos, t.artist])).toEqual([
      ['1-1', null],
      ['2-1', null],
    ])
  })

  it('searches MusicBrainz for the right format, then looks the release up', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(
        json({ releases: [{ id: 'rel-1', title: 'Woodstock Mixtape', score: 100 }] }),
      )
      .mockResolvedValueOnce(json(mbRelease))
    const tracks = await findTracklist(
      'Various Artists',
      'Woodstock Mixtape',
      'vinyl',
      f,
      async () => {},
    )
    expect(tracks?.[0].pos).toBe('A1')
    expect(decodeURIComponent(f.mock.calls[0][0])).toContain('format:vinyl')
    expect(f.mock.calls[1][0]).toContain('/release/rel-1?')
  })

  it('falls back to iTunes when MusicBrainz has nothing', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ releases: [] }))
      .mockResolvedValueOnce(
        json({
          results: [
            {
              collectionId: 9,
              collectionName: 'Hotel California (Remastered)',
              artistName: 'Eagles',
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        json({
          results: [
            { wrapperType: 'collection', collectionId: 9 },
            {
              wrapperType: 'track',
              trackName: 'New Kid in Town',
              trackNumber: 2,
              artistName: 'Eagles',
              trackTimeMillis: 304000,
            },
            {
              wrapperType: 'track',
              trackName: 'Hotel California',
              trackNumber: 1,
              artistName: 'Eagles',
              trackTimeMillis: 391000,
            },
          ],
        }),
      )
    const tracks = await findTracklist('Eagles', 'Hotel California', 'cd', f, async () => {})
    expect(tracks?.map((t) => [t.pos, t.title, t.artist])).toEqual([
      ['1', 'Hotel California', null],
      ['2', 'New Kid in Town', null],
    ])
  })

  it('returns null when nobody knows the album, or the network fails', async () => {
    const f = vi.fn().mockResolvedValue(json({}, false))
    expect(await findTracklist('Nobody', 'Nothing', 'vinyl', f, async () => {})).toBeNull()
  })
})
