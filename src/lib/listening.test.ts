import { describe, expect, it } from 'vitest'
import {
  buildInsights,
  hours,
  isWantedFile,
  ownsAlbum,
  parseExport,
  sameAlbumTitle,
  summarize,
  recommend,
  artistsToStart,
  artistDismissKey,
} from './listening'

const min = 60_000
// Same shapes as a real Spotify "Account data" export; the content is invented.
const history = [
  {
    endTime: '2025-12-21 10:00',
    artistName: 'Allman Brothers Band',
    trackName: 'Melissa',
    msPlayed: 4 * min,
  },
  {
    endTime: '2025-12-22 10:00',
    artistName: 'Allman Brothers Band',
    trackName: 'Blue Sky',
    msPlayed: 5 * min,
  },
  {
    endTime: '2026-01-02 10:00',
    artistName: 'Allman Brothers Band',
    trackName: 'Melissa',
    msPlayed: 4 * min,
  },
  {
    endTime: '2026-02-01 10:00',
    artistName: 'Eagles',
    trackName: 'Hotel California',
    msPlayed: 6 * min,
  },
  {
    endTime: '2026-02-02 10:00',
    artistName: 'Eagles',
    trackName: 'New Kid in Town',
    msPlayed: 5 * min,
  },
  {
    endTime: '2026-03-01 10:00',
    artistName: 'Viral Act',
    trackName: 'Big Single',
    msPlayed: 30 * min,
  },
  { endTime: '2026-03-02 10:00', artistName: 'Skipped', trackName: 'Skip', msPlayed: 10_000 },
  {
    endTime: '2026-12-21 01:45',
    artistName: 'No Library',
    trackName: 'Unknown',
    msPlayed: 3 * min,
  },
]
const library = {
  tracks: [
    { artist: 'Allman Brothers Band', album: 'Eat A Peach', track: 'Melissa', uri: 'x' },
    { artist: 'Allman Brothers Band', album: 'Eat A Peach', track: 'Blue Sky', uri: 'x' },
    {
      artist: 'Eagles',
      album: 'Hotel California (2013 Remaster)',
      track: 'Hotel California - 2013 Remaster',
      uri: 'x',
    },
    {
      artist: 'Eagles',
      album: 'Hotel California (2013 Remaster)',
      track: 'New Kid in Town',
      uri: 'x',
    },
    { artist: 'Viral Act', album: 'Big Single', track: 'Big Single', uri: 'x' },
  ],
  albums: [
    { artist: 'Supertramp', album: 'Breakfast In America', uri: 'x' },
    { artist: 'Eagles', album: 'Hotel California', uri: 'x' },
  ],
  shows: [{ name: 'A podcast' }],
}
const files = [
  { name: 'Spotify Account Data/StreamingHistory_music_0.json', text: JSON.stringify(history) },
  { name: 'Spotify Account Data/YourLibrary.json', text: JSON.stringify(library) },
  { name: 'Spotify Account Data/broken.json', text: '{not json' },
]
const shelf = [
  {
    id: 'r1',
    artist: 'The Eagles',
    title: 'Hotel California',
    year: 1976,
    coverUrl: null,
    ownerMemberId: 'a',
  },
  {
    id: 'r2',
    artist: 'The Allman Brothers Band',
    title: 'Enlightened Rogues',
    year: 1979,
    coverUrl: null,
    ownerMemberId: 'a',
  },
  { id: 'r3', artist: 'Asia', title: 'Asia', year: 1982, coverUrl: null, ownerMemberId: 'b' },
]

describe('isWantedFile', () => {
  it('reads only music history and the library', () => {
    expect(isWantedFile('Spotify Account Data/StreamingHistory_music_1.json')).toBe(true)
    expect(
      isWantedFile('Spotify Extended Streaming History/Streaming_History_Audio_2019-2021_0.json'),
    ).toBe(true)
    expect(isWantedFile('Spotify Account Data/YourLibrary.json')).toBe(true)
    for (const f of [
      'UserAddress.json',
      'Payments.json',
      'MessageData.json',
      'StreamingHistory_podcast_0.json',
      'SearchQueries.json',
    ])
      expect(isWantedFile(`Spotify Account Data/${f}`)).toBe(false)
  })
})

