import { afterEach, expect, it, vi } from 'vitest'
import { holdUpdate, resetUpdateHolds } from './updateHold'

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))
const { checkForUpdate, reloadWhenSafe, resetUpdateReload, startUpdates } = await import('./pwa')
const { registerSW } = await import('virtual:pwa-register')

const reply = (body: unknown, ok = true) =>
  (() => Promise.resolve({ ok, json: async () => body } as Response)) as typeof fetch

afterEach(() => {
  resetUpdateHolds()
  resetUpdateReload()
  document.body.innerHTML = ''
  vi.mocked(registerSW).mockClear()
})

it('says "latest" only when the published version is this one (ADR-058)', async () => {
  expect(await checkForUpdate(reply({ version: 'abc1234' }), 'abc1234')).toEqual({ kind: 'latest' })
  expect(await checkForUpdate(reply({ version: 'def5678' }), 'abc1234')).toEqual({
    kind: 'newer',
    version: 'def5678',
  })
})

it('admits when it cannot tell', async () => {
  const offline = (() => Promise.reject(new Error('offline'))) as typeof fetch
  for (const f of [offline, reply({}, false), reply({}), reply({ version: 5 })])
    expect(await checkForUpdate(f, 'abc1234')).toEqual({ kind: 'unknown' })
})

it('reloads for an update when no form is being filled in', () => {
  const reload = vi.fn()
  reloadWhenSafe(reload)
  expect(reload).toHaveBeenCalledOnce()
})

it('does not reload while a form is dirty, then reloads once it is clean (L1)', () => {
  const reload = vi.fn()
  const release = holdUpdate()
  reloadWhenSafe(reload)
  expect(reload).not.toHaveBeenCalled()
  release()
  expect(reload).toHaveBeenCalledOnce()
})

it('asks the service worker to register with a deferred reload', () => {
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true })
  startUpdates()
  expect(registerSW).toHaveBeenCalledWith(
    expect.objectContaining({ immediate: true, onNeedReload: expect.any(Function) }),
  )
})
