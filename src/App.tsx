import { NavLink, Route, Routes, Navigate } from 'react-router-dom'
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
import AutoCovers from './components/AutoCovers'
import StatusBanner from './components/StatusBanner'
import SyncNotice from './components/SyncNotice'
import BackupNudge from './components/BackupNudge'
import { Logo } from './components/Icon'

export default function App() {
  const { user, loading, signOut } = useAuth()

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand">
          <Logo />
          Spindex
        </h1>
        {user && (
          <nav className="nav">
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/collection">Collection</NavLink>
            <NavLink to="/spin">Spin</NavLink>
            <NavLink to="/buy">Buy next</NavLink>
            <NavLink to="/members">Settings</NavLink>
            {!user.isAnonymous && (
              <button type="button" className="linklike nav-signout" onClick={() => void signOut()}>
                Sign out
              </button>
            )}
          </nav>
        )}
      </header>

      {user && <StatusBanner />}
      {user && <SyncNotice />}
      {user && !loading && <BackupNudge />}

      <main>
        {loading ? (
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
        <small>
          Album search and covers from Apple Music and the Cover Art Archive (MusicBrainz). Spindex
          is not affiliated with either. This application uses Discogs&rsquo; API but is not
          affiliated with, sponsored or endorsed by Discogs. &lsquo;Discogs&rsquo; is a trademark of
          Zink Media, LLC.
        </small>
      </footer>
    </div>
  )
}
