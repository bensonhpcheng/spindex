import { describe, expect, it } from 'vitest'
import { playTotals, recentRepeat, recentlyPlayed, spinRack, timesLabel } from './spins'

const at = (ms: number) => ({ toMillis: () => ms })
const NOW = 1_800_000_000_000
const rec = (artist: string, title: string, playCount?: number, lastMs?: number) => ({
  artist,
  title,
  year: null,
  createdAt: null,
  playCount,
  lastPlayedAt: lastMs === undefined ? null : at(lastMs),
})

describe('Now Spinning helpers', () => {
  it('catches a double tap within 20 minutes, not after', () => {
    expect(recentRepeat(rec('A', 'B', 1, NOW - 5 * 60_000), NOW)).toBe(5)
    expect(recentRepeat(rec('A', 'B', 1, NOW - 25 * 60_000), NOW)).toBeNull()
    expect(recentRepeat(rec('A', 'B'), NOW)).toBeNull()
  })

  it('lists recently played first and skips never-played records', () => {
    const records = [
      rec('A', 'old', 1, NOW - 9e6),
      rec('B', 'never'),
      rec('C', 'new', 2, NOW - 1e3),
    ]
    expect(recentlyPlayed(records).map((r) => r.title)).toEqual(['new', 'old'])
  })

  it('files the rack by artist, ignoring "The", and searches', () => {
    const records = [
      rec('The Beatles', 'Abbey Road'),
      rec('Asia', 'Asia'),
      rec('Cream', 'Wheels of Fire'),
    ]
    expect(spinRack(records, '').map((r) => r.artist)).toEqual(['Asia', 'The Beatles', 'Cream'])
    expect(spinRack(records, 'abbey').map((r) => r.title)).toEqual(['Abbey Road'])
  })

  it('totals lifetime plays', () => {
    expect(playTotals([rec('A', 'x', 3), rec('B', 'y'), rec('C', 'z', 1)])).toEqual({
      plays: 4,
      played: 2,
      neverPlayed: 1,
    })
    expect(timesLabel(0)).toBe('Not played yet')
    expect(timesLabel(1)).toBe('Played once')
    expect(timesLabel(4)).toBe('Played 4 times')
  })
})
