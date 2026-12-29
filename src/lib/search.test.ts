import { describe, expect, it } from 'vitest'
import { ownsAlbum } from './listening'
import { sameAct } from './records'
import { closeRecords, filterRecords, isArtistOnly } from './search'

const R = (artist: string, title: string, more = {}) => ({ artist, title, ...more })
const shelf = [
  R('The Beatles', "Sgt. Pepper's Lonely Hearts Club Band"),
  R('Simon & Garfunkel', 'Bridge Over Troubled Water'),
  R('Joni Mitchell', 'Blue', { label: 'Reprise MS 2038' }),
  R('Miles Davis', 'Kind of Blue'),
  R('AC/DC', 'Back in Black'),
  R('Fleetwood Mac', 'Rumours'),
  R('Guns N’ Roses', 'Appetite for Destruction'),
  R('Crosby, Stills, Nash & Young', 'Déjà Vu'),
  R('鄧麗君', '淡淡幽情'),
  R('Led Zeppelin', 'Led Zeppelin IV'),
  R('R.E.M.', 'Automatic for the People'),
  R('Creedence Clearwater Revival', 'Cosmo’s Factory', { catalogNo: '8402' }),
]
const found = (q: string) => filterRecords(shelf, q).map((r) => r.title)
const close = (q: string) => closeRecords(shelf, q).map((r) => r.title)

describe('search', () => {
  it.each([
    ['sgt peppers', "Sgt. Pepper's Lonely Hearts Club Band"],
    ['sergeant peppers', "Sgt. Pepper's Lonely Hearts Club Band"],
    ['simon and garfunkel', 'Bridge Over Troubled Water'],
    ['simon & garfunkel', 'Bridge Over Troubled Water'],
    ['acdc', 'Back in Black'],
    ['ac/dc', 'Back in Black'],
    ['ac dc', 'Back in Black'],
    ['guns and roses', 'Appetite for Destruction'],
    ["guns n' roses", 'Appetite for Destruction'],
    ['crosby stills nash and young', 'Déjà Vu'],
    ['淡淡', '淡淡幽情'],
    ['zeppelin 4', 'Led Zeppelin IV'],
    ['rem automatic', 'Automatic for the People'],
    ['cosmos factory', 'Cosmo’s Factory'],
    ['8402', 'Cosmo’s Factory'],
    ['ms2038', 'Blue'],
    ['MS 2038', 'Blue'],
    ['Reprise MS-2038', 'Blue'],
    ['miles davis, kind of blue', 'Kind of Blue'],
    ['joni mitchell - blue', 'Blue'],
  ])('finds "%s"', (q, title) => expect(found(q)).toEqual([title]))

  it('still says no to records that are not there', () => {
    for (const q of ['mitchell hejira', 'reprise', 'horses', 'beatles abbey road', '2039', '!!!'])
      expect([q, found(q), close(q)]).toEqual([q, [], []])
  })

  it('offers spelling slips and initials as a guess, never as a match', () => {
    for (const [q, title] of [
      ['rumors', 'Rumours'],
      ['led zepplin', 'Led Zeppelin IV'],
      ['beatels', "Sgt. Pepper's Lonely Hearts Club Band"],
      ['csny', 'Déjà Vu'],
    ])
      expect([q, found(q), close(q)]).toEqual([q, [], [title]])
  })

  it('knows an artist’s name is not an album', () => {
    expect(isArtistOnly(shelf[2], 'joni')).toBe(true)
    expect(isArtistOnly(shelf[2], 'joni blue')).toBe(false)
    expect(isArtistOnly(shelf[9], 'led zeppelin')).toBe(true)
    expect(isArtistOnly(R('Asia', 'Asia'), 'asia')).toBe(false)
  })
})

describe('owned under a longer name', () => {
  it('counts as owned', () => {
    const owned = [R('The Jimi Hendrix Experience', 'Are You Experienced')] as never
    expect(ownsAlbum(owned, 'Jimi Hendrix', 'Are You Experienced')).toBeTruthy()
    expect(ownsAlbum(owned, 'Jimi Hendrix', 'Band of Gypsys')).toBeUndefined()
  })
  it('keeps different acts apart', () => {
    expect(sameAct('Prince', 'Prince & The Revolution')).toBe(true)
    expect(sameAct('Prince', 'Prince Royce')).toBe(false)
    expect(sameAct('Queen', 'Queens of the Stone Age')).toBe(false)
    expect(sameAct('The Band', 'The Allman Brothers Band')).toBe(false)
  })
})
