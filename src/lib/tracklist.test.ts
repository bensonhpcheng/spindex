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

  it('does not attach a sequel’s tracks to the first album', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(
        json({ releases: [{ id: 'ii', title: 'Led Zeppelin II', score: 100 }] }),
      )
      .mockResolvedValueOnce(json({ results: [] }))
    expect(await findTracklist('Led Zeppelin', 'Led Zeppelin', 'vinyl', f, async () => {})).toBeNull()
    expect(f.mock.calls.some(([url]) => String(url).includes('/release/ii'))).toBe(false)
  })
})

describe('pasted tracklists (Discogs and friends)', () => {
  it('reads editor line numbers, quoted side words and curly-quoted titles', () => {
    const text = `1 "Side One"
2 Jefferson Airplane – “Wooden Ships”
3 "Side Two"
4 Ten Years After – “Help Me
5 The Who – “Summertime Blues”
6 "Side Three"
7 The Butterfield Blues Band – “Born Under A Bad Sign”
8 Joe Cocker – “Something To Say”
9 "Side Four"
10 Arlo Guthrie – “Wheel Of Fortune”
11 Ravi Shankar – “Raga Manj Kmahaj”`
    const expected = [
      ['A1', 'Jefferson Airplane', 'Wooden Ships'],
      ['B1', 'Ten Years After', 'Help Me'],
      ['B2', 'The Who', 'Summertime Blues'],
      ['C1', 'The Butterfield Blues Band', 'Born Under A Bad Sign'],
      ['C2', 'Joe Cocker', 'Something To Say'],
      ['D1', 'Arlo Guthrie', 'Wheel Of Fortune'],
      ['D2', 'Ravi Shankar', 'Raga Manj Kmahaj'],
    ]
    for (const various of [true, false]) {
      expect(parseTracklist(text, various).map((t) => [t.pos, t.artist, t.title])).toEqual(expected)
    }
  })

  it('reads a Discogs copy: one cell per line, wrapped artists, Artist– Title, (12)', () => {
    const text = `A1
Bishop Lamont, Maker–
Green and Money (Good Woman Remix)
4:00
A2
Eamon–
Good News
2:34
C3
Benny Sings, Cola Boyy, Mocky, Marc
Rebillet–
Beat 100
2:31
C5
Family Tree (12)–
Come And Get Your Love
3:44
Written-By – Lolly Vegas
D5
World Quake Band*–
Love Dub
5:11`
    expect(parseTracklist(text, true)).toEqual([
      {
        pos: 'A1',
        artist: 'Bishop Lamont, Maker',
        title: 'Green and Money (Good Woman Remix)',
        ms: 240_000,
      },
      { pos: 'A2', artist: 'Eamon', title: 'Good News', ms: 154_000 },
      {
        pos: 'C3',
        artist: 'Benny Sings, Cola Boyy, Mocky, Marc Rebillet',
        title: 'Beat 100',
        ms: 151_000,
      },
      { pos: 'C5', artist: 'Family Tree', title: 'Come And Get Your Love', ms: 224_000 },
      { pos: 'D5', artist: 'World Quake Band', title: 'Love Dub', ms: 311_000 },
    ])
  })

  it('reads a Discogs copy pasted as one tab-separated row per track', () => {
    const text =
      'A1\tBishop Lamont, Maker–\tGreen and Money\t4:00\nB1\tSplit Decision Band–\tNight Dancer\t3:49'
    expect(parseTracklist(text, true).map((t) => [t.pos, t.artist, t.title, t.ms])).toEqual([
      ['A1', 'Bishop Lamont, Maker', 'Green and Money', 240_000],
      ['B1', 'Split Decision Band', 'Night Dancer', 229_000],
    ])
  })

  it('CD discs and Discogs CD positions', () => {
    const t = parseTracklist('Disc 2\n1. Intro\n2. Outro\nCD3-1 Encore', false)
    expect(t.map((x) => x.pos)).toEqual(['2-1', '2-2', '3-1'])
  })
})

describe('a real Discogs copy, with links (ADR-053)', () => {
  it('keeps the names, drops the links', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const text = readFileSync(resolve(process.cwd(), 'src/lib/fixtures/discogs-paste.txt'), 'utf8')
    for (const various of [true, false]) {
      expect(parseTracklist(text, various).map((t) => [t.pos, t.artist, t.title, t.ms])).toEqual([
        ['A1', 'Bishop Lamont, Maker', 'Green and Money (Good Woman Remix)', 240_000],
        ['A2', 'Eamon', 'Good News', 154_000],
        ['A3', 'Karl Hector & The Malcouns', 'Omebele (Makossa)', 280_000],
        ['B3', "L'Trimm", 'Cars That Go Boom', 236_000],
        ['B5', "Roc 'C'", 'Oxstanding', 257_000],
        ['C3', 'Benny Sings, Cola Boyy, Mocky, Marc Rebillet', 'Beat 100', 151_000],
        ['C5', 'Family Tree', 'Come And Get Your Love', 224_000],
        ['D2', 'Karriem Riggins', 'Summer Madness S.A.', 125_000],
      ])
    }
  })
})
