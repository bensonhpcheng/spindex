import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./firebase', () => ({ db: {}, auth: {} }))
import { discogsLogin, keepDiscogs } from './discogs'
import { applyServices } from './services'
import { spotifyClientId } from './spotifyApi'

beforeEach(() => localStorage.clear())

it('takes over the login from another device, and lets go when it is disconnected there', () => {
  applyServices({ discogsToken: 'abc', discogsUsername: 'sam' })
  expect(discogsLogin()).toEqual({ token: 'abc', username: 'sam', everywhere: true })
  applyServices({})
  expect(discogsLogin()).toBeNull()
})

it('leaves a login made for this device only alone', () => {
  keepDiscogs({ token: 'local', username: 'sam' })
  applyServices({})
  expect(discogsLogin()?.token).toBe('local')
})

it('fills in the Spotify app ID, but never replaces one', () => {
  applyServices({ spotifyClientId: 'a'.repeat(32) })
  expect(spotifyClientId()).toBe('a'.repeat(32))
  applyServices({ spotifyClientId: 'b'.repeat(32) })
  expect(spotifyClientId()).toBe('a'.repeat(32))
})
