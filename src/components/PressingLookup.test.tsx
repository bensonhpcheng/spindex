import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import PressingLookup from './PressingLookup'

afterEach(() => vi.unstubAllGlobals())

function setup(reply: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(reply))
  const onPick = vi.fn()
  const onManual = vi.fn()
  const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
  render(
    <form onSubmit={onSubmit}>
      <PressingLookup format="vinyl" onPick={onPick} onManual={onManual} />
    </form>,
  )
  const box = screen.getByLabelText('Catalog number, barcode or Discogs link')
  fireEvent.change(box, { target: { value: 'H 1' } })
  fireEvent.keyDown(box, { key: 'Enter' })
  return { onPick, onManual, onSubmit }
}
const json = (body: unknown, ok = true) =>
  Promise.resolve({ ok, status: 200, json: async () => body } as Response)
const release = (id: string) => ({
  id,
  title: `Album ${id}`,
  'label-info': [{ 'catalog-number': 'H-1' }],
})

it('several pressings are offered, and the chosen one is used', async () => {
  const { onPick, onSubmit } = setup(() => json({ releases: [release('a'), release('b')] }))
  expect(await screen.findByText('Album b')).toBeInTheDocument()
  fireEvent.click(screen.getAllByRole('button', { name: /^This is mine/ })[1])
  expect(onPick).toHaveBeenCalledWith(
    expect.objectContaining({ releaseId: 'b' }),
    expect.any(String),
  )
  expect(onSubmit).not.toHaveBeenCalled()
})

it('no match leads to manual entry', async () => {
  const { onManual } = setup(() => json({ releases: [] }))
  expect(await screen.findByText(/Nothing listed under “H 1”/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('enter it manually'))
  expect(onManual).toHaveBeenCalled()
})

it('a refused search says so and can be retried', async () => {
  setup(() => json({}, false))
  expect(await screen.findByText('Try again')).toBeInTheDocument()
})
