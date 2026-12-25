import { act, fireEvent, render, screen } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { reportSyncError } from './lib/syncErrors'

// Firebase is mocked wholesale: the smoke test must not need real credentials,
// a network connection, or IndexedDB.
vi.mock('./lib/firebase', () => ({
  app: {},
  auth: {},
  db: {},
  persistenceSupported: () => true,
}))

const authState = vi.hoisted(() => ({
  current: {
    user: null as { uid: string; displayName: string | null; isAnonymous?: boolean } | null,
    loading: false,
    error: null as string | null,
    signInWithGoogle: vi.fn(),
    signInWithEmail: vi.fn(),
    registerWithEmail: vi.fn(),
    signOut: vi.fn(),
    linkGoogle: vi.fn(),
  },
}))

vi.mock('./lib/AuthContext', () => ({
  useAuth: () => authState.current,
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}))

const recordsState = vi.hoisted(() => ({ records: [] as object[] }))
const three = () =>
  ['1', '2', '3'].map((id) => ({
    id,
    artist: `Artist ${id}`,
    title: `Title ${id}`,
    year: null,
    coverUrl: null,
    ownerMemberId: 'm1',
    createdAt: null,
  }))

vi.mock('./lib/recordsStore', () => ({
  useRecords: () => ({ records: recordsState.records, loading: false, error: null }),
  addRecord: vi.fn(),
  updateRecord: vi.fn(),
  deleteRecord: vi.fn(),
}))

vi.mock('./lib/listeningStore', () => ({
  useListening: () => ({ docs: [], loading: false }),
  saveListening: vi.fn(),
  dismissInsight: vi.fn(),
}))

vi.mock('./lib/useMembers', () => ({
  useMembers: () => ({ members: [], loading: false, error: null }),
}))

function renderApp() {
  return render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
}

describe('App shell', () => {
  beforeEach(() => {
    authState.current.user = null
    authState.current.loading = false
    recordsState.records = []
    localStorage.clear()
  })

  it('credits the sources it actually uses', () => {
    renderApp()
    expect(screen.getByText(/Apple Music and the Cover Art Archive/i)).toBeInTheDocument()
  })

  it('shows the sign-in screen when signed out', () => {
    renderApp()
    expect(screen.getByRole('heading', { name: 'Sign in', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Shelf' })).not.toBeInTheDocument()
  })

  it('shows the app navigation when signed in', () => {
    authState.current.user = { uid: 'alice-uid', displayName: 'Alice' }
    renderApp()
    expect(screen.getByRole('heading', { name: 'Spindex', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Shelf' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument()
    // ADR-057: signing out lives in Settings, away from the tabs.
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
  })

  it('does not flash the sign-in screen while auth is resolving', () => {
    authState.current.loading = true
    renderApp()
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  it('nudges a silent account to back up once it has a few records', () => {
    authState.current.user = { uid: 'anon', displayName: null, isAnonymous: true }
    recordsState.records = three()
    renderApp()
    expect(screen.getByText(/only on this device/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    expect(screen.queryByText(/only on this device/i)).not.toBeInTheDocument()
  })

  it('does not nudge a Google-backed account', () => {
    authState.current.user = { uid: 'g', displayName: 'Alice', isAnonymous: false }
    recordsState.records = three()
    renderApp()
    expect(screen.queryByText(/only on this device/i)).not.toBeInTheDocument()
  })

  it('shows a refused save instead of hiding it', () => {
    authState.current.user = { uid: 'alice-uid', displayName: 'Alice' }
    renderApp()
    act(() => reportSyncError('Couldn’t save the record.'))
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t save the record.')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