describe('summarize (account data)', () => {
  const summary = summarize(parseExport(files))

  it('ignores plays under 30 s and spans the period', () => {
    expect(summary.plays).toBe(7)
    expect(summary.periodStart).toBe('2025-12-21')
    expect(summary.periodEnd).toBe('2026-12-21')
    expect(summary.source).toBe('account-data')
  })

  it('recovers albums through liked songs, tolerating " - 2013 Remaster" on track names', () => {
    const peach = summary.albums.find((a) => a.album === 'Eat A Peach')
    expect(peach).toMatchObject({ ms: 13 * min, plays: 3, tracks: 2 })
    expect(summary.albums.find((a) => a.album.startsWith('Hotel California'))).toMatchObject({
      tracks: 2,
    })
    // "No Library" could not be tied to an album: 3 of 57 minutes.
    expect(summary.albumCoverage).toBeCloseTo(54 / 57, 2)
  })

  it('totals artists even when the album is unknown', () => {
    expect(summary.artists[0]).toMatchObject({ artist: 'Viral Act', ms: 30 * min })
    expect(summary.artists.find((a) => a.artist === 'No Library')).toBeTruthy()
  })
})

describe('parseExport (extended history)', () => {
  it('takes the album from each play and skips podcasts', () => {
    const parsed = parseExport([
      {
        name: 'Streaming_History_Audio_2020_0.json',
        text: JSON.stringify([
          {
            ts: '2020-01-01T00:00:00Z',
            ms_played: 200_000,
            master_metadata_track_name: 'Layla',
            master_metadata_album_artist_name: 'Derek & The Dominos',
            master_metadata_album_album_name: 'Layla And Other Assorted Love Songs',
          },
          {
            ts: '2020-01-02T00:00:00Z',
            ms_played: 900_000,
            master_metadata_track_name: null,
            episode_name: 'Podcast',
          },
        ]),
      },
    ])
    expect(parsed.source).toBe('extended')
    expect(parsed.plays).toHaveLength(1)
    expect(summarize(parsed).albums[0].album).toBe('Layla And Other Assorted Love Songs')
  })
})

describe('album matching', () => {
  it('treats edition suffixes as the same album, sequels as different', () => {
    expect(sameAlbumTitle('all things must pass 50th anniversary', 'all things must pass')).toBe(
      true,
    )
    expect(sameAlbumTitle('led zeppelin ii', 'led zeppelin')).toBe(false)
    expect(ownsAlbum(shelf, 'Eagles', 'Hotel California (2013 Remaster)')?.id).toBe('r1')
    expect(ownsAlbum(shelf, 'Allman Brothers Band', 'Eat A Peach')).toBeUndefined()
  })
})

describe('buildInsights', () => {
  const summary = summarize(parseExport(files))
  const insights = buildInsights(summary, shelf)

  it('suggests albums played a lot and not owned, marking artists already on the shelf', () => {
    expect(insights.onRepeat.map((a) => a.album)).toEqual(['Eat A Peach'])
    expect(insights.onRepeat[0].artistOnShelf).toBe(true)
  })

  it('skips one-song "albums" (a single on repeat is not an album you love)', () => {
    expect(insights.onRepeat.find((a) => a.album === 'Big Single')).toBeUndefined()
  })

  it('lists saved albums that are not on the shelf', () => {
    expect(insights.savedNotOwned.map((a) => a.album)).toEqual(['Breakfast In America'])
  })

  it('puts the least-played shelf records first', () => {
    expect(insights.shelf[0].record.id).toBe('r3')
    expect(insights.shelf.find((s) => s.record.id === 'r1')!.albumMs).toBe(11 * min)
  })

  it('respects dismissals', () => {
    const key = `allman brothers band\u0000eat a peach`
    expect(buildInsights(summary, shelf, [key]).onRepeat).toHaveLength(0)
  })
})

describe('hours', () => {
  it('formats', () => {
    expect(hours(4.4 * 3_600_000)).toBe('4.4 h')
    expect(hours(17.8 * 3_600_000)).toBe('18 h')
    expect(hours(5 * min)).toBe('5 min')
  })
})

describe('recommend (Buy next)', () => {
  const summary = summarize(parseExport(files))

  it('ranks unowned albums with reasons, and leaves out anything owned in any format', () => {
    const recs = recommend(summary, shelf)
    expect(recs.map((r) => r.album)).toEqual(['Eat A Peach', 'Breakfast In America'])
    expect(recs[0].reasons).toEqual(['13 min played', 'You own 1 by Allman Brothers Band'])
    expect(recs[1].reasons).toEqual(['Saved on Spotify'])
  })

  it('suggests a first record for loved artists with nothing on the shelf', () => {
    const start = artistsToStart(summary, shelf, [], 20 * min)
    expect(start).toEqual([{ artist: 'Viral Act', ms: 30 * min, album: 'Big Single' }])
    expect(artistsToStart(summary, shelf, [artistDismissKey('Viral Act')], 20 * min)).toEqual([])
  })
})
