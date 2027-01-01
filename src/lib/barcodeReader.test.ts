import { beforeEach, expect, it, vi } from 'vitest'

const prepare = vi.hoisted(() => vi.fn())
vi.mock('zxing-wasm/reader', () => ({ prepareZXingModule: prepare, readBarcodes: vi.fn() }))

const ok = () => new Response(new ArrayBuffer(8))

beforeEach(() => {
  vi.resetModules()
  prepare.mockReset().mockResolvedValue({})
  vi.useFakeTimers()
})

it('tries again after a failed load instead of staying broken', async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError('Load failed'))
  vi.stubGlobal('fetch', fetch)
  const { loadReader } = await import('./barcodeReader')
  const first = expect(loadReader()).rejects.toThrow('TypeError: Load failed')
  await vi.runAllTimersAsync()
  await first
  expect(fetch).toHaveBeenCalledTimes(2)

  fetch.mockImplementation(async () => ok())
  await loadReader()
  await loadReader()
  expect(fetch).toHaveBeenCalledTimes(3) // kept once it works
})

it('starts over when the file arrived but the reader didn’t start', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ok()),
  )
  prepare.mockRejectedValueOnce(new Error('out of memory'))
  const { loadReader } = await import('./barcodeReader')
  await expect(loadReader()).rejects.toThrow('out of memory')
  await expect(loadReader()).resolves.toBeUndefined()
})
