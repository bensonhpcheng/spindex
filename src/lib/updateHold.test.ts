import { afterEach, expect, it } from 'vitest'
import { formIsBusy, holdUpdate, resetUpdateHolds } from './updateHold'

afterEach(() => {
  resetUpdateHolds()
  document.body.innerHTML = ''
})

it('is idle on a page with no form', () => {
  document.body.innerHTML = '<p>Shelf</p>'
  expect(formIsBusy()).toBe(false)
})

it('is busy while a field is focused, even before anything is typed', () => {
  document.body.innerHTML = '<input aria-label="Artist" />'
  const input = document.querySelector('input')!
  input.focus()
  expect(formIsBusy()).toBe(true)
  input.blur()
  expect(formIsBusy()).toBe(false)
})

it('is busy while a field differs from its default', () => {
  document.body.innerHTML = '<input aria-label="Artist" value="Nina" />'
  const input = document.querySelector('input')!
  input.value = 'Nina Simone'
  expect(formIsBusy()).toBe(true)
})

it('is busy while a page holds the update', () => {
  const release = holdUpdate()
  expect(formIsBusy()).toBe(true)
  release()
  expect(formIsBusy()).toBe(false)
})
