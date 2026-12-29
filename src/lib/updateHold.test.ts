import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { canReload, holdUpdate, whenIdle } from './updateHold'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

it('waits for a form to close, and then for a quiet moment (ADR-064)', () => {
  const reload = vi.fn()
  const release = holdUpdate()
  whenIdle(reload)
  vi.advanceTimersByTime(60_000)
  expect(reload).not.toHaveBeenCalled()
  release()
  vi.advanceTimersByTime(2000)
  expect(reload).not.toHaveBeenCalled()
  vi.advanceTimersByTime(3000)
  expect(reload).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(60_000)
  expect(reload).toHaveBeenCalledOnce()
})

it('counts a field someone is typing in, and every open hold', () => {
  document.body.innerHTML = '<input />'
  document.querySelector('input')!.focus()
  expect(canReload()).toBe(false)
  document.querySelector('input')!.blur()
  const [a, b] = [holdUpdate(), holdUpdate()]
  a()
  a()
  expect(canReload()).toBe(false)
  b()
  expect(canReload()).toBe(true)
})
