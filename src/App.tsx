import { Link, NavLink, Route, Routes, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './lib/AuthContext'
import Home from './pages/Home'
import Collection from './pages/Collection'
import Members from './pages/Members'
import SignIn from './pages/SignIn'
import RecordDetail from './pages/RecordDetail'
import RecordEditor from './pages/RecordEditor'
import Import from './pages/Import'
import Covers from './pages/Covers'
import BuyNext from './pages/BuyNext'
import Spin from './pages/Spin'
import Join from './pages/Join'
import Add from './pages/Add'
import Stack from './pages/Stack'
import Stats from './pages/Stats'
import Year from './pages/Year'
import Privacy from './pages/Privacy'
import Store from './pages/Store'
import NowPlaying from './pages/NowPlaying'
import AutoCovers from './components/AutoCovers'
import StatusBanner from './components/StatusBanner'
import SyncNotice from './components/SyncNotice'
import BackupNudge from './components/BackupNudge'
import Icon, { Logo } from './components/Icon'
import type { IconName } from './components/Icon'

/** ADR-057: each tab answers one question. `on` also lights it for the pages beneath it. */
const TABS: { to: string; label: string; icon: IconName; on: RegExp }[] = [
  { to: '/', label: 'Home', icon: 'home', on: /^\/$/ },
  {
    to: '/collection',
    label: 'Shelf',
    icon: 'shelf',
    on: /^\/(collection|stats|year|record\/(?!new$))/,
  },
  { to: '/add', label: 'Add', icon: 'plus', on: /^\/(add|import|record\/new$)/ },
  { to: '/spin', label: 'Spin', icon: 'disc', on: /^\/spin/ },
  { to: '/buy', label: 'Buy', icon: 'heart', on: /^\/(buy|store)/ },
]

export default function App() {
  const { user, loading } = useAuth()
  const { pathname } = useLocation()

  return (
    <div className="app">
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main')?.focus()
        }}
      >
        Skip to content
      </a>
      <header className="topbar">
        <h1 className="brand">
          <Logo />
          Spindex
        </h1>
        {user && (
          <NavLink to="/members" className="gear" aria-label="Settings" title="Settings">
            <Icon name="settings" size={22} />
          </NavLink>
        )}
      </header>
      {/* ADR-057: outside the header, whose blur would otherwise pin a fixed bar to it. */}
      {user && (
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className={t.on.test(pathname) ? 'active' : undefined}
              aria-current={t.on.test(pathname) ? 'page' : undefined}
            >
              <Icon name={t.icon} size={t.to === '/add' ? 26 : 22} />
              <span>{t.label}</span>
            </Link>
          ))}
        </nav>
      )}

      {user && <StatusBanner />}
      {user && <SyncNotice />}
      {user && !loading && <BackupNudge />}

      <main id="main" tabIndex={-1}>
        {pathname === '/privacy' ? (
          <Privacy />
        ) : loading ? (
          <p className="muted">Loading…</p>
        ) : !user ? (
          <SignIn />
        ) : (
          <>
            <AutoCovers />
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/collection" element={<Collection />} />
              <Route path="/members" element={<Members />} />
              <Route path="/import" element={<Import />} />
              <Route path="/covers" element={<Covers />} />
              <Route path="/buy" element={<BuyNext />} />
              <Route path="/spin" element={<Spin />} />
              <Route path="/spin/:id" element={<NowPlaying />} />
              <Route path="/add" element={<Add />} />
              <Route path="/add/stack" element={<Stack />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/year/:year" element={<Year />} />
              <Route path="/store" element={<Store />} />
              <Route path="/join/:accountId/:code" element={<Join />} />
              <Route path="/listening" element={<Navigate to="/buy" replace />} />
              <Route path="/record/new" element={<RecordEditor />} />
              <Route path="/record/:id" element={<RecordDetail />} />
              <Route path="/record/:id/edit" element={<RecordEditor />} />
            </Routes>
          </>
        )}
      </main>

      <footer>
        <p>
          <Link to="/privacy">Your privacy</Link>
        </p>
        <small>
          Album search and covers from Apple Music and the Cover Art Archive (MusicBrainz). Spindex
          is not affiliated with either. This application uses Discogs&rsquo; API but is not
          affiliated with, sponsored or endorsed by Discogs. &lsquo;Discogs&rsquo; is a trademark of
          Zink Media, LLC. Spindex isn&rsquo;t affiliated with Spotify. This site is protected by
          reCAPTCHA and the Google <a href="https://policies.google.com/privacy">Privacy Policy</a>{' '}
          and <a href="https://policies.google.com/terms">Terms of Service</a> apply.
        </small>
      </footer>
    </div>
  )
}
