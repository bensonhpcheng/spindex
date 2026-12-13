import { render, screen } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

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
    user: null as { uid: string; displayName: string | null } | null,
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

vi.mock('./lib/recordsStore', () => ({
  useRecords: () => ({ records: [], loading: false, error: null }),
  addRecord: vi.fn(),
  updateRecord: vi.fn(),
  deleteRecord: vi.fn(),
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
  })

  it('always renders the Discogs trademark notice', () => {
    renderApp()
    expect(screen.getByText(/trademark of Zink Media/i)).toBeInTheDocument()
  })

  it('shows the sign-in screen when signed out', () => {
    renderApp()
    expect(screen.getByRole('heading', { name: 'Sign in', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Collection' })).not.toBeInTheDocument()
  })

  it('shows the app navigation when signed in', () => {
    authState.current.user = { uid: 'alice-uid', displayName: 'Alice' }
    renderApp()
    expect(screen.getByRole('heading', { name: 'Spindex', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Collection' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('does not flash the sign-in screen while auth is resolving', () => {
    authState.current.loading = true
    renderApp()
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument()
  })
})
