import { expect, it, vi } from 'vitest'

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))
const { checkForUpdate } = await import('./pwa')

const reply = (body: unknown, ok = true) =>
  (() => Promise.resolve({ ok, json: async () => body } as Response)) as typeof fetch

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
