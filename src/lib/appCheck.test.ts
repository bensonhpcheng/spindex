import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { initializeApp } from 'firebase/app'
import { PatientProvider, startAppCheck } from './appCheck'

const app = initializeApp({ projectId: 'x', appId: 'x', apiKey: 'x' }, 'app-check-test')
const scripts = () => [...document.querySelectorAll<HTMLScriptElement>('script[src*="recaptcha"]')]

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  document.head.innerHTML = ''
})

it('stays off anywhere but the live site', () => {
  startAppCheck(app, 'localhost')
  expect(scripts()).toHaveLength(0)
})

it('gives up quickly when Google’s script is blocked, then tries it again later', async () => {
  const provider = new PatientProvider('key')
  // The SDK sets its own state up first; this stands in for that.
  const sdk = Object.getPrototypeOf(PatientProvider.prototype) as {
    initialize: () => void
    getToken: () => Promise<unknown>
  }
  vi.spyOn(sdk, 'initialize').mockImplementation(() => {
    const s = document.createElement('script')
    s.setAttribute('src', 'https://www.google.com/recaptcha/enterprise.js?render=explicit')
    s.type = 'text/plain'
    document.head.append(s)
  })
  vi.spyOn(sdk, 'getToken').mockReturnValue(new Promise(() => undefined))
  provider.initialize(app)

  const slow = expect(provider.getToken()).rejects.toThrow('did not answer')
  await vi.advanceTimersByTimeAsync(4000)
  await slow
  // The next one to ask doesn't wait all over again.
  await expect(provider.getToken()).rejects.toThrow('did not answer')
  await vi.advanceTimersByTimeAsync(31_000)

  const blocked = expect(provider.getToken()).rejects.toThrow('could not be loaded')
  scripts()[0].dispatchEvent(new Event('error'))
  await blocked
  await expect(provider.getToken()).rejects.toThrow('could not be loaded')
  expect(scripts()).toHaveLength(0)

  await vi.advanceTimersByTimeAsync(31_000)
  void provider.getToken().catch(() => undefined)
  expect(scripts()).toHaveLength(1)
})
