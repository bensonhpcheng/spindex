import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import Collection from './Collection'
import Import from './Import'
import RecordDetail from './RecordDetail'
import Members from './Members'
import SignIn from './SignIn'
import { canReload } from '../lib/updateHold'

vi.mock('../lib/firebase', () => ({ app: {}, auth: {}, db: {}, persistenceSupported: () => true }))
vi.mock('../lib/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1', isAnonymous: false }, accountId: 'u1' }),
}))
vi.mock('../lib/useMembers', () => ({
  useMembers: () => ({
    members: [
      { id: 'm1', name: 'Sam', color: '#e4572e' },
      { id: 'm2', name: 'Robin', color: '#2e86e4' },
    ],
    loading: false,
    error: null,
  }),
}))
vi.mock('../lib/wantsStore', () => ({ useWants: () => ({ wants: [], loading: false }) }))
const store = vi.hoisted(() => ({ records: [] as object[], imported: vi.fn() }))
vi.mock('../lib/recordsStore', () => ({
  useRecords: () => ({ records: store.records, loading: false, error: null }),
  importRecords: store.imported,
  deleteRecord: vi.fn(),
  setTracks: vi.fn(),
}))

const record = (id: string, artist: string, title: string, more = {}) => ({
  id,
  artist,
  title,
  year: 1971,
  format: 'vinyl',
  edition: 'standard',
  coverUrl: 'generated',
  ownerMemberId: 'm1',
  tracks: [],
  createdAt: null,
  ...more,
})

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/collection" element={<Collection />} />
        <Route path="/record/:id" element={<RecordDetail />} />
        <Route path="/import" element={<Import />} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  localStorage.clear()
  store.imported.mockClear()
  store.records = [
    record('r1', 'The Lanterns', 'Night Garden', { ownerMemberId: 'm2', variant: 'Green wax' }),
    record('r2', 'Robin Vale', 'Tides', { format: 'cd' }),
  ]
})

const onShelf = () =>
  screen
    .queryAllByRole('link')
    .map((a) => a.getAttribute('href'))
    .filter((h) => h?.startsWith('/record/r'))

it('shelf: finds a record by artist or title, and narrows to CDs', () => {
  open('/collection')
  expect(onShelf()).toHaveLength(2)
  const search = screen.getByLabelText('Search your collection')
  fireEvent.change(search, { target: { value: 'lantern' } })
  expect(onShelf()).toEqual(['/record/r1'])
  fireEvent.change(search, { target: { value: 'nothing like it' } })
  expect(onShelf()).toEqual([])
  fireEvent.change(search, { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'CD' }))
  expect(onShelf()).toEqual(['/record/r2'])
})

it('record: shows whose copy it is and its details', () => {
  open('/record/r1')
  expect(screen.getByRole('heading', { name: /Night Garden/ })).toBeInTheDocument()
  expect(screen.getByText('Green wax')).toBeInTheDocument()
  expect(within(screen.getByText('Owner').parentElement!).getByText('Robin')).toBeInTheDocument()
})

it('record: says so when it is gone', () => {
  open('/record/nope')
  expect(screen.queryByText('Night Garden')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /shelf/i })).toBeInTheDocument()
})

it('import: previews the sheet, leaves out what is owned, and saves the rest', () => {
  open('/import')
  fireEvent.change(screen.getByPlaceholderText(/paste your sheet/), {
    target: {
      value:
        'Artist\tAlbum\tOwner\nThe Lanterns\tNight Garden\tRobin\nHarbor\tLow Water\tRobin\nHarbor\tSlow Boat\t',
    },
  })
  expect(screen.getByText('Low Water')).toBeInTheDocument()
  expect(store.imported).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /^(Import|Add) 2/ }))
  const [, rows] = store.imported.mock.calls[0] as [
    string,
    { input: { title: string; ownerMemberId: string } }[],
  ]
  expect(rows.map((r) => [r.input.title, r.input.ownerMemberId])).toEqual([
    ['Low Water', 'm2'],
    ['Slow Boat', 'm1'],
  ])
})

it('an update waits for a half-typed sign-in or rename, even after tapping elsewhere', () => {
  const signIn = render(<SignIn />)
  expect(canReload()).toBe(true)
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'sam@' } })
  expect(document.activeElement).toBe(document.body)
  expect(canReload()).toBe(false)
  signIn.unmount()
  expect(canReload()).toBe(true)

  render(
    <MemoryRouter>
      <Members />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getAllByRole('button', { name: 'Rename' })[0])
  expect(canReload()).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(canReload()).toBe(true)
})
