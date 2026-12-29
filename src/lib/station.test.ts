import { beforeEach, expect, it } from 'vitest'
import { isPutAway, trackAt } from './spins'
import { newestPlay, openStation } from './station'

const at = (n: number) => ({ toMillis: () => n }) as never
const track = (ms: number | null) => ({ pos: 'A1', title: 'x', artist: null, ms })
const MIN = 60_000

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/#/')
})

it('works out the track from the lengths, or says it can’t', () => {
  const side = [track(3 * MIN), track(4 * MIN)]
  expect([0, 3 * MIN - 1, 3 * MIN, 7 * MIN].map((e) => trackAt(side, e))).toEqual([0, 0, 1, -1])
  expect(trackAt([track(MIN), track(null), track(MIN)], 2 * MIN)).toBe(-1)
})

it('goes back to the records once one has clearly been put away', () => {
  expect(isPutAway(-9 * MIN, 0, false)).toBe(false)
  expect(isPutAway(-11 * MIN, 0, false)).toBe(true)
  expect(isPutAway(-11 * MIN, 0, true)).toBe(false) // still to be flipped
  expect(isPutAway(null, 91 * MIN, false)).toBe(true)
})

it('follows only a play recent enough to still be on', () => {
  const records = [
    { id: 'a', lastPlayedAt: at(1000) },
    { id: 'b', lastPlayedAt: at(5000) },
    { id: 'c', lastPlayedAt: null },
  ]
  expect(newestPlay(records, 6000)).toEqual({ id: 'b', at: 5000 })
  expect(newestPlay(records, 5000 + 21 * MIN)).toBeNull()
})

it('opens on the records only on the station, and never over another page', () => {
  openStation()
  expect(window.location.hash).toBe('#/')
  localStorage.setItem('spindex.station', '1')
  openStation()
  expect(window.location.hash).toBe('#/spin')
  window.history.replaceState(null, '', '/#/members')
  openStation()
  expect(window.location.hash).toBe('#/members')
})
